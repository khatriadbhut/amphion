import { CELL, GRID_WIDTH } from './defaults.js';
import type { Layout, PieceIn, Placed, Point, Size } from './types.js';

export type Rect = Point & Size;
export const getPlaced = (layout: Layout, id: string): Placed | undefined =>
  Object.hasOwn(layout.placed, id) ? layout.placed[id] : undefined;
export const getPiece = (layout: Layout, id: string): PieceIn | undefined =>
  layout.pieces && Object.hasOwn(layout.pieces, id) ? layout.pieces[id] : undefined;
export const ceilCell = (n: number): number => Math.ceil(n / CELL) * CELL;
export const snap = (n: number, fine = false): number => Math.round(n / (fine ? 1 : CELL)) * (fine ? 1 : CELL);
export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function inside(rect: Rect, maxW = GRID_WIDTH): boolean {
  return [rect.x, rect.y, rect.w, rect.h].every(Number.isSafeInteger)
    && rect.x >= 0 && rect.y >= 0 && rect.w >= 1 && rect.h >= 1
    && rect.x + rect.w <= maxW && Number.isSafeInteger(rect.y + rect.h);
}

export function cloneLayout(layout: Layout): Layout {
  return {
    order: [...layout.order],
    placed: Object.fromEntries(Object.entries(layout.placed).map(([id, p]) => [id, { ...p }])),
    ...(layout.pieces ? { pieces: Object.fromEntries(Object.entries(layout.pieces).map(([id, p]) => [id, { ...p }])) } : {}),
    ...(layout.spacing ? { spacing: layout.spacing } : {}),
    ...(layout.sections ? {
      sections: layout.sections.map((s) => ({
        ...s,
        pieceIds: [...s.pieceIds],
        ...(s.original ? { original: { w: s.original.w, rel: Object.fromEntries(Object.entries(s.original.rel).map(([k, v]) => [k, { ...v }])) } } : {}),
      })),
    } : {}),
    ...(layout.sticky ? { sticky: [...layout.sticky] } : {}),
    ...(layout.fillHeight ? { fillHeight: layout.fillHeight } : {}),
  };
}

/** Index by fine-unit column so a tall piece never allocates an unbounded bitmap. */
export class Occupancy {
  private columns: Placed[][];
  private maxW: number;

  constructor(pieces: Placed[] = [], maxW = GRID_WIDTH) {
    this.maxW = maxW;
    this.columns = Array.from({ length: maxW }, () => []);
    pieces.forEach(p => this.add(p));
  }

  add(piece: Placed): void {
    for (let x = Math.max(0, piece.x); x < Math.min(this.maxW, piece.x + piece.w); x++) {
      this.columns[x].push(piece);
    }
  }

  blockers(rect: Rect): Placed[] {
    const found = new Map<string, Placed>();
    for (let x = Math.max(0, rect.x); x < Math.min(this.maxW, rect.x + rect.w); x++) {
      for (const p of this.columns[x]) if (overlaps(rect, p)) found.set(p.id, p);
    }
    return [...found.values()];
  }
}
