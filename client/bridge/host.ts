import { confirmSend } from './confirmation.js';

// Builder-page side of the bridge. One BridgeHost per sealed frame.
//
// Binding: the frame's runtime sends exactly one window message, a "hello" carrying a private MessagePort.
// The host accepts the FIRST hello only, and only if it comes from THIS iframe's window with origin "null"
// (sandboxed, opaque). After that, everything travels over the private port; window messages are ignored.
// A page that replaces the original one (the frame navigated itself) never has that port, so it has no bridge.
// The host also shuts the bridge for good if the frame ever loads a second page.
//
// On every call it checks the exact message shape, refuses replayed ids, limits calls in flight, and forwards
// to the server with the frame id the server issued (the app never sees it).

export interface HostOptions {
  frameId: string;
  /** Prospect pages use the same private-port bridge, with a token-bound, read-only endpoint. */
  bridgeUrl?: string;
  closeUrl?: string | null;
  onReady?: () => void;
  onPointer?: (kind: 'move' | 'down') => void;
  onHoverPiece?: (id: string | null) => void;
  onArranged?: (layout: unknown) => void;
  onArrangeStatus?: (text: string) => void;
  onZoom?: (step: 'in' | 'out' | 'reset') => void;
  onArrangeState?: (state: unknown) => void;
  onArrangeError?: (message: string) => void;
  onError?: (message: string) => void;
  onHeight?: (px: number) => void;
  onDead?: (reason: string) => void;
  /** The app asked to open a link. The builder decides (approved sites directly; others after the person confirms). */
  onOpen?: (url: string) => void;
  /** The app made a file for the person (an export). The builder page saves it; nothing goes over the network. */
  onDownload?: (file: { name: string; type: string; data: string | ArrayBuffer }) => void;
  /** test hook: every accepted / rejected message */
  onLog?: (entry: { accepted: boolean; reason: string; op?: string }) => void;
}

const OPS = new Set(['me', 'list', 'save', 'remove', 'query', 'action', 'fetch', 'send', 'files']);
const CALL_KEYS = new Set(['amphion', 'kind', 'id', 'op', 'args']);
const MAX_MESSAGE_BYTES = 8_000_000;
const MAX_IN_FLIGHT = 16;
const REPLAY_MEMORY = 10_000;
const MAX_OPEN_PER_MINUTE = 5;
const MAX_REPORTS_PER_SECOND = 20;

export class BridgeHost {
  private port: MessagePort | undefined;
  private seen = new Set<string>();
  private inFlight = 0;
  private opens: number[] = [];
  private reports: number[] = [];
  private pointerReports: number[] = [];
  private loads = 0;
  private dead = false;
  private onWindowMessage = (ev: MessageEvent) => this.bind(ev);
  private onLoad = () => {
    this.loads += 1;
    if (this.loads > 1) this.kill('The app tried to open another page, so it was stopped.');
  };

  constructor(private iframe: HTMLIFrameElement, private opts: HostOptions) {
    window.addEventListener('message', this.onWindowMessage);
    iframe.addEventListener('load', this.onLoad);
  }

  get isDead() { return this.dead; }

  kill(reason: string) {
    if (this.dead) return;
    this.dead = true;
    window.removeEventListener('message', this.onWindowMessage);
    this.iframe.removeEventListener('load', this.onLoad);
    try { this.port?.close(); } catch { /* already closed */ }
    this.port = undefined;
    if (this.opts.closeUrl !== null) fetch(this.opts.closeUrl ?? `/api/frames/${encodeURIComponent(this.opts.frameId)}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    this.opts.onDead?.(reason);
  }

  command(action: 'highlight' | 'hover_piece' | 'inspect' | 'arrange' | 'arrange_action' | 'theme' | 'reload_data', payload: { id?: string; on?: boolean; layout?: unknown; titles?: Record<string, string>; op?: string; value?: unknown; theme?: 'dark' | 'light' } = {}) {
    if (!this.dead) this.port?.postMessage({ amphion: 1, kind: 'command', action, ...payload });
  }

  private log(accepted: boolean, reason: string, op?: string) { this.opts.onLog?.({ accepted, reason, op }); }

  /** Window messages: only ever one useful one — the first hello from our own sandboxed frame. */
  private bind(ev: MessageEvent) {
    if (this.dead || ev.source !== this.iframe.contentWindow) return; // other frames have their own host
    if (ev.origin !== 'null') { this.log(false, 'origin not sandboxed'); return this.kill('The app was not sealed.'); }
    if (this.port) return this.log(false, 'window message after binding'); // e.g. a replaced page saying hello
    const m = ev.data;
    if (!m || m.amphion !== 1 || m.kind !== 'hello' || Object.keys(m).length !== 2 || ev.ports.length !== 1) return this.log(false, 'expected hello');
    this.port = ev.ports[0];
    this.port.onmessage = (e) => this.onPortMessage(e.data);
    this.log(true, 'bound');
  }

  private onPortMessage(m: any) {
    if (this.dead) return;
    if (!m || typeof m !== 'object' || m.amphion !== 1) return this.log(false, 'not a bridge message');

    if (m.kind === 'open') {
      if (Object.keys(m).length !== 3 || typeof m.url !== 'string' || m.url.length > 4000 || !/^https?:\/\//i.test(m.url)) return this.log(false, 'bad link');
      const t = Date.now();
      this.opens = this.opens.filter((x) => t - x < 60_000);
      if (this.opens.length >= MAX_OPEN_PER_MINUTE) return this.log(false, 'too many links');
      this.opens.push(t);
      this.opts.onOpen?.(m.url);
      return this.log(true, 'open');
    }

    if (m.kind === 'download') {
      const okName = typeof m.name === 'string' && /^[^\\/:*?"<>|\x00-\x1f]{1,120}$/.test(m.name);
      const okType = typeof m.type === 'string' && /^[a-z]+\/[a-z0-9.+-]{1,60}$/i.test(m.type);
      const size = typeof m.data === 'string' ? m.data.length : m.data instanceof ArrayBuffer ? m.data.byteLength : -1;
      if (Object.keys(m).length !== 5 || !okName || !okType || size < 0 || size > 25_000_000) return this.log(false, 'bad download');
      this.opts.onDownload?.({ name: m.name, type: m.type, data: m.data });
      return this.log(true, 'download');
    }
    if (m.kind === 'report') {
      const t = Date.now();
      if (m.event === 'pointer' && ['move', 'down'].includes(m.value)) {
        this.pointerReports = this.pointerReports.filter((x) => t - x < 1000);
        if (this.pointerReports.length >= MAX_REPORTS_PER_SECOND) return;
        this.pointerReports.push(t);
        this.opts.onPointer?.(m.value);
        return this.log(true, 'report');
      }
      if (m.event === 'hover_piece' && (m.value === null || (typeof m.value === 'string' && /^[a-z][a-z0-9_]{0,47}$/.test(m.value)))) {
        this.pointerReports = this.pointerReports.filter((x) => t - x < 1000);
        if (this.pointerReports.length >= MAX_REPORTS_PER_SECOND) return;
        this.pointerReports.push(t);
        this.opts.onHoverPiece?.(m.value);
        return this.log(true, 'report');
      }
      this.reports = this.reports.filter((x) => t - x < 1000);
      if (this.reports.length >= MAX_REPORTS_PER_SECOND) return;
      this.reports.push(t);
      if (m.event === 'ready') this.opts.onReady?.();
      else if (m.event === 'error') this.opts.onError?.(String(m.detail ?? 'Error').slice(0, 2000));
      else if (m.event === 'arranged' && m.value && JSON.stringify(m.value).length < 20_000) this.opts.onArranged?.(m.value);
      else if (m.event === 'arrange_state' && m.value && JSON.stringify(m.value).length < 24_000) {
        const v = m.value as { layout?: unknown; status?: unknown };
        if (v.layout) this.opts.onArranged?.(v.layout);
        if (typeof v.status === 'string') this.opts.onArrangeStatus?.(v.status.slice(0, 160));
        this.opts.onArrangeState?.(m.value);
      }
      else if (m.event === 'arrange_error' && typeof m.value === 'string') this.opts.onArrangeError?.(m.value.slice(0, 200));
      else if (m.event === 'arrange_status' && typeof m.value === 'string') this.opts.onArrangeStatus?.(m.value.slice(0, 160));
      else if (m.event === 'zoom' && ['in', 'out', 'reset'].includes(m.value)) this.opts.onZoom?.(m.value);
      else if (m.event === 'height' && typeof m.value === 'number' && m.value > 0 && m.value < 100_000) this.opts.onHeight?.(m.value);
      return this.log(true, 'report');
    }

    if (m.kind !== 'call' || typeof m.id !== 'string' || m.id.length > 64 || !OPS.has(m.op)) return this.log(false, 'bad shape');
    // exact shape only: an app can't add fields (e.g. a frame or app id) hoping something reads them
    if (Object.keys(m).some((k) => !CALL_KEYS.has(k))) return this.log(false, 'unexpected fields', m.op);
    if (this.seen.has(m.id)) return this.log(false, 'replayed id', m.op);
    this.seen.add(m.id);
    if (this.seen.size > REPLAY_MEMORY) this.seen.delete(this.seen.values().next().value!); // bounded memory
    if (this.inFlight >= MAX_IN_FLIGHT) return this.reply(m.id, false, undefined, { code: 'rate_limited', message: 'Too many requests at once; slow down.' });

    let body: string;
    try { body = JSON.stringify({ frameId: this.opts.frameId, op: m.op, args: m.args ?? {} }); } catch { return this.log(false, 'unserialisable'); }
    if (body.length > MAX_MESSAGE_BYTES) return this.reply(m.id, false, undefined, { code: 'bad_request', message: 'Request too large.' });
    this.log(true, 'call', m.op);
    this.inFlight += 1;
    fetch(this.opts.bridgeUrl ?? '/api/bridge', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body })
      .then(async (r) => {
        const out = await r.json().catch(() => ({ ok: false, error: { code: 'server_error', message: 'Bad response' } }));
        if (out.ok && m.op === 'send' && out.result?.status === 'held') {
          try {
            const result = await confirmSend(this.opts.frameId, out.result.confirmationId);
            this.reply(m.id, true, result);
          } catch { this.reply(m.id, false, undefined, { code: 'not_available', message: 'This send could not be confirmed.' }); }
          return;
        }
        if (out?.error?.code === 'frame_dead') this.kill('This app view has closed. Reload to continue.');
        this.reply(m.id, !!out.ok, out.result, out.error);
      })
      .catch(() => this.reply(m.id, false, undefined, { code: 'server_error', message: 'Could not reach the server.' }))
      .finally(() => { this.inFlight -= 1; });
  }

  /** Replies go only over the private port, i.e. only to the page that was originally loaded. */
  private reply(id: string, ok: boolean, result?: unknown, error?: { code: string; message: string }) {
    if (this.dead || !this.port) return;
    this.port.postMessage({ amphion: 1, kind: 'reply', id, ok, ...(ok ? { result } : { error }) });
  }
}

export const SANDBOX = 'allow-scripts allow-forms allow-modals'; // keep in sync with server/apps/host.ts

/** Saves a file an app made, from the builder page (the sealed frame itself can't download). */
export function saveFile(file: { name: string; type: string; data: string | ArrayBuffer }) {
  const url = URL.createObjectURL(new Blob([file.data], { type: file.type }));
  const a = document.createElement('a');
  a.href = url; a.download = file.name; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Creates a sealed iframe for a frame the server opened, with its bridge host attached. */
export function mountSealedFrame(container: HTMLElement, frame: { frameId: string; src: string }, opts: Omit<HostOptions, 'frameId'> & { theme?: 'light' | 'dark' } = {}) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', SANDBOX);
  iframe.setAttribute('allow', 'clipboard-write');
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  iframe.setAttribute('loading', 'eager');
  iframe.title = 'App';
  const { theme, ...hostOpts } = opts;
  const host = new BridgeHost(iframe, { ...hostOpts, frameId: frame.frameId });
  // the builder (Obsidian) shows apps dark; the frame shell whitelists the value
  iframe.src = theme === 'dark' ? `${frame.src}${frame.src.includes('?') ? '&' : '?'}theme=dark` : frame.src;
  container.appendChild(iframe);
  return { iframe, host };
}
