// No ambient fetch: each hop is resolved once, validated, and connected to that exact IP.
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { ConnectionError } from './errors.js';

export const MAX_RESPONSE_BYTES = 1_000_000;
export const MAX_REQUEST_BYTES = 64_000;
export const TIMEOUT_MS = 8_000;
export interface Address { address: string; family: number }
export interface Hop { url: URL; address: Address; method: string; body?: string; secret?: string; signal: AbortSignal }
export interface HopResponse { status: number; location?: string; contentType: string; text: string }
export interface ProxyDeps {
  resolve: (host: string) => Promise<Address[]>;
  request: (hop: Hop) => Promise<HopResponse>;
}
const blocked = () => new ConnectionError('forbidden', 'This address is not available to apps.');

/** Fail closed: globally routable unicast only, including all IPv4-mapped IPv6 spellings. */
export function isPublicAddress(raw: string): boolean {
  const address = raw.replace(/^\[|\]$/g, '').toLowerCase();
  const family = net.isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127)
      || address === '168.63.129.16' || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99)))
      || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  if (family !== 6 || address.includes('%')) return false;
  // Expand to eight 16-bit words. Only 2000::/3 is public; translation/tunnel/special ranges are denied.
  let hex = address;
  if (hex.includes('.')) {
    const last = hex.lastIndexOf(':'); const octets = hex.slice(last + 1).split('.').map(Number);
    hex = `${hex.slice(0, last)}:${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }
  const halves = hex.split('::'), left = halves[0] ? halves[0].split(':') : [], right = halves[1] ? halves[1].split(':') : [];
  const words = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right].map(x => parseInt(x, 16));
  return words[0] >= 0x2000 && words[0] <= 0x3fff && words[0] !== 0x2002 && !(words[0] === 0x3fff && words[1] < 0x1000)
    && !(words[0] === 0x2001 && (words[1] < 0x200 || words[1] === 0xdb8));
}
function canonicalIp(address: string) {
  const ip = address.replace(/^::ffff:/, '');
  return net.isIP(ip) === 6 ? new URL(`http://[${ip}]`).hostname : ip;
}
function validUrl(url: URL) {
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port || url.hash) throw blocked();
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.') || !host.includes('.') && !net.isIP(host)) throw blocked();
  if (net.isIP(host) && !isPublicAddress(host)) throw blocked();
  return host;
}

export const pinnedRequest: ProxyDeps['request'] = hop => new Promise((resolve, reject) => {
  const { url, address, signal } = hop;
  const req = (url.protocol === 'https:' ? https : http).request(url, {
    method: hop.method, agent: false, signal, family: address.family,
    // Preserve Host + TLS certificate/SNI verification while preventing a second DNS lookup.
    lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
    headers: { accept: 'application/json, text/plain', 'accept-encoding': 'identity', ...(hop.secret ? { authorization: `Bearer ${hop.secret}` } : {}),
      ...(hop.body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(hop.body) } : {}) },
  }, res => {
    const peer = res.socket.remoteAddress ?? '';
    if (canonicalIp(peer) !== canonicalIp(address.address) || !isPublicAddress(peer)) { res.destroy(); reject(blocked()); return; }
    const chunks: Buffer[] = []; let size = 0;
    res.on('data', (chunk: Buffer) => { size += chunk.length; if (size > MAX_RESPONSE_BYTES) res.destroy(new ConnectionError('not_available', 'This site returned too much data.', 502)); else chunks.push(chunk); });
    res.on('error', reject);
    res.on('end', () => resolve({ status: res.statusCode ?? 502, location: res.headers.location, contentType: res.headers['content-type'] ?? '', text: Buffer.concat(chunks).toString('utf8') }));
  });
  req.on('socket', socket => {
    const checkPeer = () => {
      const peer = socket.remoteAddress ?? '';
      if (!isPublicAddress(peer) || canonicalIp(peer) !== canonicalIp(address.address)) req.destroy(blocked());
    };
    // Check the actual peer before HTTP flushes headers/body; verify again on the response.
    socket.prependOnceListener(url.protocol === 'https:' ? 'secureConnect' : 'connect', checkPeer);
  });
  req.on('error', reject);
  if (hop.body) req.write(hop.body);
  req.end();
});
const defaults: ProxyDeps = { resolve: host => dns.lookup(host, { all: true, verbatim: true }), request: pinnedRequest };

/** authorize runs on every redirect, before DNS or credentials. Logs contain no path, query or content. */
export async function proxyFetch(initial: URL, method: string, body: string | undefined,
  authorize: (url: URL, method: string) => { secret?: string },
  log: (domain: string, allowed: boolean) => void, deps: ProxyDeps = defaults) {
  if (body && Buffer.byteLength(body) > MAX_REQUEST_BYTES) { log(initial.hostname, false); throw new ConnectionError('bad_request', 'That request is too large.', 413); }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const deadline = new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(new ConnectionError('not_available', 'This site is unavailable right now.', 504)), { once: true }));
  let url = initial;
  const secrets = new Set<string>();
  try {
    for (let redirect = 0; redirect <= 5; redirect++) {
      let logged = false;
      try {
        const host = validUrl(url);
        const { secret } = authorize(url, method);
        if (secret) secrets.add(secret);
        const addresses = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await Promise.race([deps.resolve(host), deadline]);
        if (!addresses.length || addresses.some(a => !isPublicAddress(a.address))) throw blocked();
        // The injected transport receives a pin, never a hostname to resolve again.
        const reply = await Promise.race([deps.request({ url, address: addresses[0], method, body, secret, signal: controller.signal }), deadline]);
        if (Buffer.byteLength(reply.text) > MAX_RESPONSE_BYTES) throw new ConnectionError('not_available', 'This site returned too much data.', 502);
        log(url.hostname, true); logged = true;
        if ([301, 302, 303, 307, 308].includes(reply.status) && reply.location) {
          if (redirect === 5) throw new ConnectionError('not_available', 'This site redirected too many times.', 502);
          url = new URL(reply.location, url);
          if (reply.status === 303 || ([301, 302].includes(reply.status) && method === 'POST')) { method = 'GET'; body = undefined; }
          continue;
        }
        // Only plain response data crosses the bridge. Cookies/headers and reflected credentials never do.
        const redact = (text: string) => [...secrets].reduce((out, key) => out.split(key).join('[secret removed]'), text);
        const scrub = (value: unknown, depth = 0): unknown => {
          if (depth > 40) throw new ConnectionError('not_available', 'This site returned an unreadable response.', 502);
          if (typeof value === 'string') return redact(value);
          if (Array.isArray(value)) return value.map(v => scrub(v, depth + 1));
          if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, v]) => [redact(key), scrub(v, depth + 1)]));
          return value;
        };
        let data: unknown = redact(reply.text);
        if (/\bjson\b/i.test(reply.contentType)) {
          try { data = scrub(JSON.parse(reply.text)); }
          catch { throw new ConnectionError('not_available', 'This site returned an unreadable response.', 502); }
        }
        return { status: reply.status, data };
      } catch (e) { if (!logged) log(url.hostname, false); throw e; }
    }
    throw blocked();
  } catch (e) {
    if (e instanceof ConnectionError) throw e;
    throw new ConnectionError('not_available', 'This site is unavailable right now.', 502);
  } finally { clearTimeout(timer); }
}
