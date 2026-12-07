// Pure layout operations for item 7 (DECISIONS.md item 11, Astra reviews 21, 22, 24):
//   - multi-select move (preserving relative spacing, no push)
//   - align (left / top / centerX / right), equal widths (widest selected), distribute ("even-looking")
//   - spacing presets (tight / normal / roomy = track gutters, never empty cells)
//   - sections (make with unselected-inside check, move, shrink with reflow + restore on widen, grow tables first,
//     auto-placed shift below / hand-placed stop, collapse, drag-in/out, empty-section dotted-outline lifecycle)
//   - sticky bars (compact kinds only) and fill-remaining-height (one main scrollable piece per screen)

import { CELL, GRID_WIDTH, minimumSize } from './defaults.js';
import { cloneLayout, getPiece, getPlaced, inside, Occupancy, overlaps, snap, type Rect } from './geometry.js';
import type { Layout, PieceKind, Placed, PlacementOptions, Point, Result, Section, SpacingPreset } from './types.js';
import { validate } from './validate.js';

export const SPACING_GAPS: Readonly<Record<SpacingPreset, number>> = { tight: 10, normal: 16, roomy: 24 };

const STRETCH_FIRST = new Set<PieceKind>(['table', 'list', 'queue', 'cardlist', 'timeline', 'chart', 'form']);
const STICKY_KINDS = new Set<PieceKind>(['search', 'number', 'progress', 'result', 'text', 'custom']);
const FILL_KINDS = new Set<PieceKind>(['table', 'queue', 'list', 'timeline', 'cardlist']);
const TEXT_MAX_W = 8 * CELL; // readable line-length cap for text when a section grows (Astra 21)

function boundsOf(placed: Placed[]): Rect {
  const x = Math.min(...placed.map((p) => p.x));
  const y = Math.min(...placed.map((p) => p.y));
  const r = Math.max(...placed.map((p) => p.x + p.w));
  const b = Math.max(...placed.map((p) => p.y + p.h));
  return { x, y, w: r - x, h: b - y };
}

function checkLayout(next: Layout, changedIds: string[]): Result {
  const issues = validate(next);
  if (!issues.length) return { ok: true, layout: next };
  const hit = issues.find((i) => i.ids.some((id) => changedIds.includes(id))) ?? issues[0];
  const blockers = issues
    .filter((i) => i.reason === 'overlap')
    .flatMap((i) => i.ids)
    .filter((id) => !changedIds.includes(id));
  const reason = hit.reason === 'overlap' ? 'occupied' : hit.reason === 'too_small' ? 'too_small' : hit.reason === 'outside' ? 'outside' : 'invalid';
  return {
    ok: false,
    reason,
    message: hit.message,
    ...(blockers.length ? { blockers: [...new Set(blockers)] } : {}),
  };
}

/** Recomputes bounding boxes for non-empty sections after member pieces move or resize. */
export function syncSectionBounds(layout: Layout): Layout {
  if (!layout.sections?.length) return layout;
  const next = cloneLayout(layout);
  for (const s of next.sections!) {
    const members = s.pieceIds.map((id) => next.placed[id]).filter(Boolean);
    if (!members.length) continue;
    const b = boundsOf(members);
    s.x = b.x; s.y = b.y; s.w = b.w; s.h = b.h;
  }
  return next;
}

// ---------- Multi-select move ----------

export function moveGroup(layout: Layout, ids: string[], delta: Point, opts: PlacementOptions = {}): Result {
  const unique = [...new Set(ids)].filter((id) => !!getPlaced(layout, id));
  if (!unique.length) return { ok: false, reason: 'missing', message: 'Select at least one piece to move.' };
  const dx = snap(delta.x, opts.fine), dy = snap(delta.y, opts.fine);
  const next = cloneLayout(layout);
  for (const id of unique) {
    const p = next.placed[id];
    const nx = p.x + dx, ny = p.y + dy;
    if (nx < 0 || ny < 0 || nx + p.w > GRID_WIDTH) {
      return { ok: false, reason: 'outside', message: 'Keep all selected pieces inside the grid.' };
    }
    next.placed[id] = { ...p, x: nx, y: ny, pinned: true };
  }
  const checked = checkLayout(next, unique);
  return checked.ok ? { ok: true, layout: syncSectionBounds(checked.layout) } : checked;
}

// ---------- Align, equal widths, distribute (Astra review 22) ----------

export type AlignEdge = 'left' | 'top' | 'centerX' | 'right';

export function alignPieces(layout: Layout, ids: string[], edge: AlignEdge, opts: PlacementOptions = {}): Result {
  const unique = [...new Set(ids)].filter((id) => !!getPlaced(layout, id));
  if (unique.length < 2) return { ok: false, reason: 'invalid', message: 'Select at least two pieces to align.' };
  const members = unique.map((id) => layout.placed[id]);
  const b = boundsOf(members);
  const centerTarget = b.x + b.w / 2;
  const next = cloneLayout(layout);

  for (const id of unique) {
    const p = next.placed[id];
    let x = p.x, y = p.y;
    if (edge === 'left') x = b.x;
    else if (edge === 'right') x = b.x + b.w - p.w;
    else if (edge === 'top') y = b.y;
    else if (edge === 'centerX') {
      // Some widths cannot share an exact centre on the grid; snap to the nearest valid dot (Astra 22).
      x = Math.max(0, Math.min(GRID_WIDTH - p.w, snap(centerTarget - p.w / 2, opts.fine)));
    }
    next.placed[id] = { ...p, x, y, pinned: true };
  }
  const checked = checkLayout(next, unique);
  return checked.ok ? { ok: true, layout: syncSectionBounds(checked.layout) } : checked;
}

export function equalWidths(layout: Layout, ids: string[]): Result {
  const unique = [...new Set(ids)].filter((id) => !!getPlaced(layout, id));
  if (unique.length < 2) return { ok: false, reason: 'invalid', message: 'Select at least two pieces to match widths.' };
  const targetW = Math.max(...unique.map((id) => layout.placed[id].w));
  const next = cloneLayout(layout);
  for (const id of unique) {
    const p = next.placed[id];
    const min = minimumSize(getPiece(layout, id));
    const w = Math.max(targetW, min.w);
    if (p.x + w > GRID_WIDTH) {
      return { ok: false, reason: 'outside', message: 'Making them equal width pushes a piece past the right edge.' };
    }
    next.placed[id] = { ...p, w, pinned: true };
  }
  const checked = checkLayout(next, unique);
  if (!checked.ok) {
    return { ...checked, message: checked.reason === 'occupied' ? 'Matching widths would overlap another piece.' : checked.message };
  }
  return { ok: true, layout: syncSectionBounds(checked.layout) };
}

export function distributePieces(layout: Layout, ids: string[], axis: 'x' | 'y' = 'x'): Result {
  const unique = [...new Set(ids)].filter((id) => !!getPlaced(layout, id));
  if (unique.length < 3) return { ok: false, reason: 'invalid', message: 'Select at least three pieces for even spacing.' };
  const sorted = unique
    .map((id) => layout.placed[id])
    .sort((a, b) => (axis === 'x' ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x));
  const first = sorted[0], last = sorted[sorted.length - 1];
  const span = axis === 'x' ? (last.x + last.w) - first.x : (last.y + last.h) - first.y;
  const occupiedTotal = sorted.reduce((sum, p) => sum + (axis === 'x' ? p.w : p.h), 0);
  const free = span - occupiedTotal;
  const gapsCount = sorted.length - 1;
  if (free < 0) {
    return { ok: false, reason: 'occupied', message: 'Not enough room between the outer pieces to space them evenly.' };
  }

  // Divide free steps in whole-cell steps first if possible, else fine units (gaps may differ by 1 step: "even-looking").
  const step = free % CELL === 0 && sorted.every((p) => (axis === 'x' ? p.x % CELL === 0 && p.w % CELL === 0 : p.y % CELL === 0 && p.h % CELL === 0)) ? CELL : 1;
  const totalSteps = Math.floor(free / step);
  const baseGap = Math.floor(totalSteps / gapsCount);
  let remainder = totalSteps - baseGap * gapsCount;

  const next = cloneLayout(layout);
  let cursor = axis === 'x' ? first.x + first.w : first.y + first.h;
  for (let i = 1; i < sorted.length - 1; i++) {
    const p = sorted[i];
    const g = (baseGap + (remainder > 0 ? 1 : 0)) * step;
    if (remainder > 0) remainder--;
    cursor += g;
    next.placed[p.id] = axis === 'x' ? { ...p, x: cursor, pinned: true } : { ...p, y: cursor, pinned: true };
    cursor += axis === 'x' ? p.w : p.h;
  }
  const checked = checkLayout(next, unique);
  return checked.ok ? { ok: true, layout: syncSectionBounds(checked.layout) } : checked;
}

export function setSpacing(layout: Layout, preset: SpacingPreset): Layout {
  const next = cloneLayout(layout);
  next.spacing = preset;
  return next;
}

// ---------- Sections (DECISIONS.md item 11, Astra reviews 21 & 24) ----------

export function inspectSectionCandidates(layout: Layout, ids: string[]): { bounds: Rect; insideUnselected: string[]; alreadyGrouped: string[] } | null {
  const unique = [...new Set(ids)].filter((id) => !!getPlaced(layout, id));
  if (unique.length < 1) return null;
  const bounds = boundsOf(unique.map((id) => layout.placed[id]));
  const selectedSet = new Set(unique);
  const insideUnselected = layout.order.filter((id) => !selectedSet.has(id) && layout.placed[id] && overlaps(bounds, layout.placed[id]));
  const groupedSet = new Set((layout.sections ?? []).flatMap((s) => s.pieceIds));
  const alreadyGrouped = unique.filter((id) => groupedSet.has(id));
  return { bounds, insideUnselected, alreadyGrouped };
}

function captureOriginal(layout: Layout, pieceIds: string[], bounds: Rect): NonNullable<Section['original']> {
  const rel: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const id of pieceIds) {
    const p = layout.placed[id];
    if (p) rel[id] = { x: p.x - bounds.x, y: p.y - bounds.y, w: p.w, h: p.h };
  }
  return { w: bounds.w, rel };
}

export function makeSection(layout: Layout, ids: string[], title?: string): Result & { sectionId?: string } {
  const unique = [...new Set(ids)].filter((id) => !!getPlaced(layout, id));
  if (unique.length < 1) return { ok: false, reason: 'invalid', message: 'Select pieces first to make a section.' };
  const check = inspectSectionCandidates(layout, unique);
  if (!check) return { ok: false, reason: 'invalid', message: 'Select pieces first to make a section.' };
  if (check.alreadyGrouped.length) {
    return { ok: false, reason: 'invalid', message: 'Sections can only be one level deep. Ungroup the existing section first.' };
  }
  // Keep member reading order aligned with layout.order
  const ordered = layout.order.filter((id) => unique.includes(id));
  const next = cloneLayout(layout);
  const existing = next.sections ?? [];
  let n = existing.length + 1;
  while (existing.some((s) => s.id === `sec_${n}`)) n++;
  const sectionId = `sec_${n}`;
  const section: Section = {
    id: sectionId,
    title: title?.trim() || `Section ${n}`,
    pieceIds: ordered,
    ...check.bounds,
    original: captureOriginal(next, ordered, check.bounds),
  };
  next.sections = [...existing, section];
  return { ok: true, layout: next, sectionId };
}

export function ungroupSection(layout: Layout, sectionId: string): Result {
  const existing = layout.sections ?? [];
  if (!existing.some((s) => s.id === sectionId)) return { ok: false, reason: 'missing', message: 'That section is gone.' };
  const next = cloneLayout(layout);
  next.sections = existing.filter((s) => s.id !== sectionId);
  if (!next.sections.length) delete next.sections;
  return { ok: true, layout: next };
}

export function renameSection(layout: Layout, sectionId: string, title: string): Result {
  const next = cloneLayout(layout);
  const s = next.sections?.find((x) => x.id === sectionId);
  if (!s) return { ok: false, reason: 'missing', message: 'That section is gone.' };
  s.title = title.trim().slice(0, 60) || undefined;
  return { ok: true, layout: next };
}

export function toggleSectionCollapse(layout: Layout, sectionId: string): Result {
  const next = cloneLayout(layout);
  const s = next.sections?.find((x) => x.id === sectionId);
  if (!s) return { ok: false, reason: 'missing', message: 'That section is gone.' };
  s.collapsed = !s.collapsed;
  return { ok: true, layout: next };
}

export function moveSection(layout: Layout, sectionId: string, to: Point, opts: PlacementOptions = {}): Result {
  const s = layout.sections?.find((x) => x.id === sectionId);
  if (!s) return { ok: false, reason: 'missing', message: 'That section is gone.' };
  if (to.x < 0 || to.y < 0) return { ok: false, reason: 'outside', message: 'Keep the section inside the grid.' };
  const nx = snap(to.x, opts.fine), ny = snap(to.y, opts.fine);
  if (nx + s.w > GRID_WIDTH) return { ok: false, reason: 'outside', message: 'Keep the section inside the grid.' };
  const dx = nx - s.x, dy = ny - s.y;
  const next = cloneLayout(layout);
  const target = next.sections!.find((x) => x.id === sectionId)!;
  target.x = nx; target.y = ny;
  for (const id of target.pieceIds) {
    const p = next.placed[id];
    if (p) next.placed[id] = { ...p, x: p.x + dx, y: p.y + dy, pinned: true };
  }
  if (!target.pieceIds.length) return { ok: true, layout: next };
  return checkLayout(next, target.pieceIds);
}

/**
 * Resizes a section's width:
 * - Never narrower than its widest member's minimum width (stops with plain hint).
 * - Narrower than original.w: reflows members in reading order (adaptation); widening back restores original.
 * - Wider than original.w: gives spare width to stretchable pieces (tables/lists/charts) first; text caps at 8 cells.
 * - If reflow increases height: auto-placed pieces below shift down; a hand-placed blocker stops the resize.
 */
export function resizeSection(layout: Layout, sectionId: string, targetW: number, opts: PlacementOptions = {}): Result {
  const s = layout.sections?.find((x) => x.id === sectionId);
  if (!s) return { ok: false, reason: 'missing', message: 'That section is gone.' };
  const w = snap(targetW, opts.fine);
  if (w < CELL || s.x + w > GRID_WIDTH) {
    return { ok: false, reason: 'outside', message: 'Keep the section inside the grid.' };
  }
  const next = cloneLayout(layout);
  const sec = next.sections!.find((x) => x.id === sectionId)!;
  if (!sec.pieceIds.length) { sec.w = w; return { ok: true, layout: next }; }

  // Ensure original arrangement is recorded before first adaptation
  if (!sec.original) sec.original = captureOriginal(next, sec.pieceIds, { x: sec.x, y: sec.y, w: sec.w, h: sec.h });

  // Minimum width = widest member's minimum
  for (const id of sec.pieceIds) {
    const min = minimumSize(getPiece(next, id));
    if (w < min.w) {
      const cols = Math.ceil(min.w / CELL);
      return { ok: false, reason: 'too_small', blockers: [id], message: `${id} needs at least ${cols} columns.` };
    }
  }

  const orig = sec.original;
  const newPlaced: Record<string, Placed> = {};

  if (w >= orig.w) {
    // Restore original arrangement intact, then distribute extra width to stretchable pieces first (text capped)
    const extra = w - orig.w;
    // Group original pieces by row y
    const rows = new Map<number, string[]>();
    for (const id of sec.pieceIds) {
      const r = orig.rel[id];
      if (!r) continue;
      rows.set(r.y, [...(rows.get(r.y) ?? []), id]);
    }
    for (const rowIds of rows.values()) {
      rowIds.sort((a, b) => orig.rel[a].x - orig.rel[b].x);
      let spare = extra;
      const widths = new Map<string, number>();
      for (const id of rowIds) widths.set(id, orig.rel[id].w);

      if (spare > 0) {
        // Priority 1: stretchable pieces (tables, lists, charts, forms)
        const stretchers = rowIds.filter((id) => {
          const kind = getPiece(next, id)?.kind;
          return kind && STRETCH_FIRST.has(kind);
        });
        const targets = stretchers.length ? stretchers : rowIds.filter((id) => getPiece(next, id)?.kind !== 'text');
        if (targets.length) {
          const share = Math.floor(spare / targets.length / CELL) * CELL;
          let rem = spare - share * targets.length;
          for (const id of targets) {
            const add = share + (rem >= CELL ? CELL : 0);
            if (rem >= CELL) rem -= CELL;
            widths.set(id, widths.get(id)! + add);
          }
        } else {
          // Only text pieces in this row: cap each at readable line width (TEXT_MAX_W)
          for (const id of rowIds) {
            const cur = widths.get(id)!;
            const room = Math.max(0, TEXT_MAX_W - cur);
            const add = Math.min(spare, room);
            widths.set(id, cur + add);
            spare -= add;
          }
        }
      }

      let cursorX = sec.x;
      for (let i = 0; i < rowIds.length; i++) {
        const id = rowIds[i];
        const r = orig.rel[id];
        // Keep original gap between siblings when restoring
        if (i === 0) cursorX = sec.x + r.x;
        else {
          const prev = orig.rel[rowIds[i - 1]];
          const gap = Math.max(0, r.x - (prev.x + prev.w));
          cursorX += gap;
        }
        const pw = widths.get(id)!;
        newPlaced[id] = { id, x: cursorX, y: sec.y + r.y, w: Math.min(pw, sec.x + w - cursorX), h: r.h, pinned: true };
        cursorX += newPlaced[id].w;
      }
    }
  } else {
    // Narrower than original.w: reflow in reading order (pieceIds), wrapping onto new rows
    let rx = 0, ry = 0, rowH = 0;
    for (const id of sec.pieceIds) {
      const base = orig.rel[id] ?? { x: 0, y: 0, w: next.placed[id].w, h: next.placed[id].h };
      const min = minimumSize(getPiece(next, id));
      const pw = Math.max(min.w, Math.min(base.w, w));
      if (rx > 0 && rx + pw > w) {
        ry += rowH;
        rx = 0;
        rowH = 0;
      }
      newPlaced[id] = { id, x: sec.x + rx, y: sec.y + ry, w: pw, h: base.h, pinned: true };
      rx += pw;
      rowH = Math.max(rowH, base.h);
    }
  }

  for (const [id, p] of Object.entries(newPlaced)) next.placed[id] = p;
  const newBounds = boundsOf(Object.values(newPlaced));
  const oldBottom = sec.y + sec.h;
  const newBottom = newBounds.y + newBounds.h;
  sec.w = w;
  sec.h = Math.max(CELL, newBottom - sec.y);

  // Check collisions outside the section: shift auto-placed pieces below down, stop on hand-placed blockers (Astra 21)
  const memberSet = new Set(sec.pieceIds);
  const sectionRect: Rect = { x: sec.x, y: sec.y, w: sec.w, h: sec.h };
  const external = next.order.filter((id) => !memberSet.has(id)).map((id) => next.placed[id]).filter(Boolean);

  // First check horizontal / side blockers (not strictly below oldBottom)
  for (const other of external) {
    if (!overlaps(sectionRect, other)) continue;
    if (other.pinned || other.y < oldBottom) {
      return {
        ok: false,
        reason: 'occupied',
        blockers: [other.id],
        message: `${other.id} is in the way.`,
      };
    }
  }

  // Push auto-placed pieces below down by the vertical growth delta, cascading cleanly without hitting pinned pieces
  const growth = newBottom - oldBottom;
  if (growth > 0) {
    const below = external.filter((p) => p.y >= oldBottom && p.x < sec.x + sec.w && p.x + p.w > sec.x).sort((a, b) => a.y - b.y);
    const shifted = new Set<string>();
    const queue = [...below];
    while (queue.length) {
      const cur = queue.shift()!;
      if (shifted.has(cur.id)) continue;
      if (cur.pinned) {
        return { ok: false, reason: 'occupied', blockers: [cur.id], message: `${cur.id} is pinned below and blocks resizing.` };
      }
      shifted.add(cur.id);
      const moved: Placed = { ...cur, y: cur.y + growth };
      next.placed[cur.id] = moved;
      for (const other of Object.values(next.placed)) {
        if (other.id === cur.id || memberSet.has(other.id) || shifted.has(other.id)) continue;
        if (overlaps(moved, other)) queue.push(other);
      }
    }
  }

  return checkLayout(next, sec.pieceIds);
}

export function addPieceToSection(layout: Layout, sectionId: string, pieceId: string): Result {
  if (!getPlaced(layout, pieceId)) return { ok: false, reason: 'missing', message: `There is no piece named ${pieceId}.` };
  const next = cloneLayout(layout);
  const sec = next.sections?.find((x) => x.id === sectionId);
  if (!sec) return { ok: false, reason: 'missing', message: 'That section is gone.' };
  // Remove from any other section first (one level only)
  for (const other of next.sections!) {
    if (other.id !== sectionId) other.pieceIds = other.pieceIds.filter((id) => id !== pieceId);
  }
  if (!sec.pieceIds.includes(pieceId)) {
    sec.pieceIds.push(pieceId);
    const synced = syncSectionBounds(next);
    const updated = synced.sections!.find((x) => x.id === sectionId)!;
    updated.original = captureOriginal(synced, updated.pieceIds, { x: updated.x, y: updated.y, w: updated.w, h: updated.h });
    return { ok: true, layout: synced };
  }
  return { ok: true, layout: next };
}

/**
 * Removes a piece from a section. If it was the last piece, the section stays alive as an empty
 * dotted-outline section (pieceIds: []) until the user clicks outside it separately (Astra 24).
 */
export function removePieceFromSection(layout: Layout, sectionId: string, pieceId: string): Result & { becameEmpty?: boolean } {
  const next = cloneLayout(layout);
  const sec = next.sections?.find((x) => x.id === sectionId);
  if (!sec) return { ok: false, reason: 'missing', message: 'That section is gone.' };
  sec.pieceIds = sec.pieceIds.filter((id) => id !== pieceId);
  if (!sec.pieceIds.length) {
    delete sec.original;
    return { ok: true, layout: next, becameEmpty: true };
  }
  const synced = syncSectionBounds(next);
  const updated = synced.sections!.find((x) => x.id === sectionId)!;
  updated.original = captureOriginal(synced, updated.pieceIds, { x: updated.x, y: updated.y, w: updated.w, h: updated.h });
  return { ok: true, layout: synced, becameEmpty: false };
}

export function removeEmptySection(layout: Layout, sectionId: string): Result {
  const existing = layout.sections ?? [];
  const sec = existing.find((s) => s.id === sectionId);
  if (!sec || sec.pieceIds.length > 0) return { ok: false, reason: 'invalid', message: 'Only empty sections are dismissed on click outside.' };
  const next = cloneLayout(layout);
  next.sections = existing.filter((s) => s.id !== sectionId);
  if (!next.sections.length) delete next.sections;
  return { ok: true, layout: next };
}

// ---------- Sticky bars & Fill remaining height (DECISIONS.md item 11) ----------

export function canBeSticky(layout: Layout, id: string): boolean {
  const kind = getPiece(layout, id)?.kind;
  return !kind || STICKY_KINDS.has(kind);
}

export function toggleSticky(layout: Layout, id: string): Result {
  if (!getPlaced(layout, id)) return { ok: false, reason: 'missing', message: `There is no piece named ${id}.` };
  if (!canBeSticky(layout, id)) {
    return { ok: false, reason: 'invalid', message: 'Only compact bars, filters, numbers and summaries can stay sticky.' };
  }
  const next = cloneLayout(layout);
  const cur = new Set(next.sticky ?? []);
  if (cur.has(id)) cur.delete(id);
  else cur.add(id);
  next.sticky = [...cur];
  if (!next.sticky.length) delete next.sticky;
  return { ok: true, layout: next };
}

export function canFillHeight(layout: Layout, id: string): boolean {
  const kind = getPiece(layout, id)?.kind;
  return !!kind && FILL_KINDS.has(kind);
}

export function toggleFillHeight(layout: Layout, id: string): Result {
  if (!getPlaced(layout, id)) return { ok: false, reason: 'missing', message: `There is no piece named ${id}.` };
  if (!canFillHeight(layout, id)) {
    return { ok: false, reason: 'invalid', message: 'Only a main table, list, timeline or queue can fill the remaining height.' };
  }
  const next = cloneLayout(layout);
  if (next.fillHeight === id) delete next.fillHeight;
  else next.fillHeight = id; // strictly one main piece per screen
  return { ok: true, layout: next };
}
