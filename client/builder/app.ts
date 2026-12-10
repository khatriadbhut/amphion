import { renderConnections, updateConnectionsBadge } from './connections.js';
import { mountSealedFrame, saveFile } from '../bridge/host.js';
import { mountPendingPreview, type PendingPreview } from '../lab/pending.js';
import { VersionRing } from './version-ring.js';
import { FINAL_FLOW, IslandDock, isReducedMotion, spring } from './island.js';
import { HistoryPanel } from './history-panel.js';
import { FullscreenReveal } from './fullscreen-reveal.js';
import { attachScrollFade, refreshScrollFade } from './scroll-fade.js';
import { highlightCodeLine, mapSourcePieces, type SourcePieceMap } from './code-map.js';
import type { Layout } from '../../shared/layout/types.js';
import { mountSharing } from './sharing.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const buttons = (root: HTMLElement, selector: string, fn: (b: HTMLButtonElement) => void) => root.querySelectorAll<HTMLButtonElement>(selector).forEach(fn);
class ApiError extends Error { constructor(message: string, readonly reply: { canForce?: boolean } = {}) { super(message); } }
async function api<T = any>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: body === undefined ? {} : { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await r.json();
  if (!r.ok) throw new ApiError(data.error ?? 'Could not reach the builder.', data);
  return data;
}
const action = (fn: () => Promise<unknown>) => { void fn().catch(e => toast(e.message)); };
interface Version { id: string; n: number; summary: string; prompt: string; who: string; when: string; kind: string; health: string; based_on: number | null; tags: string[] }
interface Message { id?: string; job_id?: string; role: string; text: string; version_id?: string; versionN?: number; failed?: number }
interface App { id: string; title: string; draftVersionId: string; publishedVersionId: string | null; revision: number; canEdit: boolean; recovery?: { id: string; n: number }; brief: Record<'purpose' | 'askedFor' | 'saidNoTo', string[]>; dataShape: { id: string; label: string; count: number; fields: { id: string; label: string; type: string; patientDetail?: boolean }[] }[]; queries: string[]; pieces: { id: string; title: string }[]; layout?: Layout }
interface Job { jobId: string; appId?: string; kind: string; state: string; request: string; error?: string; warning?: string; questions?: { id: string; header?: string; question: string; options: string[]; descriptions?: string[]; guess: number }[] | string; result?: { appId?: string; versionId?: string; understood?: string; guesses?: string[]; pieceIds?: string[]; answer?: string; unchanged?: boolean; decline?: { reason: string }; dismissed?: boolean; answered?: boolean }; events: { stage: string; text: string }[]; preview?: PendingPreview; budget: { activeLimitMs: number; remainingActiveMs: number; pausedForUser: boolean } }
interface ArrangeState {
  selected: string[];
  sectionId?: string;
  sectionCollapsed?: boolean;
  fine: boolean;
  spacing: 'tight' | 'normal' | 'roomy';
  tidyActive: boolean;
  sticky: boolean;
  canSticky: boolean;
  fillHeight: boolean;
  canFillHeight: boolean;
  canUndo: boolean;
  canRedo: boolean;
  promptSection?: { ids: string[]; extra: { id: string; title: string }[] } | null;
  emptyRemoved?: boolean;
}
const S: { app?: App; versions: Version[]; messages: Message[]; viewing?: string; frame?: ReturnType<typeof mountSealedFrame>; frameKey?: string; mountSeq: number; job?: string; busy: boolean; request: string; panel?: string; split?: 'code' | 'data'; splitSource?: string; splitMap?: SourcePieceMap; hotPiece?: string | null; jobState?: string; awaiting: boolean; ready: boolean; arranging?: boolean; arrangement?: Layout; arrangeState?: ArrangeState; focusPiece?: string; crashNotified?: string; publishing?: string; publishError?: string; holdingPublish?: boolean; historyTab: 'chat' | 'versions'; theme: 'dark' | 'light' } = { versions: [], messages: [], busy: false, request: '', mountSeq: 0, awaiting: false, ready: false, historyTab: 'chat', theme: (() => { try { return localStorage.getItem('amphionTheme') === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } })() };
const SUN_ICON = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>';
const MOON_ICON = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
const BAR_BOTTOM = 14;

let wireClearTimer: ReturnType<typeof setTimeout> | undefined;
function drawWires() {
  const svg = $('wires');
  if (S.theme !== 'light' || document.body.classList.contains('full-preview')) {
    if (isReducedMotion() || !document.documentElement.classList.contains('theme-morphing')) {
      svg.innerHTML = '';
    }
    return;
  }
  clearTimeout(wireClearTimer);
  const pt = (el: Element, side: 'top' | 'bottom' | 'left' | 'right') => {
    const r = el.getBoundingClientRect();
    return side === 'top' ? [r.left + r.width / 2, r.top] : side === 'bottom' ? [r.left + r.width / 2, r.bottom] : side === 'left' ? [r.left, r.top + r.height / 2] : [r.right, r.top + r.height / 2];
  };
  const curve = ([x0, y0]: number[], [x1, y1]: number[]) => `M${x0} ${y0} C${x0} ${(y0 + y1) / 2} ${x1} ${(y0 + y1) / 2} ${x1} ${y1}`;
  const paths: string[] = [];
  if (document.body.dataset.phase !== 'empty') {
    const frameEl = document.querySelector('.frame');
    if (frameEl) paths.push(curve(pt(bar, 'top'), pt(frameEl, 'bottom')));
    if (!ring.hidden) {
      const br = pt(bar, 'right'), k = pt($('knob'), 'left');
      paths.push(`M${br[0]} ${br[1]} L${k[0]} ${k[1]}`);
    }
  }
  svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`);
  svg.innerHTML = paths.map(d => `<path d="${d}"/>`).join('');
}
function syncThemeUI() {
  document.documentElement.dataset.theme = S.theme;
  const light = S.theme === 'light';
  const btn = $('themeBtn');
  btn.setAttribute('aria-label', light ? 'Switch to dark mode (Smoked glass)' : 'Switch to light mode (Schematic)');
  btn.title = light ? 'Switch to Dark · Smoked glass' : 'Switch to Light · Schematic';
  $('themeIcon').innerHTML = light ? MOON_ICON : SUN_ICON;
  document.querySelectorAll<HTMLButtonElement>('[data-set-theme]').forEach(b => b.setAttribute('aria-pressed', b.dataset.setTheme === S.theme ? 'true' : 'false'));
  drawWires();
  requestAnimationFrame(drawWires);
}
let themeMorphTimer: ReturnType<typeof setTimeout> | undefined;
function applyTheme(next: 'dark' | 'light', syncFrame = true) {
  if (S.theme === next && document.documentElement.dataset.theme === next) return;
  clearTimeout(themeMorphTimer);
  clearTimeout(wireClearTimer);

  const reduced = isReducedMotion();
  if (!reduced) {
    // Enable live CSS transitions BEFORE flipping data-theme so every border-radius, colour,
    // grid, orb, wire, and sealed app surface interpolates smoothly in real time (no flat snapshot cross-fade).
    document.documentElement.classList.add('theme-morphing');
    void document.documentElement.offsetHeight;
  } else {
    document.documentElement.classList.remove('theme-morphing');
  }

  S.theme = next;
  try { localStorage.setItem('amphionTheme', next); } catch { /* ignore */ }
  syncThemeUI();
  island.syncThemeCorners(!reduced);
  historyPanel.syncPosition();
  if (syncFrame && S.frame) {
    S.frame.host.command('theme', { theme: next });
  }

  if (!reduced) {
    themeMorphTimer = setTimeout(() => {
      document.documentElement.classList.remove('theme-morphing');
      if (S.theme !== 'light') $('wires').innerHTML = '';
    }, 560);
  }
}

const bar = $('bar'), input = $<HTMLInputElement>('prompt'), status = $('status'), ring = $('ring'), preview = $('preview');
const changed = $('changed'), changedNote = $('changedNote');
const versionRing = new VersionRing({
  root: ring,
  dial: $('ringSvg') as unknown as SVGSVGElement,
  onSelect: id => action(() => openVersion(id)),
  onTarget: id => { ++S.mountSeq; S.publishError = undefined; renderVersionCard(id); },
  onPublish: id => action(() => publishVersion(id)),
  onHoldState: st => {
    const active = st.active;
    if (!!S.holdingPublish !== active) {
      S.holdingPublish = active;
      if (S.viewing) renderVersionCard(S.viewing);
    }
  },
});

let fullscreenReveal: FullscreenReveal;
const historyPanel = new HistoryPanel({
  root: $('history'),
  shape: $('historyShape'),
  ring: $('historyRing'),
  inner: $('historyInner'),
  body: $('historyBody'),
  bar,
  button: $<HTMLButtonElement>('histBtn'),
  onVisibilityChange: open => {
    if (open) hideChangedCaption(true);
    fullscreenReveal?.recheck('bar');
  },
});

fullscreenReveal = new FullscreenReveal({
  island: $('island'),
  bar,
  ring,
  isPinned: {
    island: () => !!S.panel || island?.hasToast,
    bar: () => historyPanel.isOpen || S.busy || document.activeElement === input || !$('ask').hidden || !$('warn').hidden,
    ring: () => ring.classList.contains('open') || !!S.publishing,
  },
});

// Keep full-screen auto-hide synced when VersionRing closes itself on mouseleave / focusout.
new MutationObserver(() => fullscreenReveal.recheck('ring')).observe(ring, { attributes: true, attributeFilter: ['class', 'hidden'] });

// Hover on #bar and typing/clicking in #prompt auto-peek conversation history; clicking #histBtn pins it.
let histPinned = false;
let histDismissed = false;
let barHovered = false;
let historyHovered = false;
let userEngagedPrompt = false;
let histOpenTimer: ReturnType<typeof setTimeout> | undefined;
let histCloseTimer: ReturnType<typeof setTimeout> | undefined;
function canAutoOpenHistory() {
  return (
    !!S.app &&
    S.app.canEdit &&
    document.body.dataset.phase !== 'empty' &&
    (S.messages.length > 0 || S.versions.length > 0) &&
    $('ask').hidden &&
    $('warn').hidden &&
    !S.arranging &&
    !S.panel
  );
}
function barOrHistoryFocused() {
  const ae = document.activeElement;
  if (!ae) return false;
  if ($('history').contains(ae)) return true;
  return ae === input && (userEngagedPrompt || input.value.length > 0);
}
function openHistory(pin = false) {
  clearTimeout(histOpenTimer);
  clearTimeout(histCloseTimer);
  if (pin) histPinned = true;
  histDismissed = false;
  renderMessages();
  renderVersionList(S.viewing ?? S.versions[0]?.id ?? '');
  if (!historyPanel.isOpen) historyPanel.open(false);
}
function closeHistory(focusButton = false, dismiss = false) {
  clearTimeout(histOpenTimer);
  clearTimeout(histCloseTimer);
  histPinned = false;
  userEngagedPrompt = false;
  if (dismiss) histDismissed = true;
  historyPanel.close(focusButton);
}
function scheduleHistoryClose(delay = 260) {
  clearTimeout(histOpenTimer);
  clearTimeout(histCloseTimer);
  if (!historyPanel.isOpen || histPinned) return;
  histCloseTimer = setTimeout(() => {
    if (!histPinned && !barHovered && !historyHovered && !barOrHistoryFocused()) {
      historyPanel.close(false);
    }
  }, delay);
}
bar.addEventListener('pointerenter', () => {
  barHovered = true;
  clearTimeout(histCloseTimer);
  if (!historyPanel.isOpen && !histDismissed && canAutoOpenHistory()) {
    clearTimeout(histOpenTimer);
    histOpenTimer = setTimeout(() => {
      if (barHovered && !histDismissed && !historyPanel.isOpen && canAutoOpenHistory()) openHistory(false);
    }, 110);
  }
});
bar.addEventListener('pointerleave', () => {
  barHovered = false;
  clearTimeout(histOpenTimer);
  if (!historyHovered) histDismissed = false;
  scheduleHistoryClose(260);
});
$('historyInner').addEventListener('pointerenter', () => {
  historyHovered = true;
  clearTimeout(histCloseTimer);
});
$('historyInner').addEventListener('pointerleave', () => {
  historyHovered = false;
  if (!barHovered) histDismissed = false;
  scheduleHistoryClose(260);
});
input.addEventListener('pointerdown', () => {
  userEngagedPrompt = true;
  histDismissed = false;
  clearTimeout(histCloseTimer);
  if (!historyPanel.isOpen && canAutoOpenHistory()) openHistory(false);
});
input.addEventListener('input', () => {
  userEngagedPrompt = true;
  histDismissed = false;
  clearTimeout(histCloseTimer);
  if (!historyPanel.isOpen && canAutoOpenHistory()) openHistory(false);
});
input.addEventListener('blur', () => {
  userEngagedPrompt = false;
  fullscreenReveal.recheck('bar');
  scheduleHistoryClose(180);
});
$('history').addEventListener('focusout', () => scheduleHistoryClose(180));

// Shared scroll-edge fade helper on all builder scroll areas.
for (const id of ['sheetBody', 'historyBody', 'splitBody', 'versionList', 'ask']) attachScrollFade($(id), 'y');
attachScrollFade($('splitPieces'), 'x');

let toastTimer: ReturnType<typeof setTimeout>;
function hideToast() {
  clearTimeout(toastTimer);
  island.hideToast();
  fullscreenReveal.recheck('island');
}
function toast(line: string) {
  const el = $('toast');
  const msg = document.createElement('span');
  msg.className = 'toast-msg';
  msg.textContent = line;
  el.replaceChildren(msg);
  el.className = 'toast show';
  island.showToast();
  fullscreenReveal.recheck('island');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 6500);
}
function setStatus(line: string) { status.textContent = line; bar.classList.toggle('has-status', !!line); }
function phase(value: string) { document.body.dataset.phase = value; placeBar(); }

let changedTimer: ReturnType<typeof setTimeout> | undefined;
let changedAnim: Animation | null = null;
function hideChangedCaption(immediate = false) {
  clearTimeout(changedTimer);
  changedTimer = undefined;
  if (changed.hidden && !changedAnim) return;
  changedAnim?.cancel();
  changedAnim = null;
  if (immediate) {
    changed.hidden = true;
    changed.style.opacity = '';
    changed.style.transform = '';
    return;
  }
  const fromO = +getComputedStyle(changed).opacity || 1;
  const reduced = isReducedMotion();
  const anim = changed.animate(
    reduced
      ? [{ opacity: fromO }, { opacity: 0 }]
      : [{ opacity: fromO, transform: 'translateX(-50%) translateY(0px)' }, { opacity: 0, transform: 'translateX(-50%) translateY(4px)' }],
    { duration: reduced ? 110 : 280, easing: 'ease-out', fill: 'forwards' },
  );
  changedAnim = anim;
  anim.finished.then(() => {
    if (changedAnim !== anim) return;
    changedAnim = null;
    anim.cancel();
    changed.hidden = true;
    changed.style.opacity = '';
    changed.style.transform = '';
  }).catch(() => {});
}
function showChangedCaption(line: string) {
  if (!line || document.body.classList.contains('full-preview') || historyPanel.isOpen) return;
  clearTimeout(changedTimer);
  changedAnim?.cancel();
  changedAnim = null;
  changedNote.textContent = line;
  changed.hidden = false;
  placeFloating();
  if (isReducedMotion()) {
    changedAnim = changed.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
  } else {
    const sp = spring(FINAL_FLOW.open.h);
    changedAnim = changed.animate(
      [
        { opacity: 0, transform: 'translateX(-50%) translateY(8px)' },
        { opacity: 1, transform: 'translateX(-50%) translateY(0px)' },
      ],
      { duration: Math.min(sp.duration, 420), easing: sp.easing },
    );
  }
  changedTimer = setTimeout(() => hideChangedCaption(false), 3500);
}

function placeBar() {
  bar.style.top = `${document.body.dataset.phase === 'empty' ? Math.round(innerHeight * .47 - bar.offsetHeight / 2) : innerHeight - bar.offsetHeight - BAR_BOTTOM}px`;
  placeFloating();
  drawWires();
  requestAnimationFrame(drawWires);
}
function placeFloating() {
  const bottom = innerHeight - parseFloat(bar.style.top || '0') + 10;
  changed.style.bottom = `${bottom}px`;
  for (const id of ['ask', 'warn']) $(id).style.bottom = `${bottom}px`;
  $('hintline').style.top = `${parseFloat(bar.style.top || '0') + bar.offsetHeight + 16}px`;
  historyPanel.syncPosition();
}
async function moveBar() {
  if (document.body.dataset.phase !== 'empty') return;
  if (isReducedMotion()) { phase('working'); return; }
  const w = bar.offsetWidth, h = bar.offsetHeight, from = parseFloat(bar.style.top), to = innerHeight - 46 - BAR_BOTTOM;
  bar.classList.add('morphing');
  const animate = async (frames: Keyframe[], duration: number, easing: string) => { const a = bar.animate(frames, { duration, easing, fill: 'forwards' }); await a.finished; a.commitStyles(); a.cancel(); };
  try {
    await animate([{ width: `${w}px` }, { width: `${h}px` }], 300, 'cubic-bezier(.65,0,.35,1)');
    await animate([{ top: `${from}px`, transform: 'translateX(-50%) scale(1,1)' }, { top: `${from + (to - from) * .25}px`, transform: 'translateX(-50%) scale(.94,1.07)', offset: .35 }, { top: `${to}px`, transform: 'translateX(-50%) scale(1.16,.84)' }], 480, 'cubic-bezier(.5,0,.75,.25)');
    await animate([{ width: `${h}px`, transform: 'translateX(-50%) scale(1.16,.84)' }, { width: `${w * .55}px`, transform: 'translateX(-50%) scale(.98,1.02)', offset: .45 }, { width: `${w}px`, transform: 'translateX(-50%) scale(1,1)' }], 460, 'cubic-bezier(.2,.9,.2,1.08)');
  } finally { bar.style.width = ''; bar.style.transform = ''; bar.classList.remove('morphing'); phase('working'); }
}
function budget(job?: Job) {
  // the countdown traces the send button's own rounded edge (pathLength = 100), never a circle around a square
  const circle = document.querySelector<SVGRectElement>('.budget rect')!, length = 100;
  const active = !!job && !job.budget.pausedForUser && !['done', 'failed', 'cancelled'].includes(job.state);
  $('send').classList.toggle('timing', active);
  circle.style.strokeDasharray = `${length}`;
  circle.style.transition = 'none';
  circle.style.strokeDashoffset = `${job ? length * (1 - job.budget.remainingActiveMs / job.budget.activeLimitMs) : 0}`;
  if (active) requestAnimationFrame(() => { circle.style.transition = `stroke-dashoffset ${job!.budget.remainingActiveMs}ms linear`; circle.style.strokeDashoffset = `${length}`; });
}
function closeFrame() {
  const old = S.frame;
  S.frame = undefined;
  S.frameKey = undefined;
  delete document.body.dataset.ready;
  if (old) { old.iframe.remove(); old.host.kill('closed'); }
  preview.replaceChildren();
}
function themedSrc(src: string) {
  const url = new URL(src);
  if (S.theme === 'dark') url.searchParams.set('theme', 'dark');
  else url.searchParams.delete('theme');
  return url.href;
}
async function openVersion(id: string, published = false, opts?: { awaitReady?: boolean }) {
  if (!S.app || S.busy || S.arranging || S.publishing) return;
  const seq = ++S.mountSeq, appId = S.app.id;
  S.viewing = id; renderRing(); renderApp();
  const frame = await api(`/api/apps/${appId}/frames`, 'POST', { mode: published ? 'published' : 'draft', versionId: id, readOnly: !published && id !== S.app.draftVersionId });
  if (seq !== S.mountSeq) { await api(`/api/frames/${frame.frameId}`, 'DELETE'); return; }
  closeFrame(); S.frameKey = id; frame.src = themedSrc(frame.src);
  let resolveReady: (() => void) | undefined;
  const readyPromise = opts?.awaitReady
    ? new Promise<void>(resolve => {
        resolveReady = resolve;
        setTimeout(resolve, 600);
      })
    : undefined;
  S.frame = mountSealedFrame(preview, frame, {
    onReady: () => {
      document.body.dataset.ready = '1';
      resolveReady?.();
      S.frame?.host.command('theme', { theme: S.theme });
      if (S.focusPiece) { S.frame?.host.command('highlight', { id: S.focusPiece }); S.focusPiece = undefined; }
      if (S.split === 'code') S.frame?.host.command('inspect', { on: true });
    },
    onHoverPiece: pieceId => { if (S.split === 'code') highlightCodePiece(pieceId, 'app'); },
    onArranged: layout => { if (S.arranging) S.arrangement = layout as Layout; },
    onArrangeStatus: text => { if (S.arranging) { $('viewing').hidden = false; $('viewing').textContent = text; } },
    onArrangeState: state => { if (S.arranging) { S.arrangeState = state as ArrangeState; renderArrangeTools(); } },
    onArrangeError: toast,
    onError: () => { action(async () => { await api(`/api/frames/${frame.frameId}/error`, 'POST', {}); if (S.app?.id === appId) await refresh(); if (!S.app?.recovery) toast(`v${frame.versionN} hit a problem. You can restore another version or ask for a fix.`); }); },
    onDead: reason => { if (reason !== 'closed') toast(reason); },
    onOpen: url => showLink(url), onDownload: saveFile,
    onPointer: kind => { if (kind === 'down') { historyPanel.close(false); closeVersions(); } },
    onZoom: step => zoomBy(step),
  });
  S.frame.iframe.title = `App preview v${frame.versionN}`;
  applyZoom();
  $('building').hidden = true;
  if (S.split) void renderSplitContent();
  if (readyPromise) await readyPromise;
}
// Editor zoom (the user, 10 Dec): Cmd/Ctrl + = / - / 0 scale the app in the editor like browser zoom does, without
// zooming the builder around it. The frame keeps its own coordinates (it gets a viewport of container ÷ zoom and is
// scaled back to fit), so Arrange-mode dragging needs no changes. Remembered per browser.
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
let zoom = (() => { try { const z = Number(localStorage.getItem('amphionZoom')); return ZOOM_STEPS.includes(z) ? z : 1; } catch { return 1; } })();
function applyZoom() {
  const iframe = S.frame?.iframe;
  if (iframe) {
    const scaled = zoom !== 1;
    iframe.style.flex = scaled ? 'none' : '';
    iframe.style.width = scaled ? `${100 / zoom}%` : '';
    iframe.style.height = scaled ? `${100 / zoom}%` : '';
    iframe.style.transform = scaled ? `scale(${zoom})` : '';
    iframe.style.transformOrigin = scaled ? '0 0' : '';
  }
  $('preview').classList.toggle('zoomed', zoom !== 1);
  const btn = $('zoomBtn'); btn.hidden = zoom === 1; btn.textContent = `${Math.round(zoom * 100)}%`;
  btn.setAttribute('aria-label', `Zoom ${Math.round(zoom * 100)}%. Reset to 100%`);
}
function zoomBy(step: 'in' | 'out' | 'reset') {
  const i = ZOOM_STEPS.indexOf(zoom);
  zoom = step === 'reset' ? 1 : ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, i + (step === 'in' ? 1 : -1)))];
  try { localStorage.setItem('amphionZoom', String(zoom)); } catch { /* private window: zoom just isn't remembered */ }
  applyZoom();
}
$('zoomBtn').onclick = () => zoomBy('reset');
function zoomKey(e: KeyboardEvent): 'in' | 'out' | 'reset' | undefined {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  if (e.key === '=' || e.key === '+') return 'in';
  if (e.key === '-' || e.key === '_') return 'out';
  if (e.key === '0') return 'reset';
}
document.addEventListener('keydown', e => {
  const step = zoomKey(e);
  if (!step || !S.frame) return;
  e.preventDefault(); zoomBy(step);
}, true);

function showLink(url: string) {
  historyPanel.close(false); hideChangedCaption(true);
  const box = $('warn'); box.replaceChildren();
  const text = document.createElement('span'); text.textContent = `Open ${new URL(url).host} in a new tab?`;
  const go = document.createElement('button'); go.textContent = 'Open'; go.onclick = () => { window.open(url, '_blank', 'noopener,noreferrer'); box.hidden = true; fullscreenReveal.recheck('bar'); };
  const no = document.createElement('button'); no.textContent = 'Cancel'; no.onclick = () => { box.hidden = true; fullscreenReveal.recheck('bar'); };
  box.append(text, go, no); box.hidden = false; placeFloating();
}
async function refresh() {
  if (!S.app) return;
  const id = S.app.id;
  const [app, versions, messages] = await Promise.all([api<App>(`/api/apps/${id}`), api<Version[]>(`/api/apps/${id}/versions`), api<Message[]>(`/api/apps/${id}/messages`)]);
  if (S.app.id !== id) return;
  S.app = app; S.versions = versions; S.messages = messages;
  renderApp(); renderRing(); renderMessages();
}
async function openApp(id: string) {
  if (S.busy || S.arranging || S.publishing) { toast('Finish this build or arrangement before switching apps.'); return; }
  const app = await api<App>(`/api/apps/${id}`); ++S.mountSeq; S.app = app; S.publishError = undefined;
  histDismissed = false; closeVersions(); closeHistory(false, false); hideChangedCaption(true);
  history.replaceState(null, '', `/?app=${encodeURIComponent(id)}`); // first: a reload mid-open keeps your place
  S.messages = []; S.versions = []; S.viewing = app.draftVersionId ?? app.publishedVersionId!; renderRing();
  S.ready = true; phase('ready'); setStatus(''); input.value = ''; input.placeholder = 'Ask for a change';
  if (app.canEdit) await refresh(); else { renderApp(); ring.hidden = true; input.disabled = true; }
  await openVersion(S.viewing!, !app.canEdit);
  closePanel();
}
function setFullPreview(on: boolean) {
  const next = on && !!S.app && !S.arranging;
  if (next && S.panel) closePanel();
  if (next) { closeHistory(false, false); hideChangedCaption(true); }
  document.body.classList.toggle('full-preview', next);
  $('exitFull').hidden = !next;
  $('fullscreenBtn').setAttribute('aria-pressed', next ? 'true' : 'false');
  fullscreenReveal.setActive(next);
}
function renderApp() {
  const a = S.app; $('appline').hidden = !a; $('fullscreenBtn').hidden = !a;
  if (!a) { setFullPreview(false); return; }
  $('appTitle').textContent = a.title;
  const draft = S.versions.find(v => v.id === a.draftVersionId), live = S.versions.find(v => v.id === a.publishedVersionId);
  const v = S.versions.find(x => x.id === S.viewing);
  const publishedOnly = !a.canEdit || new URLSearchParams(location.search).get('mode') === 'published';
  const viewingOld = !publishedOnly && !!v && v.id !== a.draftVersionId;
  const stateText = live?.health === 'crashed'
    ? `Live v${live.n} has a problem`
    : publishedOnly
      ? (live ? `Live v${live.n}` : 'Live')
      : viewingOld
        ? `Viewing v${v.n} (read only)`
        : live && draft && draft.id === live.id
          ? `Live v${live.n}`
          : draft
            ? `Draft v${draft.n}`
            : 'Draft';
  $('appState').textContent = stateText;
  $('appState').classList.toggle('old', viewingOld);
  $('appLed').className = `led ${live?.health === 'crashed' ? 'bad' : publishedOnly || (live && draft && draft.id === live.id) ? 'live' : 'draft'}`;
  if (!S.arranging) {
    $('viewing').hidden = true;
    $('viewing').textContent = '';
    $('viewing').classList.remove('old');
  }
  $('arrangeBtn').hidden = publishedOnly || !a.canEdit || S.viewing !== a.draftVersionId || !a.layout;
  if (live?.health === 'crashed' && S.crashNotified !== `${a.id}:${live.id}`) {
    S.crashNotified = `${a.id}:${live.id}`; clearTimeout(toastTimer); const el=$('toast'); el.replaceChildren(); el.className='toast show alert';
    const text=document.createElement('span');text.className='toast-msg';text.textContent=`Version ${live.n} isn't working for people.${a.recovery ? ` Go back to version ${a.recovery.n}?` : ' Ask for a fix in your draft.'}`;el.append(text);
    if(a.recovery){const back=document.createElement('button');back.textContent='Go back';back.onclick=()=>{hideToast();action(()=>publishVersion(a.recovery!.id));};el.append(back);}
    const ask=document.createElement('button');ask.textContent='Ask about it';ask.onclick=()=>{input.value=`Why did v${live.n} crash? Fix it in my draft.`;hideToast();input.focus();};el.append(ask);
    island.showToast(); fullscreenReveal.recheck('island');
  }
  input.disabled = publishedOnly || !a.canEdit; $('send').toggleAttribute('disabled', publishedOnly || !a.canEdit || S.busy || !!S.publishing);
  $('histBtn').hidden = !a.canEdit;
}
function messageHtml(m: Message) {
  return `<div class="msg ${m.role === 'person' ? 'you' : 'ai'}">${esc(m.text)} ${m.versionN && m.role !== 'person' ? `<button type="button" class="vlink" data-v="${esc(m.version_id)}">v${m.versionN}</button>` : ''}${m.failed ? '<span class="meta bad"> Not applied</span>' : ''}</div>`;
}
function wireMessages(root: HTMLElement) { buttons(root, '[data-v]', b => { b.onclick = () => { closeHistory(false, true); versionRing.open(); versionRing.turn(b.dataset.v!); }; }); }
function renderMessages() {
  $('historyBody').innerHTML = S.messages.length ? S.messages.map(messageHtml).join('') : '<p class="hint">Nothing yet.</p>';
  wireMessages($('historyBody'));
  historyPanel.syncContent();
  placeFloating();
}
function formatShortDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.getDate();
  const mon = d.toLocaleString('en-GB', { month: 'short' });
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${mon}, ${hh}:${mm}`;
}
function setHistoryTab(tab: 'chat' | 'versions') {
  S.historyTab = tab;
  document.querySelectorAll<HTMLButtonElement>('[data-hist-tab]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.histTab === tab));
  });
  $('historyBody').hidden = tab !== 'chat';
  $('versionPane').hidden = tab !== 'versions';
  if (tab === 'versions') {
    renderVersionList(S.viewing ?? S.versions[0]?.id ?? '');
    refreshScrollFade($('versionList'));
  } else {
    refreshScrollFade($('historyBody'));
  }
  historyPanel.syncContent();
}
function renderRing() {
  ring.hidden = !S.app?.canEdit || !S.versions.length;
  versionRing.update(S.versions, S.viewing ?? '', S.busy || !!S.arranging || !!S.publishing, !!S.publishing);
  versionRing.setPinned(!!S.publishError);
  if (!ring.hidden) renderVersionCard(S.viewing ?? S.versions[0].id);
  else renderVersionList('');
}
function renderVersionList(selectedId: string) {
  const blocked = S.busy || !!S.arranging || !!S.publishing;
  const tabCount = $('versionTabCount');
  if (tabCount) tabCount.textContent = S.versions.length ? String(S.versions.length) : '';
  const searchEl = $<HTMLInputElement>('versionSearch');
  if (searchEl) searchEl.hidden = S.versions.length <= 5;
  const q = (searchEl?.value ?? '').trim().toLowerCase();
  const shown = q
    ? S.versions.filter(x => `v${x.n} ${x.summary} ${x.prompt} ${x.who} ${x.kind} ${x.tags.join(' ')} ${x.health}`.toLowerCase().includes(q))
    : S.versions;
  $('versionList').innerHTML = shown.map(x => {
    const isLive = x.tags.includes('Live');
    const isDraft = x.tags.includes('Draft');
    const dot = x.health === 'crashed' ? 'bad' : isLive ? 'live' : isDraft ? 'draft' : '';
    const statusLabel = x.health === 'crashed' ? 'Crashed' : isLive && isDraft ? 'Live' : isLive ? 'Live' : isDraft ? 'Draft' : '';
    const meta = [x.who, formatShortDate(x.when), x.based_on ? `from v${x.based_on}` : ''].filter(Boolean).join(' · ');
    return `<button type="button" class="version-row ${x.id === selectedId ? 'on' : ''}" data-v="${x.id}" aria-pressed="${x.id === selectedId}"><span class="vr-n"><i class="vr-dot ${dot}"></i>v${x.n}</span><span class="vr-main"><span class="vr-sum">${esc(x.summary)}</span><small class="vr-meta">${esc(meta)}</small></span>${statusLabel ? `<span class="vr-tag ${dot}">${statusLabel}</span>` : ''}</button>`;
  }).join('') || '<p class="hint" style="margin:8px 4px">No matching versions.</p>';
  buttons($('versionList'), '[data-v]', b => {
    b.disabled = blocked;
    b.onclick = () => { closeHistory(false, true); versionRing.open(); versionRing.turn(b.dataset.v!); };
  });
  refreshScrollFade($('versionList'));
}
function renderVersionCard(id: string) {
  const v = S.versions.find(x => x.id === id); if (!v) return;
  const numText = `v${v.n}`;
  const ctrText = `${String(v.n).padStart(2, '0')} / ${String(S.versions.length).padStart(2, '0')}`;
  $('knobNum').textContent = numText;
  $('ringCounter').textContent = ctrText;
  $('knobNumInv').textContent = numText;
  $('ringCounterInv').textContent = ctrText;
  const isDraft = v.id === S.app?.draftVersionId;
  const isLive = v.tags.includes('Live');
  const isCrashed = v.health === 'crashed';
  $('knob').setAttribute('aria-label', isLive
    ? `Version ${v.n}, live. Scroll or arrow keys to switch.`
    : `Version ${v.n}${isDraft ? ', draft' : ''}. Scroll or arrow keys to switch. Hold center to publish.`);
  const blocked = S.busy || !!S.arranging || !!S.publishing;
  const dot = isCrashed ? 'bad' : isLive ? 'live' : '';
  const tagText = isCrashed ? 'Crashed' : isLive ? 'Live' : isDraft ? 'Draft' : formatShortDate(v.when);
  const foot = S.publishing
    ? '<span class="publish-state" role="status">Publishing…</span>'
    : S.publishError
      ? `<span id="publishError" class="publish-error" role="alert">${esc(S.publishError)}</span>`
      : S.holdingPublish
        ? '<span class="rp-hint holding">Keep holding…</span>'
        : isLive
          ? '<span class="rp-ok">Live for your team</span>'
          : isDraft
            ? '<span class="rp-hint">Hold center to publish</span>'
            : '<button type="button" class="rp-btn" data-restore>Restore</button><span class="rp-hint">Hold center to publish</span>';
  $('disc').innerHTML = `<div class="rp-top"><span class="rp-ver">${dot ? `<i class="vr-dot ${dot}"></i>` : ''}v${v.n}</span><span class="rp-tag ${dot}">${esc(tagText)}</span><span class="rp-sum" title="${esc(v.summary)}">${esc(v.summary)}</span></div><div class="rp-foot">${foot}</div>`;
  buttons($('disc'), '[data-restore]', b => { b.disabled = blocked || id !== S.viewing; b.onclick = () => action(restore); });
  // Crowded ring (L12915): if the Live version is outside the 12 visible slices, show a one-click "Live vN" jump mark on the hub's edge.
  const live = S.versions.find(x => x.id === S.app?.publishedVersionId);
  const liveJump = $<HTMLButtonElement>('ringLiveJump');
  if (live && !versionRing.visibleIds.has(live.id)) {
    liveJump.hidden = false;
    liveJump.innerHTML = `<i></i>Live v${live.n}`;
    liveJump.disabled = blocked;
    liveJump.onclick = () => versionRing.turn(live.id);
  } else {
    liveJump.hidden = true;
  }
  renderVersionList(id);
}
async function restore() {
  if (!S.app || S.busy || S.arranging || S.publishing) return;
  const reply = await api(`/api/apps/${S.app.id}/restore`, 'POST', { versionId: S.viewing });
  await refresh(); await openVersion(reply.draftVersionId); toast(reply.line);
}
async function publishVersion(id: string, force = false) {
  if (!S.app || S.busy || S.arranging || S.publishing) return;
  S.publishing = id; S.publishError = undefined; versionRing.open(); renderRing(); renderApp();
  try {
    const reply = await api(`/api/apps/${S.app.id}/publish`, 'POST', { versionId: id, force });
    void updateConnectionsBadge().catch(() => {});
    $('forcePublish').hidden = true; await refresh();
    toast(reply.requestedSites?.length ? `${reply.line} Site approval requested: ${reply.requestedSites.join(', ')}. Open Connections.` : reply.line);
  } catch (e) {
    S.publishError = (e as Error).message;
    if (e instanceof ApiError && e.reply.canForce) {
      $('forcePublish').hidden = false; $('forceText').textContent = e.message;
      $('forceYes').onclick = () => action(() => publishVersion(id, true)); $('forceNo').onclick = () => { $('forcePublish').hidden = true; }; $('forceNo').focus();
    }
  } finally {
    S.publishing = undefined; renderRing(); renderApp(); fullscreenReveal.recheck('ring');
  }
}
async function submit(text: string) {
  if (S.busy || S.publishing || !text.trim()) return;
  if (S.arranging) { toast('Finish arranging your draft first.'); return; }
  closeVersions(); closeHistory(false, true); hideChangedCaption(true);
  S.request = text.trim(); S.busy = true; renderRing(); bar.classList.remove('failed'); setStatus('Reading your request…');
  try {
    const reply = await api(S.app ? `/api/apps/${S.app.id}/change` : '/api/build', 'POST', S.app ? { message: S.request } : { request: S.request });
    await followJob(reply.jobId);
  } catch (e) { S.busy = false; renderRing(); setStatus(''); toast((e as Error).message); fullscreenReveal.recheck('bar'); }
}
async function followJob(id: string) {
  S.busy = true; S.job = id; S.jobState = undefined; S.awaiting = false; sessionStorage.setItem('builderJob', id);
  input.value = ''; $('send').setAttribute('disabled', '');
  while (S.job === id) {
    let job: Job;
    try { job = await api<Job>(`/api/jobs/${id}`); }
    catch (e) { S.busy = false; renderRing(); toast((e as Error).message); setStatus('Connection interrupted. Your request is kept.'); fullscreenReveal.recheck('bar'); return; }
    if (S.job !== id) return;
    budget(job);
    setStatus(job.events.at(-1)?.text ?? 'Reading your request…');
    if (job.state === 'needs_confirmation') {
      if (S.jobState !== job.state) showWarning(job);
    } else if (job.state === 'waiting_for_answers') {
      if (S.jobState !== job.state) showQuestions(job);
    } else if (!['done', 'failed', 'cancelled'].includes(job.state)) {
      $('ask').hidden = true; $('warn').hidden = true;
      if (document.body.dataset.phase === 'empty') await moveBar();
      phase('working');
      if (job.preview && S.frameKey !== job.preview.revisionId) {
        ++S.mountSeq; closeFrame(); S.frameKey = job.preview.revisionId;
        S.frame = mountPendingPreview(preview, id, { ...job.preview, src: themedSrc(job.preview.src) }, async body => { await api(`/api/jobs/${id}/preview`, 'POST', body); }, error => toast(String(error)));
        $('building').hidden = true;
      }
    }
    S.jobState = job.state;
    if (['done', 'failed', 'cancelled'].includes(job.state)) { await finishJob(job); return; }
    await new Promise(resolve => setTimeout(resolve, 220));
  }
}
async function finishJob(job: Job) {
  S.busy = false; S.job = undefined; S.jobState = undefined; sessionStorage.removeItem('builderJob'); budget();
  $('send').removeAttribute('disabled'); $('ask').hidden = true; $('warn').hidden = true;
  if (job.state === 'done') {
    histDismissed = false;
    setStatus('');
    if (job.result?.appId) {
      S.focusPiece = job.result.pieceIds?.[0]; await openApp(job.result.appId);
      const v = S.versions.find(x => x.id === job.result?.versionId) ?? S.versions[0];
      if (job.result.answer) { setHistoryTab('chat'); openHistory(true); }
      else if (v) showChangedCaption(`v${v.n} · ${v.summary}`);
    } else {
      if (S.app) { await refresh(); if (S.app.draftVersionId) await openVersion(S.app.draftVersionId); }
      const line = job.result?.answer ?? job.result?.decline?.reason ?? (job.result?.dismissed ? 'Question dismissed. Tell me what to change next.' : 'Tell me what to change next.');
      if (!job.result?.answer || !S.app) S.messages.push({ role: 'person', text: job.request }, { role: 'amphion', text: line });
      renderMessages();
      if (job.result?.answer || job.result?.decline?.reason) { setHistoryTab('chat'); openHistory(true); }
      phase(S.app ? 'ready' : 'empty');
    }
  } else {
    phase(S.app ? 'ready' : 'empty');
    if (S.app) { await refresh(); await openVersion(S.app.draftVersionId); } else closeFrame();
    const line = job.error?.replace(/\s*\[.*$/s, '') ?? 'The build was cancelled. Your request is kept.';
    if (!S.messages.some(m => m.role === 'person' && m.job_id === job.jobId)) S.messages.push({ role: 'person', text: job.request, job_id: job.jobId });
    S.messages.push({ role: 'amphion', text: line }); renderMessages(); setHistoryTab('chat'); openHistory(true);
    bar.classList.add('failed', 'has-status');
    status.innerHTML = `<span class="failure-text" title="${esc(line)}">${esc(line)}</span><button type="button" data-retry>Try again</button><button type="button" data-adjust>Adjust</button>`;
    buttons(status, '[data-retry]', b => { b.onclick = () => action(async () => { bar.classList.remove('failed'); closeHistory(false, true); S.busy = true; const reply = await api(`/api/jobs/${job.jobId}/retry`, 'POST', {}); await followJob(reply.jobId); }); });
    buttons(status, '[data-adjust]', b => { b.onclick = () => { bar.classList.remove('failed'); closeHistory(false, true); setStatus(''); input.value = job.request; input.focus(); }; });
  }
  fullscreenReveal.recheck('bar');
}
function showWarning(job: Job) {
  closeHistory(false, true); hideChangedCaption(true);
  setStatus(''); $('warn').innerHTML = `<span>${esc(job.warning)}</span><button type="button" data-edit>Edit</button><button type="button" data-anyway>Send anyway</button>`; $('warn').hidden = false; placeFloating();
  buttons($('warn'), '[data-edit]', b => { b.onclick = () => action(async () => { S.job = undefined; await api(`/api/jobs/${job.jobId}/cancel`, 'POST', {}); sessionStorage.removeItem('builderJob'); S.busy = false; budget(); $('warn').hidden = true; setStatus(''); input.value = job.request; input.focus(); $('send').removeAttribute('disabled'); fullscreenReveal.recheck('bar'); }); });
  buttons($('warn'), '[data-anyway]', b => { b.onclick = () => action(async () => { b.disabled = true; await api(`/api/jobs/${job.jobId}/answers`, 'POST', { confirmPatientDetails: true }); $('warn').hidden = true; fullscreenReveal.recheck('bar'); }); });
}
function showQuestions(job: Job) {
  closeHistory(false, true); hideChangedCaption(true);
  setStatus(''); const box = $('ask'); box.hidden = false;
  if (typeof job.questions === 'string') {
    box.innerHTML = `<p>${esc(job.questions)}</p><form id="clarification"><input aria-label="Your answer" required maxlength="12000"><button class="primary">Answer</button><button class="ghost" type="button" data-dismiss>Dismiss</button></form>`;
    $<HTMLFormElement>('clarification').onsubmit = e => { e.preventDefault(); action(async () => { const reply = await api(`/api/jobs/${job.jobId}/answers`, 'POST', { answers: { message: box.querySelector('input')!.value } }); box.hidden = true; fullscreenReveal.recheck('bar'); if (reply.jobId !== job.jobId) await followJob(reply.jobId); }); };
    buttons(box, '[data-dismiss]', b => { b.onclick = () => action(async () => { await api(`/api/jobs/${job.jobId}/answers`, 'POST', { dismiss: true }); box.hidden = true; fullscreenReveal.recheck('bar'); }); });
  } else {
    showChoices(job, box);
  }
  placeFloating();
  refreshScrollFade(box);
}

/** Start questions, asked the way Claude Code asks (the user, 10 Dec): one question at a time under topic tabs,
 *  numbered answers with a one-line meaning, "Something else" to type your own, the assumptions it will make
 *  (each editable), then Change request or Build. Keys: 1–n pick, ←/→ switch question, Enter builds. */
function showChoices(job: Job, box: HTMLElement) {
  const qs = job.questions as Extract<Job['questions'], unknown[]> ?? [];
  const guesses = job.result?.guesses ?? [];
  const answers: Record<string, number | string> = Object.fromEntries(qs.map(q => [q.id, q.guess]));
  const touched = new Set<string>(), typing = new Set<string>(), fixes: Record<string, string> = {};
  let at = 0, editing = -1, sending = false;
  const lead = qs.length === 1 ? 'One thing before I build this.' : 'A few things before I build this.';
  const optionRows = (q: typeof qs[number]) => {
    const own = typeof answers[q.id] === 'string';
    const rows = q.options.map((label, i) => {
      const on = answers[q.id] === i;
      return `<li><button type="button" role="radio" class="ask-opt${on ? ' on' : ''}" aria-checked="${on}" data-pick="${i}"><kbd>${i + 1}</kbd><span class="l">${esc(label)}</span>${q.descriptions?.[i] ? `<span class="d">${esc(q.descriptions[i])}</span>` : ''}</button></li>`;
    });
    const n = q.options.length + 1;
    rows.push(typing.has(q.id) || own
      ? `<li><label class="ask-opt own on"><kbd>${n}</kbd><input data-own maxlength="300" placeholder="Type your answer" aria-label="Your own answer" value="${own ? esc(answers[q.id]) : ''}"></label></li>`
      : `<li><button type="button" role="radio" class="ask-opt other" aria-checked="false" data-own-open><kbd>${n}</kbd><span class="l">Something else…</span></button></li>`);
    return rows.join('');
  };
  const render = () => {
    const q = qs[at];
    box.innerHTML = `<button class="x" data-cancel aria-label="Cancel build">×</button>
      <p class="ask-lead">${lead}</p>
      ${qs.length > 1 ? `<div class="ask-tabs" role="tablist">${qs.map((x, i) => `<button type="button" role="tab" class="ask-tab${i === at ? ' on' : ''}${touched.has(x.id) ? ' done' : ''}" aria-selected="${i === at}" data-tab="${i}"><i aria-hidden="true"></i>${esc(x.header ?? `Question ${i + 1}`)}</button>`).join('')}</div>` : ''}
      <section class="ask-q" role="tabpanel"><p class="ask-question" id="askQ">${esc(q.question)}</p>
        <ol class="ask-opts" role="radiogroup" aria-labelledby="askQ">${optionRows(q)}</ol></section>
      ${guesses.length ? `<div class="ask-assume"><p>I'll also assume</p><ul>${guesses.map((g, i) => editing === i
        ? `<li class="editing"><input data-fix="${i}" maxlength="300" aria-label="Correct this assumption" value="${esc(fixes[i] ?? g)}"><button type="button" class="link" data-fix-done>Done</button></li>`
        : `<li><span${fixes[i] !== undefined && fixes[i] !== g ? ' class="changed"' : ''}>${esc(fixes[i] ?? g)}</span><button type="button" class="link" data-fix-open="${i}">Edit</button></li>`).join('')}</ul></div>` : ''}
      <div class="ask-actions"><button type="button" class="ghost" data-change>Change request</button><button type="button" class="primary" data-build>Build</button></div>`;
    wire();
    placeFloating(); refreshScrollFade(box);
  };
  const pick = (value: number | string) => {
    const q = qs[at]; answers[q.id] = value; touched.add(q.id); typing.delete(q.id);
    const next = qs.findIndex((x, i) => i > at && !touched.has(x.id));
    render();
    if (typeof value === 'number' && next >= 0) setTimeout(() => { if (!sending) { at = next; render(); } }, 160); // move on, like the terminal
  };
  const openOwn = () => {
    const q = qs[at]; typing.add(q.id); if (typeof answers[q.id] !== 'string') answers[q.id] = '';
    render(); box.querySelector<HTMLInputElement>('[data-own]')?.focus();
  };
  const send = () => action(async () => {
    if (sending) return; sending = true;
    for (const q of qs) if (typeof answers[q.id] === 'string' && !String(answers[q.id]).trim()) answers[q.id] = q.guess;
    buttons(box, 'button', b => b.disabled = true);
    const assumptions = Object.fromEntries(Object.entries(fixes).filter(([i, t]) => t.trim() && t !== guesses[Number(i)]));
    await api(`/api/jobs/${job.jobId}/answers`, 'POST', { answers, ...(Object.keys(assumptions).length ? { assumptions } : {}) });
    document.removeEventListener('keydown', keys); box.hidden = true; fullscreenReveal.recheck('bar');
  });
  const keys = (e: KeyboardEvent) => {
    if (box.hidden || sending) { document.removeEventListener('keydown', keys); return; }
    const inField = (e.target as HTMLElement)?.tagName === 'INPUT';
    if (e.key === 'Enter' && !e.shiftKey) { if (inField && (e.target as HTMLInputElement).dataset.fix !== undefined) { editing = -1; render(); } else send(); e.preventDefault(); return; }
    if (inField) return;
    const n = Number(e.key);
    if (n >= 1 && n <= qs[at].options.length) { pick(n - 1); e.preventDefault(); }
    else if (n === qs[at].options.length + 1) { openOwn(); e.preventDefault(); }
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && qs.length > 1) { at = (at + (e.key === 'ArrowRight' ? 1 : qs.length - 1)) % qs.length; render(); e.preventDefault(); }
  };
  const wire = () => {
    buttons(box, '[data-pick]', b => { b.onclick = () => pick(Number(b.dataset.pick)); });
    buttons(box, '[data-tab]', b => { b.onclick = () => { at = Number(b.dataset.tab); render(); }; });
    buttons(box, '[data-own-open]', b => { b.onclick = () => openOwn(); });
    const own = box.querySelector<HTMLInputElement>('[data-own]');
    if (own) own.oninput = () => { answers[qs[at].id] = own.value; touched.add(qs[at].id); box.querySelector(`[data-tab="${at}"]`)?.classList.toggle('done', !!own.value.trim()); };
    buttons(box, '[data-fix-open]', b => { b.onclick = () => { editing = Number(b.dataset.fixOpen); render(); box.querySelector<HTMLInputElement>('[data-fix]')?.focus(); }; });
    const fix = box.querySelector<HTMLInputElement>('[data-fix]');
    if (fix) fix.oninput = () => { fixes[fix.dataset.fix!] = fix.value; };
    buttons(box, '[data-fix-done]', b => { b.onclick = () => { editing = -1; render(); }; });
    buttons(box, '[data-build]', b => { b.onclick = send; });
    buttons(box, '[data-change]', b => { b.onclick = () => action(async () => {
      document.removeEventListener('keydown', keys); S.job = undefined; await api(`/api/jobs/${job.jobId}/cancel`, 'POST', {});
      sessionStorage.removeItem('builderJob'); S.busy = false; budget(); box.hidden = true; setStatus('');
      input.value = job.request; input.focus(); $('send').removeAttribute('disabled'); fullscreenReveal.recheck('bar');
    }); });
    buttons(box, '[data-cancel]', b => { b.onclick = () => action(async () => { document.removeEventListener('keydown', keys); await api(`/api/jobs/${job.jobId}/cancel`, 'POST', {}); }); });
  };
  document.addEventListener('keydown', keys);
  render();
}

const titles: Record<string,string> = { apps: 'My apps', about: 'About this app', data: 'Data', code: 'Code', share: 'Share', connect: 'Connections', settings: 'Settings' };
const dock = $('dock');
const island = new IslandDock({
  island: $('island'),
  shape: $('islandShape'),
  ring: $('islandRing'),
  dim: $('islandDim'),
  dock,
  sheet: $('sheet'),
  body: $('sheetBody'),
  toast: $('toast'),
  onRequestClose: () => closePanel(),
});
let disposeSharing: (() => void) | undefined;
let panelSeq = 0;
function syncDockActive() {
  island.syncActive(S.panel ?? S.split ?? null);
}
function closePanel(keepHighlight = false) {
  ++panelSeq;
  disposeSharing?.(); disposeSharing = undefined;
  const wasOpen = !!S.panel;
  S.panel = undefined;
  document.body.classList.remove('dock-open', 'island-open');
  $('sheet').classList.remove('open');
  $('sheet').inert = true;
  if (wasOpen) island.close();
  if (!keepHighlight) syncDockActive();
  fullscreenReveal.recheck('island');
  setTimeout(drawWires, 300);
}

// Fluid, interruptible Code / Data split motion driven by a live rAF critically damped spring.
let splitAnims: Animation[] = [];
let splitClosing = false;
let splitSeq = 0;
let splitRaf = 0;
let splitPos = 0;      // 0 = closed, 1 = open
let splitVel = 0;      // units/sec
let splitTarget = 0;   // 0 or 1
let splitLastTime = 0;
let splitLastW = 0;
function stopSplitSpring() {
  if (splitRaf) { cancelAnimationFrame(splitRaf); splitRaf = 0; }
}
function cancelSplitAnims() {
  stopSplitSpring();
  splitAnims.forEach(a => a.cancel());
  splitAnims = [];
}

function setSplitInnerWidth(paneEl: HTMLElement, px: number | null) {
  // Subtract the 2px horizontal border of .split-pane so inner content width matches
  // the resting layout box to the exact pixel (zero jump when unlocking on settle).
  const val = px === null ? '' : `${Math.max(0, px - 2).toFixed(2)}px`;
  paneEl.querySelectorAll<HTMLElement>('.split-head, .split-pieces, .split-body').forEach(el => {
    el.style.minWidth = val;
  });
}
function targetSplitWidth(paneEl: HTMLElement): number {
  // Use clientWidth (layout width, unaffected by .canvas transform: scale(0.985) when closing the Island)
  // and exact floating-point 46% so animated flexBasis matches CSS var(--split-w, 46%) to 0.00px.
  const total = $('canvasSplit').clientWidth;
  const raw = paneEl.style.getPropertyValue('--split-w').trim();
  let desired = total * 0.46;
  if (raw.endsWith('px')) desired = parseFloat(raw) || desired;
  else if (raw.endsWith('%')) desired = total * (parseFloat(raw) || 46) / 100;
  return Math.max(300, Math.min(total - 312, desired));
}
// Critically damped springs (zeta ≈ 1.0): smooth organic launch off zero, silky mid-glide,
// zero overshoot, velocity-preserving when reversed mid-flight.
const SPLIT_OPEN_SPRING = { stiffness: 155, damping: 25 };
const SPLIT_CLOSE_SPRING = { stiffness: 215, damping: 29.5 };
function clearSplitInnerAnims(paneEl: HTMLElement) {
  paneEl.querySelectorAll<HTMLElement>('.split-head, .split-pieces, .split-body, .piece-pill').forEach(el => {
    el.style.opacity = '';
    el.style.transform = '';
    el.style.filter = '';
  });
}
function applySplitProgress(paneEl: HTMLElement, handleEl: HTMLElement, progress: number) {
  const e = Math.max(0, Math.min(1, progress));
  const targetW = targetSplitWidth(paneEl);
  if (Math.abs(targetW - splitLastW) > 0.5) {
    splitLastW = targetW;
    setSplitInnerWidth(paneEl, targetW);
  }
  const w = targetW * e;
  const hw = 12 * e;
  const op = splitTarget === 1 ? Math.min(1, e * 1.65) : Math.max(0, Math.pow(e, 0.85));
  paneEl.style.flexBasis = `${w.toFixed(2)}px`;
  paneEl.style.opacity = `${op.toFixed(3)}`;
  handleEl.style.width = `${hw.toFixed(2)}px`;
  handleEl.style.opacity = `${op.toFixed(3)}`;
}
function runSplitSpring(seq: number, paneEl: HTMLElement, handleEl: HTMLElement, onSettled: () => void) {
  stopSplitSpring();
  splitLastTime = performance.now();
  const cfg = splitTarget === 1 ? SPLIT_OPEN_SPRING : SPLIT_CLOSE_SPRING;
  const tick = (now: number) => {
    if (splitSeq !== seq) { splitRaf = 0; return; }
    // Clamp dt so a heavy first frame never teleports the pane across the screen.
    const dt = Math.min(0.024, Math.max(0.001, (now - splitLastTime) / 1000));
    splitLastTime = now;
    const h = dt * 0.5;
    for (let k = 0; k < 2; k++) {
      splitVel += (cfg.stiffness * (splitTarget - splitPos) - cfg.damping * splitVel) * h;
      splitPos += splitVel * h;
    }
    if (Math.abs(splitTarget - splitPos) < 0.0005 && Math.abs(splitVel) < 0.0025) {
      splitPos = splitTarget;
      splitVel = 0;
      splitRaf = 0;
      applySplitProgress(paneEl, handleEl, splitPos);
      onSettled();
      return;
    }
    applySplitProgress(paneEl, handleEl, splitPos);
    splitRaf = requestAnimationFrame(tick);
  };
  splitRaf = requestAnimationFrame(tick);
}
function closeSplit(keepHighlight = false) {
  if (!S.split && !splitClosing) return;
  const seq = ++splitSeq;
  const paneEl = $('splitPane'), handleEl = $('splitHandle'), bodyEl = $('splitBody');
  const headEl = paneEl.querySelector<HTMLElement>('.split-head')!;
  const piecesEl = $('splitPieces');
  const handleBar = handleEl.querySelector<HTMLElement>('i');
  const targetW = targetSplitWidth(paneEl);
  const liveW = paneEl.hidden ? 0 : (splitRaf ? targetW * splitPos : paneEl.clientWidth + 2);
  if (!splitRaf) {
    splitPos = targetW > 0 ? Math.max(0, Math.min(1, liveW / targetW)) : 0;
    splitVel = 0;
  }

  clearTimeout(codeScrollTimer);
  clearTimeout(codeClearTimer);
  stopCodeScroll();
  $('splitBody').classList.remove('has-hot');
  S.split = undefined;
  S.splitSource = undefined;
  S.splitMap = undefined;
  S.hotPiece = null;
  splitEditing = false;
  document.body.classList.remove('resizing-split');
  document.body.classList.remove('split-open');
  S.frame?.host.command('inspect', { on: false });
  S.frame?.host.command('hover_piece', {});
  if (!keepHighlight) syncDockActive();

  cancelSplitAnims();

  const finishClose = () => {
    if (splitSeq !== seq) return;
    cancelSplitAnims();
    splitClosing = false;
    splitPos = 0;
    splitVel = 0;
    splitTarget = 0;
    splitLastW = 0;
    paneEl.classList.remove('closing', 'split-animating', 'split-sheen');
    paneEl.style.flexBasis = '';
    paneEl.style.opacity = '';
    handleEl.style.width = '';
    handleEl.style.opacity = '';
    clearSplitInnerAnims(paneEl);
    setSplitInnerWidth(paneEl, null);
    paneEl.hidden = true;
    handleEl.hidden = true;
    piecesEl.hidden = true;
    $('splitCopy').hidden = true;
    $('splitEdit').hidden = true;
    drawWires();
  };

  if (isReducedMotion() || splitPos < 0.005) {
    finishClose();
    return;
  }

  splitClosing = true;
  splitTarget = 0;
  splitLastW = targetW;
  paneEl.classList.add('split-animating');
  setSplitInnerWidth(paneEl, targetW);
  applySplitProgress(paneEl, handleEl, splitPos);

  const exhale = [
    { opacity: 1, transform: 'translate3d(0, 0, 0)' },
    { opacity: 0, transform: 'translate3d(14px, 0, 0)' },
  ];
  const exhaleOpts: KeyframeAnimationOptions = { duration: 200, easing: 'cubic-bezier(0.32, 0, 0.67, 0)', fill: 'forwards' };
  splitAnims.push(bodyEl.animate(exhale, exhaleOpts), headEl.animate(exhale, exhaleOpts));
  if (!piecesEl.hidden) splitAnims.push(piecesEl.animate(exhale, exhaleOpts));
  if (handleBar) {
    splitAnims.push(handleBar.animate(
      [{ transform: 'scaleY(1)', opacity: 1 }, { transform: 'scaleY(0.35)', opacity: 0 }],
      { duration: 240, easing: 'ease-out', fill: 'forwards' },
    ));
  }
  runSplitSpring(seq, paneEl, handleEl, finishClose);
}

function setSplitMeta(text: string, hot = false) {
  const el = $('splitMeta');
  el.textContent = text;
  el.classList.toggle('hot', hot);
}
let codeScrollRaf = 0;
let codeScrollPos = 0;
let codeScrollVel = 0;
let codeScrollTarget = 0;
let codeScrollLast = 0;
let codeScrollTimer: ReturnType<typeof setTimeout> | undefined;
let codeClearTimer: ReturnType<typeof setTimeout> | undefined;
function stopCodeScroll() {
  if (codeScrollRaf) { cancelAnimationFrame(codeScrollRaf); codeScrollRaf = 0; }
  codeScrollVel = 0;
}
/** Velocity-preserving critically-damped spring scroller for #splitBody: re-targeting mid-glide keeps momentum smooth. */
function smoothScrollCodeTo(body: HTMLElement, target: number) {
  const maxTop = Math.max(0, body.scrollHeight - body.clientHeight);
  const to = Math.max(0, Math.min(maxTop, target));
  if (isReducedMotion()) { stopCodeScroll(); body.scrollTop = Math.round(to); return; }
  codeScrollTarget = to;
  if (!codeScrollRaf) {
    codeScrollPos = body.scrollTop;
    codeScrollVel = 0;
    if (Math.abs(codeScrollTarget - codeScrollPos) < 1.5) return;
    codeScrollLast = performance.now();
    const stiffness = 115;
    const damping = 21.5; // critically damped (~1.00) — silky glide, zero overshoot
    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - codeScrollLast) / 1000));
      codeScrollLast = now;
      const h = dt * 0.5;
      for (let k = 0; k < 2; k++) {
        codeScrollVel += (stiffness * (codeScrollTarget - codeScrollPos) - damping * codeScrollVel) * h;
        codeScrollPos += codeScrollVel * h;
      }
      body.scrollTop = codeScrollPos;
      if (Math.abs(codeScrollTarget - codeScrollPos) < 0.6 && Math.abs(codeScrollVel) < 4) {
        body.scrollTop = Math.round(codeScrollTarget);
        codeScrollRaf = 0;
        codeScrollVel = 0;
      } else {
        codeScrollRaf = requestAnimationFrame(step);
      }
    };
    codeScrollRaf = requestAnimationFrame(step);
  }
}
function scrollCodePieceIntoView(body: HTMLElement, first: HTMLElement, immediate = false) {
  clearTimeout(codeScrollTimer);
  const run = () => {
    if (S.split !== 'code' || !first.isConnected) return;
    const br = body.getBoundingClientRect();
    const lr = first.getBoundingClientRect();
    // Only glide if the piece's opening line sits outside the comfortable reading zone (12%..74% of pane height).
    const relTop = lr.top - br.top;
    if (!immediate && relTop >= br.height * 0.12 && relTop <= br.height * 0.74) return;
    const targetTop = body.scrollTop + relTop - Math.round(br.height * 0.24);
    smoothScrollCodeTo(body, targetTop);
  };
  if (immediate || isReducedMotion()) run();
  else codeScrollTimer = setTimeout(run, 75);
}
function applyCodeHighlight(pieceId: string | null, from: 'app' | 'code') {
  if (S.split !== 'code') return;
  if (S.hotPiece === pieceId && from === 'app') return;
  S.hotPiece = pieceId;
  const body = $('splitBody');
  body.querySelectorAll<HTMLElement>('.code-line.hot').forEach(el => el.classList.remove('hot'));
  $('splitPieces').querySelectorAll<HTMLElement>('.piece-pill.hot').forEach(el => el.classList.remove('hot'));
  body.classList.toggle('has-hot', !!pieceId);
  const v = S.versions.find(x => x.id === S.viewing);
  const baseMeta = v ? `v${v.n} · read-only` : 'read-only';
  if (pieceId) {
    const matched = body.querySelectorAll<HTMLElement>(`.code-line[data-piece="${pieceId}"]`);
    matched.forEach(el => el.classList.add('hot'));
    const pill = $('splitPieces').querySelector<HTMLElement>(`.piece-pill[data-piece="${pieceId}"]`);
    pill?.classList.add('hot');
    const info = S.splitMap?.pieces.find(p => p.id === pieceId);
    setSplitMeta(info ? `${info.label} · L${info.startLine}–${info.endLine}` : pieceId, true);
    if (from === 'app') {
      const first = body.querySelector<HTMLElement>(`.code-line[data-piece="${pieceId}"][data-section="piece"]`) ?? matched[0];
      if (first) scrollCodePieceIntoView(body, first, false);
    }
  } else {
    clearTimeout(codeScrollTimer);
    setSplitMeta(baseMeta, false);
  }
  if (from === 'code') S.frame?.host.command('hover_piece', pieceId ? { id: pieceId } : {});
}
function highlightCodePiece(pieceId: string | null, from: 'app' | 'code') {
  if (S.split !== 'code') return;
  clearTimeout(codeClearTimer);
  if (from === 'app' && pieceId === null && S.hotPiece) {
    // Brief grace hold across 12px gutters between app pieces so the spotlight never flickers off and back on.
    codeClearTimer = setTimeout(() => applyCodeHighlight(null, 'app'), 95);
    return;
  }
  applyCodeHighlight(pieceId, from);
}
let splitEditing = false;
async function renderSplitContent() {
  const mode = S.split, a = S.app;
  if (!mode) return;
  const body = $('splitBody'), piecesBar = $('splitPieces'), copyBtn = $('splitCopy'), editBtn = $('splitEdit');
  buttons($('splitPane'), '.split-tabs button', b => b.setAttribute('aria-selected', b.dataset.split === mode ? 'true' : 'false'));
  S.frame?.host.command('inspect', { on: mode === 'code' && !splitEditing });
  if (mode !== 'code' || splitEditing) S.frame?.host.command('hover_piece', {});
  if (!a) { piecesBar.hidden = true; copyBtn.hidden = true; editBtn.hidden = true; splitEditing = false; setSplitMeta(''); body.innerHTML = '<div class="data-view"><p class="data-note">Build an app first.</p></div>'; refreshScrollFade(body); return; }
  if (!a.canEdit) { piecesBar.hidden = true; copyBtn.hidden = true; editBtn.hidden = true; splitEditing = false; setSplitMeta(''); body.innerHTML = '<div class="data-view"><p class="data-note">Only editors can inspect this app.</p></div>'; refreshScrollFade(body); return; }
  body.innerHTML = '<div class="data-view"><p class="data-note">Loading…</p></div>';
  const vid = S.viewing ?? a.draftVersionId;
  if (mode === 'code') {
    if (splitEditing) {
      const srcData = await api<{
        versionId: string; versionN: number; isDraft: boolean; revision: number;
        logic: { id: string; returns: string; body: string }[];
        custom: { id: string; code: string }[];
      }>(`/api/apps/${a.id}/sources?version=${encodeURIComponent(vid)}`);
      if (S.split !== 'code' || S.app?.id !== a.id || !splitEditing) return;
      piecesBar.hidden = true;
      copyBtn.hidden = true;
      editBtn.hidden = false;
      editBtn.textContent = 'View source';
      setSplitMeta(`v${srcData.versionN} · editing sources`);
      const hasAny = srcData.logic.length > 0 || srcData.custom.length > 0;
      if (!hasAny || !srcData.isDraft) {
        body.innerHTML = `<div class="src-editor"><p class="data-note">${!srcData.isDraft ? 'Switch to the current draft to edit logic or custom pieces.' : 'This app has no logic functions or custom pieces to edit.'}</p></div>`;
        refreshScrollFade(body);
        return;
      }
      const logicCards = srcData.logic.map(l => `<div class="src-card"><div class="src-card-head"><span>${esc(l.id)}(ctx)</span><small>returns ${esc(l.returns)}</small></div><textarea class="src-area" data-logic="${esc(l.id)}" spellcheck="false">${esc(l.body)}</textarea></div>`).join('');
      const customCards = srcData.custom.map(c => `<div class="src-card"><div class="src-card-head"><span>custom · ${esc(c.id)}</span><small>TSX component</small></div><textarea class="src-area" data-custom="${esc(c.id)}" spellcheck="false" style="min-height:160px">${esc(c.code)}</textarea></div>`).join('');
      body.innerHTML = `<form class="src-editor" id="srcEditForm"><p class="data-note">Edit logic functions or custom pieces directly. Saving checks safety rules, compiles on the server, and creates a new version.</p><p class="src-err" id="srcEditErr" hidden></p>${logicCards}${customCards}<div class="src-bar"><button type="submit" class="primary" id="srcSaveBtn">Save version</button><button type="button" class="ghost" id="srcCancelBtn">Cancel</button></div></form>`;
      const form = $<HTMLFormElement>('srcEditForm');
      const errEl = $('srcEditErr');
      const saveBtn = $<HTMLButtonElement>('srcSaveBtn');
      const doSave = async () => {
        if (saveBtn.disabled) return;
        saveBtn.disabled = true;
        errEl.hidden = true;
        const logic: Record<string, string> = {};
        const custom: Record<string, string> = {};
        form.querySelectorAll<HTMLTextAreaElement>('textarea[data-logic]').forEach(t => { logic[t.dataset.logic!] = t.value; });
        form.querySelectorAll<HTMLTextAreaElement>('textarea[data-custom]').forEach(t => { custom[t.dataset.custom!] = t.value; });
        try {
          const saved = await api<{ versionId: string; versionN: number; unchanged?: boolean }>(`/api/apps/${a.id}/sources`, 'PUT', {
            revision: S.app?.revision ?? srcData.revision,
            ...(Object.keys(logic).length ? { logic } : {}),
            ...(Object.keys(custom).length ? { custom } : {}),
          });
          if (saved.unchanged) {
            splitEditing = false;
            await renderSplitContent();
            return;
          }
          splitEditing = false;
          await refresh();
          await openVersion(saved.versionId);
          toast(`Saved v${saved.versionN}.`);
        } catch (ex) {
          errEl.textContent = (ex as Error).message || 'Could not save code edits.';
          errEl.hidden = false;
        } finally {
          saveBtn.disabled = false;
        }
      };
      form.onsubmit = e => { e.preventDefault(); void doSave(); };
      form.onkeydown = e => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void doSave(); }
      };
      $('srcCancelBtn').onclick = () => { splitEditing = false; void renderSplitContent(); };
      refreshScrollFade(body);
      return;
    }

    const [res, srcMeta] = await Promise.all([
      fetch(`/api/apps/${a.id}/versions/${vid}/source`),
      api<{ isDraft: boolean; logic: unknown[]; custom: unknown[] }>(`/api/apps/${a.id}/sources?version=${encodeURIComponent(vid)}`).catch(() => null),
    ]);
    if (!res.ok) throw new Error('Could not load this version’s source.');
    const source = await res.text();
    if (S.split !== 'code' || S.app?.id !== a.id || splitEditing) return;
    S.splitSource = source;
    S.splitMap = mapSourcePieces(source);
    const v = S.versions.find(x => x.id === vid);
    setSplitMeta(v ? `v${v.n} · read-only` : 'read-only');
    copyBtn.hidden = false;
    const canEditSources = !!srcMeta && srcMeta.isDraft && (srcMeta.logic.length > 0 || srcMeta.custom.length > 0);
    editBtn.hidden = !canEditSources;
    editBtn.textContent = 'Edit logic';
    if (S.splitMap.pieces.length) {
      piecesBar.hidden = false;
      piecesBar.innerHTML = S.splitMap.pieces.map(p => `<button type="button" class="piece-pill" data-piece="${esc(p.id)}" title="Lines ${p.startLine}–${p.endLine}">${esc(p.label)}</button>`).join('');
      buttons(piecesBar, '.piece-pill', b => {
        const pid = b.dataset.piece!;
        b.onpointerenter = () => highlightCodePiece(pid, 'code');
        b.onpointerleave = () => highlightCodePiece(null, 'code');
        b.onclick = () => {
          highlightCodePiece(pid, 'code');
          const first = body.querySelector<HTMLElement>(`.code-line[data-piece="${pid}"][data-section="piece"]`);
          if (first) scrollCodePieceIntoView(body, first, true);
          S.frame?.host.command('highlight', { id: pid });
        };
      });
      refreshScrollFade(piecesBar);
    } else {
      piecesBar.hidden = true;
    }
    const container = document.createElement('div');
    container.className = 'code-lines';
    for (const line of S.splitMap.lines) {
      const row = document.createElement('div');
      row.className = 'code-line';
      row.dataset.line = String(line.num);
      if (line.pieceId) row.dataset.piece = line.pieceId;
      if (line.section) row.dataset.section = line.section;
      const num = document.createElement('span'); num.className = 'cl-num'; num.textContent = String(line.num);
      const txt = document.createElement('span'); txt.className = 'cl-txt'; txt.innerHTML = highlightCodeLine(line.text || ' ');
      row.append(num, txt);
      container.append(row);
    }
    container.onpointermove = e => {
      const pid = (e.target as Element | null)?.closest<HTMLElement>('.code-line[data-piece]')?.dataset.piece ?? null;
      if (pid !== S.hotPiece) highlightCodePiece(pid, 'code');
    };
    container.onpointerleave = () => highlightCodePiece(null, 'code');
    body.replaceChildren(container);
    body.onwheel = () => { clearTimeout(codeScrollTimer); stopCodeScroll(); };
    body.onpointerdown = () => { clearTimeout(codeScrollTimer); stopCodeScroll(); };
    refreshScrollFade(body);
  } else {
    splitEditing = false; piecesBar.hidden = true; copyBtn.hidden = true; editBtn.hidden = true; S.splitSource = undefined; S.splitMap = undefined;
    const data = await api<{
      versionN: number;
      collections: { id: string; label: string; fields: { id: string; label: string; type: string; options?: string[]; required?: boolean; patientDetail?: boolean }[]; savedCount: number; sampleCount: number; sampleRows: { id: string; updatedAt: string; values: Record<string, unknown> }[] }[];
      queries: { name: string; description: string; patientDetails: boolean; columns: { name: string; type: string }[] }[];
    }>(`/api/apps/${a.id}/data?version=${encodeURIComponent(vid)}`);
    if (S.split !== 'data' || S.app?.id !== a.id) return;
    setSplitMeta(`v${data.versionN} · sample data`);
    const fmt = (val: unknown) => val === null || val === undefined || val === '' ? '—' : typeof val === 'boolean' ? (val ? 'Yes' : 'No') : typeof val === 'object' ? JSON.stringify(val) : String(val);
    const colsHtml = data.collections.map(c => {
      const table = c.sampleRows.length
        ? `<div class="data-scroll"><table class="data-table" data-col="${esc(c.id)}"><thead><tr>${c.fields.map(f => `<th>${esc(f.label)}<small>${esc(f.type)}${f.patientDetail ? ' · <span class="tag">patient detail</span>' : ''}</small></th>`).join('')}</tr></thead><tbody>${c.sampleRows.map(r => `<tr data-row="${esc(r.id)}">${c.fields.map(f => `<td class="data-editable" data-col="${esc(c.id)}" data-row="${esc(r.id)}" data-field="${esc(f.id)}" title="Click to edit · ${esc(fmt(r.values[f.id]))}">${esc(fmt(r.values[f.id]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
        : `<div class="data-scroll"><table class="data-table"><thead><tr><th>Field</th><th>Kind</th><th>Notes</th></tr></thead><tbody>${c.fields.map(f => `<tr><td>${esc(f.label)}</td><td>${esc(f.type)}</td><td>${f.patientDetail ? '<span class="tag">patient detail</span>' : f.required ? 'Required' : '—'}</td></tr>`).join('')}</tbody></table></div>`;
      return `<div class="data-sec"><div class="data-sec-head"><h4>${esc(c.label)}</h4><span class="data-counts"><span>${c.savedCount} saved</span><span>·</span><span>${c.sampleCount} sample rows</span></span></div>${table}</div>`;
    }).join('');
    const queriesHtml = data.queries.length
      ? `<div class="data-sec"><div class="data-sec-head"><h4>Company queries</h4><span class="data-counts">${data.queries.length} read-only</span></div>${data.queries.map(q => `<div class="query-card"><div class="query-head"><span class="query-name">${esc(q.name)}</span>${q.patientDetails ? '<span class="tag">patient details</span>' : ''}</div>${q.description ? `<p class="query-desc">${esc(q.description)}</p>` : ''}${q.columns.length ? `<div class="query-cols">${q.columns.map(col => `<span class="query-col"><b>${esc(col.name)}</b> ${esc(col.type)}</span>`).join('')}</div>` : ''}</div>`).join('')}</div>`
      : '';
    const hasEditable = data.collections.some(c => c.sampleRows.length > 0);
    body.innerHTML = `<div class="data-view"><p class="data-note">${hasEditable ? 'Click any cell to edit sample data. Changes update the live preview immediately.' : 'Drafts use sample data. Restoring keeps saved entries.'}</p>${colsHtml}${queriesHtml}${!colsHtml && !queriesHtml ? '<p class="data-note">This app doesn’t store rows or read company data.</p>' : ''}</div>`;
    const colMap = new Map(data.collections.map(c => [c.id, c]));
    body.querySelectorAll<HTMLTableCellElement>('td.data-editable').forEach(td => {
      td.onclick = () => {
        if (td.classList.contains('editing')) return;
        const col = colMap.get(td.dataset.col!);
        const row = col?.sampleRows.find(r => r.id === td.dataset.row);
        const field = col?.fields.find(f => f.id === td.dataset.field);
        if (!col || !row || !field) return;
        const prev = row.values[field.id];
        td.classList.add('editing');
        let ctl: HTMLInputElement | HTMLSelectElement;
        if (field.type === 'select' && field.options?.length) {
          const sel = document.createElement('select');
          for (const opt of ['', ...field.options]) {
            const o = document.createElement('option'); o.value = opt; o.textContent = opt || '—';
            if (String(prev ?? '') === opt) o.selected = true;
            sel.append(o);
          }
          ctl = sel;
        } else if (field.type === 'boolean') {
          const sel = document.createElement('select');
          for (const [val, lbl] of [['true', 'Yes'], ['false', 'No']] as const) {
            const o = document.createElement('option'); o.value = val; o.textContent = lbl;
            if (Boolean(prev) === (val === 'true')) o.selected = true;
            sel.append(o);
          }
          ctl = sel;
        } else {
          const inp = document.createElement('input');
          inp.type = field.type === 'date' ? 'date' : ['number', 'money', 'percent'].includes(field.type) ? 'number' : 'text';
          if (inp.type === 'number') inp.step = 'any';
          inp.value = prev === null || prev === undefined ? '' : String(prev);
          ctl = inp;
        }
        ctl.className = 'data-cell-input';
        td.replaceChildren(ctl);
        ctl.focus();
        if (ctl instanceof HTMLInputElement && ctl.type !== 'date') ctl.select();
        let done = false;
        const restore = (val: unknown) => {
          td.classList.remove('editing');
          const txt = fmt(val);
          td.textContent = txt;
          td.title = `Click to edit · ${txt}`;
        };
        const commit = async () => {
          if (done) return;
          done = true;
          const raw = ctl.value;
          const parsed = field.type === 'boolean'
            ? raw === 'true'
            : ['number', 'money', 'percent'].includes(field.type)
              ? (raw.trim() === '' ? null : Number(raw))
              : (raw === '' ? null : raw);
          if (parsed === prev || (parsed === null && (prev === null || prev === undefined || prev === ''))) {
            restore(prev);
            return;
          }
          try {
            const updated = await api<{ id: string; updatedAt: string; values: Record<string, unknown> }>(
              `/api/apps/${a.id}/data/${encodeURIComponent(col.id)}/${encodeURIComponent(row.id)}?version=${encodeURIComponent(vid)}`,
              'PUT',
              { values: { [field.id]: parsed } },
            );
            row.values = updated.values;
            restore(updated.values[field.id]);
            S.frame?.host.command('reload_data');
          } catch (ex) {
            restore(prev);
            toast((ex as Error).message || 'Could not save cell.');
          }
        };
        ctl.addEventListener('keydown', ev => {
          const e = ev as KeyboardEvent;
          if (e.key === 'Escape') { done = true; restore(prev); }
          else if (e.key === 'Enter') { e.preventDefault(); void commit(); }
        });
        if (ctl instanceof HTMLSelectElement) ctl.addEventListener('change', () => { void commit(); });
        ctl.addEventListener('blur', () => { void commit(); });
      };
    });
    body.querySelectorAll<HTMLElement>('.data-scroll').forEach(el => attachScrollFade(el, 'x'));
    refreshScrollFade(body);
  }
}
async function openSplit(mode: 'code' | 'data') {
  if (S.split === mode && !splitClosing) { closeSplit(); return; }
  const alreadyOpen = !!S.split && !splitClosing;
  closePanel(true);
  setFullPreview(false);

  if (alreadyOpen) {
    S.split = mode;
    syncDockActive();
    requestAnimationFrame(drawWires);
    await renderSplitContent();
    if (!isReducedMotion() && S.split === mode) {
      $('splitBody').animate(
        [
          { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
    return;
  }

  const seq = ++splitSeq;
  const paneEl = $('splitPane'), handleEl = $('splitHandle'), bodyEl = $('splitBody');
  const headEl = paneEl.querySelector<HTMLElement>('.split-head')!;
  const piecesEl = $('splitPieces');
  const handleBar = handleEl.querySelector<HTMLElement>('i');
  const wasClosing = splitClosing;
  const startPos = wasClosing ? splitPos : 0;
  const startVel = wasClosing ? splitVel : 0;

  cancelSplitAnims();
  splitClosing = false;
  splitPos = startPos;
  splitVel = startVel;
  splitTarget = 1;
  paneEl.classList.remove('closing', 'split-sheen');
  if (wasClosing) {
    // Hold live closing width & opacity steady while pre-loading content so interrupting never flashes full width.
    paneEl.classList.add('split-animating');
    applySplitProgress(paneEl, handleEl, splitPos);
  } else {
    paneEl.classList.remove('split-animating');
    paneEl.style.flexBasis = '';
    paneEl.style.opacity = '';
    handleEl.style.width = '';
    handleEl.style.opacity = '';
  }
  clearSplitInnerAnims(paneEl);

  S.split = mode;
  syncDockActive();

  // Pre-build Code/Data DOM BEFORE frame 0 (usually ~4ms on localhost, capped at 90ms)
  // so building 300+ code lines never stalls mid-animation and never flashes "Loading…".
  const contentPromise = renderSplitContent();
  await Promise.race([contentPromise, new Promise<void>(r => setTimeout(r, 90))]);
  if (splitSeq !== seq || S.split !== mode) return;

  document.body.classList.add('split-open');
  const targetW = targetSplitWidth(paneEl);

  if (isReducedMotion()) {
    splitPos = 1;
    splitVel = 0;
    splitLastW = 0;
    paneEl.classList.remove('split-animating');
    paneEl.style.flexBasis = '';
    paneEl.style.opacity = '';
    handleEl.style.width = '';
    handleEl.style.opacity = '';
    paneEl.hidden = false;
    handleEl.hidden = false;
    setSplitInnerWidth(paneEl, null);
    const pAnim = paneEl.animate([{ opacity: startPos }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
    const hAnim = handleEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
    splitAnims.push(pAnim, hAnim);
    pAnim.finished.then(() => { if (splitSeq === seq) { splitAnims = []; drawWires(); } }).catch(() => {});
  } else {
    // Pin starting width & opacity BEFORE unhiding so frame 0 never flashes full 46% width.
    paneEl.classList.add('split-animating');
    splitLastW = targetW;
    setSplitInnerWidth(paneEl, targetW);
    applySplitProgress(paneEl, handleEl, splitPos);
    paneEl.hidden = false;
    handleEl.hidden = false;

    const launch = () => {
      if (splitSeq !== seq || S.split !== mode) return;
      // Subtle divider accent breath as the canvas parts
      if (handleBar) {
        splitAnims.push(handleBar.animate(
          [
            { transform: 'scaleY(0.35)', backgroundColor: 'var(--line)', offset: 0 },
            { transform: 'scaleY(1.45)', backgroundColor: 'var(--accent)', offset: 0.38 },
            { transform: 'scaleY(1)', backgroundColor: 'var(--line)', offset: 1 },
          ],
          { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        ));
      }

      // Staggered GPU entrance (pure translate3d + opacity, no scale() so monospace text stays razor-sharp)
      const revealEase = 'cubic-bezier(0.22, 1, 0.36, 1)';
      paneEl.classList.add('split-sheen');
      splitAnims.push(headEl.animate(
        [
          { opacity: 0, transform: 'translate3d(12px, 0, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 340, delay: 40, easing: revealEase, fill: 'backwards' },
      ));
      if (!piecesEl.hidden) {
        piecesEl.querySelectorAll<HTMLElement>('.piece-pill').forEach((pill, i) => {
          splitAnims.push(pill.animate(
            [
              { opacity: 0, transform: 'translate3d(10px, 0, 0)' },
              { opacity: 1, transform: 'translate3d(0, 0, 0)' },
            ],
            { duration: 300, delay: 70 + Math.min(i, 8) * 24, easing: revealEase, fill: 'backwards' },
          ));
        });
      }
      splitAnims.push(bodyEl.animate(
        [
          { opacity: 0, transform: 'translate3d(16px, 0, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 400, delay: 75, easing: revealEase, fill: 'backwards' },
      ));

      runSplitSpring(seq, paneEl, handleEl, () => {
        if (splitSeq !== seq) return;
        splitLastW = 0;
        paneEl.classList.remove('split-animating', 'split-sheen');
        paneEl.style.flexBasis = '';
        paneEl.style.opacity = '';
        handleEl.style.width = '';
        handleEl.style.opacity = '';
        setSplitInnerWidth(paneEl, null);
        clearSplitInnerAnims(paneEl);
        cancelSplitAnims();
        refreshScrollFade(bodyEl);
        if (!piecesEl.hidden) refreshScrollFade(piecesEl);
        drawWires();
      });
    };

    // Prime one frame when opening from 0px so Chrome finishes laying out the newly unhidden
    // code DOM BEFORE the spring clock starts (eliminates the frame-1 200px teleport jump).
    if (!wasClosing) requestAnimationFrame(launch);
    else launch();
  }

  requestAnimationFrame(drawWires);
  await contentPromise;
}

const MODEL_NOTES: Record<string, string> = {
  gemini: 'Default. Measured in the test set.',
  'claude-haiku': 'Fastest and cheapest.',
  'claude-sonnet': "Most capable. About 20× Haiku's cost.",
};

async function panel(name: string) {
  if (name === 'code' || name === 'data') { await openSplit(name); return; }
  if (S.panel === name) { closePanel(); return; }
  disposeSharing?.(); disposeSharing = undefined;
  closeSplit(true);
  closeHistory(false, false);
  const wasPanel = S.panel;
  const seq = ++panelSeq;
  S.panel = name;
  document.body.classList.add('island-open');
  $('sheet').classList.add('open');
  $('sheet').inert = false;
  syncDockActive();
  const box = $('sheetBody'), a = S.app;
  if (wasPanel) {
    await island.fadeOutForSwitch();
    if (panelSeq !== seq || S.panel !== name) return;
  }
  $('sheetTitle').textContent = titles[name];
  box.textContent = 'Loading…';
  island.open(name, !!wasPanel);
  setTimeout(drawWires, 300);
  if (name === 'apps') {
    const apps = await api<{id: string; title: string; state: string; updated: string}[]>('/api/apps');
    if (panelSeq !== seq || S.panel !== name) return;
    const fmtDate = (iso: string) => {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    };
    box.innerHTML = `<button class="wide apps-new" data-new>New app</button><div class="list">${apps.map(x => {
      const open = S.app?.id === x.id;
      return `<button class="item${open ? ' on' : ''}" data-app="${x.id}"${open ? ' aria-current="true"' : ''}><span class="led ${x.state.toLowerCase()}"></span><span class="item-meta"><b>${esc(x.title)}</b><small>${x.state} · ${esc(fmtDate(x.updated))}</small></span>${open ? '<span class="item-now">open now</span>' : ''}</button>`;
    }).join('') || '<p class="hint">Your apps will appear here.</p>'}</div>`;
    buttons(box, '[data-app]', b => { b.onclick = () => action(() => openApp(b.dataset.app!)); });
    buttons(box, '[data-new]', b => { b.onclick = () => { if (S.busy || S.arranging || S.publishing) return toast('Finish this build or arrangement first.'); ++S.mountSeq; closeFrame(); closeSplit(); S.app = undefined; S.messages = []; S.versions = []; S.viewing = undefined; renderApp(); renderRing(); renderMessages(); input.disabled = false; input.value = ''; input.placeholder = 'Describe a tool your team needs'; history.replaceState(null, '', '/'); closePanel(); historyPanel.close(false); hideChangedCaption(true); phase('empty'); input.focus(); }; });
  } else if (name === 'settings') {
    const me = await api('/api/me');
    type ModelView = { choice: string; options: { id: string; label: string; note: string; available: boolean; reason?: string }[] };
    const models = await api<ModelView>('/api/me/ai-model').catch(() => undefined);
    const modelRows = (m: ModelView) => m.options.map(o => `<button type="button" role="radio" class="model-row${o.id === m.choice ? ' on' : ''}" data-model="${esc(o.id)}" aria-checked="${o.id === m.choice}" ${o.available ? '' : `disabled title="${esc(o.reason ?? '')}"`}><span class="model-dot" aria-hidden="true"></span><span class="model-name">${esc(o.label)}</span><span class="model-note">${esc(o.available ? (MODEL_NOTES[o.id] ?? o.note) : (o.reason ?? ''))}</span></button>`).join('');
    type Row = { calls: number; failed: number; costUsd: number; measuredUsd: number; worstCaseUsd: number; medianMs: number | null };
    type UsageView = { scope: string; capUsd: number; spentUsd: number; inFlightUsd: number; remainingUsd: number; total: Row; byModel: (Row & { model: string })[]; byPerson?: (Row & { person: string })[] };
    const usage = await api<UsageView>(`/api/usage${me.isAdmin ? '?scope=company' : ''}`).catch(() => undefined);
    if (panelSeq !== seq || S.panel !== name) return;
    const money = (n: number) => `$${n < 10 ? n.toFixed(2) : n.toFixed(0)}`;
    const MODEL_NAMES: Record<string, string> = { 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.5-flash-lite': 'Gemini Flash-Lite', 'claude-haiku-5-5': 'Claude Haiku 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5' };
    const rows = (list: (Row & Record<string, any>)[], key: string) => list.filter(r => r.calls).map(r => `<tr><td>${esc(MODEL_NAMES[r[key]] ?? r[key])}</td><td>${r.calls}${r.failed ? ` <span class="usage-fail">${r.failed} failed</span>` : ''}</td><td>${money(r.costUsd)}</td><td>${r.medianMs == null ? '—' : `${(r.medianMs / 1000).toFixed(1)} s`}</td></tr>`).join('');
    const usageLine = usage
      ? usage.scope === 'company'
        ? `${money(usage.remainingUsd)} left · ${money(usage.total.measuredUsd)} measured`
        : `${money(usage.remainingUsd)} left of the shared cap.`
      : '';
    const usageHtml = usage ? `<div class="usage"><p class="lbl">AI usage</p>
      <p class="usage-head"><span class="usage-big">${money(usage.spentUsd + usage.inFlightUsd)}</span><span>of ${money(usage.capUsd)}</span></p>
      <div class="usage-bar" role="img" aria-label="${Math.round(100 * (usage.spentUsd + usage.inFlightUsd) / usage.capUsd)}% of the cap used"><i style="width:${Math.min(100, 100 * usage.total.measuredUsd / usage.capUsd)}%"></i><b style="width:${Math.min(100, 100 * (usage.spentUsd + usage.inFlightUsd - usage.total.measuredUsd) / usage.capUsd)}%"></b></div>
      <p class="usage-note">${esc(usageLine)}</p>
      <details class="settings-fold"><summary>Details</summary><div class="settings-fold-body">
        <table class="usage-table"><thead><tr><th>Model</th><th>Calls</th><th>Charged</th><th>Typical</th></tr></thead><tbody>${rows(usage.byModel, 'model') || '<tr><td colspan="4">No AI calls yet.</td></tr>'}</tbody></table>
        ${usage.byPerson ? `<table class="usage-table"><thead><tr><th>Person</th><th>Calls</th><th>Charged</th><th>Typical</th></tr></thead><tbody>${rows(usage.byPerson, 'person')}</tbody></table>` : ''}
      </div></details></div>` : '';
    const accountHtml = `<div class="settings-account"><span class="settings-name">${esc(me.name)}</span><button type="button" class="ghost settings-logout" data-logout>Sign out</button></div>`;
    const themeHtml = `<div class="settings-row"><span class="lbl" id="themeLbl">Appearance</span><div class="theme-seg" role="group" aria-labelledby="themeLbl"><button type="button" data-set-theme="dark" aria-pressed="${S.theme === 'dark'}">Dark</button><button type="button" data-set-theme="light" aria-pressed="${S.theme === 'light'}">Light</button></div></div>`;
    box.innerHTML = `${accountHtml}${themeHtml}${models ? `<div class="model-choice"><p class="lbl" id="modelLbl">AI model</p><div role="radiogroup" aria-labelledby="modelLbl" id="modelGroup">${modelRows(models)}</div></div>` : ''}${usageHtml}`;
    buttons(box, '[data-set-theme]', b => { b.onclick = () => applyTheme(b.dataset.setTheme as 'dark' | 'light'); });
    buttons(box, '[data-logout]', b => { b.onclick = () => action(async () => { if (S.job) await api(`/api/jobs/${S.job}/cancel`, 'POST', {}); await api('/api/logout', 'POST', {}); sessionStorage.removeItem('builderJob'); location.assign('/'); }); });
    const group = box.querySelector<HTMLElement>('#modelGroup');
    const wireModels = () => {
      if (!group) return;
      buttons(group, '[data-model]', b => {
        b.onclick = () => action(async () => {
          const next = await api<ModelView>('/api/me/ai-model', 'PUT', { choice: b.dataset.model });
          group.innerHTML = modelRows(next);
          wireModels();
          toast(`New builds and changes use ${next.options.find(o => o.id === next.choice)?.label}.`);
        });
      });
    };
    wireModels();
  } else if (name === 'connect') { await renderConnections(box, toast, () => panelSeq === seq && S.panel === 'connect'); }
  else if (!a) { box.innerHTML = '<p class="hint">Build an app first.</p>'; }
  else if (!a.canEdit) { box.innerHTML = '<p class="hint">Only editors can open this panel.</p>'; }
  else if (name === 'about') {
    box.innerHTML = `<form id="briefForm">${(['purpose', 'askedFor', 'saidNoTo'] as const).map(k => `<label class="brief-label">${{purpose:'Purpose', askedFor:'Asked for', saidNoTo:'Said no to'}[k]}<textarea name="${k}" rows="3">${esc(a.brief[k].join('\n'))}</textarea></label>`).join('')}<button class="wide primary" ${S.busy ? 'disabled' : ''}>Save brief</button></form><p class="meta">Each line is saved with the draft.</p>`;
    $<HTMLFormElement>('briefForm').onsubmit = e => { e.preventDefault(); action(async () => { const brief = Object.fromEntries(['purpose','askedFor','saidNoTo'].map(k => [k, (box.querySelector(`[name="${k}"]`) as HTMLTextAreaElement).value.split('\n').map(l => l.trim()).filter(Boolean)])); await api(`/api/apps/${a.id}/brief`, 'PUT', { ...brief, revision: a.revision }); await refresh(); await openVersion(S.app!.draftVersionId); closePanel(); toast('Saved the app brief.'); }); };
  } else if (name === 'share') {
    const dispose = await mountSharing(box, { appId: a.id, api, toast, publish: () => publishVersion(a.draftVersionId), isCurrent: () => panelSeq === seq && S.panel === name && S.app?.id === a.id });
    if (panelSeq === seq && S.panel === name && S.app?.id === a.id) disposeSharing = dispose;
    else dispose?.();
  }
  if (panelSeq === seq && S.panel === name) {
    island.revealContent(name, !!wasPanel);
    refreshScrollFade(box);
  }
}

bar.addEventListener('submit', e => { e.preventDefault(); void submit(input.value); });
$('sheetClose').onclick = () => closePanel();
$('splitClose').onclick = () => closeSplit();
$('splitCopy').onclick = () => action(async () => { if (!S.splitSource) return; await navigator.clipboard.writeText(S.splitSource); toast('Copied the source.'); });
$('splitEdit').onclick = () => { splitEditing = !splitEditing; action(() => renderSplitContent()); };
buttons($('splitPane'), '.split-tabs button', b => {
  b.onclick = () => {
    const next = b.dataset.split as 'code' | 'data';
    if (S.split !== next) action(() => openSplit(next));
  };
});
// Draggable + keyboard-resizable split divider between live app and Code/Data
(() => {
  const handle = $('splitHandle'), split = $('canvasSplit'), pane = $('splitPane');
  const clampWidth = (px: number) => {
    const total = split.clientWidth;
    return Math.max(300, Math.min(total - 312, Math.round(px)));
  };
  let dragging = false;
  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !S.split) return;
    if (splitRaf || pane.classList.contains('split-animating')) {
      ++splitSeq;
      cancelSplitAnims();
      splitClosing = false;
      splitPos = 1;
      splitVel = 0;
      splitLastW = 0;
      pane.classList.remove('split-animating', 'split-sheen');
      pane.style.flexBasis = '';
      pane.style.opacity = '';
      handle.style.width = '';
      handle.style.opacity = '';
      setSplitInnerWidth(pane, null);
      clearSplitInnerAnims(pane);
    }
    dragging = true;
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing-split');
  });
  handle.addEventListener('pointermove', e => {
    if (!dragging) return;
    const rect = split.getBoundingClientRect();
    pane.style.setProperty('--split-w', `${clampWidth(rect.right - e.clientX)}px`);
    drawWires();
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    document.body.classList.remove('resizing-split');
  };
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);
  handle.addEventListener('keydown', e => {
    if (!S.split) return;
    const step = e.shiftKey ? 64 : 24;
    const cur = pane.getBoundingClientRect().width;
    if (e.key === 'ArrowLeft') { e.preventDefault(); pane.style.setProperty('--split-w', `${clampWidth(cur + step)}px`); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); pane.style.setProperty('--split-w', `${clampWidth(cur - step)}px`); }
  });
})();
// Hover and keyboard focus peek the ring; pressing and holding the hub publishes.
function closeVersions() { S.publishError = undefined; versionRing.close(); fullscreenReveal.recheck('ring'); }
document.addEventListener('pointerdown', e => {
  const target = e.target as Node;
  if (ring.classList.contains('open') && !ring.contains(target)) closeVersions();
  if (historyPanel.isOpen && !$('history').contains(target) && !bar.contains(target)) closeHistory(false, false);
});
window.addEventListener('blur', () => {
  setTimeout(() => {
    if (document.activeElement === S.frame?.iframe) {
      barHovered = false;
      historyHovered = false;
      closeHistory(false, false);
    }
  }, 0);
});
$('histBtn').onclick = () => {
  if (historyPanel.isOpen && histPinned) closeHistory(false, true);
  else openHistory(true);
};
$('historyClose').onclick = () => closeHistory(true, true);
buttons($('history'), '[data-hist-tab]', b => {
  b.onclick = () => setHistoryTab(b.dataset.histTab === 'versions' ? 'versions' : 'chat');
});
buttons(dock, 'button', b => { b.onclick = () => action(() => panel(b.dataset.panel!)); });
window.addEventListener('resize', placeBar);
$('versionSearch').addEventListener('input', () => renderVersionList(S.viewing ?? S.versions[0]?.id ?? ''));
$('themeBtn').onclick = () => applyTheme(S.theme === 'dark' ? 'light' : 'dark');
$('fullscreenBtn').onclick = () => { setFullPreview(!document.body.classList.contains('full-preview')); requestAnimationFrame(drawWires); };
$('exitFull').onclick = () => { setFullPreview(false); requestAnimationFrame(drawWires); };
document.addEventListener('keydown', e => {
  const tag = (document.activeElement as HTMLElement | null)?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement as HTMLElement | null)?.isContentEditable;
  if (e.key === 'Escape') {
    if (document.body.classList.contains('full-preview')) { setFullPreview(false); return; }
    if (S.split) { closeSplit(); input.focus(); return; }
    const historyWasOpen = historyPanel.isOpen;
    closePanel(); closeVersions(); closeHistory(false, true); $('forcePublish').hidden = true;
    if (S.arranging) { S.frame?.host.command('arrange'); S.arranging = false; S.arrangement = undefined; S.arrangeState = undefined; renderArrangeTools(); $('viewing').hidden = true; $('viewing').textContent = ''; $('arrangeBtn').textContent = 'Arrange'; $('arrangeBtn').setAttribute('aria-pressed', 'false'); if (S.app) action(() => openVersion(S.app!.draftVersionId)); }
    if (historyWasOpen) $('histBtn').focus();
    else input.focus();
    return;
  }
  if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.key === '/' && !input.disabled) { e.preventDefault(); setFullPreview(false); userEngagedPrompt = true; input.focus(); if (canAutoOpenHistory()) openHistory(false); return; }
    if (e.key.toLowerCase() === 'f' && S.app && !S.arranging) { e.preventDefault(); setFullPreview(!document.body.classList.contains('full-preview')); return; }
  }
});
function renderArrangeTools() {
  const host = $('arrangeTools');
  if (!S.arranging) { host.hidden = true; host.replaceChildren(); return; }
  const st: ArrangeState = S.arrangeState ?? { selected: [], fine: false, spacing: 'normal', tidyActive: false, sticky: false, canSticky: false, fillHeight: false, canFillHeight: false, canUndo: false, canRedo: false };
  host.hidden = false;
  host.replaceChildren();
  const cmd = (op: string, value?: unknown) => S.frame?.host.command('arrange_action', { op, value });
  const btn = (label: string, onClick: () => void, opts?: { pressed?: boolean; primary?: boolean; disabled?: boolean }) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `at-btn${opts?.primary ? ' primary' : ''}`;
    b.textContent = label;
    if (opts?.pressed !== undefined) b.setAttribute('aria-pressed', opts.pressed ? 'true' : 'false');
    if (opts?.disabled) b.disabled = true;
    b.onclick = onClick;
    host.append(b);
    return b;
  };
  const sep = () => { const s = document.createElement('span'); s.className = 'at-sep'; host.append(s); };

  if (st.promptSection) {
    const ask = document.createElement('span'); ask.className = 'at-ask';
    ask.textContent = `Include ${st.promptSection.extra.map(x => x.title).join(', ')}?`;
    host.append(ask);
    btn('Include', () => cmd('make_section', { includeExtra: true }), { primary: true });
    btn('Cancel', () => cmd('cancel_section_prompt'));
    return;
  }
  if (st.tidyActive) {
    btn('Apply tidy', () => cmd('tidy_apply'), { primary: true });
    btn('Cancel', () => cmd('tidy_cancel'));
    return;
  }
  if (st.emptyRemoved) {
    btn('Undo', () => cmd('undo'), { primary: true });
    sep();
  }
  if (st.sectionId) {
    btn(st.sectionCollapsed ? 'Expand' : 'Collapse', () => cmd('section_collapse'));
    btn('Ungroup', () => cmd('section_ungroup'));
    sep();
  } else if (st.selected.length >= 2) {
    btn('Align left', () => cmd('align', 'left'));
    btn('Align top', () => cmd('align', 'top'));
    btn('Center', () => cmd('align', 'centerX'));
    btn('Equal width', () => cmd('equal_width'));
    btn('Even spacing', () => cmd('distribute'), { disabled: st.selected.length < 3 });
    sep();
    btn('Make section', () => cmd('make_section'), { primary: true });
    return;
  } else if (st.selected.length === 1) {
    if (st.canSticky) btn('Sticky', () => cmd('sticky'), { pressed: st.sticky });
    if (st.canFillHeight) btn('Fill height', () => cmd('fill_height'), { pressed: st.fillHeight });
    if (st.canSticky || st.canFillHeight) sep();
  }
  btn('Fine grid', () => cmd('fine'), { pressed: st.fine });
  const seg = document.createElement('span'); seg.className = 'at-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Spacing');
  for (const preset of ['tight', 'normal', 'roomy'] as const) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = preset[0].toUpperCase() + preset.slice(1);
    b.setAttribute('aria-pressed', st.spacing === preset ? 'true' : 'false');
    b.onpointerenter = () => cmd('spacing_preview', preset);
    b.onpointerleave = () => cmd('spacing_preview', null);
    b.onclick = () => cmd('spacing', preset);
    seg.append(b);
  }
  host.append(seg);
  btn('Tidy up', () => cmd('tidy_preview'));
}
$('arrangeBtn').onclick=()=>action(async()=>{
  if (!S.app?.layout || S.busy || S.publishing) return;
  if (!S.arranging) {
    closeVersions(); S.arranging=true; S.arrangeState=undefined; renderRing(); S.arrangement=structuredClone(S.app.layout);
    $('viewing').hidden = false;
    $('viewing').textContent='Drag to move, Shift+click to select, or Esc to cancel.';
    $('arrangeBtn').setAttribute('aria-pressed','true'); $('arrangeBtn').textContent='Done';
    renderArrangeTools();
    S.frame?.host.command('arrange',{layout:S.arrangement,titles:Object.fromEntries((S.app.pieces??[]).map((p:{id:string;title:string})=>[p.id,p.title]))});
  } else {
    await api(`/api/apps/${S.app.id}/layout`,'PUT',{layout:S.arrangement,revision:S.app.revision});
    S.frame?.host.command('arrange'); S.arranging=false; S.arrangement=undefined; S.arrangeState=undefined;
    renderArrangeTools();
    $('viewing').hidden = true; $('viewing').textContent = '';
    $('arrangeBtn').setAttribute('aria-pressed','false'); $('arrangeBtn').textContent='Arrange';
    await refresh();await openVersion(S.app.draftVersionId);toast('Saved the arrangement.');
  }
});
async function main() {
  syncThemeUI();
  island.syncThemeCorners(false);
  placeBar();
  try {
    let me;
    try { me=await api('/api/me'); } catch {
      const people=await api<{id:string;name:string;title:string}[]>('/api/people');
      $('login').hidden=false;$('loginPeople').innerHTML=people.map(p=>`<option value="${p.id}">${esc(p.name)} · ${esc(p.title)}</option>`).join('');
      $<HTMLFormElement>('loginForm').onsubmit=e=>{e.preventDefault();action(async()=>{await api('/api/login','POST',{userId:$<HTMLSelectElement>('loginPeople').value});location.reload();});};
      input.disabled=true;$('send').setAttribute('disabled','');return;
    }
    void updateConnectionsBadge().catch(() => {});
    setInterval(() => { if (!document.hidden) void updateConnectionsBadge().catch(() => {}); }, 15_000);
    $('avatar').textContent=me.name.split(' ').map((n:string)=>n[0]).join('');$('avatar').title=me.name;
    const params=new URLSearchParams(location.search),appId=params.get('app');
    if(appId)await openApp(appId);
    if(params.get('mode')==='published'&&S.app?.publishedVersionId){await openVersion(S.app.publishedVersionId,true);renderApp();}
    const jobId=sessionStorage.getItem('builderJob');if(jobId){S.busy=true;await followJob(jobId);}else input.focus();
  }catch(e){toast((e as Error).message);}
}
void main();
