// Runs INSIDE the sealed frame, before the app's own code.
// Gives the app one object, `app`, whose methods are the bridge's building blocks.
//
// Channel: at start-up (before any app code exists) the runtime creates a private MessageChannel and hands
// one end to the builder page in a single "hello". The builder binds to the FIRST hello only, and from then
// on talks over that private port and ignores window messages. If the frame ever navigates, the new page
// cannot get the port — so it has no bridge at all, not even while it is still loading.

import type { FetchOptions } from '../shared/connections.js';
import { builderControls } from './builder-controls.js';

type Reply = { amphion: 1; kind: 'reply'; id: string; ok: boolean; result?: unknown; error?: { code: string; message: string } };

(() => {
  const builderOrigin = document.documentElement.dataset.builderOrigin ?? '';
  const parentWindow = window.parent;
  // Keep our own references, so app code patching prototypes later can't intercept the channel.
  const portPost = MessagePort.prototype.postMessage;
  const channel = new MessageChannel();
  const port = channel.port1;
  const send = (msg: unknown) => portPost.call(port, msg);

  const pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number }>();
  let seq = 0;
  let failed = false;

  // A window's name survives navigation; start clean so nothing set before can be read (and nothing we set persists).
  try { window.name = ''; } catch { /* ignore */ }

  // Remove channels the CSP can't fully close (defence in depth; generated code is also checked for them).
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel']) {
    try { Object.defineProperty(window, k, { value: undefined, configurable: false, writable: false }); } catch { /* already gone */ }
  }

  const controls = builderControls(send);
  let pointerAt = 0;
  window.addEventListener('pointermove', () => { if (Date.now() - pointerAt > 120) { pointerAt = Date.now(); send({ amphion: 1, kind: 'report', event: 'pointer', value: 'move' }); } });
  window.addEventListener('pointerdown', () => send({ amphion: 1, kind: 'report', event: 'pointer', value: 'down' }));
  port.onmessage = (ev: MessageEvent) => {
    if (ev.data?.amphion === 1 && ev.data.kind === 'command') { controls(ev.data); return; }
    const msg = ev.data as Reply;
    if (!msg || msg.amphion !== 1 || msg.kind !== 'reply') return;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.ok) p.resolve(msg.result);
    else {
      const err = new Error(msg.error?.message ?? 'Request failed') as Error & { code?: string };
      err.code = msg.error?.code;
      p.reject(err);
    }
  };
  // The one and only window message: hand the builder its end of the private channel.
  parentWindow.postMessage({ amphion: 1, kind: 'hello' }, builderOrigin, [channel.port2]);

  function call(op: string, args: Record<string, unknown> = {}): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = `${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const timer = window.setTimeout(() => { pending.delete(id); reject(Object.assign(new Error('The builder did not answer in time.'), { code: 'not_available' })); }, op === 'send' ? 11 * 60_000 : 20_000);
      pending.set(id, { resolve, reject, timer });
      send({ amphion: 1, kind: 'call', id, op, args });
    });
  }

  function report(event: 'ready' | 'error' | 'height', detail?: string, value?: number) {
    if (event === 'error') failed = true;
    if (event === 'ready' && failed) return;
    send({ amphion: 1, kind: 'report', event, ...(detail !== undefined ? { detail: String(detail).slice(0, 2000) } : {}), ...(value !== undefined ? { value } : {}) });
  }

  window.addEventListener('error', (e) => report('error', e.message || 'Script error'));
  window.addEventListener('unhandledrejection', (e) => report('error', String((e.reason && e.reason.message) || e.reason || 'Unhandled error')));

  const app = Object.freeze({
    me: () => call('me'),
    list: (collection: string, opts: { limit?: number; after?: string } = {}) => call('list', { collection, ...opts }),
    save: (collection: string, row: Record<string, unknown>, opts: { id?: string; rev?: number } = {}) => call('save', { collection, row, ...opts }),
    remove: (collection: string, id: string, rev: number) => call('remove', { collection, id, rev }),
    query: (name: string, params?: Record<string, string | number>) => call('query', { name, ...(params ? { params } : {}) }),
    action: (name: string, params?: Record<string, unknown>) => call('action', { name, ...(params ? { params } : {}) }),
    fetch: (site: string, path: string, params?: FetchOptions) => call('fetch', { site, path, ...(params ? { params } : {}) }),
    send: (connection: string, payload: Record<string, unknown>) => call('send', { connection, payload }),
    files: (action: 'list' | 'get' | 'put' | 'remove', opts: Record<string, unknown> = {}) => call('files', { action, ...opts }),
    /** Open a link in a new tab. The builder opens approved sites directly and asks the person about any other. */
    open: (url: string) => send({ amphion: 1, kind: 'open', url: String(url) }),
    /** Give the person a file (e.g. a CSV export). The builder page saves it; the frame itself can't download. */
    download: (name: string, data: string | ArrayBuffer, type = 'text/plain') => send({ amphion: 1, kind: 'download', name: String(name), type: String(type), data }),
    ready: () => report('ready'),
    /** A piece hit an error it handled (e.g. logic that couldn't be worked out); counted by the crash check. */
    reportError: (detail: string) => report('error', detail),
    reportHeight: (px: number) => report('height', undefined, px),
  });
  Object.defineProperty(window, 'app', { value: app, configurable: false, writable: false });
})();
