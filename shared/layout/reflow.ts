// Responsive column reflow for viewing generated apps (docs/DECISIONS.md, responsive columns rule):
//   - Saved layouts are always canonical 12-column layouts (Arrange always shows and edits 12 columns).
//   - Viewing picks 8, 12, 16 or 20 columns from the grid width so cells stay in a compact ~64–96 px range.
//   - At 12 columns, the saved layout is returned unchanged (detached clone).
//   - At any other column count, pieces re-flow in canonical reading order (top, then left), keeping their
//     canonical width in cells clamped to [kind minimum, column count], placed by row-order first-fit.
//   - Sections keep their pieces grouped together and reflow internally within the available columns.

import { CELL, minimumSize } from './defaults.js';
import { Occupancy, ceilCell, cloneLayout, getPlaced } from './geometry.js';
import type { Layout, PieceIn, Placed, Section } from './types.js';

export type ColumnCount = 8 | 12 | 16 | 20;

/** Picks 8, 12, 16 or 20 columns so cells stay in a compact ~64–96 px range above the 640 px stack threshold. */
export function columnsForWidth(width: number): ColumnCount {
  if (width < 768) return 8;
  if (width < 1152) return 12;
  if (width < 1536) return 16;
  return 20;
}

interface Cursor { x: number; y: number; rowHeight: number }

function placeFirstFit(occupied: Occupancy, gridW: number, cursor: Cursor, w: number, h: number): { x: number; y: number } {
  while (true) {
    const bottoms: number[] = [];
    for (let nextX = cursor.x; nextX + w <= gridW; nextX += CELL) {
      const blockers = occupied.blockers({ x: nextX, y: cursor.y, w, h });
      if (!blockers.length) {
        const pt = { x: nextX, y: cursor.y };
        cursor.x = nextX + w;
        cursor.rowHeight = Math.max(cursor.rowHeight, h);
        return pt;
      }
      bottoms.push(...blockers.map((b) => b.y + b.h));
    }
    if (cursor.rowHeight > 0) {
      cursor.y += cursor.rowHeight;
      cursor.x = 0;
      cursor.rowHeight = 0;
    } else {
      cursor.y = bottoms.length ? Math.min(...bottoms) : cursor.y + CELL;
      cursor.x = 0;
    }
  }
}

function clampedWidth(orig: Placed, piece: PieceIn | undefined, gridW: number): number {
  const minW = minimumSize(piece).w;
  // Minimums are held in whole cells; if a kind's minimum exceeds the column count, it spans the full width.
  const minCells = Math.min(gridW, ceilCell(minW));
  const canonCells = ceilCell(orig.w);
  return Math.min(gridW, Math.max(canonCells, minCells));
}

function resolvePieces(layout: Layout, pieces?: readonly PieceIn[] | Record<string, PieceIn>): Record<string, PieceIn> {
  const map: Record<string, PieceIn> = Object.create(null);
  if (layout.pieces) {
    for (const [id, p] of Object.entries(layout.pieces)) map[id] = { ...p };
  }
  if (Array.isArray(pieces)) {
    for (const p of pieces as readonly PieceIn[]) map[p.id] = { ...p };
  } else if (pieces) {
    for (const [id, p] of Object.entries(pieces as Record<string, PieceIn>)) map[id] = { ...p };
  }
  return map;
}

type ReflowUnit =
  | { kind: 'piece'; id: string; sortY: number; sortX: number; sortIdx: number }
  | { kind: 'section'; section: Section; memberIds: string[]; sortY: number; sortX: number; sortIdx: number };

/**
 * Pure responsive reflow from the canonical 12-column layout to `cols` columns (8, 12, 16 or 20).
 * At 12 columns returns an exact detached clone of `layout`.
 */
export function reflow(
  layout: Layout,
  pieces: readonly PieceIn[] | Record<string, PieceIn> | undefined,
  cols: number,
): Layout {
  const safeCols = Math.max(1, Math.floor(cols));
  if (safeCols === 12) return cloneLayout(layout);

  const gridW = safeCols * CELL;
  const pieceMap = resolvePieces(layout, pieces);

  const orderIndex = new Map<string, number>();
  const allIds: string[] = [];
  for (const id of layout.order) {
    if (getPlaced(layout, id) && !orderIndex.has(id)) {
      orderIndex.set(id, allIds.length);
      allIds.push(id);
    }
  }
  for (const id of Object.keys(layout.placed)) {
    if (!orderIndex.has(id)) {
      orderIndex.set(id, allIds.length);
      allIds.push(id);
    }
  }

  const sortCanonical = (a: string, b: string): number => {
    const pa = getPlaced(layout, a)!;
    const pb = getPlaced(layout, b)!;
    return (pa.y - pb.y) || (pa.x - pb.x) || ((orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0));
  };

  // Group non-empty sections so member pieces stay together during reflow.
  const memberToSection = new Map<string, string>();
  const units: ReflowUnit[] = [];
  for (const sec of layout.sections ?? []) {
    const memberIds = [...new Set(sec.pieceIds)].filter((id) => !!getPlaced(layout, id) && !memberToSection.has(id));
    if (!memberIds.length) continue;
    memberIds.sort(sortCanonical);
    for (const id of memberIds) memberToSection.set(id, sec.id);
    const first = getPlaced(layout, memberIds[0])!;
    units.push({
      kind: 'section',
      section: sec,
      memberIds,
      sortY: first.y,
      sortX: first.x,
      sortIdx: orderIndex.get(memberIds[0]) ?? 0,
    });
  }
  for (const id of allIds) {
    if (memberToSection.has(id)) continue;
    const p = getPlaced(layout, id)!;
    units.push({
      kind: 'piece',
      id,
      sortY: p.y,
      sortX: p.x,
      sortIdx: orderIndex.get(id) ?? 0,
    });
  }
  units.sort((a, b) => (a.sortY - b.sortY) || (a.sortX - b.sortX) || (a.sortIdx - b.sortIdx));

  const placed: Record<string, Placed> = Object.create(null);
  const newOrder: string[] = [];
  const newSections: Section[] = [];
  const occupied = new Occupancy([], gridW);
  const cursor: Cursor = { x: 0, y: 0, rowHeight: 0 };

  for (const unit of units) {
    if (unit.kind === 'piece') {
      const orig = getPlaced(layout, unit.id)!;
      const piece = Object.hasOwn(pieceMap, unit.id) ? pieceMap[unit.id] : undefined;
      const w = clampedWidth(orig, piece, gridW);
      const h = orig.h;
      const pt = placeFirstFit(occupied, gridW, cursor, w, h);
      const next: Placed = { id: unit.id, x: pt.x, y: pt.y, w, h, pinned: false };
      placed[unit.id] = next;
      occupied.add(next);
      newOrder.push(unit.id);
      continue;
    }

    // Section: reflow member pieces inside the section's clamped width, then place the section as one block.
    const memberSizes = unit.memberIds.map((id) => {
      const orig = getPlaced(layout, id)!;
      const piece = Object.hasOwn(pieceMap, id) ? pieceMap[id] : undefined;
      return { id, w: clampedWidth(orig, piece, gridW), h: orig.h };
    });
    const maxMemberW = Math.max(...memberSizes.map((m) => m.w));
    const secTargetW = Math.min(gridW, Math.max(ceilCell(unit.section.w), maxMemberW));
    const localOcc = new Occupancy([], secTargetW);
    const localCursor: Cursor = { x: 0, y: 0, rowHeight: 0 };
    const localPlaced: Placed[] = [];

    for (const m of memberSizes) {
      const pt = placeFirstFit(localOcc, secTargetW, localCursor, m.w, m.h);
      const lp: Placed = { id: m.id, x: pt.x, y: pt.y, w: m.w, h: m.h, pinned: false };
      localOcc.add(lp);
      localPlaced.push(lp);
    }

    const secW = Math.max(...localPlaced.map((p) => p.x + p.w));
    const secH = Math.max(...localPlaced.map((p) => p.y + p.h));
    const secPt = placeFirstFit(occupied, gridW, cursor, secW, secH);

    // Reserve the full section rectangle in outer occupancy so non-members cannot intrude into its frame.
    occupied.add({ id: `__sec:${unit.section.id}`, x: secPt.x, y: secPt.y, w: secW, h: secH, pinned: false });
    for (const lp of localPlaced) {
      placed[lp.id] = { id: lp.id, x: secPt.x + lp.x, y: secPt.y + lp.y, w: lp.w, h: lp.h, pinned: false };
      newOrder.push(lp.id);
    }
    newSections.push({
      id: unit.section.id,
      ...(unit.section.title !== undefined ? { title: unit.section.title } : {}),
      pieceIds: [...unit.memberIds],
      x: secPt.x,
      y: secPt.y,
      w: secW,
      h: secH,
      ...(unit.section.collapsed ? { collapsed: true } : {}),
    });
  }

  const piecesOut: Record<string, PieceIn> = Object.create(null);
  let hasPieces = false;
  for (const id of newOrder) {
    if (Object.hasOwn(pieceMap, id)) {
      piecesOut[id] = { ...pieceMap[id] };
      hasPieces = true;
    }
  }

  return {
    order: newOrder,
    placed,
    ...(hasPieces ? { pieces: piecesOut } : {}),
    ...(layout.spacing ? { spacing: layout.spacing } : {}),
    ...(newSections.length ? { sections: newSections } : {}),
    ...(layout.sticky?.length ? { sticky: [...layout.sticky] } : {}),
    ...(layout.fillHeight ? { fillHeight: layout.fillHeight } : {}),
  };
}
