export type PieceKind =
  | 'table' | 'list' | 'detail' | 'number' | 'chart' | 'form' | 'result'
  | 'search' | 'checklist' | 'text' | 'timeline' | 'cardlist' | 'queue'
  | 'progress' | 'button' | 'custom';
export type SizeClass = 'small' | 'medium' | 'large' | 'full';

export interface PieceIn {
  id: string;
  kind: PieceKind;
  size: SizeClass;
  minW?: number;
  minH?: number;
}
export interface Placed {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  pinned: boolean;
}
export type SpacingPreset = 'tight' | 'normal' | 'roomy';

export interface Section {
  id: string;
  title?: string;
  /** Reading order of member pieces inside this section (one level only; never nested). */
  pieceIds: string[];
  x: number;
  y: number;
  w: number;
  h: number;
  collapsed?: boolean;
  /** Original relative geometry at `w`, so shrinking then widening restores the deliberate layout (Astra 21). */
  original?: {
    w: number;
    rel: Record<string, { x: number; y: number; w: number; h: number }>;
  };
}

export interface Layout {
  order: string[];
  placed: Record<string, Placed>;
  // Geometry alone cannot recover kind-specific minimums after a JSON round trip.
  pieces?: Record<string, PieceIn>;
  /** Gutter spacing preset (changes gutters between tracks, never empty cells). */
  spacing?: SpacingPreset;
  /** Optional one-level titled groups of pieces that move and reflow together. */
  sections?: Section[];
  /** Compact pieces (search/filter/number/summary bars) that stay pinned while scrolling. */
  sticky?: string[];
  /** Single main scrollable piece per screen that expands to fill remaining viewport height. */
  fillHeight?: string;
}
export interface Point { x: number; y: number }
export interface Size { w: number; h: number }
export interface PlacementOptions { fine?: boolean }
export type FailureReason = 'occupied' | 'outside' | 'too_small' | 'missing' | 'invalid';
export type Result = { ok: true; layout: Layout } | {
  ok: false;
  reason: FailureReason;
  message: string;
  blockers?: string[];
  swapOffer?: string;
};
export interface Issue {
  reason: 'overlap' | 'outside' | 'too_small' | 'missing' | 'duplicate' | 'id_mismatch';
  ids: string[];
  message: string;
}
export interface ContentConflict { id: string; blockers: string[]; message: string }
export interface ContentHeightResult {
  /** Temporary geometry for this render, including effective content heights. */
  layout: Layout;
  /** Persist this instead: content measurements must not replace saved minimums. */
  savedLayout: Layout;
  conflicts: ContentConflict[];
}
