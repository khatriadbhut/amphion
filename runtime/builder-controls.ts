// Builder → app commands, over the original private port only (never window messages).
//   highlight {id}             scroll to a piece and outline it briefly (answers point at the app)
//   arrange {layout}           start arranging with this layout; arrange {} ends it (the builder saves or discards)
//   arrange_action {op,value}  contextual arrange actions from the builder's frame header strip
//
// Arranging (items 4–7 in docs/UI-BUILD.md; locked decisions in docs/DECISIONS.md):
//   - Piece first: click (lifts subtly), drag to move, drag edges/corner to resize, draw on empty dots or press D.
//   - Area first: drag or click two corners on empty dots with nothing selected, then click or drag any piece in.
//   - Multi-select (Shift+click): drag moves the whole group; header offers Align, Equal width, Even spacing, Make section.
//   - Sections: make (asks before including unselected pieces inside), move together, shrink with reflow & restore on
//     widen (auto pieces below shift; hand-placed blockers stop), collapse, rename, ungroup, drag pieces in/out,
//     empty sections stay as a dotted outline until a separate click outside ("Empty section removed. Undo").
//   - Spacing presets (tight/normal/roomy, live hover preview), Tidy up (live preview + Apply/Cancel + one-step Undo),
//     persistent Fine grid toggle (synced with Alt), Sticky bars, Fill remaining height, Undo/Redo (⌘Z / ⇧⌘Z).
// The kit's grid owns positions; this layer only sends it the arranging layout ('amphion:layout').

import {
  addPieceToSection,
  alignPieces,
  autoPlace,
  canBeSticky,
  canFillHeight,
  distributePieces,
  equalWidths,
  findFit,
  growToContent,
  inspectSectionCandidates,
  makeSection,
  minimumSize,
  move,
  moveGroup,
  moveSection,
  removeEmptySection,
  removePieceFromSection,
  renameSection,
  resize,
  resizeSection,
  setSpacing,
  swap,
  syncSectionBounds,
  tidyPreview,
  toggleFillHeight,
  toggleSectionCollapse,
  toggleSticky,
  ungroupSection,
  validate,
  type AlignEdge,
  type Layout,
  type Point,
  type Result,
  type Section,
  type SpacingPreset,
} from '../shared/layout/index.js';

const ID = /^[a-z][a-z0-9_]{0,47}$/;
interface Rect { x: number; y: number; w: number; h: number }
interface ScrollPtr { clientX: number; clientY: number; altKey: boolean }
const SCROLL_EDGE = 64;
const SCROLL_MAX_SPEED = 18;

export function builderControls(send: (message: unknown) => void) {
  const report = (event: string, value: unknown) => send({ amphion: 1, kind: 'report', event, value });
  // Editor zoom keys pressed while focus is inside the app go to the builder, which scales the frame.
  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const step = e.key === '=' || e.key === '+' ? 'in' : e.key === '-' || e.key === '_' ? 'out' : e.key === '0' ? 'reset' : '';
    if (!step) return;
    e.preventDefault(); report('zoom', step);
  }, true);
  let L: Layout | undefined;
  let undo: Layout[] = [];
  let redo: Layout[] = [];
  let layer: HTMLDivElement | undefined;
  let selectedIds: string[] = [];
  let selectedSectionId: string | undefined;
  let finePinned = false;
  let offerTimer = 0;
  let orderTimer = 0;
  let settleTimer = 0;
  let emptyNoticeTimer = 0;
  let emptyRemovedNotice = false;

  // Draw-area & preview state
  let drawMode = false;
  let corner: Point | null = null;
  let kbdCursor: Point | null = null;
  let pinnedArea: Rect | null = null;
  let tidyCandidate: Layout | null = null;
  let pendingSection: { ids: string[]; extra: { id: string; title: string }[] } | null = null;
  let inspecting = false;
  let lastHoveredPiece: string | null = null;
  let codeHoverEl: HTMLElement | null = null;
  let hoverScrollTimer = 0;
  let hoverScrollRaf = 0;

  const stopHoverScroll = () => {
    if (hoverScrollRaf) { cancelAnimationFrame(hoverScrollRaf); hoverScrollRaf = 0; }
  };
  const smoothScrollWindowTo = (targetY: number) => {
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const to = Math.max(0, Math.min(maxY, Math.round(targetY)));
    stopHoverScroll();
    const from = window.scrollY;
    const dist = to - from;
    if (Math.abs(dist) < 2) return;
    if (reducedMotion()) { window.scrollTo(0, to); return; }
    const duration = Math.min(520, Math.max(320, 240 + Math.abs(dist) * 0.22));
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - t, 3.6);
      window.scrollTo(0, from + dist * e);
      if (t < 1) hoverScrollRaf = requestAnimationFrame(step);
      else hoverScrollRaf = 0;
    };
    hoverScrollRaf = requestAnimationFrame(step);
  };
  const onUserWheel = () => { clearTimeout(hoverScrollTimer); stopHoverScroll(); };

  const setCodeHover = (id?: string) => {
    clearTimeout(hoverScrollTimer);
    if (codeHoverEl) { codeHoverEl.classList.remove('k-code-hover'); codeHoverEl = null; }
    if (!id || !ID.test(id)) return;
    const el = area(id); if (!el) return;
    codeHoverEl = el;
    el.classList.add('k-code-hover');
    const r = el.getBoundingClientRect();
    if (r.bottom < 24 || r.top > window.innerHeight - 24) {
      hoverScrollTimer = window.setTimeout(() => {
        if (codeHoverEl !== el) return;
        const cur = el.getBoundingClientRect();
        smoothScrollWindowTo(window.scrollY + cur.top - Math.round(window.innerHeight * 0.18));
      }, 80);
    }
  };
  const onInspectMove = (e: PointerEvent) => {
    if (L) return;
    const next = (e.target as Element | null)?.closest<HTMLElement>('[data-area]')?.dataset.area ?? null;
    const valid = next && ID.test(next) ? next : null;
    if (valid === lastHoveredPiece) return;
    lastHoveredPiece = valid;
    report('hover_piece', valid);
  };
  const onInspectLeave = () => {
    if (lastHoveredPiece === null) return;
    lastHoveredPiece = null;
    report('hover_piece', null);
  };
  const setInspect = (on: boolean) => {
    if (inspecting === on) return;
    inspecting = on;
    if (on) {
      document.addEventListener('pointermove', onInspectMove, { passive: true });
      document.addEventListener('pointerleave', onInspectLeave);
      window.addEventListener('wheel', onUserWheel, { passive: true });
    } else {
      document.removeEventListener('pointermove', onInspectMove);
      document.removeEventListener('pointerleave', onInspectLeave);
      window.removeEventListener('wheel', onUserWheel);
      clearTimeout(hoverScrollTimer);
      stopHoverScroll();
      lastHoveredPiece = null;
      setCodeHover(undefined);
    }
  };

  const selected = () => (selectedIds.length === 1 ? selectedIds[0] : undefined);
  const grid = () => document.querySelector<HTMLElement>('.k-grid-squares');
  const unit = () => Number(grid()?.dataset.unit) || 0;
  const gap = () => Number(grid()?.dataset.gap) || 12;
  const area = (id: string) => grid()?.querySelector<HTMLElement>(`[data-area="${id}"]`) ?? document.querySelector<HTMLElement>(`[data-area="${id}"]`);

  // Single-loop auto-scroll while dragging, resizing or drawing near the top/bottom viewport edge (point 5).
  let scrollRaf = 0;
  let scrollPtr: ScrollPtr | null = null;
  let scrollOnTick: ((ptr: ScrollPtr) => void) | null = null;

  function autoScrollDelta(clientY: number): number {
    const vh = window.innerHeight;
    if (vh <= 0) return 0;
    if (clientY < SCROLL_EDGE) {
      const t = Math.min(1, Math.max(0, (SCROLL_EDGE - clientY) / SCROLL_EDGE));
      return -Math.min(SCROLL_MAX_SPEED, Math.max(1, Math.round(t * t * (SCROLL_MAX_SPEED - 1) + 1)));
    }
    if (clientY > vh - SCROLL_EDGE) {
      const t = Math.min(1, Math.max(0, (clientY - (vh - SCROLL_EDGE)) / SCROLL_EDGE));
      return Math.min(SCROLL_MAX_SPEED, Math.max(1, Math.round(t * t * (SCROLL_MAX_SPEED - 1) + 1)));
    }
    return 0;
  }

  function stepAutoScroll() {
    scrollRaf = 0;
    if (!scrollPtr || !scrollOnTick) return;
    const dy = autoScrollDelta(scrollPtr.clientY);
    if (!dy) return;
    const before = window.scrollY;
    window.scrollBy(0, dy);
    if (window.scrollY !== before) {
      scrollOnTick(scrollPtr);
      scrollRaf = requestAnimationFrame(stepAutoScroll);
    }
  }

  function updateAutoScroll(ptr: ScrollPtr, onTick: (p: ScrollPtr) => void) {
    scrollPtr = { clientX: ptr.clientX, clientY: ptr.clientY, altKey: ptr.altKey };
    scrollOnTick = onTick;
    const dy = autoScrollDelta(ptr.clientY);
    if (dy && !scrollRaf) {
      scrollRaf = requestAnimationFrame(stepAutoScroll);
    } else if (!dy && scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
  }

  function stopAutoScroll() {
    if (scrollRaf) { cancelAnimationFrame(scrollRaf); scrollRaf = 0; }
    scrollPtr = null;
    scrollOnTick = null;
  }
  // piece titles come from the builder (the spec), so pieces with no visible title (stats strips) still get their name
  let titles: Record<string, string> = {};
  const titleOf = (id: string) => titles[id] || area(id)?.querySelector('.k-title')?.textContent?.trim() || id.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
  const cells = (n: number) => { const q = Math.round(n) / 4; return Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0$/, ''); };
  const publish = (overrideLayout: Layout | null | undefined = L) =>
    window.dispatchEvent(new CustomEvent('amphion:layout', { detail: overrideLayout ? structuredClone(overrideLayout) : null }));
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fineActive = (altKey = false) => finePinned || altKey;

  function syncFineAttr(altKey = false) {
    grid()?.toggleAttribute('data-fine', fineActive(altKey));
  }

  function pushState(extra?: { status?: string; layout?: Layout }) {
    if (!L) return;
    const single = selected();
    const sec = selectedSectionId ? L.sections?.find((s) => s.id === selectedSectionId) : undefined;
    report('arrange_state', {
      selected: selectedIds,
      sectionId: sec?.id,
      sectionCollapsed: sec?.collapsed ?? false,
      fine: finePinned,
      spacing: L.spacing ?? 'normal',
      tidyActive: !!tidyCandidate,
      sticky: single ? (L.sticky ?? []).includes(single) : false,
      canSticky: single ? canBeSticky(L, single) : false,
      fillHeight: single ? L.fillHeight === single : false,
      canFillHeight: single ? canFillHeight(L, single) : false,
      canUndo: undo.length > 0,
      canRedo: redo.length > 0,
      promptSection: pendingSection,
      emptyRemoved: emptyRemovedNotice,
      ...(extra?.status !== undefined ? { status: extra.status } : {}),
      ...(extra?.layout !== undefined ? { layout: extra.layout } : {}),
    });
  }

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
    opts?: { pulse?: string[]; skipOrderOffer?: boolean; keepEmptyNotice?: boolean },
  ) {
    if (!r.ok) { onFail?.(r); return false; }
    undo.push(structuredClone(L!)); if (undo.length > 50) undo.shift();
    redo = [];
    tidyCandidate = null;
    pendingSection = null;
    if (!opts?.keepEmptyNotice) { clearTimeout(emptyNoticeTimer); emptyRemovedNotice = false; }
    L = r.layout; publish(L);
    hideSwap();
    renderSections();
    renderTags();
    pushState({ status: what, layout: L });
    requestAnimationFrame(() => requestAnimationFrame(place));
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(place, 290);
    if (opts?.pulse?.length) settlePulse(opts.pulse);
    if (!opts?.skipOrderOffer) syncReadingOrderOffer();
    return true;
  }

  // ---------- the layer: piece handles, section frames (incl. empty dotted outlines), landing outlines, actions
  function build() {
    const g = grid(); if (!g || !L) return;
    layer?.remove();
    layer = document.createElement('div'); layer.className = 'k-arrange'; layer.setAttribute('aria-label', 'Arranging');
    layer.innerHTML =
      `<div class="k-arrange-secs"></div>` +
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
      h.setAttribute('aria-label', `${titleOf(id)}. Drag or use the arrow keys to move; Shift with arrows to resize; Shift+click to multi-select; D to draw a new position; Alt for small steps.`);
      h.innerHTML = `<span class="k-arrange-name">${escapeHtml(titleOf(id))}</span><span class="k-arrange-tags"></span><i data-edge="e"></i><i data-edge="s"></i><i data-edge="se"></i>`;
      h.addEventListener('pointerdown', (e) => start(e, id, (e.target as HTMLElement).dataset.edge));
      h.addEventListener('pointerenter', () => onHoverPiece(id));
      h.addEventListener('pointerleave', () => onHoverPiece(null));
      h.addEventListener('keydown', (e) => key(e, id));
      h.addEventListener('focus', () => { if (!pinnedArea && !selectedIds.includes(id)) selectOnly(id); });
      layer.append(h);
    }
    const drawBtn = layer.querySelector<HTMLButtonElement>('.k-arrange-draw')!;
    drawBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    drawBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = selected(); if (!id) return;
      if (drawMode || corner) cancelDraw('Cancelled drawing.');
      else enterDrawMode(id, false);
    });
    const orderBtn = layer.querySelector<HTMLButtonElement>('.k-arrange-order')!;
    orderBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    layer.addEventListener('pointerdown', (e) => {
      if (e.target === layer || drawMode) {
        if (dismissEmptySectionsOutside(e.clientX, e.clientY)) return;
        draw(e);
      }
    });
    layer.addEventListener('pointermove', onHoverCorner);
    g.append(layer);
    renderSections();
    renderTags();
    place();
    pushState();
  }

  function renderTags() {
    if (!layer || !L) return;
    const stickySet = new Set(L.sticky ?? []);
    for (const h of layer.querySelectorAll<HTMLElement>('.k-arrange-box')) {
      const id = h.dataset.id!;
      const tags = h.querySelector<HTMLElement>('.k-arrange-tags'); if (!tags) continue;
      const list: string[] = [];
      if (stickySet.has(id)) list.push('Sticky');
      if (L.fillHeight === id) list.push('Fill height');
      tags.innerHTML = list.map((t) => `<span class="k-arrange-tag">${t}</span>`).join('');
    }
  }

  function renderSections() {
    const host = layer?.querySelector<HTMLElement>('.k-arrange-secs');
    if (!host || !L) return;
    host.replaceChildren();
    const u = unit(), gp = gap();
    for (const sec of L.sections ?? []) {
      const empty = sec.pieceIds.length === 0;
      const el = document.createElement('div');
      el.className = `k-arrange-sec${empty ? ' empty' : ''}${selectedSectionId === sec.id ? ' on' : ''}`;
      el.dataset.sec = sec.id;
      const memberAreas = !empty ? sec.pieceIds.map((id) => area(id)).filter((a): a is HTMLElement => !!a && !a.hidden) : [];
      const liveFrame = !empty ? grid()?.querySelector<HTMLElement>(`.k-sec-frame[data-section="${sec.id}"]`) : null;
      let left = sec.x * u - 8;
      let top = sec.y * u - 28;
      let w = sec.w * u - gp + 16;
      let h = sec.collapsed ? 32 : sec.h * u - gp + 36;
      if (liveFrame) {
        left = parseFloat(liveFrame.style.left);
        top = parseFloat(liveFrame.style.top);
        w = parseFloat(liveFrame.style.width);
        h = sec.collapsed ? 32 : parseFloat(liveFrame.style.height);
      } else if (memberAreas.length) {
        const minL = Math.min(...memberAreas.map((a) => parseFloat(a.style.left) || 0));
        const minT = Math.min(...memberAreas.map((a) => parseFloat(a.style.top) || 0));
        const maxR = Math.max(...memberAreas.map((a) => (parseFloat(a.style.left) || 0) + (parseFloat(a.style.width) || 0)));
        const maxB = Math.max(...memberAreas.map((a) => (parseFloat(a.style.top) || 0) + (parseFloat(a.style.height) || 0)));
        left = minL - 8;
        top = minT - 28;
        w = maxR - minL + 16;
        h = sec.collapsed ? 32 : maxB - minT + 36;
      }
      Object.assign(el.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
      el.innerHTML =
        `<div class="k-arrange-sec-bar">` +
        `<span class="k-arrange-sec-title" title="Double-click to rename">${escapeHtml(sec.title || 'Section')}</span>` +
        (empty
          ? `<span class="k-arrange-sec-hint">Empty · drop a piece here, or click outside to remove</span>`
          : sec.collapsed
            ? `<span class="k-arrange-sec-hint">${sec.pieceIds.length} ${sec.pieceIds.length === 1 ? 'piece' : 'pieces'}</span>`
            : '') +
        `</div>` +
        (empty ? '' : `<i data-sec-edge="e" title="Drag to resize section"></i>`);
      const bar = el.querySelector<HTMLElement>('.k-arrange-sec-bar')!;
      bar.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement).tagName === 'INPUT') return;
        startSectionDrag(e, sec.id);
      });
      const titleEl = el.querySelector<HTMLElement>('.k-arrange-sec-title')!;
      titleEl.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        startRenameSection(sec.id, titleEl);
      });
      const edge = el.querySelector<HTMLElement>('i[data-sec-edge="e"]');
      edge?.addEventListener('pointerdown', (e) => startSectionResize(e, sec.id));
      host.append(el);
    }
  }

  function startRenameSection(secId: string, titleEl: HTMLElement) {
    if (!L) return;
    const sec = L.sections?.find((s) => s.id === secId); if (!sec) return;
    const inp = document.createElement('input');
    inp.value = sec.title ?? '';
    inp.maxLength = 60;
    inp.style.cssText = 'font:inherit;color:var(--ink);background:var(--page);border:1px solid var(--accent);border-radius:4px;padding:0 4px;height:18px;width:140px;outline:none;';
    titleEl.replaceWith(inp);
    inp.focus(); inp.select();
    const commit = () => {
      apply(renameSection(L!, secId, inp.value), `Renamed section to ${inp.value.trim() || 'Section'}.`, undefined, { skipOrderOffer: true });
    };
    inp.addEventListener('blur', commit, { once: true });
    inp.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') inp.blur();
      if (ev.key === 'Escape') { inp.removeEventListener('blur', commit); renderSections(); }
    });
  }

  // Empty-section rule (user L5021 + Astra review 24):
  // Dragging/dropping NEVER removes an empty section. It disappears only on a separate click OUTSIDE it
  // after the drag ends, showing "Empty section removed. Undo".
  function dismissEmptySectionsOutside(cx: number, cy: number): boolean {
    if (!L?.sections?.length) return false;
    const empties = L.sections.filter((s) => s.pieceIds.length === 0);
    if (!empties.length) return false;
    const g = grid()!.getBoundingClientRect(), u = unit(), gp = gap();
    const toRemove = empties.filter((s) => {
      const lx = g.left + s.x * u - 8, ly = g.top + s.y * u - 28;
      const lw = s.w * u - gp + 16, lh = s.h * u - gp + 36;
      return !(cx >= lx && cx <= lx + lw && cy >= ly && cy <= ly + lh);
    });
    if (!toRemove.length) return false;
    let cur = L;
    for (const s of toRemove) {
      const r = removeEmptySection(cur, s.id);
      if (r.ok) cur = r.layout;
    }
    if (cur === L) return false;
    emptyRemovedNotice = true;
    clearTimeout(emptyNoticeTimer);
    emptyNoticeTimer = window.setTimeout(() => { emptyRemovedNotice = false; pushState(); }, 7000);
    apply({ ok: true, layout: cur }, 'Empty section removed. Undo restores it.', undefined, { skipOrderOffer: true, keepEmptyNotice: true });
    return true;
  }

  function place() {
    if (!layer || !L) return;
    const hidden = new Set<string>();
    for (const s of L.sections ?? []) if (s.collapsed) s.pieceIds.forEach((id) => hidden.add(id));
    for (const h of layer.querySelectorAll<HTMLElement>('.k-arrange-box')) {
      const id = h.dataset.id!;
      const a = area(id);
      h.hidden = hidden.has(id);
      if (!a || h.hidden) continue;
      Object.assign(h.style, { left: a.style.left, top: a.style.top, width: a.style.width, height: a.style.height || `${a.offsetHeight}px` });
    }
    renderSections();
    placeDrawBtn();
    renderPinnedArea();
  }

  function placeDrawBtn() {
    const btn = layer?.querySelector<HTMLButtonElement>('.k-arrange-draw');
    if (!btn) return;
    const id = selected();
    const a = id ? area(id) : null;
    if (!a || !id || pinnedArea || a.hidden) { btn.hidden = true; return; }
    const left = parseFloat(a.style.left) || 0;
    const top = parseFloat(a.style.top) || 0;
    const width = parseFloat(a.style.width) || a.offsetWidth;
    const active = drawMode || !!corner;
    btn.hidden = false;
    btn.textContent = active ? 'Cancel draw' : 'Draw new position';
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    Object.assign(btn.style, { left: `${left + width - 10}px`, top: `${top - 10}px` });
  }

  function syncSelectionVisuals(status?: string) {
    grid()?.querySelectorAll<HTMLElement>('[data-area][data-selected]').forEach((el) => el.removeAttribute('data-selected'));
    const multi = selectedIds.length > 1;
    const set = new Set(selectedIds);
    layer?.querySelectorAll<HTMLElement>('.k-arrange-box').forEach((b) => {
      const on = set.has(b.dataset.id!);
      b.classList.toggle('on', on && !multi);
      b.classList.toggle('multi', on && multi);
    });
    if (selectedIds.length === 1) area(selectedIds[0])?.setAttribute('data-selected', '');
    layer?.querySelectorAll<HTMLElement>('.k-arrange-sec').forEach((s) => s.classList.toggle('on', s.dataset.sec === selectedSectionId));
    placeDrawBtn();
    pushState(status !== undefined ? { status } : undefined);
  }

  function selectOnly(id: string) {
    selectedSectionId = undefined;
    pendingSection = null;
    let status: string | undefined;
    if (selectedIds.length !== 1 || selectedIds[0] !== id) {
      clearDrawState();
      status = `${titleOf(id)} selected · drag on empty dots or press D to draw its new place`;
    }
    selectedIds = [id];
    syncSelectionVisuals(status);
  }

  function toggleMultiSelect(id: string) {
    selectedSectionId = undefined;
    pendingSection = null;
    clearDrawState();
    clearPinnedArea();
    if (selectedIds.includes(id)) selectedIds = selectedIds.filter((x) => x !== id);
    else selectedIds = [...selectedIds, id];
    const status = selectedIds.length > 1
      ? `${selectedIds.length} pieces selected · drag together, align, or Make section`
      : selectedIds.length === 1
        ? `${titleOf(selectedIds[0])} selected · drag on empty dots or press D to draw its new place`
        : 'Selection cleared.';
    syncSelectionVisuals(status);
  }

  function selectSection(secId: string) {
    clearDrawState(); clearPinnedArea();
    selectedIds = [];
    selectedSectionId = secId;
    const sec = L?.sections?.find((s) => s.id === secId);
    syncSelectionVisuals(`${sec?.title || 'Section'} selected · drag header to move, right edge to resize`);
  }

  function deselect() {
    selectedIds = [];
    selectedSectionId = undefined;
    pendingSection = null;
    syncSelectionVisuals();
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
    syncFineAttr(false);
    unland(); showAnchor(null); placeDrawBtn();
  }

  function cancelDraw(msg?: string) {
    const id = selected();
    clearDrawState();
    clearPinnedArea();
    if (tidyCandidate) { tidyCandidate = null; publish(L); requestAnimationFrame(() => requestAnimationFrame(place)); }
    if (msg) say(msg);
    pushState();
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
    if (!sw.ok) return;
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
    b.onpointerenter = showPreview; b.onfocus = showPreview;
    b.onpointerleave = clearPreview; b.onblur = clearPreview;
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
    if (!issues.length) return { result: { ok: true, layout: syncSectionBounds(next) }, badge: `${cells(rect.w)} × ${cells(rect.h)}` };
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

  /** Updates section membership when a piece is dragged into or out of a section. Never deletes an empty section on drop. */
  function syncPieceSectionMembership(next: Layout, id: string): { layout: Layout; note?: string } {
    const secs = next.sections ?? [];
    if (!secs.length) return { layout: next };
    const p = next.placed[id]; if (!p) return { layout: next };
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    const current = secs.find((s) => s.pieceIds.includes(id));
    const landedIn = secs.find((s) => cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h);

    if (current && (!landedIn || landedIn.id !== current.id)) {
      const rem = removePieceFromSection(next, current.id, id);
      if (rem.ok) {
        next = rem.layout;
        if (landedIn) {
          const added = addPieceToSection(next, landedIn.id, id);
          if (added.ok) return { layout: added.layout, note: `Moved ${titleOf(id)} into ${landedIn.title || 'section'}.` };
        }
        return {
          layout: next,
          note: rem.becameEmpty
            ? `${current.title || 'Section'} is empty · drop a piece back in, or click outside to remove it.`
            : `Removed ${titleOf(id)} from ${current.title || 'section'}.`,
        };
      }
    } else if (!current && landedIn) {
      const added = addPieceToSection(next, landedIn.id, id);
      if (added.ok) return { layout: added.layout, note: `Added ${titleOf(id)} to ${landedIn.title || 'section'}.` };
    }
    return { layout: syncSectionBounds(next) };
  }

  // ---------- section drag-move & right-edge resize ----------

  function startSectionDrag(e: PointerEvent, secId: string) {
    if (!L || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    selectSection(secId);
    const sec = L.sections?.find((s) => s.id === secId); if (!sec) return;
    const bar = e.currentTarget as HTMLElement;
    bar.setPointerCapture(e.pointerId);
    const u = unit(), sx = e.clientX, sy = e.clientY, startScrollY = window.scrollY;
    let target: Result | undefined, at = { x: sec.x, y: sec.y };
    const updateSectionMove = (ev: ScrollPtr) => {
      syncFineAttr(ev.altKey);
      const fine = fineActive(ev.altKey), s = fine ? 1 : 4;
      const dyPx = (ev.clientY - sy) + (window.scrollY - startScrollY);
      const nx = Math.max(0, Math.min(48 - sec.w, Math.round((sec.x + (ev.clientX - sx) / u) / s) * s));
      const ny = Math.max(0, Math.round((sec.y + dyPx / u) / s) * s);
      at = { x: nx, y: ny };
      target = moveSection(L!, secId, at, { fine });
      const blockers = !target.ok ? target.blockers ?? [] : [];
      land(nx, ny, sec.w, sec.h, target.ok, target.ok ? `${sec.title || 'Section'} · ${cells(sec.w)} × ${cells(sec.h)}` : blockers.length ? `${titleOf(blockers[0])} is in the way` : target.message);
    };
    const onMove = (ev: PointerEvent) => {
      updateSectionMove(ev);
      updateAutoScroll(ev, updateSectionMove);
    };
    const cleanup = () => {
      stopAutoScroll();
      bar.removeEventListener('pointermove', onMove); bar.removeEventListener('pointerup', onUp); bar.removeEventListener('pointercancel', onCancel);
      unland(); syncFineAttr(false);
    };
    const onUp = () => {
      cleanup();
      if (!target || (at.x === sec.x && at.y === sec.y)) return;
      apply(target, `Moved ${sec.title || 'section'}.`, (r) => say(r.blockers?.length ? `${titleOf(r.blockers[0])} is in the way.` : r.message), { pulse: sec.pieceIds });
    };
    const onCancel = () => cleanup();
    bar.addEventListener('pointermove', onMove); bar.addEventListener('pointerup', onUp); bar.addEventListener('pointercancel', onCancel);
  }

  function startSectionResize(e: PointerEvent, secId: string) {
    if (!L || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    selectSection(secId);
    const sec = L.sections?.find((s) => s.id === secId); if (!sec) return;
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    const u = unit(), sx = e.clientX;
    let target: Result | undefined, targetW = sec.w;
    const onMove = (ev: PointerEvent) => {
      syncFineAttr(ev.altKey);
      const fine = fineActive(ev.altKey), s = fine ? 1 : 4;
      targetW = Math.max(4, Math.min(48 - sec.x, Math.round((sec.w + (ev.clientX - sx) / u) / s) * s));
      target = resizeSection(L!, secId, targetW, { fine });
      if (target.ok) {
        const previewSec = target.layout.sections?.find((x) => x.id === secId) ?? sec;
        publish(target.layout); // live preview of reflow + auto-placed pieces shifting below (Astra 21)
        land(previewSec.x, previewSec.y, previewSec.w, previewSec.h, true, `${cells(previewSec.w)} × ${cells(previewSec.h)}`);
      } else {
        publish(L);
        const blocker = target.blockers?.[0];
        const msg = target.reason === 'too_small' && blocker ? `${titleOf(blocker)} needs more room` : blocker ? `${titleOf(blocker)} is in the way` : target.message;
        land(sec.x, sec.y, targetW, sec.h, false, msg);
      }
    };
    const cleanup = () => {
      handle.removeEventListener('pointermove', onMove); handle.removeEventListener('pointerup', onUp); handle.removeEventListener('pointercancel', onCancel);
      unland(); syncFineAttr(false);
    };
    const onUp = () => {
      cleanup();
      if (!target || targetW === sec.w) { publish(L); requestAnimationFrame(() => requestAnimationFrame(place)); return; }
      if (!target.ok) {
        publish(L);
        const blocker = target.blockers?.[0];
        say(blocker ? (target.reason === 'too_small' ? `${titleOf(blocker)} needs at least ${Math.ceil(minimumSize(L!.pieces?.[blocker]).w / 4)} columns.` : `${titleOf(blocker)} blocks resizing.`) : target.message);
        requestAnimationFrame(() => requestAnimationFrame(place));
        return;
      }
      apply(target, `${sec.title || 'Section'} is now ${cells(targetW)} columns wide.`, undefined, { pulse: sec.pieceIds });
    };
    const onCancel = () => { cleanup(); publish(L); requestAnimationFrame(() => requestAnimationFrame(place)); };
    handle.addEventListener('pointermove', onMove); handle.addEventListener('pointerup', onUp); handle.addEventListener('pointercancel', onCancel);
  }

  // ---------- pointer: click/multi-select, drag piece or group, edges/corner resize ----------
  function start(e: PointerEvent, id: string, edge?: string) {
    if (!L || e.button !== 0 || drawMode) return;
    e.preventDefault();
    if (dismissEmptySectionsOutside(e.clientX, e.clientY)) return;
    if (e.shiftKey && !edge) { toggleMultiSelect(id); return; }

    const hadPinned = !!pinnedArea;
    const isGroupDrag = !edge && !hadPinned && selectedIds.length > 1 && selectedIds.includes(id);
    if (!hadPinned && !isGroupDrag) selectOnly(id);

    const box = e.currentTarget as HTMLElement; box.setPointerCapture(e.pointerId); box.classList.add('dragging');
    const drawBtn = layer?.querySelector<HTMLElement>('.k-arrange-draw'); if (drawBtn) drawBtn.hidden = true;
    const p = { ...L.placed[id] }, u = unit(), sx = e.clientX, sy = e.clientY, startScrollY = window.scrollY;
    let target: Result | undefined, at = { x: p.x, y: p.y, w: p.w, h: p.h }, dxPx = 0, dyPx = 0, movedPx = 0, overPinned = false;
    let fitAt: Point | null = null, pause = 0;
    const clearFit = () => { clearTimeout(pause); if (fitAt) { fitAt = null; layer?.querySelector('.k-arrange-land')?.classList.remove('fit'); } };
    const step = (ev: ScrollPtr) => (fineActive(ev.altKey) ? 1 : 4);
    const snap = (v: number, s: number) => Math.round(v / s) * s;

    const updateMove = (ev: ScrollPtr) => {
      dxPx = ev.clientX - sx;
      dyPx = (ev.clientY - sy) + (window.scrollY - startScrollY);
      movedPx = Math.max(movedPx, Math.hypot(dxPx, dyPx));
      syncFineAttr(ev.altKey);
      const s = step(ev), dx = dxPx / u, dy = dyPx / u;
      clearFit();

      if (isGroupDrag) {
        const ddx = snap(dx, s), ddy = snap(dy, s);
        target = moveGroup(L!, selectedIds, { x: ddx, y: ddy }, { fine: s === 1 });
        for (const gid of selectedIds) {
          const gb = layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${gid}"]`);
          if (gb) gb.style.transform = `translate(${dxPx}px, ${dyPx}px)`;
        }
        const members = selectedIds.map((gid) => L!.placed[gid]).filter(Boolean);
        const gx = Math.min(...members.map((m) => m.x)) + ddx, gy = Math.min(...members.map((m) => m.y)) + ddy;
        const gw = Math.max(...members.map((m) => m.x + m.w)) - Math.min(...members.map((m) => m.x));
        const gh = Math.max(...members.map((m) => m.y + m.h)) - Math.min(...members.map((m) => m.y));
        const blockers = !target.ok ? target.blockers ?? [] : [];
        land(gx, gy, gw, gh, target.ok, target.ok ? `${selectedIds.length} pieces` : blockers.length ? `${titleOf(blockers[0])} is in the way` : target.message);
        return;
      }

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

    const onMove = (ev: PointerEvent) => {
      updateMove(ev);
      updateAutoScroll(ev, updateMove);
    };

    const onUp = () => {
      stopAutoScroll();
      box.removeEventListener('pointermove', onMove); box.removeEventListener('pointerup', onUp); box.removeEventListener('pointercancel', onCancel);
      unland(); clearTimeout(pause); syncFineAttr(false);

      if (isGroupDrag) {
        box.classList.remove('dragging');
        for (const gid of selectedIds) {
          const gb = layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${gid}"]`);
          if (gb) gb.style.transform = '';
        }
        if (movedPx < 6) { selectOnly(id); return; }
        if (!target) return;
        apply(target, `Moved ${selectedIds.length} pieces.`, (r) => say(r.blockers?.length ? `${titleOf(r.blockers[0])} is in the way.` : r.message), { pulse: selectedIds });
        return;
      }

      if (!edge && pinnedArea && (movedPx < 6 || overPinned)) {
        const areaRect = { ...pinnedArea };
        const check = checkPieceInRect(id, areaRect);
        if (movedPx >= 6) releaseDragSmooth(box, p.x, p.y, dxPx, dyPx);
        else { box.classList.remove('dragging'); box.style.transform = ''; }
        if (check.result.ok) {
          clearPinnedArea();
          selectOnly(id);
          const synced = syncPieceSectionMembership(check.result.layout, id);
          apply({ ok: true, layout: synced.layout }, synced.note ?? `${titleOf(id)} now fills the ${cells(areaRect.w)} × ${cells(areaRect.h)} area.`, undefined, { pulse: [id] });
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
        const r = move(L!, id, pt, { fine: true });
        if (r.ok) {
          const synced = syncPieceSectionMembership(r.layout, id);
          apply({ ok: true, layout: synced.layout }, synced.note ?? `Fitted ${titleOf(id)} into the gap.`, undefined, { pulse: [id] });
        }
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
      if (target.ok) {
        const synced = edge ? { layout: syncSectionBounds(target.layout), note: undefined } : syncPieceSectionMembership(target.layout, id);
        apply(
          { ok: true, layout: synced.layout },
          synced.note ?? (edge ? `${titleOf(id)} is now ${cells(at.w)} × ${cells(at.h)}.` : `Moved ${titleOf(id)}.`),
          undefined,
          { pulse: [id] },
        );
      } else {
        say(target.blockers?.length ? `${titleOf(target.blockers[0])} is in the way.` : target.reason === 'too_small' ? `${titleOf(id)} ${sizeDeficit(id, at.w, at.h).toLowerCase()}.` : target.message);
        const other = target.swapOffer ?? (target.blockers?.length === 1 ? target.blockers[0] : undefined);
        if (!edge && other) offerSwap(id, other, at.x, at.y);
        place();
      }
    };

    const onCancel = () => {
      stopAutoScroll();
      clearFit(); box.style.transform = ''; box.classList.remove('dragging'); unland();
      for (const gid of selectedIds) {
        const gb = layer?.querySelector<HTMLElement>(`.k-arrange-box[data-id="${gid}"]`);
        if (gb) gb.style.transform = '';
      }
      if (hadPinned) renderPinnedArea();
      placeDrawBtn();
      box.removeEventListener('pointermove', onMove); box.removeEventListener('pointerup', onUp);
    };
    box.addEventListener('pointermove', onMove); box.addEventListener('pointerup', onUp); box.addEventListener('pointercancel', onCancel);
  }

  // ---------- draw a new place (area-first OR piece-first) ----------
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

  function evaluateAreaOnly(a: Point, b: Point): { rect: Rect; ok: boolean; blocker?: string } | undefined {
    const rect = rectFromPoints(a, b);
    if (!rect) { unland(); return undefined; }
    const hit = L!.order.find((id) => {
      const p = L!.placed[id]; if (!p) return false;
      return rect.x < p.x + p.w && rect.x + rect.w > p.x && rect.y < p.y + p.h && rect.y + rect.h > p.y;
    });
    if (hit) { land(rect.x, rect.y, rect.w, rect.h, false, `${titleOf(hit)} is here`); return { rect, ok: false, blocker: hit }; }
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
    if (ev.result.ok) {
      const synced = syncPieceSectionMembership(ev.result.layout, id);
      apply({ ok: true, layout: synced.layout }, synced.note ?? `${titleOf(id)} now fills the area you drew.`, undefined, { pulse: [id] });
    } else {
      say(ev.result.blockers?.length ? `${titleOf(ev.result.blockers[0])} is in the way.` : ev.result.message);
      if (ev.result.blockers?.length === 1) offerSwap(id, ev.result.blockers[0], ev.rect.x, ev.rect.y);
    }
  }

  function onHoverCorner(ev: PointerEvent) {
    if (!L || !corner || ev.buttons) return;
    syncFineAttr(ev.altKey);
    const b = pointAt(ev.clientX, ev.clientY, fineActive(ev.altKey));
    const id = selected();
    if (id) evaluateRect(id, corner, b);
    else evaluateAreaOnly(corner, b);
  }

  function draw(e: PointerEvent) {
    if (!L || e.button !== 0) return;
    e.preventDefault();
    selectedSectionId = undefined;
    const id = selected(), layerEl = layer!, sx = e.clientX, sy = e.clientY, startScrollY = window.scrollY;
    kbdCursor = null;
    if (!id) { clearPinnedArea(); if (selectedIds.length > 1) deselect(); }
    const a = corner ?? pointAt(sx, sy, fineActive(e.altKey));
    let b = a, dragged = false;
    layerEl.setPointerCapture(e.pointerId); layerEl.style.cursor = 'crosshair';
    const snapSecond = (ev: ScrollPtr): Point => {
      const fine = fineActive(ev.altKey), s = fine ? 1 : 4;
      let pt = pointAt(ev.clientX, ev.clientY, fine);
      if (!corner && dragged) {
        const dx = ev.clientX - sx, dy = (ev.clientY - sy) + (window.scrollY - startScrollY);
        if (pt.x === a.x && Math.abs(dx) >= 12) pt = { ...pt, x: Math.max(0, Math.min(48, a.x + (dx > 0 ? s : -s))) };
        if (pt.y === a.y && Math.abs(dy) >= 12) pt = { ...pt, y: Math.max(0, a.y + (dy > 0 ? s : -s)) };
      }
      return pt;
    };
    const updateDraw = (ev: ScrollPtr) => {
      const dx = ev.clientX - sx, dy = (ev.clientY - sy) + (window.scrollY - startScrollY);
      if (Math.hypot(dx, dy) >= 8) dragged = true;
      syncFineAttr(ev.altKey);
      b = snapSecond(ev);
      if (id) evaluateRect(id, a, b);
      else evaluateAreaOnly(a, b);
    };
    const onMove = (ev: PointerEvent) => {
      updateDraw(ev);
      updateAutoScroll(ev, updateDraw);
    };
    const cleanup = () => {
      stopAutoScroll();
      layerEl.removeEventListener('pointermove', onMove);
      layerEl.removeEventListener('pointerup', onUp);
      layerEl.removeEventListener('pointercancel', onCancel);
      layerEl.style.cursor = '';
      syncFineAttr(false);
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

  // ---------- header-strip actions (from client/builder/app.ts via arrange_action) ----------
  function runAction(op: string, value: any) {
    if (!L) return;
    if (op === 'fine') {
      finePinned = !finePinned;
      syncFineAttr(false);
      pushState({ status: finePinned ? 'Fine grid on · quarter-cell dots everywhere.' : 'Fine grid off · snapping to main dots.' });
      return;
    }
    if (op === 'undo') { doUndo(); return; }
    if (op === 'redo') { doRedo(); return; }
    if (op === 'spacing_preview') {
      const preset = value as SpacingPreset | null;
      publish(preset ? setSpacing(L, preset) : L);
      requestAnimationFrame(() => requestAnimationFrame(place));
      return;
    }
    if (op === 'spacing') {
      const preset = value as SpacingPreset;
      apply({ ok: true, layout: setSpacing(L, preset) }, `Spacing set to ${preset}.`, undefined, { skipOrderOffer: true });
      return;
    }
    if (op === 'tidy_preview') {
      // Explicit opt-in preview: first try keeping pinned pieces; if nothing changed because all were pinned,
      // preview a clean full repack (still NEVER applied unless the person clicks Apply, and one-step undoable).
      let candidate = tidyPreview(L);
      if (JSON.stringify(candidate.placed) === JSON.stringify(L.placed)) {
        const unpinned = structuredClone(L);
        for (const p of Object.values(unpinned.placed)) p.pinned = false;
        candidate = autoPlace(L.order.map((id) => L!.pieces?.[id] ?? { id, kind: 'custom', size: 'medium' }), unpinned);
        for (const p of Object.values(candidate.placed)) p.pinned = true;
      }
      tidyCandidate = candidate;
      publish(tidyCandidate);
      pushState({ status: 'Previewing Tidy up · Apply to keep, or Cancel.' });
      requestAnimationFrame(() => requestAnimationFrame(place));
      return;
    }
    if (op === 'tidy_apply') {
      if (!tidyCandidate) return;
      const next = tidyCandidate; tidyCandidate = null;
      apply({ ok: true, layout: next }, 'Tidied up the layout. ⌘Z undoes.', undefined, { pulse: L.order });
      return;
    }
    if (op === 'tidy_cancel') {
      cancelDraw('Kept your layout.');
      return;
    }
    if (op === 'align') {
      const edge = value as AlignEdge;
      const r = alignPieces(L, selectedIds, edge, { fine: finePinned });
      apply(r, `Aligned ${selectedIds.length} pieces.`, (fail) => say(fail.blockers?.length ? `${titleOf(fail.blockers[0])} is in the way.` : fail.message), { pulse: selectedIds });
      return;
    }
    if (op === 'equal_width') {
      const r = equalWidths(L, selectedIds);
      apply(r, 'Matched widths to the widest piece.', (fail) => say(fail.message), { pulse: selectedIds });
      return;
    }
    if (op === 'distribute') {
      const members = selectedIds.map((id) => L!.placed[id]).filter(Boolean);
      const spanX = Math.max(...members.map((m) => m.x + m.w)) - Math.min(...members.map((m) => m.x));
      const spanY = Math.max(...members.map((m) => m.y + m.h)) - Math.min(...members.map((m) => m.y));
      const r = distributePieces(L, selectedIds, spanX >= spanY ? 'x' : 'y');
      apply(r, 'Spaced pieces evenly.', (fail) => say(fail.message), { pulse: selectedIds });
      return;
    }
    if (op === 'make_section') {
      const ids = pendingSection && value?.includeExtra
        ? [...pendingSection.ids, ...pendingSection.extra.map((x) => x.id)]
        : selectedIds;
      const cand = inspectSectionCandidates(L, ids);
      if (!cand) { say('Select pieces first to make a section.'); return; }
      if (cand.insideUnselected.length && !value?.includeExtra) {
        pendingSection = { ids, extra: cand.insideUnselected.map((id) => ({ id, title: titleOf(id) })) };
        const names = pendingSection.extra.map((x) => x.title).join(', ');
        say(`Include ${names} in this section too?`);
        pushState();
        return;
      }
      const r = makeSection(L, ids);
      if (apply(r, 'Made a section. Drag its title bar to move together, or double-click to rename.', (fail) => say(fail.message), { skipOrderOffer: true })) {
        if (r.sectionId) selectSection(r.sectionId);
      }
      return;
    }
    if (op === 'cancel_section_prompt') {
      pendingSection = null;
      say('Cancelled making a section.');
      pushState();
      return;
    }
    if (op === 'section_collapse' && selectedSectionId) {
      const sec = L.sections?.find((s) => s.id === selectedSectionId);
      apply(toggleSectionCollapse(L, selectedSectionId), sec?.collapsed ? `Expanded ${sec.title || 'section'}.` : `Collapsed ${sec?.title || 'section'}.`, undefined, { skipOrderOffer: true });
      return;
    }
    if (op === 'section_ungroup' && selectedSectionId) {
      const sec = L.sections?.find((s) => s.id === selectedSectionId);
      selectedSectionId = undefined;
      apply(ungroupSection(L, sec?.id ?? ''), `Ungrouped ${sec?.title || 'section'}.`, undefined, { skipOrderOffer: true });
      return;
    }
    if (op === 'sticky') {
      const id = selected(); if (!id) return;
      const was = (L.sticky ?? []).includes(id);
      apply(toggleSticky(L, id), was ? `${titleOf(id)} will scroll normally.` : `${titleOf(id)} stays pinned at the top while scrolling.`, (fail) => say(fail.message), { skipOrderOffer: true });
      return;
    }
    if (op === 'fill_height') {
      const id = selected(); if (!id) return;
      const was = L.fillHeight === id;
      apply(toggleFillHeight(L, id), was ? `${titleOf(id)} uses its normal height.` : `${titleOf(id)} fills the remaining screen height.`, (fail) => say(fail.message), { skipOrderOffer: true });
      return;
    }
  }

  function doUndo() {
    if (!L) return;
    const prev = undo.pop(); if (!prev) { say('Nothing to undo.'); return; }
    clearDrawState(); clearPinnedArea(); tidyCandidate = null; pendingSection = null;
    clearTimeout(emptyNoticeTimer); emptyRemovedNotice = false;
    redo.push(structuredClone(L));
    L = prev; publish(L);
    hideSwap(); renderSections(); renderTags(); syncReadingOrderOffer(); pushState({ status: 'Undone.', layout: L });
    requestAnimationFrame(() => requestAnimationFrame(place));
    clearTimeout(settleTimer); settleTimer = window.setTimeout(place, 290);
  }

  function doRedo() {
    if (!L) return;
    const next = redo.pop(); if (!next) { say('Nothing to redo.'); return; }
    clearDrawState(); clearPinnedArea(); tidyCandidate = null; pendingSection = null;
    undo.push(structuredClone(L));
    L = next; publish(L);
    hideSwap(); renderSections(); renderTags(); syncReadingOrderOffer(); pushState({ status: 'Redone.', layout: L });
    requestAnimationFrame(() => requestAnimationFrame(place));
    clearTimeout(settleTimer); settleTimer = window.setTimeout(place, 290);
  }

  // ---------- keyboard: arrows move, Shift resizes, D draws new position, Alt = quarter steps ----------
  function key(e: KeyboardEvent, id: string) {
    if (!L || drawMode) return;
    if (pinnedArea && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      const areaRect = { ...pinnedArea };
      const check = checkPieceInRect(id, areaRect);
      if (check.result.ok) {
        clearPinnedArea(); selectOnly(id);
        apply(check.result, `${titleOf(id)} now fills the ${cells(areaRect.w)} × ${cells(areaRect.h)} area.`, undefined, { pulse: [id] });
      } else {
        renderPinnedArea({ ok: false, label: `${titleOf(id)}: ${check.badge}` });
        say(check.result.message);
      }
      return;
    }
    if (e.key.toLowerCase() === 'd' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); selectOnly(id); enterDrawMode(id, true); return;
    }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const s = fineActive(e.altKey) ? 1 : 4, p = L.placed[id];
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
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); return; }
    if ((mod && e.key.toLowerCase() === 'z' && e.shiftKey) || (e.ctrlKey && e.key.toLowerCase() === 'y')) { e.preventDefault(); doRedo(); return; }
    if (e.key === 'Escape' && (drawMode || corner || pinnedArea || tidyCandidate || pendingSection)) {
      e.preventDefault(); e.stopPropagation();
      pendingSection = null;
      cancelDraw(pinnedArea ? 'Cleared the selected area.' : tidyCandidate ? 'Kept your layout.' : 'Cancelled drawing.');
      return;
    }
    const id = selected();
    if (!drawMode || !id) return;
    const p = L.placed[id]; if (!p) return;
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (d) {
      e.preventDefault();
      const s = fineActive(e.altKey) ? 1 : 4;
      syncFineAttr(e.altKey);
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

  const onLayoutRendered = () => { if (L && layer) requestAnimationFrame(place); };
  // Arrange works on the stored layout, whose heights are small minimums; the renderer reports each piece's measured
  // content height. Once per arrange session, grow pieces to what people see so drags, drops and saves use real sizes.
  let contentFitted = false;
  const onContentHeights = (e: Event) => {
    if (!L || contentFitted) return;
    const need = (e as CustomEvent<Record<string, number>>).detail ?? {};
    if (!Object.keys(need).length) return;
    contentFitted = true;
    const fitted = growToContent(L, need);
    if (!fitted.changed) return;
    L = syncSectionBounds(fitted.layout); publish(L); requestAnimationFrame(() => requestAnimationFrame(place));
  };

  function end() {
    stopAutoScroll();
    clearTimeout(settleTimer); clearTimeout(offerTimer); clearTimeout(orderTimer); clearTimeout(emptyNoticeTimer);
    finePinned = false; tidyCandidate = null; pendingSection = null; emptyRemovedNotice = false;
    clearDrawState(); clearPinnedArea(); deselect();
    L = undefined; undo = []; redo = []; layer?.remove(); layer = undefined;
    grid()?.removeAttribute('data-arranging'); grid()?.removeAttribute('data-fine');
    publish(null); document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', place);
    window.removeEventListener('amphion:layout-rendered', onLayoutRendered);
    window.removeEventListener('amphion:content-heights', onContentHeights);
  }

  let themeMorphTimer = 0;
  return (msg: any) => {
    if (msg.action === 'theme' && (msg.theme === 'dark' || msg.theme === 'light')) {
      if (document.documentElement.dataset.theme === msg.theme) return;
      clearTimeout(themeMorphTimer);
      if (!reducedMotion()) {
        document.documentElement.classList.add('k-theme-morph');
        void document.documentElement.offsetHeight;
        document.documentElement.dataset.theme = msg.theme;
        themeMorphTimer = window.setTimeout(() => document.documentElement.classList.remove('k-theme-morph'), 560);
      } else {
        document.documentElement.classList.remove('k-theme-morph');
        document.documentElement.dataset.theme = msg.theme;
      }
    }
    if (msg.action === 'reload_data') {
      window.dispatchEvent(new CustomEvent('amphion:data-changed'));
    }
    if (msg.action === 'highlight' && typeof msg.id === 'string' && ID.test(msg.id)) {
      const el = area(msg.id); if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'instant' : 'smooth' });
      el.classList.add('k-pointed'); setTimeout(() => el.classList.remove('k-pointed'), 2400);
    }
    if (msg.action === 'hover_piece') {
      setCodeHover(typeof msg.id === 'string' ? msg.id : undefined);
    }
    if (msg.action === 'inspect') {
      setInspect(!!msg.on);
    }
    if (msg.action === 'arrange_action' && typeof msg.op === 'string') {
      runAction(msg.op, msg.value);
    }
    if (msg.action === 'arrange') {
      if (msg.titles && typeof msg.titles === 'object') titles = Object.fromEntries(Object.entries(msg.titles as Record<string, unknown>).filter(([k, v]) => ID.test(k) && typeof v === 'string').map(([k, v]) => [k, String(v).slice(0, 80)]));
      setCodeHover(undefined);
      const next = msg.layout?.placed && Array.isArray(msg.layout.order) ? structuredClone(msg.layout) as Layout : undefined;
      if (!next) { end(); return; }
      L = next; undo = []; redo = []; finePinned = false; contentFitted = false;
      window.addEventListener('amphion:content-heights', onContentHeights);
      grid()?.setAttribute('data-arranging', '');
      publish(L); document.addEventListener('keydown', onKey); window.addEventListener('resize', place);
      window.addEventListener('amphion:layout-rendered', onLayoutRendered);
      requestAnimationFrame(() => requestAnimationFrame(build));
    }
  };
}

function escapeHtml(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
