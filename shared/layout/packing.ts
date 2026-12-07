import { CELL, GRID_WIDTH, defaultSize } from './defaults.js';
import { Occupancy, ceilCell, cloneLayout, getPiece, getPlaced, inside } from './geometry.js';
import type { Layout, PieceIn, Placed, Size } from './types.js';

/** Geometry-only layouts remain usable; metadata is preserved whenever available. */
export function layoutPieces(layout: Layout): PieceIn[] {
  return layout.order.map(id => getPiece(layout, id) ?? { id, kind: 'custom', size: 'medium' });
}

function sizesFor(layout: Layout): Record<string, Size> {
  return Object.fromEntries(layout.order.filter(id => !getPiece(layout, id))
    .map(id => [id, { w: ceilCell(layout.placed[id].w), h: layout.placed[id].h }])); // widths on cells; heights keep quarter steps
}

function pack(pieces: PieceIn[], existing?: Layout, sizes: Record<string, Size> = {}, breakAfterFirst = false): Layout {
  const placed: Record<string, Placed> = Object.create(null);
  const metadata: Record<string, PieceIn> = Object.create(null);
  const ids = new Set<string>();
  for (const p of pieces) {
    if (ids.has(p.id)) throw new RangeError(`Duplicate piece id: ${p.id}`);
    ids.add(p.id);
    const size = Object.hasOwn(sizes, p.id) ? sizes[p.id] : defaultSize(p);
    if (!inside({ x: 0, y: 0, ...size })) throw new RangeError(`Invalid size for ${p.id}; maximum width is 48u.`);
    if (!Object.hasOwn(sizes, p.id)) metadata[p.id] = { ...p };
    const old = existing && getPlaced(existing, p.id);
    if (old?.pinned) placed[p.id] = { ...old };
  }
  const occupied = new Occupancy(Object.values(placed));
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  let last: Placed | undefined;
  let insertedHeight = 0;

  function endRow(): void {
    if (last) {
      // Stop at the next obstacle, even if it occupies only part of this row's height.
      let right = GRID_WIDTH;
      for (const p of occupied.blockers({ x: last.x + last.w, y: last.y, w: GRID_WIDTH - last.x - last.w, h: last.h })) {
        right = Math.min(right, p.x);
      }
      // Numbers may stretch too, but never beyond their full (12-cell) width.
      last.w = Math.max(last.w, Math.floor(right / CELL) * CELL - last.x);
      // Stretching changes which columns are occupied; re-index the extended rectangle.
      occupied.add(last);
    }
    y += rowHeight || CELL;
    x = 0;
    rowHeight = 0;
    last = undefined;
  }

  pieces.forEach((p, index) => {
    if (placed[p.id]) return;
    const size = Object.hasOwn(sizes, p.id) ? sizes[p.id] : defaultSize(p);
    if (breakAfterFirst && index > 0 && existing) {
      // rows start exactly where the row above ends (heights are in quarter cells, so no rounding up)
      const minimumY = (getPlaced(existing, p.id)?.y ?? 0) + insertedHeight;
      if (y < minimumY) {
        if (rowHeight) endRow();
        y = Math.max(y, minimumY);
      }
    }
    while (true) {
      let found = false;
      const bottoms: number[] = [];
      for (let nextX = x; nextX + size.w <= GRID_WIDTH; nextX += CELL) {
        const blockers = occupied.blockers({ x: nextX, y, ...size });
        if (!blockers.length) { x = nextX; found = true; break; }
        bottoms.push(...blockers.map(b => b.y + b.h));
      }
      if (found) break;
      if (rowHeight) endRow();
      else {
        // Jump over an obstacle instead of scanning thousands of empty grid rows.
        y = bottoms.length ? Math.min(...bottoms) : y + CELL;
        x = 0;
      }
    }
    const next: Placed = { id: p.id, x, y, ...size, pinned: false };
    placed[p.id] = next;
    occupied.add(next);
    last = next;
    x += next.w;
    rowHeight = Math.max(rowHeight, next.h);
    if (breakAfterFirst && index === 0) { insertedHeight = next.y + next.h; endRow(); }
  });
  if (last) endRow();
  const validIds = new Set(pieces.map(p => p.id));
  const sections = existing?.sections
    ?.map((s) => ({
      ...s,
      pieceIds: s.pieceIds.filter((id) => validIds.has(id)),
      ...(s.original ? { original: { w: s.original.w, rel: Object.fromEntries(Object.entries(s.original.rel).filter(([k]) => validIds.has(k)).map(([k, v]) => [k, { ...v }])) } } : {}),
    }))
    .filter((s) => s.pieceIds.length > 0);
  const sticky = existing?.sticky?.filter((id) => validIds.has(id));
  const fillHeight = existing?.fillHeight && validIds.has(existing.fillHeight) ? existing.fillHeight : undefined;
  return {
    order: pieces.map(p => p.id),
    placed,
    ...(Object.keys(metadata).length ? { pieces: metadata } : {}),
    ...(existing?.spacing ? { spacing: existing.spacing } : {}),
    ...(sections?.length ? { sections } : {}),
    ...(sticky?.length ? { sticky } : {}),
    ...(fillHeight ? { fillHeight } : {}),
  };
}

export function autoPlace(pieces: PieceIn[], existing?: Layout): Layout {
  return pack(pieces, existing);
}

export function tidyPreview(layout: Layout): Layout {
  return pack(layoutPieces(layout), layout, sizesFor(layout));
}

export function insertAtTop(layout: Layout, piece: PieceIn): { layout: Layout; undo: Layout } {
  if (Object.hasOwn(layout.placed, piece.id) || layout.order.includes(piece.id)) {
    throw new RangeError(`Duplicate piece id: ${piece.id}`);
  }
  // A separate first row guarantees existing auto pieces move below the insertion.
  return { layout: pack([piece, ...layoutPieces(layout)], layout, sizesFor(layout), true),
    undo: cloneLayout(layout) };
}
