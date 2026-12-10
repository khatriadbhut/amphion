import { GRID_WIDTH } from './defaults.js';
import { Occupancy, ceilCell, inside } from './geometry.js';
import type { Layout, Point, Size } from './types.js';

/** Only inspect the empty horizontal gap under the pointer, through its first floor. */
export function findFit(layout: Layout, piece: Size, near: Point): Point | null {
  if (!inside({ x: 0, y: 0, ...piece }) || !Number.isFinite(near.x) || !Number.isFinite(near.y)
    || near.x < 0 || near.x >= GRID_WIDTH || near.y < 0) return null;
  const x = Math.floor(near.x);
  const top = Math.ceil(near.y);
  const pieces = Object.values(layout.placed);
  const occupied = new Occupancy(pieces);
  if (occupied.blockers({ x, y: top, w: 1, h: 1 }).length) return null;
  let left = 0;
  let right = GRID_WIDTH;
  for (const p of pieces) {
    if (p.y > top || p.y + p.h <= top) continue;
    if (p.x + p.w <= x) left = Math.max(left, p.x + p.w);
    if (p.x > x) right = Math.min(right, p.x);
  }
  const floors = pieces.filter(p => p.y > top && p.x < right && p.x + p.w > left);
  // An open-ended region always has room on main dots further down: no fine hint.
  if (!floors.length || right - left < piece.w) return null;
  const bottom = Math.min(...floors.map(p => p.y));
  if (top + piece.h > bottom) return null;
  // The walls and first floor bound an empty rectangle, so no grid scan is needed.
  if (ceilCell(left) + piece.w <= right && ceilCell(top) + piece.h <= bottom) return null;
  return { x: Math.max(left, Math.min(right - piece.w, Math.ceil(near.x - 0.5))), y: top };
}

/** Grow each piece to at least its measured content height (never shrink), then push pieces below down so nothing
 *  overlaps, keeping each original vertical gap. Used when Arrange mode opens, so dragging, dropping and saving work
 *  with the sizes people actually see instead of the small stored minimums (the user, 10 Dec). Pins are kept as flags;
 *  positions may move down because the person is arranging by hand. */
export function growToContent(layout: Layout, need: Record<string, number>): { layout: Layout; changed: boolean } {
  const ids = Object.keys(layout.placed).sort((a, b) => layout.placed[a].y - layout.placed[b].y || layout.placed[a].x - layout.placed[b].x);
  const placed: Layout['placed'] = {};
  let changed = false;
  for (const id of ids) {
    const orig = layout.placed[id];
    const h = Math.max(orig.h, Math.ceil(need[id] ?? 0));
    let y = orig.y;
    for (const doneId of Object.keys(placed)) {
      const above = layout.placed[doneId], now = placed[doneId];
      const overlapsX = above.x < orig.x + orig.w && orig.x < above.x + above.w;
      if (!overlapsX || above.y >= orig.y) continue;
      const gap = Math.max(0, orig.y - (above.y + above.h));
      y = Math.max(y, now.y + now.h + gap);
    }
    if (h !== orig.h || y !== orig.y) changed = true;
    placed[id] = { ...orig, y, h };
  }
  return { layout: changed ? { ...layout, placed } : layout, changed };
}
