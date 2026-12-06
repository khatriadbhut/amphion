// Builder → app commands, over the original private port only (never window messages).
//   highlight {id}      scroll to a piece and outline it briefly (answers point at the app)
//   arrange {layout}    start arranging with this layout; arrange {} ends it (the builder saves or discards)
//
// Arranging (decided: layout engine item 11, ADOPTED dot grid; product view in docs/DECISIONS.md):
//   grab a piece anywhere and drag · right edge / bottom edge / corner resize · snaps to the dots (whole cells;
//   hold Alt for quarter cells) · draw a new place on the dots (drag, click two corners, or "Draw new position" / D
//   with keyboard) · the landing outline shows the size · an occupied spot refuses and names what's in the way,
//   offering Swap when one piece blocks · ⌘Z / Ctrl+Z undo (50) · keyboard: Tab between pieces, arrows move,
//   Shift+arrows resize, D draws a new position, Alt for small steps. No push-layout: nothing else ever moves.
// The kit's grid owns positions; this layer only sends it the arranging layout ('amphion:layout').

import { findFit, move, resize, swap, validate, type Layout, type Point, type Result } from '../shared/layout/index.js';

const ID = /^[a-z][a-z0-9_]{0,47}$/;

export function builderControls(send: (message: unknown) => void) {
  const report = (event: string, value: unknown) => send({ amphion: 1, kind: 'report', event, value });
  let L: Layout | undefined;
  let undo: Layout[] = [];
  let layer: HTMLDivElement | undefined;
  let selected: string | undefined;
  let offerTimer = 0;
  let settleTimer = 0;

  // Draw-area state: active when clicking "Draw new position", pressing D, or placing corner 1 of click-two-corners.
  let drawMode = false;
  let corner: Point | null = null;
  let kbdCursor: Point | null = null;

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
    L = r.layout; publish(); report('arranged', L); say(what);
    requestAnimationFrame(() => requestAnimationFrame(place));
    // Re-sync boxes once the 200 ms squeeze transition and post-animation content measurement settle.
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(place, 260);
    return true;
  }

  // ---------- the layer: one handle box per piece, landing outline, corner anchor, draw action, swap offer
  function build() {
    const g = grid(); if (!g || !L) return;
    layer?.remove();
    layer = document.createElement('div'); layer.className = 'k-arrange'; layer.setAttribute('aria-label', 'Arranging');
    layer.innerHTML =
      `<div class="k-arrange-land" hidden><span></span></div>` +
      `<div class="k-arrange-anchor" hidden></div>` +
      `<button type="button" class="k-arrange-draw" hidden>Draw new position</button>` +
      `<button type="button" class="k-arrange-swap" hidden></button>`;
    for (const id of L.order) {
      if (!L.placed[id] || !ID.test(id)) continue;
      const h = document.createElement('div');
      h.className = 'k-arrange-box'; h.dataset.id = id; h.tabIndex = 0; h.setAttribute('role', 'button');
      h.setAttribute('aria-label', `${titleOf(id)}. Drag or use the arrow keys to move; Shift with arrows to resize; D to draw a new position; Alt for small steps.`);
      h.innerHTML = `<span class="k-arrange-name">${escapeHtml(titleOf(id))}</span><i data-edge="e"></i><i data-edge="s"></i><i data-edge="se"></i>`;
      h.addEventListener('pointerdown', (e) => start(e, id, (e.target as HTMLElement).dataset.edge));
      h.addEventListener('keydown', (e) => key(e, id));
      h.addEventListener('focus', () => select(id));
      layer.append(h);
    }
    const drawBtn = layer.querySelector<HTMLButtonElement>('.k-arrange-draw')!;
    drawBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    drawBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!selected) return;
      if (drawMode || corner) cancelDraw('Cancelled drawing.');
      else enterDrawMode(selected, false);
    });
    layer.addEventListener('pointerdown', (e) => { if (e.target === layer || drawMode) draw(e); });
    layer.addEventListener('pointermove', onHoverCorner);
    g.append(layer); place();
  }

  function place() {
    if (!layer) return;
    for (const h of layer.querySelectorAll<HTMLElement>('.k-arrange-box')) {
      const a = area(h.dataset.id!); if (!a) continue;
      Object.assign(h.style, { left: a.style.left, top: a.style.top, width: a.style.width, height: a.style.height || `${a.offsetHeight}px` });
    }
    placeDrawBtn();
  }

  function placeDrawBtn() {
    const btn = layer?.querySelector<HTMLButtonElement>('.k-arrange-draw');
    if (!btn) return;
    const a = selected ? area(selected) : null;
    if (!a || !selected) { btn.hidden = true; return; }
    const left = parseFloat(a.style.left) || 0;
    const top = parseFloat(a.style.top) || 0;
    const width = parseFloat(a.style.width) || a.offsetWidth;
    const active = drawMode || !!corner;
    btn.hidden = false;
    btn.textContent = active ? 'Cancel draw' : 'Draw new position';
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    Object.assign(btn.style, { left: `${left + width - 10}px`, top: `${top - 10}px` });
  }

  function select(id: string) {
    if (selected !== id) {
      clearDrawState();
      say(`${titleOf(id)} selected · drag on empty dots or press D to draw its new place`);
    }
    selected = id;
    layer?.querySelectorAll('.k-arrange-box').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.id === id));
    placeDrawBtn();
  }

  // status goes to the builder's frame header (outside the app), never as text over the app's own content
  function say(text: string) { report('arrange_status', text); }

  function land(x: number, y: number, w: number, h: number, ok: boolean, label: string) {
    const el = layer?.querySelector<HTMLElement>('.k-arrange-land'); if (!el) return;
    const u = unit(), gp = gap();
    el.hidden = false; el.classList.toggle('bad', !ok);
    Object.assign(el.style, { left: `${x * u}px`, top: `${y * u}px`, width: `${Math.max(4, w * u - gp)}px`, height: `${Math.max(4, h * u - gp)}px` });
    el.querySelector('span')!.textContent = label;
  }
  const unland = () => { const el = layer?.querySelector<HTMLElement>('.k-arrange-land'); if (el) el.hidden = true; };

  function showAnchor(pt: Point | null) {
    const el = layer?.querySelector<HTMLElement>('.k-arrange-anchor'); if (!el) return;
    if (!pt) { el.hidden = true; return; }
    const u = unit(), gp = gap();
    el.hidden = false;
    Object.assign(el.style, { left: `${pt.x * u - gp / 2}px`, top: `${pt.y * u - gp / 2}px` });
  }

  function clearDrawState() {
    drawMode = false; corner = null; kbdCursor = null;
    layer?.removeAttribute('data-drawing');
    grid()?.removeAttribute('data-fine');
    unland(); showAnchor(null); placeDrawBtn();
  }

  function cancelDraw(msg?: string) {
    const id = selected;
    clearDrawState();
    if (msg) say(msg);
    if (id) requestAnimationFrame(() => layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${id}"]`)?.focus());
  }

  function enterDrawMode(id: string, keyboard: boolean) {
    if (!L?.placed[id]) return;
    drawMode = true; corner = null;
    layer?.setAttribute('data-drawing', id);
    placeDrawBtn();
    if (keyboard) {
      const p = L.placed[id];
      kbdCursor = { x: p.x, y: p.y };
      showAnchor(kbdCursor);
      say(`Draw ${titleOf(id)} · arrows move start corner · Enter sets it · Esc cancels`);
    } else {
      kbdCursor = null;
      showAnchor(null);
      say(`Draw new position for ${titleOf(id)} · drag across the dots or click two corners · Esc cancels`);
    }
  }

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
    if (!L || e.button !== 0 || drawMode) return;
    e.preventDefault(); select(id);
    const box = e.currentTarget as HTMLElement; box.setPointerCapture(e.pointerId); box.classList.add('dragging');
    const drawBtn = layer?.querySelector<HTMLElement>('.k-arrange-draw'); if (drawBtn) drawBtn.hidden = true;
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
      box.classList.remove('dragging'); box.style.transform = ''; unland(); clearTimeout(pause); grid()?.removeAttribute('data-fine'); placeDrawBtn();
      if (fitAt) { const pt = fitAt; clearFit(); apply(move(L!, id, pt, { fine: true }), `Fitted ${titleOf(id)} into the gap.`); return; }
      const moved = at.x !== p.x || at.y !== p.y || at.w !== p.w || at.h !== p.h;
      if (!target || !moved) return;
      apply(target, edge ? `${titleOf(id)} is now ${cells(at.w)} × ${cells(at.h)}.` : `Moved ${titleOf(id)}.`, (r) => {
        say(r.blockers?.length ? `${titleOf(r.blockers[0])} is in the way.` : r.message);
        const other = r.swapOffer ?? (r.blockers?.length === 1 ? r.blockers[0] : undefined);
        if (!edge && other) offerSwap(id, other, at.x, at.y);
      });
    };
    const onCancel = () => { clearFit(); box.style.transform = ''; box.classList.remove('dragging'); unland(); placeDrawBtn(); box.removeEventListener('pointermove', onMove); box.removeEventListener('pointerup', onUp); };
    box.addEventListener('pointermove', onMove); box.addEventListener('pointerup', onUp); box.addEventListener('pointercancel', onCancel);
  }

  // ---------- draw a new place (decided: "Draw new position" with generous snapping, size shown, two-corner click, keyboard)
  // Select a piece, then drag across empty dots (or click "Draw new position" / press D to draw anywhere on the grid).
  // A click without dragging sets corner 1 and previews live until the opposite corner is clicked.
  function pointAt(cx: number, cy: number, fine: boolean): Point {
    const g = grid()!.getBoundingClientRect(), u = unit(), s = fine ? 1 : 4;
    return {
      x: Math.max(0, Math.min(48, Math.round((cx - g.left) / u / s) * s)),
      y: Math.max(0, Math.round((cy - g.top) / u / s) * s),
    };
  }

  function evaluateRect(id: string, a: Point, b: Point): { rect: { x: number; y: number; w: number; h: number }; result: Result } | undefined {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    if (w < 1 || h < 1) { unland(); return undefined; }
    const next = structuredClone(L!); next.placed[id] = { id, x, y, w, h, pinned: true };
    const issues = validate(next).filter((i) => i.ids.includes(id));
    const blockers = issues.filter((i) => i.reason === 'overlap').flatMap((i) => i.ids).filter((x2) => x2 !== id);
    const plain = issues[0]?.reason === 'too_small' ? `${titleOf(id)} needs more room than that.` : issues[0]?.reason === 'outside' ? 'That’s outside the grid.' : issues[0]?.message;
    const result: Result = issues.length
      ? { ok: false, reason: issues[0].reason === 'overlap' ? 'occupied' : issues[0].reason === 'too_small' ? 'too_small' : 'outside', message: plain, blockers } as Result
      : { ok: true, layout: next };
    land(x, y, w, h, result.ok, result.ok ? `${cells(w)} × ${cells(h)}` : blockers.length ? `${titleOf(blockers[0])} is in the way` : issues[0].reason === 'too_small' ? `Too small for ${titleOf(id)}` : 'Outside the grid');
    return { rect: { x, y, w, h }, result };
  }

  function commitDraw(id: string, a: Point, b: Point) {
    const ev = evaluateRect(id, a, b);
    clearDrawState();
    if (!ev) return;
    apply(ev.result, `${titleOf(id)} now fills the area you drew.`, (fail) => {
      say(fail.blockers?.length ? `${titleOf(fail.blockers[0])} is in the way.` : fail.message);
      if (fail.blockers?.length === 1) offerSwap(id, fail.blockers[0], ev.rect.x, ev.rect.y);
    });
  }

  // Live preview between corner 1 and the pointer during click-two-corners
  function onHoverCorner(ev: PointerEvent) {
    if (!L || !selected || !corner || ev.buttons) return;
    grid()?.toggleAttribute('data-fine', ev.altKey);
    evaluateRect(selected, corner, pointAt(ev.clientX, ev.clientY, ev.altKey));
  }

  function draw(e: PointerEvent) {
    if (!L || !selected || e.button !== 0) { if (!selected) say('Select a piece first, then draw its new place on the dots.'); return; }
    e.preventDefault(); // prevent browser text selection on the landing size badge while dragging
    const id = selected, layerEl = layer!, sx = e.clientX, sy = e.clientY;
    kbdCursor = null;
    const a = corner ?? pointAt(sx, sy, e.altKey);
    let b = a, dragged = false, evaluated: ReturnType<typeof evaluateRect>;
    layerEl.setPointerCapture(e.pointerId); layerEl.style.cursor = 'crosshair';
    const snapSecond = (ev: PointerEvent): Point => {
      const s = ev.altKey ? 1 : 4;
      let pt = pointAt(ev.clientX, ev.clientY, ev.altKey);
      // Generous snapping: if the person clearly dragged (>= 12 px) but rounding collapsed one axis to zero, snap 1 step in the drag direction.
      if (!corner && dragged) {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (pt.x === a.x && Math.abs(dx) >= 12) pt = { ...pt, x: Math.max(0, Math.min(48, a.x + (dx > 0 ? s : -s))) };
        if (pt.y === a.y && Math.abs(dy) >= 12) pt = { ...pt, y: Math.max(0, a.y + (dy > 0 ? s : -s)) };
      }
      return pt;
    };
    const onMove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) >= 8) dragged = true;
      grid()?.toggleAttribute('data-fine', ev.altKey);
      b = snapSecond(ev);
      evaluated = evaluateRect(id, a, b);
    };
    const cleanup = () => {
      layerEl.removeEventListener('pointermove', onMove);
      layerEl.removeEventListener('pointerup', onUp);
      layerEl.removeEventListener('pointercancel', onCancel);
      layerEl.style.cursor = '';
      grid()?.removeAttribute('data-fine');
    };
    const onUp = (ev: PointerEvent) => {
      cleanup();
      b = snapSecond(ev);
      evaluated = evaluateRect(id, a, b);
      if (!evaluated) {
        if (!corner) {
          corner = a; layerEl.setAttribute('data-drawing', id); showAnchor(corner); placeDrawBtn();
          say(`Corner set · click the opposite corner for ${titleOf(id)} · Esc cancels`);
          return;
        }
        clearDrawState();
        return;
      }
      commitDraw(id, a, b);
    };
    const onCancel = () => { cleanup(); clearDrawState(); };
    layerEl.addEventListener('pointermove', onMove);
    layerEl.addEventListener('pointerup', onUp);
    layerEl.addEventListener('pointercancel', onCancel);
  }

  // ---------- keyboard: arrows move, Shift resizes, D draws new position, Alt = quarter steps
  function key(e: KeyboardEvent, id: string) {
    if (!L || drawMode) return;
    if (e.key.toLowerCase() === 'd' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); select(id); enterDrawMode(id, true); return;
    }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const s = e.altKey ? 1 : 4, p = L.placed[id];
    const nw = Math.max(s, p.w + d[0] * s), nh = Math.max(s, p.h + d[1] * s);
    const r = e.shiftKey ? resize(L, id, { w: nw, h: nh }, { fine: s === 1 })
      : move(L, id, { x: Math.max(0, p.x + d[0] * s), y: Math.max(0, p.y + d[1] * s) }, { fine: s === 1 });
    apply(r, e.shiftKey ? `${titleOf(id)} is now ${cells(nw)} × ${cells(nh)}.` : `Moved ${titleOf(id)}.`,
      (fail) => say(fail.blockers?.length ? `${titleOf(fail.blockers[0])} is in the way.` : fail.message));
    requestAnimationFrame(() => layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${id}"]`)?.focus());
  }

  function onKey(e: KeyboardEvent) {
    if (!L) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault(); const prev = undo.pop(); if (!prev) { say('Nothing to undo.'); return; }
      clearDrawState();
      L = prev; publish(); report('arranged', L); say('Undone.');
      requestAnimationFrame(() => requestAnimationFrame(place));
      clearTimeout(settleTimer); settleTimer = window.setTimeout(place, 260);
      return;
    }
    if (e.key === 'Escape' && (drawMode || corner)) {
      e.preventDefault(); e.stopPropagation();
      cancelDraw('Cancelled drawing.');
      return;
    }
    if (!drawMode || !selected) return;
    const id = selected, p = L.placed[id]; if (!p) return;
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (d) {
      e.preventDefault();
      const s = e.altKey ? 1 : 4;
      grid()?.toggleAttribute('data-fine', e.altKey);
      if (!kbdCursor) kbdCursor = corner ? { ...corner } : { x: p.x, y: p.y };
      kbdCursor = { x: Math.max(0, Math.min(48, kbdCursor.x + d[0] * s)), y: Math.max(0, kbdCursor.y + d[1] * s) };
      if (!corner) showAnchor(kbdCursor);
      else evaluateRect(id, corner, kbdCursor);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      if (!kbdCursor) return;
      e.preventDefault();
      if (!corner) {
        corner = { ...kbdCursor }; showAnchor(corner);
        // Start opposite corner at a sensible initial size so the user sees the box right away.
        const sx = corner.x + Math.max(4, Math.min(p.w, 48 - corner.x));
        kbdCursor = { x: sx > corner.x ? sx : Math.max(0, corner.x - 4), y: corner.y + Math.max(4, p.h) };
        evaluateRect(id, corner, kbdCursor);
        say(`Corner set · arrows size ${titleOf(id)} · Enter applies · Esc cancels`);
      } else {
        commitDraw(id, corner, kbdCursor);
        requestAnimationFrame(() => layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${id}"]`)?.focus());
      }
    }
  }

  function end() {
    clearTimeout(settleTimer); clearTimeout(offerTimer);
    clearDrawState();
    L = undefined; undo = []; selected = undefined; layer?.remove(); layer = undefined;
    grid()?.removeAttribute('data-arranging'); publish(); document.removeEventListener('keydown', onKey);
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
      publish(); document.addEventListener('keydown', onKey); window.addEventListener('resize', place);
      requestAnimationFrame(() => requestAnimationFrame(build));
    }
  };
}

function escapeHtml(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
