import { renderConnections, updateConnectionsBadge } from './connections.js';
import { mountSealedFrame, saveFile } from '../bridge/host.js';
import { mountPendingPreview, type PendingPreview } from '../lab/pending.js';
import { VersionRing } from './version-ring.js';
import { IslandDock } from './island.js';
import { mapSourcePieces, type SourcePieceMap } from './code-map.js';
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
interface Job { jobId: string; appId?: string; kind: string; state: string; request: string; error?: string; warning?: string; questions?: { id: string; question: string; options: string[]; guess: number }[] | string; result?: { appId?: string; versionId?: string; understood?: string; pieceIds?: string[]; answer?: string; unchanged?: boolean; decline?: { reason: string }; dismissed?: boolean; answered?: boolean }; events: { stage: string; text: string }[]; preview?: PendingPreview; budget: { activeLimitMs: number; remainingActiveMs: number; pausedForUser: boolean } }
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
const S: { app?: App; versions: Version[]; messages: Message[]; viewing?: string; frame?: ReturnType<typeof mountSealedFrame>; frameKey?: string; mountSeq: number; job?: string; busy: boolean; request: string; panel?: string; split?: 'code' | 'data'; splitSource?: string; splitMap?: SourcePieceMap; hotPiece?: string | null; jobState?: string; awaiting: boolean; ready: boolean; arranging?: boolean; arrangement?: Layout; arrangeState?: ArrangeState; focusPiece?: string; crashNotified?: string; publishing?: string; publishError?: string; theme: 'dark' | 'light' } = { versions: [], messages: [], busy: false, request: '', mountSeq: 0, awaiting: false, ready: false, theme: (() => { try { return localStorage.getItem('amphionTheme') === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } })() };
const SUN_ICON = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>';
const MOON_ICON = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
function drawWires() {
  const svg = $('wires');
  if (S.theme !== 'light' || document.body.classList.contains('full-preview')) { svg.innerHTML = ''; return; }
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
  requestAnimationFrame(drawWires);
}
let themeMorphTimer: ReturnType<typeof setTimeout> | undefined;
function applyTheme(next: 'dark' | 'light', reloadFrame = true) {
  if (S.theme === next && document.documentElement.dataset.theme === next) return;
  clearTimeout(themeMorphTimer);
  document.documentElement.classList.add('theme-morphing');
  S.theme = next;
  try { localStorage.setItem('amphionTheme', next); } catch { /* ignore */ }
  syncThemeUI();
  themeMorphTimer = setTimeout(() => document.documentElement.classList.remove('theme-morphing'), 440);
  if (reloadFrame && S.app && S.viewing && !S.busy && !S.arranging && !S.publishing) {
    void openVersion(S.viewing, !S.app.canEdit);
  }
}
const bar = $('bar'), input = $<HTMLInputElement>('prompt'), thread = $('thread'), status = $('status'), ring = $('ring'), preview = $('preview');
const versionRing = new VersionRing(ring, $('ringSvg') as unknown as SVGSVGElement, id => action(() => openVersion(id)), id => { ++S.mountSeq; renderVersionCard(id); });
let toastTimer: ReturnType<typeof setTimeout>;
function toast(line: string) { $('toast').textContent = line; $('toast').className = 'toast show'; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 6500); }
function setStatus(line: string) { status.textContent = line; bar.classList.toggle('has-status', !!line); }
function phase(value: string) { document.body.dataset.phase = value; placeBar(); }
function chat(state: string) { thread.dataset.state = state; placeFloating(); }
function placeBar() { bar.style.top = `${document.body.dataset.phase === 'empty' ? Math.round(innerHeight * .47 - bar.offsetHeight / 2) : innerHeight - bar.offsetHeight - 14}px`; placeFloating(); requestAnimationFrame(drawWires); }
function placeFloating() {
  const bottom = innerHeight - parseFloat(bar.style.top || '0') + 6;
  thread.style.bottom = `${bottom - 6}px`;
  for (const id of ['ask', 'warn']) $(id).style.bottom = `${bottom + (thread.hidden ? 0 : 28)}px`;
  $('hintline').style.top = `${parseFloat(bar.style.top || '0') + bar.offsetHeight + 16}px`;
}
async function moveBar() {
  if (document.body.dataset.phase !== 'empty') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { phase('working'); return; }
  const w = bar.offsetWidth, h = bar.offsetHeight, from = parseFloat(bar.style.top), to = innerHeight - 46 - 14;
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
function closeFrame() { const old = S.frame; S.frame = undefined; S.frameKey = undefined; if (old) { old.iframe.remove(); old.host.kill('closed'); } preview.replaceChildren(); }
function themedSrc(src: string) {
  const url = new URL(src);
  if (S.theme === 'dark') url.searchParams.set('theme', 'dark');
  else url.searchParams.delete('theme');
  return url.href;
}
async function openVersion(id: string, published = false) {
  if (!S.app || S.busy || S.arranging || S.publishing) return;
  if (S.arranging) { toast('Finish arranging your draft first.'); return; }
  const seq = ++S.mountSeq, appId = S.app.id;
  S.viewing = id; renderRing(); renderApp();
  const frame = await api(`/api/apps/${appId}/frames`, 'POST', { mode: published ? 'published' : 'draft', versionId: id, readOnly: !published && id !== S.app.draftVersionId });
  if (seq !== S.mountSeq) { await api(`/api/frames/${frame.frameId}`, 'DELETE'); return; }
  closeFrame(); S.frameKey = id; frame.src = themedSrc(frame.src);
  S.frame = mountSealedFrame(preview, frame, {
    onReady: () => {
      document.body.dataset.ready = '1';
      if (S.focusPiece) { S.frame?.host.command('highlight', { id: S.focusPiece }); S.focusPiece = undefined; }
      if (S.split === 'code') S.frame?.host.command('inspect', { on: true });
    },
    onHoverPiece: pieceId => { if (S.split === 'code') highlightCodePiece(pieceId, 'app'); },
    onArranged: layout => { if (S.arranging) S.arrangement = layout as Layout; },
    onArrangeStatus: text => { if (S.arranging) $('viewing').textContent = text; }, // in the builder's frame header, never over the app
    onArrangeState: state => { if (S.arranging) { S.arrangeState = state as ArrangeState; renderArrangeTools(); } },
    onArrangeError: toast,
    onError: () => { action(async () => { await api(`/api/frames/${frame.frameId}/error`, 'POST', {}); if (S.app?.id === appId) await refresh(); if (!S.app?.recovery) toast(`v${frame.versionN} hit a problem. You can restore another version or ask for a fix.`); }); },
    onDead: reason => { if (reason !== 'closed') toast(reason); },
    onOpen: url => showLink(url), onDownload: saveFile,
    onPointer: kind => { if (kind === 'down' || thread.dataset.state === 'peek') chat('collapsed'); if (kind === 'down') closeVersions(); },
  });
  S.frame.iframe.title = `App preview v${frame.versionN}`;
  $('building').hidden = true;
  if (S.split) void renderSplitContent();
}
function showLink(url: string) {
  const box = $('warn'); box.replaceChildren();
  const text = document.createElement('span'); text.textContent = `Open ${new URL(url).host} in a new tab?`;
  const go = document.createElement('button'); go.textContent = 'Open'; go.onclick = () => { window.open(url, '_blank', 'noopener,noreferrer'); box.hidden = true; };
  const no = document.createElement('button'); no.textContent = 'Cancel'; no.onclick = () => { box.hidden = true; };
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
  const app = await api<App>(`/api/apps/${id}`); ++S.mountSeq; S.app = app; S.publishError = undefined; closeVersions();
  history.replaceState(null, '', `/?app=${encodeURIComponent(id)}`); // first: a reload mid-open keeps your place
  S.messages = []; S.versions = []; S.viewing = app.draftVersionId ?? app.publishedVersionId!; renderRing();
  S.ready = true; phase('ready'); setStatus(''); input.value = ''; input.placeholder = 'Ask for a change';
  if (app.canEdit) await refresh(); else { renderApp(); thread.hidden = true; ring.hidden = true; input.disabled = true; }
  await openVersion(S.viewing!, !app.canEdit);
  closePanel();
}
function setFullPreview(on: boolean) {
  const next = on && !!S.app && !S.arranging;
  if (next && S.panel) closePanel();
  document.body.classList.toggle('full-preview', next);
  $('exitFull').hidden = !next;
  $('fullscreenBtn').setAttribute('aria-pressed', next ? 'true' : 'false');
}
function renderApp() {
  const a = S.app; $('appline').hidden = !a; $('fullscreenBtn').hidden = !a;
  if (!a) { setFullPreview(false); return; }
  $('appTitle').textContent = a.title;
  const draft = S.versions.find(v => v.id === a.draftVersionId), live = S.versions.find(v => v.id === a.publishedVersionId);
  $('appState').textContent = live?.health === 'crashed' ? `Live v${live.n} has a problem` : live ? draft?.id === live.id ? `Live v${live.n}` : `Draft v${draft?.n} · Live v${live.n}` : 'Draft · only you';
  $('appLed').className = `led ${live?.health === 'crashed' ? 'bad' : live ? 'live' : 'draft'}`;
  const v = S.versions.find(x => x.id === S.viewing); $('viewing').hidden = false;
  $('viewing').textContent = !a.canEdit ? 'Live' : v?.id === a.draftVersionId ? `Your draft · v${v?.n}` : `Looking at v${v?.n} · read-only`;
  $('viewing').classList.toggle('old', v?.id !== a.draftVersionId);
  $('arrangeBtn').hidden = !a.canEdit || S.viewing !== a.draftVersionId || !a.layout;
  if (live?.health === 'crashed' && S.crashNotified !== `${a.id}:${live.id}`) {
    S.crashNotified = `${a.id}:${live.id}`; clearTimeout(toastTimer); const el=$('toast'); el.replaceChildren(); el.className='toast show alert';
    const text=document.createElement('span');text.textContent=`Version ${live.n} isn't working for people.${a.recovery ? ` Go back to version ${a.recovery.n}?` : ' Ask for a fix in your draft.'}`;el.append(text);
    if(a.recovery){const back=document.createElement('button');back.textContent='Go back';back.onclick=()=>action(()=>publishVersion(a.recovery!.id));el.append(back);}
    const ask=document.createElement('button');ask.textContent='Ask about it';ask.onclick=()=>{input.value=`Why did v${live.n} crash? Fix it in my draft.`;el.classList.remove('show');input.focus();};el.append(ask);
  }
  input.disabled = !a.canEdit; $('send').toggleAttribute('disabled', !a.canEdit || S.busy || !!S.publishing);
  $('histBtn').hidden = !a.canEdit;
}
function messageHtml(m: Message) {
  return `<div class="msg ${m.role === 'person' ? 'you' : 'ai'}">${esc(m.text)} ${m.versionN && m.role !== 'person' ? `<button type="button" class="vlink" data-v="${esc(m.version_id)}">v${m.versionN}</button>` : ''}${m.failed ? '<span class="meta bad"> Not applied</span>' : ''}</div>`;
}
function wireMessages(root: HTMLElement) { buttons(root, '[data-v]', b => { b.onclick = () => { $('history').hidden = true; versionRing.open(); versionRing.turn(b.dataset.v!); }; }); }
function renderMessages() {
  thread.hidden = S.messages.length === 0;
  // one caption line (locked), in the reference's form: what you asked · "v3 · what changed" in mono
  const li = S.messages.map(m => m.role).lastIndexOf('person'), asked = li >= 0 ? S.messages[li] : undefined;
  const reply = S.messages.slice(li + 1).find(m => m.role !== 'person') ?? (li < 0 ? S.messages.at(-1) : undefined);
  const tag = reply ? (reply.versionN ? `v${reply.versionN} · ${reply.text}` : reply.text) : '';
  $('chatLine').innerHTML = asked ? `<span class="you">${esc(asked.text)}</span><span class="it">${esc(tag)}</span>` : `<span class="you">${esc(tag)}</span>`;
  const personMessages = S.messages.map((m, i) => m.role === 'person' ? i : -1).filter(i => i >= 0);
  const start = personMessages.at(-3) ?? 0;
  $('chatBody').innerHTML = S.messages.slice(start).map(messageHtml).join('');
  $('historyBody').innerHTML = S.messages.length ? S.messages.map(messageHtml).join('') : '<p class="hint">Nothing yet.</p>';
  for (const id of ['chatBody', 'historyBody']) { wireMessages($(id)); $(id).scrollTop = $(id).scrollHeight; }
  placeFloating();
}
function renderRing() {
  ring.hidden = !S.app?.canEdit || !S.versions.length;
  versionRing.update(S.versions, S.viewing ?? '', S.busy || !!S.arranging || !!S.publishing, !!S.publishing);
  if (!ring.hidden) renderVersionCard(S.viewing ?? S.versions[0].id);
}
function renderVersionList(selectedId: string) {
  const blocked = S.busy || !!S.arranging || !!S.publishing;
  const q = ($<HTMLInputElement>('versionSearch')?.value ?? '').trim().toLowerCase();
  const shown = q
    ? S.versions.filter(x => `v${x.n} ${x.summary} ${x.prompt} ${x.who} ${x.kind} ${x.tags.join(' ')} ${x.health}`.toLowerCase().includes(q))
    : S.versions;
  $('versionCount').textContent = q ? `${shown.length} of ${S.versions.length} versions` : `All ${S.versions.length} versions`;
  $('versionList').innerHTML = shown.map(x => `<button class="version-row ${x.id === selectedId ? 'on' : ''}" data-v="${x.id}" aria-pressed="${x.id === selectedId}"><b>v${x.n}</b> ${x.tags.map(t=>`<span class="t ${t.toLowerCase()}">${t}</span>`).join('')}<span>${esc(x.summary)}</span><small>${esc(x.who)} · ${esc(new Date(x.when).toLocaleString())} · ${esc(x.kind)}${x.based_on ? ` · based on v${x.based_on}` : ''}${x.health === 'crashed' ? ' · Crashed' : ''}</small></button>`).join('') || '<p class="hint" style="margin:8px 4px">No matching versions.</p>';
  buttons($('versionList'), '[data-v]', b => { b.disabled = blocked; b.onclick = () => versionRing.turn(b.dataset.v!); });
}
function renderVersionCard(id: string) {
  const v = S.versions.find(x => x.id === id); if (!v) return;
  $('knobNum').textContent = `v${v.n}`;
  $('ringCounter').textContent = `${String(v.n).padStart(2, '0')} / ${String(S.versions.length).padStart(2, '0')}`;
  $('ringName').textContent = `Version ${v.n}`;
  $('knob').setAttribute('aria-label', `Versions · v${v.n}. Use arrow keys to turn.`);
  const blocked = S.busy || !!S.arranging || !!S.publishing;
  const isDraft = v.id === S.app?.draftVersionId;
  $('disc').innerHTML = `<div class="tags">${v.tags.map(t => `<b class="t ${t.toLowerCase()}">${t}</b>`).join('')}${v.health === 'crashed' ? '<b class="t bad">Crashed</b>' : ''}</div><p class="version-summary" title="${esc(v.summary)}">${esc(v.summary)}</p><p class="ring-help" ${S.publishing ? 'hidden' : ''}>Scroll to turn · arrow keys work too</p>${S.publishing ? '<span class="publish-state" role="status">Publishing…</span>' : isDraft ? v.tags.includes('Live') ? '<span class="ok">The team sees this</span>' : '<button class="act" data-publish>Publish</button>' : '<button class="act" data-restore>Restore</button>'}<p id="publishError" class="publish-error" role="alert" ${S.publishError ? '' : 'hidden'}>${esc(S.publishError)}</p>`;
  buttons($('disc'), '[data-restore]', b => { b.disabled = blocked || id !== S.viewing; b.onclick = () => action(restore); });
  buttons($('disc'), '[data-publish]', b => { b.disabled = blocked || id !== S.viewing; b.onclick = () => action(() => publishVersion(v.id)); });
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
    S.publishing = undefined; renderRing(); renderApp();
  }
}
async function submit(text: string) {
  if (S.busy || S.publishing || !text.trim()) return;
  if (S.arranging) { toast('Finish arranging your draft first.'); return; }
  clearTimeout(peek); closeVersions(); chat('collapsed'); S.request = text.trim(); S.busy = true; renderRing(); bar.classList.remove('failed'); setStatus('Reading your request…');
  try {
    const reply = await api(S.app ? `/api/apps/${S.app.id}/change` : '/api/build', 'POST', S.app ? { message: S.request } : { request: S.request });
    await followJob(reply.jobId);
  } catch (e) { S.busy = false; renderRing(); setStatus(''); toast((e as Error).message); }
}
async function followJob(id: string) {
  S.busy = true; S.job = id; S.jobState = undefined; S.awaiting = false; sessionStorage.setItem('builderJob', id);
  input.value = ''; $('send').setAttribute('disabled', '');
  while (S.job === id) {
    let job: Job;
    try { job = await api<Job>(`/api/jobs/${id}`); }
    catch (e) { S.busy = false; renderRing(); toast((e as Error).message); setStatus('Connection interrupted. Your request is kept.'); return; }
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
  clearTimeout(peek); S.busy = false; S.job = undefined; S.jobState = undefined; sessionStorage.removeItem('builderJob'); budget();
  $('send').removeAttribute('disabled'); $('ask').hidden = true; $('warn').hidden = true;
  if (job.state === 'done') {
    setStatus('');
    if (job.result?.appId) {
      S.focusPiece = job.result.pieceIds?.[0]; await openApp(job.result.appId); chat('collapsed');
    } else {
      if (S.app) { await refresh(); if (S.app.draftVersionId) await openVersion(S.app.draftVersionId); }
      const line = job.result?.answer ?? job.result?.decline?.reason ?? (job.result?.dismissed ? 'Question dismissed. Tell me what to change next.' : 'Tell me what to change next.');
      if (!job.result?.answer || !S.app) S.messages.push({ role: 'person', text: job.request }, { role: 'amphion', text: line }); renderMessages(); chat(job.result?.answer ? 'open' : 'collapsed'); phase(S.app ? 'ready' : 'empty');
    }
  } else {
    phase(S.app ? 'ready' : 'empty');
    if (S.app) { await refresh(); await openVersion(S.app.draftVersionId); } else closeFrame();
    const line = job.error?.replace(/\s*\[.*$/s, '') ?? 'The build was cancelled. Your request is kept.';
    if (!S.messages.some(m => m.role === 'person' && m.job_id === job.jobId)) S.messages.push({ role: 'person', text: job.request, job_id: job.jobId });
    S.messages.push({ role: 'amphion', text: line }); renderMessages(); chat('open');
    bar.classList.add('failed', 'has-status');
    status.innerHTML = `<span class="failure-text" title="${esc(line)}">${esc(line)}</span><button type="button" data-retry>Try again</button><button type="button" data-adjust>Adjust</button>`;
    buttons(status, '[data-retry]', b => { b.onclick = () => action(async () => { bar.classList.remove('failed'); S.busy = true; const reply = await api(`/api/jobs/${job.jobId}/retry`, 'POST', {}); await followJob(reply.jobId); }); });
    buttons(status, '[data-adjust]', b => { b.onclick = () => { bar.classList.remove('failed'); setStatus(''); input.value = job.request; input.focus(); }; });
  }
}
function showWarning(job: Job) {
  setStatus(''); $('warn').innerHTML = `<span>${esc(job.warning)}</span><button type="button" data-edit>Edit</button><button type="button" data-anyway>Send anyway</button>`; $('warn').hidden = false; placeFloating();
  buttons($('warn'), '[data-edit]', b => { b.onclick = () => action(async () => { S.job = undefined; await api(`/api/jobs/${job.jobId}/cancel`, 'POST', {}); sessionStorage.removeItem('builderJob'); S.busy = false; budget(); $('warn').hidden = true; setStatus(''); input.value = job.request; input.focus(); $('send').removeAttribute('disabled'); }); });
  buttons($('warn'), '[data-anyway]', b => { b.onclick = () => action(async () => { b.disabled = true; await api(`/api/jobs/${job.jobId}/answers`, 'POST', { confirmPatientDetails: true }); $('warn').hidden = true; }); });
}
function showQuestions(job: Job) {
  setStatus(''); const box = $('ask'); chat('collapsed'); box.hidden = false;
  if (typeof job.questions === 'string') {
    box.innerHTML = `<p>${esc(job.questions)}</p><form id="clarification"><input aria-label="Your answer" required maxlength="12000"><button class="primary">Answer</button><button class="ghost" type="button" data-dismiss>Dismiss</button></form>`;
    $<HTMLFormElement>('clarification').onsubmit = e => { e.preventDefault(); action(async () => { const reply = await api(`/api/jobs/${job.jobId}/answers`, 'POST', { answers: { message: box.querySelector('input')!.value } }); box.hidden = true; if (reply.jobId !== job.jobId) await followJob(reply.jobId); }); };
    buttons(box, '[data-dismiss]', b => { b.onclick = () => action(async () => { await api(`/api/jobs/${job.jobId}/answers`, 'POST', { dismiss: true }); box.hidden = true; }); });
  } else {
    const qs = job.questions ?? [], answers = Object.fromEntries(qs.map(q => [q.id, q.guess]));
    box.innerHTML = `<button class="x" data-cancel aria-label="Cancel build">×</button><p class="will">${esc(job.result?.understood)}</p>${qs.map(q => `<div class="q"><span>${esc(q.question)}</span><div class="opts" role="group" aria-label="${esc(q.question)}">${q.options.map((o,i) => `<button type="button" class="opt ${i === q.guess ? 'on' : ''}" data-q="${q.id}" data-i="${i}" aria-pressed="${i === q.guess}">${esc(o)}</button>`).join('')}</div></div>`).join('')}<div class="ask-actions"><button type="button" class="ghost" data-just>Just build it</button><button type="button" class="primary" data-build>Build</button></div>`;
    buttons(box, '[data-q]', b => { b.onclick = () => { answers[b.dataset.q!] = Number(b.dataset.i); buttons(box, '[data-q]', x => { if (x.dataset.q === b.dataset.q) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); } }); }; });
    const send = async (justBuildIt: boolean) => { buttons(box, 'button', b => b.disabled = true); await api(`/api/jobs/${job.jobId}/answers`, 'POST', { justBuildIt, answers }); box.hidden = true; };
    buttons(box, '[data-just]', b => { b.onclick = () => action(() => send(true)); }); buttons(box, '[data-build]', b => { b.onclick = () => action(() => send(false)); });
    buttons(box, '[data-cancel]', b => { b.onclick = () => action(async () => { await api(`/api/jobs/${job.jobId}/cancel`, 'POST', {}); }); });
  }
  placeFloating();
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
  setTimeout(drawWires, 300);
}
function closeSplit(keepHighlight = false) {
  if (!S.split) return;
  S.split = undefined;
  S.splitSource = undefined;
  S.splitMap = undefined;
  S.hotPiece = null;
  document.body.classList.remove('split-open', 'resizing-split');
  $('splitPane').hidden = true;
  $('splitHandle').hidden = true;
  $('splitPieces').hidden = true;
  $('splitCopy').hidden = true;
  S.frame?.host.command('inspect', { on: false });
  S.frame?.host.command('hover_piece', {});
  if (!keepHighlight) syncDockActive();
  requestAnimationFrame(drawWires);
}
function setSplitMeta(text: string, hot = false) {
  const el = $('splitMeta');
  el.textContent = text;
  el.classList.toggle('hot', hot);
}
function highlightCodePiece(pieceId: string | null, from: 'app' | 'code') {
  if (S.split !== 'code') return;
  if (S.hotPiece === pieceId && from === 'app') return;
  S.hotPiece = pieceId;
  const body = $('splitBody');
  body.querySelectorAll<HTMLElement>('.code-line.hot').forEach(el => el.classList.remove('hot'));
  $('splitPieces').querySelectorAll<HTMLElement>('.piece-pill.hot').forEach(el => el.classList.remove('hot'));
  const v = S.versions.find(x => x.id === S.viewing);
  const baseMeta = v ? `v${v.n} · read-only` : 'read-only';
  if (pieceId) {
    const matched = body.querySelectorAll<HTMLElement>(`.code-line[data-piece="${pieceId}"]`);
    matched.forEach(el => el.classList.add('hot'));
    $('splitPieces').querySelector<HTMLElement>(`.piece-pill[data-piece="${pieceId}"]`)?.classList.add('hot');
    const info = S.splitMap?.pieces.find(p => p.id === pieceId);
    setSplitMeta(info ? `${info.label} · L${info.startLine}–${info.endLine}` : pieceId, true);
    if (from === 'app') {
      const first = body.querySelector<HTMLElement>(`.code-line[data-piece="${pieceId}"][data-section="piece"]`) ?? matched[0];
      if (first) {
        const br = body.getBoundingClientRect(), lr = first.getBoundingClientRect();
        if (lr.top < br.top + 12 || lr.bottom > br.bottom - 12) {
          first.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
        }
      }
    }
  } else {
    setSplitMeta(baseMeta, false);
  }
  if (from === 'code') S.frame?.host.command('hover_piece', pieceId ? { id: pieceId } : {});
}
async function renderSplitContent() {
  const mode = S.split, a = S.app;
  if (!mode) return;
  const body = $('splitBody'), piecesBar = $('splitPieces'), copyBtn = $('splitCopy');
  buttons($('splitPane'), '.split-tabs button', b => b.setAttribute('aria-selected', b.dataset.split === mode ? 'true' : 'false'));
  S.frame?.host.command('inspect', { on: mode === 'code' });
  if (mode !== 'code') S.frame?.host.command('hover_piece', {});
  if (!a) { piecesBar.hidden = true; copyBtn.hidden = true; setSplitMeta(''); body.innerHTML = '<div class="data-view"><p class="data-note">Build an app first.</p></div>'; return; }
  if (!a.canEdit) { piecesBar.hidden = true; copyBtn.hidden = true; setSplitMeta(''); body.innerHTML = '<div class="data-view"><p class="data-note">Only editors can inspect this app.</p></div>'; return; }
  body.innerHTML = '<div class="data-view"><p class="data-note">Loading…</p></div>';
  const vid = S.viewing ?? a.draftVersionId;
  if (mode === 'code') {
    const res = await fetch(`/api/apps/${a.id}/versions/${vid}/source`);
    if (!res.ok) throw new Error('Could not load this version’s source.');
    const source = await res.text();
    if (S.split !== 'code' || S.app?.id !== a.id) return;
    S.splitSource = source;
    S.splitMap = mapSourcePieces(source);
    const v = S.versions.find(x => x.id === vid);
    setSplitMeta(v ? `v${v.n} · read-only` : 'read-only');
    copyBtn.hidden = false;
    if (S.splitMap.pieces.length) {
      piecesBar.hidden = false;
      piecesBar.innerHTML = S.splitMap.pieces.map(p => `<button type="button" class="piece-pill" data-piece="${esc(p.id)}" title="Lines ${p.startLine}–${p.endLine}">${esc(p.label)}</button>`).join('');
      buttons(piecesBar, '.piece-pill', b => {
        const pid = b.dataset.piece!;
        b.onpointerenter = () => highlightCodePiece(pid, 'code');
        b.onpointerleave = () => highlightCodePiece(null, 'code');
        b.onclick = () => {
          highlightCodePiece(pid, 'code');
          body.querySelector<HTMLElement>(`.code-line[data-piece="${pid}"][data-section="piece"]`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
          S.frame?.host.command('highlight', { id: pid });
        };
      });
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
      const txt = document.createElement('span'); txt.className = 'cl-txt'; txt.textContent = line.text || ' ';
      row.append(num, txt);
      container.append(row);
    }
    container.onpointermove = e => {
      const pid = (e.target as Element | null)?.closest<HTMLElement>('.code-line[data-piece]')?.dataset.piece ?? null;
      if (pid !== S.hotPiece) highlightCodePiece(pid, 'code');
    };
    container.onpointerleave = () => highlightCodePiece(null, 'code');
    body.replaceChildren(container);
  } else {
    piecesBar.hidden = true; copyBtn.hidden = true; S.splitSource = undefined; S.splitMap = undefined;
    const data = await api<{
      versionN: number;
      collections: { id: string; label: string; fields: { id: string; label: string; type: string; required?: boolean; patientDetail?: boolean }[]; savedCount: number; sampleCount: number; sampleRows: { id: string; updatedAt: string; values: Record<string, unknown> }[] }[];
      queries: { name: string; description: string; patientDetails: boolean; columns: { name: string; type: string }[] }[];
    }>(`/api/apps/${a.id}/data?version=${encodeURIComponent(vid)}`);
    if (S.split !== 'data' || S.app?.id !== a.id) return;
    setSplitMeta(`v${data.versionN} · sample data`);
    const fmt = (val: unknown) => val === null || val === undefined || val === '' ? '—' : typeof val === 'boolean' ? (val ? 'Yes' : 'No') : typeof val === 'object' ? JSON.stringify(val) : String(val);
    const colsHtml = data.collections.map(c => {
      const table = c.sampleRows.length
        ? `<div class="data-scroll"><table class="data-table"><thead><tr>${c.fields.map(f => `<th>${esc(f.label)}<small>${esc(f.type)}${f.patientDetail ? ' · <span class="tag">patient detail</span>' : ''}</small></th>`).join('')}</tr></thead><tbody>${c.sampleRows.map(r => `<tr>${c.fields.map(f => `<td title="${esc(fmt(r.values[f.id]))}">${esc(fmt(r.values[f.id]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
        : `<div class="data-scroll"><table class="data-table"><thead><tr><th>Field</th><th>Kind</th><th>Notes</th></tr></thead><tbody>${c.fields.map(f => `<tr><td>${esc(f.label)}</td><td>${esc(f.type)}</td><td>${f.patientDetail ? '<span class="tag">patient detail</span>' : f.required ? 'Required' : '—'}</td></tr>`).join('')}</tbody></table></div>`;
      return `<div class="data-sec"><div class="data-sec-head"><h4>${esc(c.label)}</h4><span class="data-counts"><span>${c.savedCount} saved</span><span>·</span><span>${c.sampleCount} sample rows</span></span></div>${table}</div>`;
    }).join('');
    const queriesHtml = data.queries.length
      ? `<div class="data-sec"><div class="data-sec-head"><h4>Company queries</h4><span class="data-counts">${data.queries.length} read-only</span></div>${data.queries.map(q => `<div class="query-card"><div class="query-head"><span class="query-name">${esc(q.name)}</span>${q.patientDetails ? '<span class="tag">patient details</span>' : ''}</div>${q.description ? `<p class="query-desc">${esc(q.description)}</p>` : ''}${q.columns.length ? `<div class="query-cols">${q.columns.map(col => `<span class="query-col"><b>${esc(col.name)}</b> ${esc(col.type)}</span>`).join('')}</div>` : ''}</div>`).join('')}</div>`
      : '';
    body.innerHTML = `<div class="data-view"><p class="data-note">Drafts use fictional sample data. Restoring a version keeps the app’s saved entries.</p>${colsHtml}${queriesHtml}${!colsHtml && !queriesHtml ? '<p class="data-note">This app doesn’t store rows or read company data.</p>' : ''}</div>`;
  }
}
async function openSplit(mode: 'code' | 'data') {
  if (S.split === mode) { closeSplit(); return; }
  closePanel(true);
  setFullPreview(false);
  S.split = mode;
  document.body.classList.add('split-open');
  $('splitPane').hidden = false;
  $('splitHandle').hidden = false;
  syncDockActive();
  requestAnimationFrame(drawWires);
  await renderSplitContent();
}
async function panel(name: string) {
  if (name === 'code' || name === 'data') { await openSplit(name); return; }
  if (S.panel === name) { closePanel(); return; }
  disposeSharing?.(); disposeSharing = undefined;
  closeSplit(true);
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
    box.innerHTML = `<div class="list">${apps.map(x => `<button class="item" data-app="${x.id}"><span class="led ${x.state.toLowerCase()}"></span><span><b>${esc(x.title)}</b><small>${x.state} · ${esc(new Date(x.updated).toLocaleDateString())}</small></span></button>`).join('') || '<p class="hint">Your apps will appear here.</p>'}</div><button class="wide" data-new>New app</button>`;
    buttons(box, '[data-app]', b => { b.onclick = () => action(() => openApp(b.dataset.app!)); });
    buttons(box, '[data-new]', b => { b.onclick = () => { if (S.busy || S.arranging || S.publishing) return toast('Finish this build or arrangement first.'); ++S.mountSeq; closeFrame(); closeSplit(); S.app = undefined; S.messages = []; S.versions = []; S.viewing = undefined; renderApp(); renderRing(); renderMessages(); input.disabled = false; input.value = ''; input.placeholder = 'Describe a tool your team needs'; history.replaceState(null, '', '/'); closePanel(); chat('collapsed'); phase('empty'); input.focus(); }; });
  } else if (name === 'settings') {
    const me = await api('/api/me');
    type ModelView = { choice: string; options: { id: string; label: string; note: string; available: boolean; reason?: string }[] };
    const models = await api<ModelView>('/api/me/ai-model').catch(() => undefined);
    const modelRows = (m: ModelView) => m.options.map(o => `<button type="button" role="radio" class="model-row${o.id === m.choice ? ' on' : ''}" data-model="${esc(o.id)}" aria-checked="${o.id === m.choice}" ${o.available ? '' : `disabled title="${esc(o.reason ?? '')}"`}><span class="model-dot" aria-hidden="true"></span><span class="model-name">${esc(o.label)}</span><span class="model-note">${esc(o.available ? o.note : o.reason ?? '')}</span></button>`).join('');
    type Row = { calls: number; failed: number; costUsd: number; measuredUsd: number; worstCaseUsd: number; medianMs: number | null };
    type UsageView = { scope: string; capUsd: number; spentUsd: number; inFlightUsd: number; remainingUsd: number; total: Row; byModel: (Row & { model: string })[]; byPerson?: (Row & { person: string })[] };
    const usage = await api<UsageView>(`/api/usage${me.isAdmin ? '?scope=company' : ''}`).catch(() => undefined);
    if (panelSeq !== seq || S.panel !== name) return;
    const money = (n: number) => `$${n < 10 ? n.toFixed(2) : n.toFixed(0)}`;
    const MODEL_NAMES: Record<string, string> = { 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.5-flash-lite': 'Gemini Flash-Lite', 'claude-haiku-5-5': 'Claude Haiku 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5' };
    const rows = (list: (Row & Record<string, any>)[], key: string) => list.filter(r => r.calls).map(r => `<tr><td>${esc(MODEL_NAMES[r[key]] ?? r[key])}</td><td>${r.calls}${r.failed ? ` <span class="usage-fail">${r.failed} failed</span>` : ''}</td><td>${money(r.costUsd)}</td><td>${r.medianMs == null ? '—' : `${(r.medianMs / 1000).toFixed(1)} s`}</td></tr>`).join('');
    const usageHtml = usage ? `<div class="usage"><p class="lbl">AI usage${usage.scope === 'company' ? ' · everyone' : ' · yours'}</p>
      <p class="usage-head"><span class="usage-big">${money(usage.spentUsd + usage.inFlightUsd)}</span> of ${money(usage.capUsd)} cap · ${money(usage.remainingUsd)} left</p>
      <div class="usage-bar" role="img" aria-label="${Math.round(100 * (usage.spentUsd + usage.inFlightUsd) / usage.capUsd)}% of the cap used"><i style="width:${Math.min(100, 100 * usage.total.measuredUsd / usage.capUsd)}%"></i><b style="width:${Math.min(100, 100 * (usage.spentUsd + usage.inFlightUsd - usage.total.measuredUsd) / usage.capUsd)}%"></b></div>
      <p class="usage-note">${usage.scope === 'company' ? `${money(usage.total.measuredUsd)} measured · ${money(usage.total.worstCaseUsd)} charged at worst case for calls that failed without reporting usage (the real bill is likely lower)` : `Your builds: ${money(usage.total.costUsd)}. The cap is shared by everyone.`}</p>
      <table class="usage-table"><thead><tr><th>Model</th><th>Calls</th><th>Charged</th><th>Typical</th></tr></thead><tbody>${rows(usage.byModel, 'model') || '<tr><td colspan="4">No AI calls yet.</td></tr>'}</tbody></table>
      ${usage.byPerson ? `<table class="usage-table"><thead><tr><th>Person</th><th>Calls</th><th>Charged</th><th>Typical</th></tr></thead><tbody>${rows(usage.byPerson, 'person')}</tbody></table>` : ''}</div>` : '';
    const themeHtml = `<div class="theme-choice"><p class="lbl" id="themeLbl">Appearance</p><div class="theme-seg" role="group" aria-labelledby="themeLbl"><button type="button" data-set-theme="dark" aria-pressed="${S.theme === 'dark'}"><b>Dark</b><small>Smoked glass</small></button><button type="button" data-set-theme="light" aria-pressed="${S.theme === 'light'}"><b>Light</b><small>Schematic</small></button></div></div>`;
    box.innerHTML = `<p>Signed in as ${esc(me.name)}</p>${themeHtml}${models ? `<div class="model-choice"><p class="lbl" id="modelLbl">AI model for your builds and changes</p><div role="radiogroup" aria-labelledby="modelLbl" id="modelGroup">${modelRows(models)}</div></div>` : ''}${usageHtml}<p class="hint">Dark uses Smoked glass with dark previews. Light uses Schematic with Harmony’s staff theme.</p><button class="wide" data-logout>Sign out</button>`;
    buttons(box, '[data-set-theme]', b => { b.onclick = () => applyTheme(b.dataset.setTheme as 'dark' | 'light'); });
    buttons(box, '[data-logout]', b => { b.onclick = () => action(async () => { if (S.job) await api(`/api/jobs/${S.job}/cancel`, 'POST', {}); await api('/api/logout', 'POST', {}); sessionStorage.removeItem('builderJob'); location.assign('/'); }); });
    const group = box.querySelector<HTMLElement>('#modelGroup');
    if (group) buttons(group, '[data-model]', b => { b.onclick = () => action(async () => {
      const next = await api<ModelView>('/api/me/ai-model', 'PUT', { choice: b.dataset.model });
      group.innerHTML = modelRows(next); group.querySelectorAll<HTMLButtonElement>('[data-model]').forEach(x => { x.onclick = b.onclick; });
      toast(`New builds and changes use ${next.options.find(o => o.id === next.choice)?.label}.`);
    }); });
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
  if (panelSeq === seq && S.panel === name) island.revealContent(name, !!wasPanel);
}

bar.addEventListener('submit', e => { e.preventDefault(); void submit(input.value); });
$('sheetClose').onclick = () => closePanel();
$('splitClose').onclick = () => closeSplit();
$('splitCopy').onclick = () => action(async () => { if (!S.splitSource) return; await navigator.clipboard.writeText(S.splitSource); toast('Copied the source.'); });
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
    const total = split.getBoundingClientRect().width;
    return Math.max(300, Math.min(total - 312, Math.round(px)));
  };
  let dragging = false;
  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !S.split) return;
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
// Hover and keyboard focus open the ring. The hub never toggles it on click.
function closeVersions() { versionRing.close(); }
$('ringClose').onclick = () => { closeVersions(); input.focus(); };
let peek: ReturnType<typeof setTimeout>;
const inChat = (target: EventTarget | null) => target instanceof Node && (thread.contains(target) || bar.contains(target));
for (const el of [bar,$('chatLine')]) el.addEventListener('mouseenter', () => { clearTimeout(peek); peek = setTimeout(() => { if (!S.busy && !thread.hidden && thread.dataset.state === 'collapsed') chat('peek'); },350); });
$('chatLine').onclick = () => chat('open'); $('chatMin').onclick = () => chat('collapsed');
document.addEventListener('mousemove', e => { if (!inChat(e.target)) { clearTimeout(peek); if(thread.dataset.state==='peek')chat('collapsed'); } });
preview.addEventListener('mouseenter',()=>{clearTimeout(peek);if(thread.dataset.state==='peek')chat('collapsed');});
document.addEventListener('pointerdown', e => { if (ring.classList.contains('open') && !ring.contains(e.target as Node)) closeVersions(); if(!inChat(e.target) && !$('history').contains(e.target as Node)) chat('collapsed'); });
window.addEventListener('blur',()=>{setTimeout(()=>{if(document.activeElement===S.frame?.iframe)chat('collapsed');},0);});
$('chatExpand').onclick=()=>{const on=document.body.classList.toggle('chat-expanded');$('chatExpand').textContent=on?'Less room':'More room';};
$('histBtn').onclick=()=>{$('history').hidden=!$('history').hidden;renderMessages();if(!$('history').hidden)$('historyClose').focus();};
$('historyClose').onclick=()=>{$('history').hidden=true;$('histBtn').focus();};
buttons(dock,'button',b=>{b.onclick=()=>action(()=>panel(b.dataset.panel!));});
window.addEventListener('resize',placeBar);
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
    closePanel(); closeVersions(); $('history').hidden = true; $('forcePublish').hidden = true; chat('collapsed');
    if (S.arranging) { S.frame?.host.command('arrange'); S.arranging = false; S.arrangement = undefined; S.arrangeState = undefined; renderArrangeTools(); $('arrangeBtn').textContent = 'Arrange'; $('arrangeBtn').setAttribute('aria-pressed', 'false'); if (S.app) action(() => openVersion(S.app!.draftVersionId)); }
    input.focus();
    return;
  }
  if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.key === '/' && !input.disabled) { e.preventDefault(); setFullPreview(false); input.focus(); return; }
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
    $('viewing').textContent='Arranging · drag to move · Shift+click multi-select · draw on dots · Esc cancels';
    $('arrangeBtn').setAttribute('aria-pressed','true'); $('arrangeBtn').textContent='Done';
    renderArrangeTools();
    S.frame?.host.command('arrange',{layout:S.arrangement,titles:Object.fromEntries((S.app.pieces??[]).map((p:{id:string;title:string})=>[p.id,p.title]))});

  } else {
    await api(`/api/apps/${S.app.id}/layout`,'PUT',{layout:S.arrangement,revision:S.app.revision});
    S.frame?.host.command('arrange'); S.arranging=false; S.arrangement=undefined; S.arrangeState=undefined;
    renderArrangeTools();
    $('arrangeBtn').setAttribute('aria-pressed','false'); $('arrangeBtn').textContent='Arrange';
    await refresh();await openVersion(S.app.draftVersionId);toast('Saved the arrangement.');
  }
});
async function main() {
  syncThemeUI();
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
    if(params.get('mode')==='published'&&S.app?.publishedVersionId){await openVersion(S.app.publishedVersionId,true);$('viewing').textContent='Live · what the team sees';input.disabled=true;$('send').setAttribute('disabled','');}
    const jobId=sessionStorage.getItem('builderJob');if(jobId){S.busy=true;await followJob(jobId);}else input.focus();
  }catch(e){toast((e as Error).message);}
}
void main();
