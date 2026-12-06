// Bridges the app format to the layout engine: app piece kinds → engine kinds, and the app's layout.
import { autoPlace } from './packing.js';
import { validate } from './validate.js';
import type { Layout, PieceIn, PieceKind } from './types.js';

const KIND: Record<string, PieceKind> = { stats: 'number', inputs: 'form' }; // everything else maps 1:1

export function engineKind(kind: string): PieceKind { return (KIND[kind] ?? kind) as PieceKind; }

/** The layout for an app: keeps hand-placed (pinned) positions from `existing`, auto-places the rest in reading order. */
export function layoutForPieces(pieces: { id: string; kind: string; size: PieceIn['size'] }[], existing?: unknown): Layout {
  const ins: PieceIn[] = pieces.map((p) => ({ id: p.id, kind: engineKind(p.kind), size: p.size }));
  const prior = existing && typeof existing === 'object' && 'placed' in (existing as any) && validate(existing as Layout).length === 0 ? (existing as Layout) : undefined;
  return autoPlace(ins, prior);
}
