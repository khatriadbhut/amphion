// Builder → app commands, over the original private port only (never window messages).
//   highlight {id}      scroll to a piece and outline it briefly (answers point at the app)
//   arrange {layout}    start arranging with this layout; arrange {} ends it (the builder saves or discards)
//
// Arranging (decided: layout engine item 11, ADOPTED dot grid; product view in docs/DECISIONS.md):
//   grab a piece anywhere and drag · right edge / bottom edge / corner resize · snaps to the dots (whole cells;
//   hold Alt for quarter cells) · the landing outline shows the size · an occupied spot refuses and names what's in
//   the way, offering Swap when one piece blocks · ⌘Z / Ctrl+Z undo (50) · keyboard: Tab between pieces, arrows
//   move, Shift+arrows resize, Alt for small steps. No push-layout: nothing else ever moves.
// The kit's grid owns positions; this layer only sends it the arranging layout ('amphion:layout').

import { findFit, move, resize, swap, type Layout, type Point, type Result } from '../shared/layout/index.js';

const ID = /^[a-z][a-z0-9_]{0,47}$/;

export function builderControls(send: (message: unknown) => void) {
  const report = (event: string, value: unknown) => send({ amphion: 1, kind: 'report', event, value });
  let L: Layout | undefined;
  let undo: Layout[] = [];
  let layer: HTMLDivElement | undefined;
  let selected: string | undefined;
  let offerTimer = 0;

  const grid = () => document.querySelector<HTMLElement>('.k-grid-squares');
  const unit = () => Number(grid()?.dataset.unit) || 0;
  const gap = () => Number(grid()?.dataset.gap) || 16;
  const area = (id: string) => grid()?.querySelector<HTMLElement>(`[data-area="${id}"]`) ?? null;
  const titleOf = (id: string) => area(id)?.querySelector('.k-title')?.textContent?.trim() || id.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
  const cells = (n: number) => { const q = Math.round(n) / 4; return Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0$/, ''); };
  const publish = () => window.dispatchEvent(new CustomEvent('amphion:layout', { detail: L ? structuredClone(L) : null }));

  function apply(r: Result, what: string, onFail?: (r: Extract<Result, { ok: false }>) => void) {
    if (!r.ok) { onFail?.(r); return false; }
    undo.push(structuredClone(L!)); if (undo.length > 50) undo.shift();
    L = r.layout; publish(); report('arranged', L); say(what); requestAnimationFrame(() => requestAnimationFrame(place));
    return true;
  }

  // ---------- the layer: one handle box per piece, a landing outline, a hint line
  function build() {
    const g = grid(); if (!g || !L) return;
    layer?.remove();
    layer = document.createElement('div'); layer.className = 'k-arrange'; layer.setAttribute('aria-label', 'Arranging');
    layer.innerHTML = `<div class="k-arrange-land" hidden><span></span></div><button type="button" class="k-arrange-swap" hidden></button>`;
    for (const id of L.order) {
      if (!L.placed[id] || !ID.test(id)) continue;
      const h = document.createElement('div');
      h.className = 'k-arrange-box'; h.dataset.id = id; h.tabIndex = 0; h.setAttribute('role', 'button');
      h.setAttribute('aria-label', `${titleOf(id)}. Drag or use the arrow keys to move; Shift with arrows to resize; Alt for small steps.`);
      h.innerHTML = `<span class="k-arrange-name">${escapeHtml(titleOf(id))}</span><i data-edge="e"></i><i data-edge="s"></i><i data-edge="se"></i>`;
      h.addEventListener('pointerdown', (e) => start(e, id, (e.target as HTMLElement).dataset.edge));
      h.addEventListener('keydown', (e) => key(e, id));
      h.addEventListener('focus', () => select(id));
      layer.append(h);
    }
    g.append(layer); place();
  }
  function place() {
    if (!layer) return;
    for (const h of layer.querySelectorAll<HTMLElement>('.k-arrange-box')) {
      const a = area(h.dataset.id!); if (!a) continue;
      Object.assign(h.style, { left: a.style.left, top: a.style.top, width: a.style.width, height: `${a.offsetHeight}px` });
    }
  }
  function select(id: string) {
    selected = id;
    layer?.querySelectorAll('.k-arrange-box').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.id === id));
  }
  // status goes to the builder's frame header (outside the app), never as text over the app's own content
  function say(text: string) { report('arrange_status', text); }

  function land(x: number, y: number, w: number, h: number, ok: boolean, label: string) {
    const el = layer?.querySelector<HTMLElement>('.k-arrange-land'); if (!el) return;
    const u = unit(), gp = gap();
    el.hidden = false; el.classList.toggle('bad', !ok);
    Object.assign(el.style, { left: `${x * u}px`, top: `${y * u}px`, width: `${w * u - gp}px`, height: `${h * u - gp}px` });
    el.querySelector('span')!.textContent = label;
  }
  const unland = () => { const el = layer?.querySelector<HTMLElement>('.k-arrange-land'); if (el) el.hidden = true; };

  function offerSwap(id: string, other: string, x: number, y: number) {
    const b = layer?.querySelector<HTMLButtonElement>('.k-arrange-swap'); if (!b) return;
    const u = unit();
    b.hidden = false; b.textContent = `Swap with ${titleOf(other)}`;
    Object.assign(b.style, { left: `${x * u}px`, top: `${y * u}px` });
    b.onclick = () => { b.hidden = true; apply(swap(L!, id, other), `Swapped ${titleOf(id)} and ${titleOf(other)}.`); };
    clearTimeout(offerTimer); offerTimer = window.setTimeout(() => { b.hidden = true; }, 5000);
  }

  // ---------- pointer: drag to move, edges/corner to resize
  function start(e: PointerEvent, id: string, edge?: string) {
    if (!L || e.button !== 0) return;
    e.preventDefault(); select(id);
    const box = e.currentTarget as HTMLElement; box.setPointerCapture(e.pointerId); box.classList.add('dragging');
    const p = { ...L.placed[id] }, u = unit(), sx = e.clientX, sy = e.clientY;
    let target: Result | undefined, at = { x: p.x, y: p.y, w: p.w, h: p.h };
    // "Fit here" (decided, item 11): pausing over a gap that only fits with finer placement shows a ghost, the label
    // and that gap's fine dots only. Never changes snapping elsewhere, never shrinks anything.
    let fitAt: Point | null = null, pause = 0;
    const clearFit = () => { clearTimeout(pause); if (fitAt) { fitAt = null; layer?.querySelector('.k-arrange-land')?.classList.remove('fit'); } };
    const step = (ev: PointerEvent) => (ev.altKey ? 1 : 4);
    const snap = (v: number, s: number) => Math.round(v / s) * s;
    const onMove = (ev: PointerEvent) => {
      grid()?.toggleAttribute('data-fine', ev.altKey);      // Alt = fine placement: fine dots everywhere while held
      const s = step(ev), dx = (ev.clientX - sx) / u, dy = (ev.clientY - sy) / u;
      if (!edge) {
        const x = Math.max(0, Math.min(48 - p.w, snap(p.x + dx, s))), y = Math.max(0, snap(p.y + dy, s));
        at = { x, y, w: p.w, h: p.h }; target = move(L!, id, { x, y }, { fine: s === 1 });
        box.style.transform = `translate(${ev.clientX - sx}px, ${ev.clientY - sy}px)`;
      } else {
        const w = edge === 's' ? p.w : Math.max(s, Math.min(48 - p.x, snap(p.w + dx, s)));
        const h = edge === 'e' ? p.h : Math.max(s, snap(p.h + dy, s));
        at = { x: p.x, y: p.y, w, h }; target = resize(L!, id, { w, h }, { fine: s === 1 });
      }
      const ok = !!target?.ok, blockers = !target || target.ok ? [] : target.blockers ?? [];
      clearFit();
      land(at.x, at.y, at.w, at.h, ok, ok ? `${cells(at.w)} × ${cells(at.h)}` : blockers.length ? `${titleOf(blockers[0])} is in the way` : (target as any)?.message ?? 'Doesn’t fit here');
      if (!edge && !ok && s === 4) {
        const g = grid()!.getBoundingClientRect(), near = { x: (ev.clientX - g.left) / u, y: (ev.clientY - g.top) / u };
        pause = window.setTimeout(() => {
          const pt = findFit(L!, { w: p.w, h: p.h }, near); if (!pt) return;
          fitAt = pt; land(pt.x, pt.y, p.w, p.h, true, 'Fit here');
          const el = layer?.querySelector<HTMLElement>('.k-arrange-land'); el?.classList.add('fit'); el?.style.setProperty('--u', `${u}px`);
        }, 420);
      }
    };
    const onUp = () => {
      box.removeEventListener('pointermove', onMove); box.removeEventListener('pointerup', onUp); box.removeEventListener('pointercancel', onCancel);
      box.classList.remove('dragging'); box.style.transform = ''; unland(); clearTimeout(pause); grid()?.removeAttribute('data-fine');
      if (fitAt) { const pt = fitAt; clearFit(); apply(move(L!, id, pt, { fine: true }), `Fitted ${titleOf(id)} into the gap.`); return; }
      const moved = at.x !== p.x || at.y !== p.y || at.w !== p.w || at.h !== p.h;
      if (!target || !moved) return;
      apply(target, edge ? `${titleOf(id)} is now ${cells(at.w)} × ${cells(at.h)}.` : `Moved ${titleOf(id)}.`, (r) => {
        say(r.blockers?.length ? `${titleOf(r.blockers[0])} is in the way.` : r.message);
        const other = r.swapOffer ?? (r.blockers?.length === 1 ? r.blockers[0] : undefined);
        if (!edge && other) offerSwap(id, other, at.x, at.y);
      });
    };
    const onCancel = () => { clearFit(); box.style.transform = ''; box.classList.remove('dragging'); unland(); box.removeEventListener('pointermove', onMove); box.removeEventListener('pointerup', onUp); };
    box.addEventListener('pointermove', onMove); box.addEventListener('pointerup', onUp); box.addEventListener('pointercancel', onCancel);
  }

  // ---------- keyboard: arrows move, Shift resizes, Alt = quarter steps
  function key(e: KeyboardEvent, id: string) {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d || !L) return;
    e.preventDefault();
    const s = e.altKey ? 1 : 4, p = L.placed[id];
    const nw = Math.max(s, p.w + d[0] * s), nh = Math.max(s, p.h + d[1] * s);
    const r = e.shiftKey ? resize(L, id, { w: nw, h: nh }, { fine: s === 1 })
      : move(L, id, { x: Math.max(0, p.x + d[0] * s), y: Math.max(0, p.y + d[1] * s) }, { fine: s === 1 });
    apply(r, e.shiftKey ? `${titleOf(id)} is now ${cells(nw)} × ${cells(nh)}.` : `Moved ${titleOf(id)}.`,
      (fail) => say(fail.blockers?.length ? `${titleOf(fail.blockers[0])} is in the way.` : fail.message));
    requestAnimationFrame(() => layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${id}"]`)?.focus());
  }
  function onUndo(e: KeyboardEvent) {
    if (!L || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
    e.preventDefault(); const prev = undo.pop(); if (!prev) { say('Nothing to undo.'); return; }
    L = prev; publish(); report('arranged', L); say('Undone.'); requestAnimationFrame(() => requestAnimationFrame(place));
  }

  function end() {
    L = undefined; undo = []; selected = undefined; layer?.remove(); layer = undefined;
    grid()?.removeAttribute('data-arranging'); publish(); document.removeEventListener('keydown', onUndo);
    window.removeEventListener('resize', place);
  }

  return (msg: any) => {
    if (msg.action === 'highlight' && typeof msg.id === 'string' && ID.test(msg.id)) {
      const el = area(msg.id); if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      el.classList.add('k-pointed'); setTimeout(() => el.classList.remove('k-pointed'), 2400);
    }
    if (msg.action === 'arrange') {
      const next = msg.layout?.placed && Array.isArray(msg.layout.order) ? structuredClone(msg.layout) as Layout : undefined;
      if (!next) { end(); return; }
      L = next; undo = [];
      grid()?.setAttribute('data-arranging', '');
      publish(); document.addEventListener('keydown', onUndo); window.addEventListener('resize', place);
      requestAnimationFrame(() => requestAnimationFrame(build));
    }
  };
}

function escapeHtml(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
