// Exercise the real Express middleware and routes without opening a listening or client socket.
import { IncomingMessage, ServerResponse, type OutgoingHttpHeaders } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import type { Express } from 'express';

export async function inject(app: Express, options: { method?: string; path: string; headers?: Record<string, string>; body?: unknown }) {
  const socket = new Duplex({ read() {}, write(_chunk, _encoding, done) { done(); } });
  const req = new IncomingMessage(socket as Socket);
  req.method = options.method ?? 'GET'; req.url = options.path;
  const data = options.body === undefined ? undefined : JSON.stringify(options.body);
  req.headers = { ...(data !== undefined ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(data)) } : {}), ...options.headers };
  const res = new ServerResponse(req);
  res.assignSocket(socket as Socket);
  const chunks: Buffer[] = [];
  const write = res.write.bind(res), end = res.end.bind(res);
  res.write = ((chunk: any, ...args: any[]) => { chunks.push(Buffer.from(chunk)); return (write as any)(chunk, ...args); }) as typeof res.write;
  res.end = ((chunk?: any, ...args: any[]) => { if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') chunks.push(Buffer.from(chunk)); return (end as any)(chunk, ...args); }) as typeof res.end;
  const result = new Promise<{ status: number; headers: OutgoingHttpHeaders; body: string }>((resolve, reject) => {
    res.on('finish', () => {
      const headers = res.getHeaders();
      if (typeof headers['set-cookie'] === 'string') headers['set-cookie'] = [headers['set-cookie']];
      resolve({ status: res.statusCode, headers, body: Buffer.concat(chunks).toString() }); socket.destroy();
    });
    socket.on('error', reject); res.on('error', reject);
  });
  app(req, res);
  if (data !== undefined) req.push(data);
  // The HTTP parser marks a fully received request complete before ending its stream.
  // Without this, IncomingMessage destroys our synthetic socket before async routes reply.
  req.complete = true;
  req.push(null);
  return result;
}
