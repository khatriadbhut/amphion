import type { PieceIn, PieceKind, Size, SizeClass } from './types.js';

export const CELL = 4;
export const GRID_WIDTH = 48;
type Defaults = Readonly<Record<SizeClass | 'min', readonly [number, number]>>;
// Heights may be quarter cells (the owner's quarter-square rule) and are MINIMUMS: content grows them.
// They start near the real content height, so a piece never shows a dead empty bottom (Claude, kit review).
// Heights are MINIMUMS set at or under typical natural content height: the renderer measures each
// piece's natural height and grows it, so a default above the content would only add a dead bottom.
const rows: Defaults = {
  small: [4, 2], medium: [6, 2], large: [8, 2], full: [12, 2], min: [4, 1.5],
};
const table: Defaults = {
  small: [4, 3], medium: [6, 3], large: [8, 3], full: [12, 3], min: [4, 2],
};
const general: Defaults = {
  small: [4, 2], medium: [6, 2], large: [8, 2], full: [12, 2], min: [3, 1.5],
};

/** The single source of sizing defaults, in square CELLS (not finest units). */
export const PIECE_DEFAULTS: Readonly<Record<PieceKind, Defaults>> = {
  number: { small: [3, 1], medium: [4, 1], large: [6, 1], full: [12, 1], min: [2, 1] },
  chart: { small: [4, 2.5], medium: [6, 2.5], large: [8, 2.5], full: [12, 2.5], min: [4, 2.5] },
  table, list: rows, timeline: rows, cardlist: rows,
  queue: { small: [8, 5], medium: [12, 5], large: [12, 5], full: [12, 5], min: [8, 4] },
  form: general, detail: general, checklist: general, result: general,
  search: general, text: general, progress: general, custom: general,
  button: { small: [3, 1], medium: [4, 1], large: [6, 1], full: [12, 1], min: [2, 1] }, // one action; content grows it
};

export function minimumSize(piece?: PieceIn): Size {
  // A hand-authored geometry-only layout has no recoverable piece minimum.
  if (!piece) return { w: 1, h: 1 };
  const [w, h] = PIECE_DEFAULTS[piece.kind].min;
  return { w: Math.max(w * CELL, piece.minW ?? 1), h: Math.max(Math.ceil(h * CELL), piece.minH ?? 1) };
}

export function defaultSize(piece: PieceIn): Size {
  const [w, h] = PIECE_DEFAULTS[piece.kind][piece.size];
  const min = minimumSize(piece);
  // widths stay on whole cells (main dots); heights snap to quarter cells (finest units)
  return { w: Math.ceil(Math.max(w * CELL, min.w) / CELL) * CELL,
    h: Math.ceil(Math.max(h * CELL, min.h)) };
}
