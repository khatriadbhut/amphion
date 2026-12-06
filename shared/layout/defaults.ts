import type { PieceIn, PieceKind, Size, SizeClass } from './types.js';

export const CELL = 4;
export const GRID_WIDTH = 48;
type Defaults = Readonly<Record<SizeClass | 'min', readonly [number, number]>>;
const rows: Defaults = {
  small: [4, 4], medium: [6, 5], large: [8, 6], full: [12, 6], min: [4, 3],
};
const general: Defaults = {
  small: [4, 3], medium: [6, 4], large: [8, 5], full: [12, 5], min: [3, 2],
};

/** The single source of sizing defaults, in square CELLS (not finest units). */
export const PIECE_DEFAULTS: Readonly<Record<PieceKind, Defaults>> = {
  number: { small: [3, 2], medium: [4, 2], large: [6, 2], full: [12, 2], min: [2, 2] },
  chart: { small: [4, 3], medium: [6, 3], large: [8, 4], full: [12, 4], min: [4, 3] },
  table: rows, list: rows, timeline: rows, cardlist: rows,
  queue: { small: [8, 6], medium: [12, 7], large: [12, 8], full: [12, 8], min: [8, 6] },
  form: general, detail: general, checklist: general, result: general,
  search: general, text: general, progress: general, custom: general,
};

export function minimumSize(piece?: PieceIn): Size {
  // A hand-authored geometry-only layout has no recoverable piece minimum.
  if (!piece) return { w: 1, h: 1 };
  const [w, h] = PIECE_DEFAULTS[piece.kind].min;
  return { w: Math.max(w * CELL, piece.minW ?? 1), h: Math.max(h * CELL, piece.minH ?? 1) };
}

export function defaultSize(piece: PieceIn): Size {
  const [w, h] = PIECE_DEFAULTS[piece.kind][piece.size];
  const min = minimumSize(piece);
  return { w: Math.ceil(Math.max(w * CELL, min.w) / CELL) * CELL,
    h: Math.ceil(Math.max(h * CELL, min.h) / CELL) * CELL };
}
