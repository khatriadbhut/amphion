import type { DB } from '../db/index.js';
import { json, newId, now } from '../db/index.js';
import type { Person } from '../auth/sessions.js';
import { frameForCall, type FrameRow } from '../apps/frames.js';
import { capabilitiesOf, getVersion, type VersionRow } from '../apps/store.js';
import { QUERIES } from '../company/queries.js';
import { audit } from '../audit.js';
import { ConnectionError } from './errors.js';
import { proxyFetch, type ProxyDeps } from './proxy.js';
import { SiteDomain, type FetchOptions } from '../../shared/connections.js';

export interface Site { domain: string; mode: 'read' | 'read_send'; approved: number; secret: string }
export interface Destination { id: string; destination: string; approved: number; revision: number }
export function site(db: DB, domain: string) { return db.prepare('SELECT * FROM connection_sites WHERE domain = ?').get(domain) as Site | undefined; }
export function destination(db: DB, id: string) { return db.prepare('SELECT * FROM send_connections WHERE id = ?').get(id) as Destination | undefined; }
const fail = (code: ConstructorParameters<typeof ConnectionError>[0], message: string, status = 403): never => { throw new ConnectionError(code, message, status); };

export function logCall(db: DB, appId: string, domain: string, allowed: boolean) {
  // Exactly app, site, time and outcome. No person, URL, payload, credential or error string.
  audit(db, { appId, action: 'outside.call', detail: { site: domain, allowed } });
}
function writable(db: DB, frame: FrameRow) {
  if (frame.read_only || (frame.mode === 'draft' && db.prepare('SELECT draft_version_id FROM apps WHERE id = ?').pluck().get(frame.app_id) !== frame.version_id)) fail('forbidden', 'Old versions are read-only. Restore this version first.');
}
function allowedSend(db: DB, frame: FrameRow, id: string) {
  writable(db, frame);
  if (!capabilitiesOf(getVersion(db, frame.version_id)!).connections.includes(id)) fail('not_declared', 'This app has not declared that send connection.');
  const connection = destination(db, id);
  if (!connection?.approved) return fail('forbidden', 'An admin must approve this send connection first.');
  checkQuota(db, frame.app_id);
  return connection;
}
export function checkQuota(db: DB, appId: string) {
  if (!db.prepare('SELECT sends_enabled FROM connection_controls WHERE id = 1').pluck().get()) fail('forbidden', 'Sends are paused by an admin.');
  const max = (db.prepare('SELECT per_hour FROM app_send_quotas WHERE app_id = ?').pluck().get(appId) as number | undefined) ?? 30;
  const count = db.prepare('SELECT COUNT(*) FROM outbound_usage WHERE app_id = ? AND at > ?').pluck().get(appId, new Date(Date.now() - 3600_000).toISOString()) as number;
  if (count >= max) fail('rate_limited', 'This app has reached its hourly send limit.', 429);
}
function reserveSend(db: DB, appId: string) {
  checkQuota(db, appId);
  db.prepare('INSERT INTO outbound_usage(app_id, at) VALUES (?, ?)').run(appId, now());
}

/** All sends in a patient-holding app are held: renaming a field or embedding it in text cannot evade confirmation. */
export function patientApp(db: DB, appId: string): boolean {
  const versions = db.prepare('SELECT spec FROM versions WHERE app_id = ?').all(appId) as { spec: string }[];
  return versions.some(v => {
    const spec = json<{ collections?: { fields?: { patientDetail?: boolean }[] }[]; capabilities?: { queries?: string[] } }>(v.spec, {});
    return spec.collections?.some(c => c.fields?.some(f => f.patientDetail)) || spec.capabilities?.queries?.some(name => QUERIES.some(q => q.name === name && q.patientDetails));
  });
}
function deliver(db: DB, person: Person, frame: FrameRow, connection: Destination, payload: string) {
  reserveSend(db, frame.app_id);
  const id = newId('sent');
  // Fixed local adapter. Apps cannot choose URLs, headers, credentials or the request format.
  const message = { destination: connection.destination, message: JSON.parse(payload) };
  db.prepare('INSERT INTO sent_messages(id,app_id,connection_id,destination,payload,is_sample,sent_by,sent_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, frame.app_id, connection.id, message.destination, JSON.stringify(message.message), frame.mode === 'draft' ? 1 : 0, person.id, now());
  logCall(db, frame.app_id, connection.id, true);
  return { status: 'sent' as const, id };
}
export function sendMessage(db: DB, person: Person, frame: FrameRow, id: string, payload: unknown) {
  try {
    const connection = allowedSend(db, frame, id), content = JSON.stringify(payload);
    if (Buffer.byteLength(content) > 64_000) fail('bad_request', 'That message is too large.', 413);
    if (patientApp(db, frame.app_id)) {
      // Expired sensitive content is discarded, not retained as an audit trail.
      db.prepare("UPDATE held_sends SET state = 'cancelled', payload = '{}' WHERE state = 'held' AND expires_at <= ?").run(now());
      const count = db.prepare("SELECT COUNT(*) FROM held_sends WHERE frame_id = ? AND state = 'held'").pluck().get(frame.id) as number;
      if (count >= 5) fail('rate_limited', 'Confirm or cancel a waiting message first.', 429);
      const hold = newId('hold');
      db.prepare('INSERT INTO held_sends(id,frame_id,connection_id,connection_revision,payload,expires_at) VALUES (?,?,?,?,?,?)')
        .run(hold, frame.id, id, connection.revision, content, new Date(Date.now() + 10 * 60_000).toISOString());
      return { status: 'held' as const, confirmationId: hold };
    }
    return db.transaction(() => deliver(db, person, frame, connection, content))();
  } catch (e) { logCall(db, frame.app_id, id, false); throw e; }
}
interface Hold { id: string; frame_id: string; connection_id: string; connection_revision: number; payload: string; state: string; expires_at: string }
export function reviewSend(db: DB, person: Person, sessionId: string, frameId: string, holdId: string, checkDestination = true) {
  const ctx = frameForCall(db, person, sessionId, frameId);
  writable(db, ctx.frame);
  const hold = db.prepare('SELECT * FROM held_sends WHERE id = ? AND frame_id = ?').get(holdId, frameId) as Hold | undefined;
  if (!hold || hold.state !== 'held' || hold.expires_at <= now()) return fail('not_found', 'This confirmation has closed or expired.', 404);
  const connection = destination(db, hold.connection_id);
  if (!connection) return fail('not_found', 'This connection is no longer available.', 404);
  if (checkDestination && connection.revision !== hold.connection_revision) return fail('conflict', 'The destination changed. Cancel this message and send again.', 409);
  return { hold, frame: ctx.frame, connection };
}
export function decideSend(db: DB, person: Person, sessionId: string, frameId: string, holdId: string, confirm: boolean) {
  return db.transaction(() => {
    const { hold, frame, connection } = reviewSend(db, person, sessionId, frameId, holdId, confirm);
    let result: { status: string; id?: string } = { status: 'cancelled' };
    if (confirm) {
      allowedSend(db, frame, hold.connection_id);
      result = deliver(db, person, frame, connection, hold.payload);
    }
    db.prepare("UPDATE held_sends SET state = ?, payload = '{}' WHERE id = ? AND state = 'held'").run(result.status, holdId);
    return result;
  })();
}

export async function fetchSite(db: DB, person: Person, frame: FrameRow, domain: string, path: string, params: FetchOptions = {}, deps?: ProxyDeps) {
  const caps = capabilitiesOf(getVersion(db, frame.version_id)!);
  const owner = db.prepare('SELECT owner_id FROM apps WHERE id = ?').pluck().get(frame.app_id);
  const creatorDraft = frame.mode === 'draft' && owner === person.id;
  const method = params.method ?? 'GET';
  const write = !['GET', 'HEAD'].includes(method);
  let started = false;
  try {
    if (!creatorDraft && frame.mode === 'draft') fail('forbidden', 'Only the creator can test outside sites in a draft.');
    if (frame.mode === 'published' && !(caps.sites ?? []).includes(domain)
      && !db.prepare('SELECT 1 FROM app_site_usage WHERE app_id = ? AND version_id = ? AND domain = ?').get(frame.app_id, frame.version_id, domain)) fail('not_declared', 'This app has not declared that site.');
    if (!path.startsWith('/') || path.startsWith('//') || /[\\\x00-\x20]/.test(path)) fail('bad_request', 'Use a path on this site, such as /v1/items.', 400);
    const url = new URL(path, `https://${domain}`);
    if (url.hostname !== domain || url.username || url.password || url.hash) fail('bad_request', 'Use a path on this site.', 400);
    for (const [key, value] of Object.entries(params.query ?? {})) url.searchParams.set(key, value);
    if (!write && params.body) fail('bad_request', 'GET and HEAD cannot carry a body.', 400);
    if (write) {
      writable(db, frame);
      if (patientApp(db, frame.app_id)) fail('forbidden', 'Use an approved send connection for messages from an app holding patient details.');
      const configured = site(db, domain);
      if (!configured?.approved || configured.mode !== 'read_send') fail('forbidden', 'This site is read-only or has not been approved for sends.');
      db.transaction(() => reserveSend(db, frame.app_id))();
    }
    // Record actual dependencies for Publish, including redirected sites.
    const authorize = (target: URL, targetMethod: string) => {
      const host = SiteDomain.parse(target.hostname);
      const configured = site(db, host);
      if (frame.mode === 'published' && !configured?.approved) fail('forbidden', 'An admin must approve this site first.');
      if ((configured?.mode ?? 'read') === 'read' && targetMethod !== 'GET') fail('forbidden', 'This read-only site accepts GET only.');
      if (!['GET', 'HEAD'].includes(targetMethod) && (!configured?.approved || configured.mode !== 'read_send')) fail('forbidden', 'This site is read-only.');
      if (target.protocol !== 'https:') fail('forbidden', 'Outside sites must use HTTPS.');
      if (creatorDraft) db.prepare('INSERT OR IGNORE INTO app_site_usage(app_id,version_id,domain) VALUES (?,?,?)').run(frame.app_id, frame.version_id, host);
      return { secret: configured?.approved ? configured.secret : undefined };
    };
    started = true;
    return await proxyFetch(url, method, params.body ? JSON.stringify(params.body) : undefined, authorize,
      (host, allowed) => logCall(db, frame.app_id, host, allowed), deps);
  } catch (e) {
    if (!started) logCall(db, frame.app_id, domain, false);
    throw e;
  }
}

/** Approval requests are app-scoped; approval itself is global. Publish remains available. */
export function requestSitesAtPublish(db: DB, appId: string, version: VersionRow): string[] {
  const domains = new Set([...(capabilitiesOf(version).sites ?? []), ...(db.prepare('SELECT domain FROM app_site_usage WHERE app_id = ? AND version_id = ?').pluck().all(appId, version.id) as string[])]);
  const missing = [...domains].filter(domain => !site(db, domain)?.approved);
  for (const domain of missing) db.prepare('INSERT INTO site_requests(app_id,domain,requested_at) VALUES (?,?,?) ON CONFLICT(app_id,domain) DO UPDATE SET requested_at = excluded.requested_at').run(appId, domain, now());
  return missing;
}

/** What the AI may use, as plain text for the request (never keys): approved sites and send connections. */
export function availableForAi(db: DB): string {
  const sites = db.prepare('SELECT domain, mode FROM connection_sites WHERE approved = 1 ORDER BY domain').all() as { domain: string; mode: string }[];
  const sends = db.prepare('SELECT id, destination FROM send_connections WHERE approved = 1 ORDER BY id').all() as { id: string; destination: string }[];
  if (!sites.length && !sends.length) return 'Available outside sites and connections: none.';
  return ['Available outside sites and connections (use only these names):',
    ...sites.map((x) => `- site ${x.domain} (${x.mode === 'read' ? 'read only' : 'read and send'})`),
    ...sends.map((x) => `- connection ${x.id}: sends to ${x.destination}`)].join('\n');
}
