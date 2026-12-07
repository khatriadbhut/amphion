// Responsive column reflow for viewing generated apps (docs/DECISIONS.md, responsive columns rule):
//   - Saved layouts are always canonical 12-column layouts (Arrange always shows and edits 12 columns).
//   - Viewing picks 8, 12, 16 or 20 columns from the grid width:
//       under 640 stack (renderer); 640–759 → 8; 760–1679 → 12; 1680–2239 → 16; 2240+ → 20.
//   - At 12 columns, the saved layout is returned unchanged (detached clone).
//   - At 8, 16 or 20 columns, pieces are skyline-packed in canonical (y, x) order, keeping their
//     canonical width clamped to [kind minimum, column count] and their own content height.
//   - Sections pack their pieces as one block in the section's own order.
//   - After packing, stretchy kinds widen right-to-left into empty space beside them; fixed kinds keep their width.

import { CELL, minimumSize } from './defaults.js';
import { ceilCell, cloneLayout, getPlaced } from './geometry.js';
import type { Layout, PieceIn, PieceKind, Placed, Section } from './types.js';

export type ColumnCount = 8 | 12 | 16 | 20;

/** Widest grid width that still uses the canonical 12-column layout (Arrange caps to this width, centred). */
export const MAX_12_COL_WIDTH = 1679;

export type ReflowPieceKind = PieceKind | 'stats' | 'inputs';

export type ReflowPiece = Omit<PieceIn, 'kind'> & {
  kind: ReflowPieceKind;
  /** Original app-spec kind when `kind` was mapped through `engineKind` (e.g. 'stats' → 'number', 'inputs' → 'form'). */
  specKind?: ReflowPieceKind;
};

/** Stretchy kinds that widen to close right-hand gaps after skyline packing. Fixed-content kinds keep their width. */
const STRETCHY_KINDS: ReadonlySet<string> = new Set([
  'table', 'list', 'queue', 'timeline', 'chart', 'form', 'stats', 'checklist',
]);

/** Picks 8, 12, 16 or 20 columns from the grid's own width (under 640 px stacks in the renderer). */
export function columnsForWidth(width: number): ColumnCount {
  if (width < 760) return 8;
  if (width < 1680) return 12;
  if (width < 2240) return 16;
  return 20;
}

function toEngineKind(kind: ReflowPieceKind): PieceKind {
  if (kind === 'stats') return 'number';
  if (kind === 'inputs') return 'form';
  return kind;
}

function toEnginePiece(p: ReflowPiece): PieceIn {
  return {
    id: p.id,
    kind: toEngineKind(p.kind),
    size: p.size,
    ...(typeof p.minW === 'number' ? { minW: p.minW } : {}),
    ...(typeof p.minH === 'number' ? { minH: p.minH } : {}),
  };
}

function isStretchy(piece: ReflowPiece | undefined): boolean {
  if (!piece) return false;
  return STRETCHY_KINDS.has(piece.specKind ?? piece.kind);
}

/**
 * Places a block of `wCols` columns and height `h` at the leftmost column where its span has
 * the lowest maximum skyline (ties → leftmost), updating `skyline` in place.
 */
function placeSkyline(skyline: number[], wCols: number, h: number): { x: number; y: number } {
  const cols = skyline.length;
  const span = Math.max(1, Math.min(cols, wCols));
  let bestCol = 0;
  let bestY = Infinity;
  for (let col = 0; col <= cols - span; col++) {
    let maxY = 0;
    for (let c = col; c < col + span; c++) {
      if (skyline[c] > maxY) maxY = skyline[c];
    }
    if (maxY < bestY) {
      bestY = maxY;
      bestCol = col;
    }
  }
  const nextY = bestY + h;
  for (let c = bestCol; c < bestCol + span; c++) {
    skyline[c] = nextY;
  }
  return { x: bestCol * CELL, y: bestY };
}

function clampedWidth(orig: Placed, piece: PieceIn | undefined, gridW: number): number {
  const minW = minimumSize(piece).w;
  // Minimums are held in whole cells; if a kind's minimum exceeds the column count, it spans the full width.
  const minCells = Math.min(gridW, ceilCell(minW));
  const canonCells = ceilCell(orig.w);
  return Math.min(gridW, Math.max(canonCells, minCells));
}

function resolvePieces(
  layout: Layout,
  pieces?: readonly ReflowPiece[] | Record<string, ReflowPiece>,
): Record<string, ReflowPiece> {
  const map: Record<string, ReflowPiece> = Object.create(null);
  if (layout.pieces) {
    for (const [id, p] of Object.entries(layout.pieces)) map[id] = { ...p };
  }
  if (Array.isArray(pieces)) {
    for (const p of pieces as readonly ReflowPiece[]) map[p.id] = { ...p };
  } else if (pieces) {
    for (const [id, p] of Object.entries(pieces as Record<string, ReflowPiece>)) map[id] = { ...p };
  }
  return map;
}

/**
 * Walks pieces right to left and widens stretchy kinds into empty cells to their right
 * (for their whole height, up to the next piece or grid edge). Fixed-content kinds keep their width.
 */
function closeRightGaps(
  items: Placed[],
  pieceMap: Record<string, ReflowPiece>,
  gridW: number,
  sections: Section[] = [],
  memberToSection?: Map<string, string>,
): void {
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const ordered = [...items].sort((a, b) => ((b.x + b.w) - (a.x + a.w)) || (b.x - a.x) || (a.y - b.y));
  for (const p of ordered) {
    const piece = Object.hasOwn(pieceMap, p.id) ? pieceMap[p.id] : undefined;
    if (!isStretchy(piece)) continue;

    const secId = memberToSection?.get(p.id);
    const sec = secId ? sectionById.get(secId) : undefined;
    const pRight = p.x + p.w;
    let limit = gridW;

    for (const other of items) {
      if (other.id === p.id) continue;
      if (other.x >= pRight && other.y < p.y + p.h && p.y < other.y + other.h) {
        if (other.x < limit) limit = other.x;
      }
    }

    if (!sec) {
      for (const s of sections) {
        if (s.x >= pRight && s.y < p.y + p.h && p.y < s.y + s.h) {
          if (s.x < limit) limit = s.x;
        }
      }
    } else {
      const secRight = sec.x + sec.w;
      if (limit > secRight) {
        let secLimit = limit;
        for (const other of items) {
          if (memberToSection?.get(other.id) === sec.id) continue;
          if (other.x >= secRight && other.y < sec.y + sec.h && sec.y < other.y + other.h) {
            if (other.x < secLimit) secLimit = other.x;
          }
        }
        for (const s of sections) {
          if (s.id === sec.id) continue;
          if (s.x >= secRight && s.y < sec.y + sec.h && sec.y < s.y + s.h) {
            if (s.x < secLimit) secLimit = s.x;
          }
        }
        limit = secLimit;
      }
    }

    const newRight = Math.floor(limit / CELL) * CELL;
    if (newRight > pRight) {
      p.w = newRight - p.x;
      if (sec && newRight > sec.x + sec.w) {
        sec.w = newRight - sec.x;
      }
    }
  }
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
  pieces: readonly ReflowPiece[] | Record<string, ReflowPiece> | undefined,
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

  // Group non-empty sections so member pieces stay together in the section's own order.
  const memberToSection = new Map<string, string>();
  const units: ReflowUnit[] = [];
  for (const sec of layout.sections ?? []) {
    const memberIds = [...new Set(sec.pieceIds)].filter((id) => !!getPlaced(layout, id) && !memberToSection.has(id));
    if (!memberIds.length) continue;
    for (const id of memberIds) memberToSection.set(id, sec.id);
    const topLeft = [...memberIds].sort(sortCanonical)[0];
    const first = getPlaced(layout, topLeft)!;
    units.push({
      kind: 'section',
      section: sec,
      memberIds,
      sortY: first.y,
      sortX: first.x,
      sortIdx: orderIndex.get(topLeft) ?? 0,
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
  const skyline = new Array<number>(safeCols).fill(0);

  for (const unit of units) {
    if (unit.kind === 'piece') {
      const orig = getPlaced(layout, unit.id)!;
      const rawPiece = Object.hasOwn(pieceMap, unit.id) ? pieceMap[unit.id] : undefined;
      const enginePiece = rawPiece ? toEnginePiece(rawPiece) : undefined;
      const w = clampedWidth(orig, enginePiece, gridW);
      const h = orig.h;
      const pt = placeSkyline(skyline, w / CELL, h);
      placed[unit.id] = { id: unit.id, x: pt.x, y: pt.y, w, h, pinned: false };
      newOrder.push(unit.id);
      continue;
    }

    // Section: skyline-pack member pieces inside the section's clamped width in the section's own order,
    // then place the section as one block on the outer skyline.
    const memberSizes = unit.memberIds.map((id) => {
      const orig = getPlaced(layout, id)!;
      const rawPiece = Object.hasOwn(pieceMap, id) ? pieceMap[id] : undefined;
      const enginePiece = rawPiece ? toEnginePiece(rawPiece) : undefined;
      return { id, w: clampedWidth(orig, enginePiece, gridW), h: orig.h };
    });
    const maxMemberW = Math.max(...memberSizes.map((m) => m.w));
    const secTargetW = Math.min(gridW, Math.max(ceilCell(unit.section.w), maxMemberW));
    const secTargetCols = Math.max(1, Math.floor(secTargetW / CELL));
    const localSkyline = new Array<number>(secTargetCols).fill(0);
    const localPlaced: Placed[] = [];

    for (const m of memberSizes) {
      const pt = placeSkyline(localSkyline, m.w / CELL, m.h);
      localPlaced.push({ id: m.id, x: pt.x, y: pt.y, w: m.w, h: m.h, pinned: false });
    }

    closeRightGaps(localPlaced, pieceMap, secTargetW);

    const secW = Math.max(...localPlaced.map((p) => p.x + p.w));
    const secH = Math.max(...localPlaced.map((p) => p.y + p.h));
    const secPt = placeSkyline(skyline, secW / CELL, secH);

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

  closeRightGaps(Object.values(placed), pieceMap, gridW, newSections, memberToSection);

  const piecesOut: Record<string, PieceIn> = Object.create(null);
  let hasPieces = false;
  for (const id of newOrder) {
    if (Object.hasOwn(pieceMap, id)) {
      piecesOut[id] = toEnginePiece(pieceMap[id]);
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
