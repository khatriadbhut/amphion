// Builder → app commands, over the original private port only (never window messages).
//   highlight {id}      scroll to a piece and outline it briefly (answers point at the app)
//   arrange {layout}    start arranging with this layout; arrange {} ends it (the builder saves or discards)
//
// Arranging (decided: layout engine item 11, ADOPTED dot grid; product view in docs/DECISIONS.md):
//   - Piece first: pick a piece (it lifts slightly), drag it, resize edges/corner, or draw a new area on the dots
//     (drag on empty dots, click "Draw new position", click two corners, or press D with keyboard).
//   - Area first: drag or click two corners on empty dots with nothing selected to pin a target area on the grid,
//     then click any piece (or drag a piece into it) to pop and squeeze it right in.
//   - Smooth ~230 ms interruptible squeeze/fit animations (respecting reduced motion), exact column/row hints,
//     validated Swap with dual-destination hover preview, Undo/Redo (⌘Z / ⇧⌘Z), and "Update reading order"
//     when a move changes visual top-to-bottom order.
// The kit's grid owns positions; this layer only sends it the arranging layout ('amphion:layout').

import { findFit, minimumSize, move, resize, swap, validate, type Layout, type Point, type Result } from '../shared/layout/index.js';

const ID = /^[a-z][a-z0-9_]{0,47}$/;
interface Rect { x: number; y: number; w: number; h: number }

export function builderControls(send: (message: unknown) => void) {
  const report = (event: string, value: unknown) => send({ amphion: 1, kind: 'report', event, value });
  let L: Layout | undefined;
  let undo: Layout[] = [];
  let redo: Layout[] = [];
  let layer: HTMLDivElement | undefined;
  let selected: string | undefined;
  let offerTimer = 0;
  let orderTimer = 0;
  let settleTimer = 0;

  // Draw-area state:
  //   drawMode  = explicit "Draw new position" / keyboard D mode (draws over any dots, including own footprint)
  //   corner    = corner 1 set in click-two-corners (for either a selected piece or area-first)
  //   kbdCursor = active keyboard corner cursor
  //   pinnedArea = area-first selection waiting for a piece to be clicked or dragged into it
  let drawMode = false;
  let corner: Point | null = null;
  let kbdCursor: Point | null = null;
  let pinnedArea: Rect | null = null;

  const grid = () => document.querySelector<HTMLElement>('.k-grid-squares');
  const unit = () => Number(grid()?.dataset.unit) || 0;
  const gap = () => Number(grid()?.dataset.gap) || 16;
  const area = (id: string) => grid()?.querySelector<HTMLElement>(`[data-area="${id}"]`) ?? null;
  const titleOf = (id: string) => area(id)?.querySelector('.k-title')?.textContent?.trim() || id.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
  const cells = (n: number) => { const q = Math.round(n) / 4; return Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0$/, ''); };
  const publish = () => window.dispatchEvent(new CustomEvent('amphion:layout', { detail: L ? structuredClone(L) : null }));
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function sizeDeficit(id: string, w: number, h: number): string {
    const min = minimumSize(L?.pieces?.[id]);
    const dw = Math.max(0, min.w - w), dh = Math.max(0, min.h - h);
    const parts: string[] = [];
    if (dw > 0) parts.push(`${cells(dw)} more ${dw === 4 ? 'column' : 'columns'}`);
    if (dh > 0) parts.push(`${cells(dh)} more ${dh === 4 ? 'row' : 'rows'}`);
    return parts.length ? `Needs ${parts.join(', ')}` : `Too small for ${titleOf(id)}`;
  }

  function visualOrder(layout: Layout): string[] {
    return [...layout.order].sort((a, b) => {
      const pa = layout.placed[a], pb = layout.placed[b];
      if (!pa || !pb) return 0;
      return (pa.y - pb.y) || (pa.x - pb.x);
    });
  }

  function settlePulse(ids: string[]) {
    const delay = reducedMotion() ? 0 : 210;
    window.setTimeout(() => {
      for (const id of ids) {
        const el = area(id); if (!el) continue;
        el.classList.remove('k-settled');
        void el.offsetWidth;
        el.classList.add('k-settled');
        window.setTimeout(() => el.classList.remove('k-settled'), 420);
      }
    }, delay);
  }

  function syncReadingOrderOffer() {
    const btn = layer?.querySelector<HTMLButtonElement>('.k-arrange-order');
    if (!btn || !L) return;
    const vis = visualOrder(L);
    const changed = vis.some((id, i) => id !== L!.order[i]);
    clearTimeout(orderTimer);
    if (!changed) { btn.hidden = true; return; }
    btn.hidden = false;
    btn.onclick = () => {
      btn.hidden = true;
      const next = structuredClone(L!);
      next.order = visualOrder(next);
      apply({ ok: true, layout: next }, 'Updated phone and keyboard reading order.', undefined, { skipOrderOffer: true });
    };
    orderTimer = window.setTimeout(() => { btn.hidden = true; }, 7000);
  }

  function apply(
    r: Result,
    what: string,
    onFail?: (r: Extract<Result, { ok: false }>) => void,
    opts?: { pulse?: string[]; skipOrderOffer?: boolean },
  ) {
    if (!r.ok) { onFail?.(r); return false; }
    undo.push(structuredClone(L!)); if (undo.length > 50) undo.shift();
    redo = [];
    L = r.layout; publish(); report('arranged', L); say(what);
    hideSwap();
    requestAnimationFrame(() => requestAnimationFrame(place));
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(place, 290);
    if (opts?.pulse?.length) settlePulse(opts.pulse);
    if (!opts?.skipOrderOffer) syncReadingOrderOffer();
    return true;
  }

  // ---------- the layer: piece handles, landing outlines, pinned target area, corner anchor, actions
  function build() {
    const g = grid(); if (!g || !L) return;
    layer?.remove();
    layer = document.createElement('div'); layer.className = 'k-arrange'; layer.setAttribute('aria-label', 'Arranging');
    layer.innerHTML =
      `<div class="k-arrange-target" hidden><span></span></div>` +
      `<div class="k-arrange-land" hidden><span></span></div>` +
      `<div class="k-arrange-peer" hidden><span></span></div>` +
      `<div class="k-arrange-anchor" hidden></div>` +
      `<button type="button" class="k-arrange-draw" hidden>Draw new position</button>` +
      `<button type="button" class="k-arrange-swap" hidden></button>` +
      `<button type="button" class="k-arrange-order" hidden>Update reading order</button>`;
    for (const id of L.order) {
      if (!L.placed[id] || !ID.test(id)) continue;
      const h = document.createElement('div');
      h.className = 'k-arrange-box'; h.dataset.id = id; h.tabIndex = 0; h.setAttribute('role', 'button');
      h.setAttribute('aria-label', `${titleOf(id)}. Drag or use the arrow keys to move; Shift with arrows to resize; D to draw a new position; Alt for small steps.`);
      h.innerHTML = `<span class="k-arrange-name">${escapeHtml(titleOf(id))}</span><i data-edge="e"></i><i data-edge="s"></i><i data-edge="se"></i>`;
      h.addEventListener('pointerdown', (e) => start(e, id, (e.target as HTMLElement).dataset.edge));
      h.addEventListener('pointerenter', () => onHoverPiece(id));
      h.addEventListener('pointerleave', () => onHoverPiece(null));
      h.addEventListener('keydown', (e) => key(e, id));
      h.addEventListener('focus', () => { if (!pinnedArea) select(id); });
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
    const orderBtn = layer.querySelector<HTMLButtonElement>('.k-arrange-order')!;
    orderBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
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
    renderPinnedArea();
  }

  function placeDrawBtn() {
    const btn = layer?.querySelector<HTMLButtonElement>('.k-arrange-draw');
    if (!btn) return;
    const a = selected ? area(selected) : null;
    if (!a || !selected || pinnedArea) { btn.hidden = true; return; }
    const left = parseFloat(a.style.left) || 0;
    const top = parseFloat(a.style.top) || 0;
    const width = parseFloat(a.style.width) || a.offsetWidth;
    const active = drawMode || !!corner;
    btn.hidden = false;
    btn.textContent = active ? 'Cancel draw' : 'Draw new position';
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    Object.assign(btn.style, { left: `${left + width - 10}px`, top: `${top - 10}px` });
  }

  function setAreaLift(id: string | undefined) {
    grid()?.querySelectorAll<HTMLElement>('[data-area][data-selected]').forEach((el) => el.removeAttribute('data-selected'));
    if (id) area(id)?.setAttribute('data-selected', '');
  }

  function select(id: string) {
    if (selected !== id) {
      clearDrawState();
      say(`${titleOf(id)} selected · drag on empty dots or press D to draw its new place`);
    }
    selected = id;
    layer?.querySelectorAll('.k-arrange-box').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.id === id));
    setAreaLift(id);
    placeDrawBtn();
  }

  function deselect() {
    selected = undefined;
    layer?.querySelectorAll('.k-arrange-box.on').forEach((b) => b.classList.remove('on'));
    setAreaLift(undefined);
    placeDrawBtn();
  }

  // status goes to the builder's frame header (outside the app), never as text over the app's own content
  function say(text: string) { report('arrange_status', text); }

  function showLandBox(sel: string, x: number, y: number, w: number, h: number, ok: boolean, label: string) {
    const el = layer?.querySelector<HTMLElement>(sel); if (!el) return;
    const u = unit(), gp = gap();
    el.hidden = false; el.classList.toggle('bad', !ok);
    Object.assign(el.style, { left: `${x * u}px`, top: `${y * u}px`, width: `${Math.max(4, w * u - gp)}px`, height: `${Math.max(4, h * u - gp)}px` });
    el.querySelector('span')!.textContent = label;
  }
  const land = (x: number, y: number, w: number, h: number, ok: boolean, label: string) => showLandBox('.k-arrange-land', x, y, w, h, ok, label);
  const unland = () => {
    const a = layer?.querySelector<HTMLElement>('.k-arrange-land'); if (a) { a.hidden = true; a.classList.remove('fit'); }
    const b = layer?.querySelector<HTMLElement>('.k-arrange-peer'); if (b) b.hidden = true;
  };

  function showAnchor(pt: Point | null) {
    const el = layer?.querySelector<HTMLElement>('.k-arrange-anchor'); if (!el) return;
    if (!pt) { el.hidden = true; return; }
    const u = unit(), gp = gap();
    el.hidden = false;
    Object.assign(el.style, { left: `${pt.x * u - gp / 2}px`, top: `${pt.y * u - gp / 2}px` });
  }

  function renderPinnedArea(state?: { ok?: boolean; label?: string }) {
    const el = layer?.querySelector<HTMLElement>('.k-arrange-target'); if (!el) return;
    if (!pinnedArea) { el.hidden = true; el.classList.remove('ready', 'bad'); return; }
    const u = unit(), gp = gap();
    el.hidden = false;
    el.classList.toggle('ready', state?.ok === true);
    el.classList.toggle('bad', state?.ok === false);
    Object.assign(el.style, {
      left: `${pinnedArea.x * u}px`,
      top: `${pinnedArea.y * u}px`,
      width: `${Math.max(4, pinnedArea.w * u - gp)}px`,
      height: `${Math.max(4, pinnedArea.h * u - gp)}px`,
    });
    el.querySelector('span')!.textContent = state?.label ?? `${cells(pinnedArea.w)} × ${cells(pinnedArea.h)} · pick a piece`;
  }

  function clearPinnedArea() {
    pinnedArea = null;
    renderPinnedArea();
    placeDrawBtn();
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
    clearPinnedArea();
    if (msg) say(msg);
    if (id) requestAnimationFrame(() => layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${id}"]`)?.focus());
  }

  function enterDrawMode(id: string, keyboard: boolean) {
    if (!L?.placed[id]) return;
    clearPinnedArea();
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

  function hideSwap() {
    clearTimeout(offerTimer);
    const b = layer?.querySelector<HTMLButtonElement>('.k-arrange-swap');
    if (b) b.hidden = true;
  }

  function offerSwap(id: string, other: string, x: number, y: number) {
    if (!L) return;
    const sw = swap(L, id, other);
    if (!sw.ok) return; // only offer Swap when both pieces actually fit their exchanged areas
    const b = layer?.querySelector<HTMLButtonElement>('.k-arrange-swap'); if (!b) return;
    const u = unit();
    b.hidden = false; b.textContent = `Swap with ${titleOf(other)}`;
    Object.assign(b.style, { left: `${x * u}px`, top: `${y * u}px` });
    const showPreview = () => {
      const a = sw.layout.placed[id], o = sw.layout.placed[other];
      land(a.x, a.y, a.w, a.h, true, `${titleOf(id)} → ${cells(a.w)} × ${cells(a.h)}`);
      showLandBox('.k-arrange-peer', o.x, o.y, o.w, o.h, true, `${titleOf(other)} → ${cells(o.w)} × ${cells(o.h)}`);
    };
    const clearPreview = () => unland();
    b.onpointerenter = showPreview;
    b.onfocus = showPreview;
    b.onpointerleave = clearPreview;
    b.onblur = clearPreview;
    b.onclick = () => {
      clearPreview(); hideSwap();
      apply(sw, `Swapped ${titleOf(id)} and ${titleOf(other)}.`, undefined, { pulse: [id, other] });
    };
    clearTimeout(offerTimer); offerTimer = window.setTimeout(() => { clearPreview(); b.hidden = true; }, 5000);
  }

  function checkPieceInRect(id: string, rect: Rect): { result: Result; badge: string } {
    const next = structuredClone(L!);
    next.placed[id] = { id, x: rect.x, y: rect.y, w: rect.w, h: rect.h, pinned: true };
    const issues = validate(next).filter((i) => i.ids.includes(id));
    const blockers = issues.filter((i) => i.reason === 'overlap').flatMap((i) => i.ids).filter((x2) => x2 !== id);
    if (!issues.length) return { result: { ok: true, layout: next }, badge: `${cells(rect.w)} × ${cells(rect.h)}` };
    const first = issues[0];
    if (first.reason === 'too_small') {
      const def = sizeDeficit(id, rect.w, rect.h);
      return { result: { ok: false, reason: 'too_small', message: `${titleOf(id)} ${def.toLowerCase()}.`, blockers }, badge: def };
    }
    if (first.reason === 'overlap') {
      const msg = `${titleOf(blockers[0])} is in the way`;
      return { result: { ok: false, reason: 'occupied', message: `${msg}.`, blockers }, badge: msg };
    }
    return { result: { ok: false, reason: 'outside', message: 'That’s outside the grid.', blockers }, badge: 'Outside the grid' };
  }

  function onHoverPiece(id: string | null) {
    if (!pinnedArea || !L) return;
    if (!id) { renderPinnedArea(); return; }
    const check = checkPieceInRect(id, pinnedArea);
    if (check.result.ok) {
      renderPinnedArea({ ok: true, label: `Squeeze ${titleOf(id)} here · ${cells(pinnedArea.w)} × ${cells(pinnedArea.h)}` });
    } else {
      renderPinnedArea({ ok: false, label: `${titleOf(id)}: ${check.badge}` });
    }
  }

  function pointInsidePinned(cx: number, cy: number): boolean {
    if (!pinnedArea) return false;
    const g = grid()!.getBoundingClientRect(), u = unit(), gp = gap();
    const lx = g.left + pinnedArea.x * u, ly = g.top + pinnedArea.y * u;
    const lw = pinnedArea.w * u - gp, lh = pinnedArea.h * u - gp;
    return cx >= lx && cx <= lx + lw && cy >= ly && cy <= ly + lh;
  }

  // Convert a dragged box's translate(dx, dy) into explicit left/top before clearing transform so the
  // subsequent CSS transition glides straight from the release point with zero jump back to origin.
  function releaseDragSmooth(box: HTMLElement, startX: number, startY: number, dxPx: number, dyPx: number) {
    const u = unit();
    box.style.transition = 'none';
    box.style.left = `${startX * u + dxPx}px`;
    box.style.top = `${startY * u + dyPx}px`;
    box.style.transform = '';
    void box.offsetWidth;
    box.style.transition = '';
    box.classList.remove('dragging');
  }

  // ---------- pointer: click to squeeze into pinnedArea, drag to move, edges/corner to resize
  function start(e: PointerEvent, id: string, edge?: string) {
    if (!L || e.button !== 0 || drawMode) return;
    e.preventDefault();
    const hadPinned = !!pinnedArea;
    if (!hadPinned) select(id);
    const box = e.currentTarget as HTMLElement; box.setPointerCapture(e.pointerId); box.classList.add('dragging');
    const drawBtn = layer?.querySelector<HTMLElement>('.k-arrange-draw'); if (drawBtn) drawBtn.hidden = true;
    const p = { ...L.placed[id] }, u = unit(), sx = e.clientX, sy = e.clientY;
    let target: Result | undefined, at = { x: p.x, y: p.y, w: p.w, h: p.h }, dxPx = 0, dyPx = 0, movedPx = 0, overPinned = false;
    let fitAt: Point | null = null, pause = 0;
    const clearFit = () => { clearTimeout(pause); if (fitAt) { fitAt = null; layer?.querySelector('.k-arrange-land')?.classList.remove('fit'); } };
    const step = (ev: PointerEvent) => (ev.altKey ? 1 : 4);
    const snap = (v: number, s: number) => Math.round(v / s) * s;

    const onMove = (ev: PointerEvent) => {
      dxPx = ev.clientX - sx; dyPx = ev.clientY - sy;
      movedPx = Math.max(movedPx, Math.hypot(dxPx, dyPx));
      grid()?.toggleAttribute('data-fine', ev.altKey);
      const s = step(ev), dx = dxPx / u, dy = dyPx / u;
      clearFit();

      // Dragging a piece onto a pinned target area snaps directly into that drawn area
      if (!edge && pinnedArea && pointInsidePinned(ev.clientX, ev.clientY)) {
        overPinned = true;
        box.style.transform = `translate(${dxPx}px, ${dyPx}px)`;
        unland();
        const check = checkPieceInRect(id, pinnedArea);
        target = check.result;
        at = { ...pinnedArea };
        renderPinnedArea({ ok: check.result.ok, label: check.result.ok ? `Release to squeeze ${titleOf(id)} into ${cells(pinnedArea.w)} × ${cells(pinnedArea.h)}` : `${titleOf(id)}: ${check.badge}` });
        return;
      }
      if (overPinned) { overPinned = false; renderPinnedArea(); }

      if (!edge) {
        const x = Math.max(0, Math.min(48 - p.w, snap(p.x + dx, s))), y = Math.max(0, snap(p.y + dy, s));
        at = { x, y, w: p.w, h: p.h }; target = move(L!, id, { x, y }, { fine: s === 1 });
        box.style.transform = `translate(${dxPx}px, ${dyPx}px)`;
      } else {
        const w = edge === 's' ? p.w : Math.max(s, Math.min(48 - p.x, snap(p.w + dx, s)));
        const h = edge === 'e' ? p.h : Math.max(s, snap(p.h + dy, s));
        at = { x: p.x, y: p.y, w, h }; target = resize(L!, id, { w, h }, { fine: s === 1 });
      }
      const ok = !!target?.ok, blockers = !target || target.ok ? [] : target.blockers ?? [];
      const badLabel = !target || target.ok ? ''
        : blockers.length ? `${titleOf(blockers[0])} is in the way`
        : target.reason === 'too_small' ? sizeDeficit(id, at.w, at.h)
        : target.message ?? 'Doesn’t fit here';
      land(at.x, at.y, at.w, at.h, ok, ok ? `${cells(at.w)} × ${cells(at.h)}` : badLabel);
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
      unland(); clearTimeout(pause); grid()?.removeAttribute('data-fine');

      // Area-first click OR drop into pinned target area
      if (!edge && pinnedArea && (movedPx < 6 || overPinned)) {
        const areaRect = { ...pinnedArea };
        const check = checkPieceInRect(id, areaRect);
        if (movedPx >= 6) releaseDragSmooth(box, p.x, p.y, dxPx, dyPx);
        else { box.classList.remove('dragging'); box.style.transform = ''; }
        if (check.result.ok) {
          clearPinnedArea();
          select(id);
          apply(check.result, `${titleOf(id)} now fills the ${cells(areaRect.w)} × ${cells(areaRect.h)} area.`, undefined, { pulse: [id] });
        } else {
          renderPinnedArea({ ok: false, label: `${titleOf(id)}: ${check.badge}` });
          say(check.result.message);
          if (check.result.blockers?.length === 1) offerSwap(id, check.result.blockers[0], areaRect.x, areaRect.y);
          place();
        }
        return;
      }

      if (fitAt) {
        const pt = fitAt; clearFit();
        releaseDragSmooth(box, p.x, p.y, dxPx, dyPx);
        clearPinnedArea();
        apply(move(L!, id, pt, { fine: true }), `Fitted ${titleOf(id)} into the gap.`, undefined, { pulse: [id] });
        return;
      }

      const moved = at.x !== p.x || at.y !== p.y || at.w !== p.w || at.h !== p.h;
      if (!target || !moved) {
        box.classList.remove('dragging'); box.style.transform = '';
        if (hadPinned) renderPinnedArea();
        placeDrawBtn();
        return;
      }
      if (!edge) releaseDragSmooth(box, p.x, p.y, dxPx, dyPx);
      else { box.classList.remove('dragging'); box.style.transform = ''; }
      clearPinnedArea();
      apply(
        target,
        edge ? `${titleOf(id)} is now ${cells(at.w)} × ${cells(at.h)}.` : `Moved ${titleOf(id)}.`,
        (r) => {
          say(r.blockers?.length ? `${titleOf(r.blockers[0])} is in the way.` : r.reason === 'too_small' ? `${titleOf(id)} ${sizeDeficit(id, at.w, at.h).toLowerCase()}.` : r.message);
          const other = r.swapOffer ?? (r.blockers?.length === 1 ? r.blockers[0] : undefined);
          if (!edge && other) offerSwap(id, other, at.x, at.y);
          place();
        },
        { pulse: [id] },
      );
    };

    const onCancel = () => {
      clearFit(); box.style.transform = ''; box.classList.remove('dragging'); unland();
      if (hadPinned) renderPinnedArea();
      placeDrawBtn();
      box.removeEventListener('pointermove', onMove); box.removeEventListener('pointerup', onUp);
    };
    box.addEventListener('pointermove', onMove); box.addEventListener('pointerup', onUp); box.addEventListener('pointercancel', onCancel);
  }

  // ---------- draw a new place (works in BOTH orders: area-first → pick/drag piece, OR piece-first → draw area)
  function pointAt(cx: number, cy: number, fine: boolean): Point {
    const g = grid()!.getBoundingClientRect(), u = unit(), s = fine ? 1 : 4;
    return {
      x: Math.max(0, Math.min(48, Math.round((cx - g.left) / u / s) * s)),
      y: Math.max(0, Math.round((cy - g.top) / u / s) * s),
    };
  }

  function rectFromPoints(a: Point, b: Point): Rect | undefined {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    return w >= 1 && h >= 1 ? { x, y, w, h } : undefined;
  }

  // Validate an area drawn when NO piece is selected yet (checks only grid bounds & overlaps with existing pieces)
  function evaluateAreaOnly(a: Point, b: Point): { rect: Rect; ok: boolean; blocker?: string } | undefined {
    const rect = rectFromPoints(a, b);
    if (!rect) { unland(); return undefined; }
    const hit = L!.order.find((id) => {
      const p = L!.placed[id]; if (!p) return false;
      return rect.x < p.x + p.w && rect.x + rect.w > p.x && rect.y < p.y + p.h && rect.y + rect.h > p.y;
    });
    if (hit) {
      land(rect.x, rect.y, rect.w, rect.h, false, `${titleOf(hit)} is here`);
      return { rect, ok: false, blocker: hit };
    }
    land(rect.x, rect.y, rect.w, rect.h, true, `${cells(rect.w)} × ${cells(rect.h)}`);
    return { rect, ok: true };
  }

  function evaluateRect(id: string, a: Point, b: Point): { rect: Rect; result: Result } | undefined {
    const rect = rectFromPoints(a, b);
    if (!rect) { unland(); return undefined; }
    const { result, badge } = checkPieceInRect(id, rect);
    land(rect.x, rect.y, rect.w, rect.h, result.ok, badge);
    return { rect, result };
  }

  function commitDraw(id: string, a: Point, b: Point) {
    const ev = evaluateRect(id, a, b);
    clearDrawState();
    if (!ev) return;
    apply(
      ev.result,
      `${titleOf(id)} now fills the area you drew.`,
      (fail) => {
        say(fail.blockers?.length ? `${titleOf(fail.blockers[0])} is in the way.` : fail.message);
        if (fail.blockers?.length === 1) offerSwap(id, fail.blockers[0], ev.rect.x, ev.rect.y);
      },
      { pulse: [id] },
    );
  }

  // Live preview between corner 1 and the pointer during click-two-corners
  function onHoverCorner(ev: PointerEvent) {
    if (!L || !corner || ev.buttons) return;
    grid()?.toggleAttribute('data-fine', ev.altKey);
    const b = pointAt(ev.clientX, ev.clientY, ev.altKey);
    if (selected) evaluateRect(selected, corner, b);
    else evaluateAreaOnly(corner, b);
  }

  function draw(e: PointerEvent) {
    if (!L || e.button !== 0) return;
    e.preventDefault(); // prevent browser text selection on the landing size badge while dragging
    const id = selected, layerEl = layer!, sx = e.clientX, sy = e.clientY;
    kbdCursor = null;
    if (!id) clearPinnedArea();
    const a = corner ?? pointAt(sx, sy, e.altKey);
    let b = a, dragged = false;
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
      if (id) evaluateRect(id, a, b);
      else evaluateAreaOnly(a, b);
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
      const rect = rectFromPoints(a, b);
      if (!rect) {
        if (!corner) {
          corner = a; layerEl.setAttribute('data-drawing', id ?? 'area'); showAnchor(corner); placeDrawBtn();
          say(id
            ? `Corner set · click the opposite corner for ${titleOf(id)} · Esc cancels`
            : 'Corner set · click the opposite corner on the dots · Esc cancels');
          return;
        }
        clearDrawState();
        return;
      }
      if (id) {
        commitDraw(id, a, b);
      } else {
        const check = evaluateAreaOnly(a, b);
        clearDrawState();
        if (!check || !check.ok) {
          say(check?.blocker ? `${titleOf(check.blocker)} is in that area.` : 'Pick an empty area on the dots.');
          return;
        }
        pinnedArea = check.rect;
        renderPinnedArea();
        say(`${cells(check.rect.w)} × ${cells(check.rect.h)} area ready · click any piece to squeeze it in, or drag one here · Esc clears`);
      }
    };
    const onCancel = () => { cleanup(); clearDrawState(); };
    layerEl.addEventListener('pointermove', onMove);
    layerEl.addEventListener('pointerup', onUp);
    layerEl.addEventListener('pointercancel', onCancel);
  }

  // ---------- keyboard: arrows move, Shift resizes, D draws new position, Alt = quarter steps
  function key(e: KeyboardEvent, id: string) {
    if (!L || drawMode) return;
    if (pinnedArea && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      const areaRect = { ...pinnedArea };
      const check = checkPieceInRect(id, areaRect);
      if (check.result.ok) {
        clearPinnedArea(); select(id);
        apply(check.result, `${titleOf(id)} now fills the ${cells(areaRect.w)} × ${cells(areaRect.h)} area.`, undefined, { pulse: [id] });
      } else {
        renderPinnedArea({ ok: false, label: `${titleOf(id)}: ${check.badge}` });
        say(check.result.message);
      }
      return;
    }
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
    apply(
      r,
      e.shiftKey ? `${titleOf(id)} is now ${cells(nw)} × ${cells(nh)}.` : `Moved ${titleOf(id)}.`,
      (fail) => say(fail.blockers?.length ? `${titleOf(fail.blockers[0])} is in the way.` : fail.reason === 'too_small' ? `${titleOf(id)} ${sizeDeficit(id, nw, nh).toLowerCase()}.` : fail.message),
      { pulse: [id] },
    );
    requestAnimationFrame(() => layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${id}"]`)?.focus());
  }

  function onKey(e: KeyboardEvent) {
    if (!L) return;
    const mod = e.metaKey || e.ctrlKey;
    // Undo: ⌘Z / Ctrl+Z
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault(); const prev = undo.pop(); if (!prev) { say('Nothing to undo.'); return; }
      clearDrawState(); clearPinnedArea();
      redo.push(structuredClone(L));
      L = prev; publish(); report('arranged', L); say('Undone.');
      hideSwap(); syncReadingOrderOffer();
      requestAnimationFrame(() => requestAnimationFrame(place));
      clearTimeout(settleTimer); settleTimer = window.setTimeout(place, 290);
      return;
    }
    // Redo: ⇧⌘Z / Ctrl+Shift+Z / Ctrl+Y
    if ((mod && e.key.toLowerCase() === 'z' && e.shiftKey) || (e.ctrlKey && e.key.toLowerCase() === 'y')) {
      e.preventDefault(); const next = redo.pop(); if (!next) { say('Nothing to redo.'); return; }
      clearDrawState(); clearPinnedArea();
      undo.push(structuredClone(L));
      L = next; publish(); report('arranged', L); say('Redone.');
      hideSwap(); syncReadingOrderOffer();
      requestAnimationFrame(() => requestAnimationFrame(place));
      clearTimeout(settleTimer); settleTimer = window.setTimeout(place, 290);
      return;
    }
    if (e.key === 'Escape' && (drawMode || corner || pinnedArea)) {
      e.preventDefault(); e.stopPropagation();
      cancelDraw(pinnedArea ? 'Cleared the selected area.' : 'Cancelled drawing.');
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
    clearTimeout(settleTimer); clearTimeout(offerTimer); clearTimeout(orderTimer);
    clearDrawState(); clearPinnedArea(); deselect();
    L = undefined; undo = []; redo = []; layer?.remove(); layer = undefined;
    grid()?.removeAttribute('data-arranging'); publish(); document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', place);
  }

  return (msg: any) => {
    if (msg.action === 'highlight' && typeof msg.id === 'string' && ID.test(msg.id)) {
      const el = area(msg.id); if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'instant' : 'smooth' });
      el.classList.add('k-pointed'); setTimeout(() => el.classList.remove('k-pointed'), 2400);
    }
    if (msg.action === 'arrange') {
      const next = msg.layout?.placed && Array.isArray(msg.layout.order) ? structuredClone(msg.layout) as Layout : undefined;
      if (!next) { end(); return; }
      L = next; undo = []; redo = [];
      grid()?.setAttribute('data-arranging', '');
      publish(); document.addEventListener('keydown', onKey); window.addEventListener('resize', place);
      requestAnimationFrame(() => requestAnimationFrame(build));
    }
  };
}

function escapeHtml(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
