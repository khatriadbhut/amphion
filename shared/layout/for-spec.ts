// Bridges the app format to the layout engine: app piece kinds → engine kinds, and the app's layout.
import { autoPlace } from './packing.js';
import { validate } from './validate.js';
import type { Layout, PieceIn, PieceKind } from './types.js';

const KIND: Record<string, PieceKind> = { stats: 'number', inputs: 'form' }; // everything else maps 1:1

export function engineKind(kind: string): PieceKind { return (KIND[kind] ?? kind) as PieceKind; }

/** Keep explicit placements from `existing` and auto-place the rest in reading order. */
export function layoutForPieces(pieces: { id: string; kind: string; size: PieceIn['size'] }[], existing?: unknown): Layout {
  const ins: PieceIn[] = pieces.map((p) => ({ id: p.id, kind: engineKind(p.kind), size: p.size }));
  const prior = existing && typeof existing === 'object' && 'placed' in existing && validate(existing as Layout).length === 0
    ? existing as Layout & { aiPlaced?: string[] } : undefined;
  if (!prior || !Array.isArray(prior.aiPlaced) || !prior.aiPlaced.length) return autoPlace(ins, prior);

  // Reserve these coordinates during packing, then let measured content move them at render time.
  const aiPlaced = new Set(prior.aiPlaced);
  const placed = Object.fromEntries(Object.entries(prior.placed).map(([id, p]) => [id, aiPlaced.has(id) ? { ...p, pinned: true } : p]));
  const layout = autoPlace(ins, { ...prior, placed });
  for (const id of layout.order) if (aiPlaced.has(id)) layout.placed[id].pinned = false;
  return layout;
}
