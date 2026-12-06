import { CELL, GRID_WIDTH, minimumSize } from './defaults.js';
import { cloneLayout, getPiece, getPlaced, inside, Occupancy, snap } from './geometry.js';
import type { Layout, Placed, PlacementOptions, Point, Result, Size } from './types.js';

function missing(id: string): Result {
  return { ok: false, reason: 'missing', message: `There is no piece named ${id}.` };
}

function failureFor(layout: Layout, candidate: Placed): Result | undefined {
  if (!inside(candidate)) return { ok: false, reason: 'outside', message: 'Keep the piece inside the 48u-wide grid, at or below the top.' };
  const min = minimumSize(getPiece(layout, candidate.id));
  if (candidate.w < min.w || candidate.h < min.h) {
    return { ok: false, reason: 'too_small', message: `The minimum size is ${min.w}u wide by ${min.h}u tall.` };
  }
  const others = Object.values(layout.placed).filter(p => p.id !== candidate.id);
  const blockers = new Occupancy(others).blockers(candidate);
  if (!blockers.length) return undefined;
  const sameSize = blockers.length === 1 && blockers[0].w === candidate.w && blockers[0].h === candidate.h;
  return { ok: false, reason: 'occupied', blockers: blockers.map(p => p.id),
    message: `That spot is taken by ${blockers.map(p => p.id).join(', ')}.`,
    ...(sameSize ? { swapOffer: blockers[0].id } : {}),
  };
}

function apply(layout: Layout, piece: Placed): Result {
  const failure = failureFor(layout, piece);
  if (failure) return failure;
  const next = cloneLayout(layout);
  next.placed[piece.id] = { ...piece, pinned: true };
  return { ok: true, layout: next };
}

export function move(layout: Layout, id: string, to: Point, opts: PlacementOptions = {}): Result {
  const p = getPlaced(layout, id);
  if (!p) return missing(id);
  // Reject negative requests before rounding, so a drop outside cannot snap back in.
  if (to.x < 0 || to.y < 0) return { ok: false, reason: 'outside', message: 'Keep the piece inside the grid.' };
  return apply(layout, { ...p, x: snap(to.x, opts.fine), y: snap(to.y, opts.fine) });
}

export function resize(layout: Layout, id: string, size: Size, opts: PlacementOptions = {}): Result {
  const p = getPlaced(layout, id);
  if (!p) return missing(id);
  const min = minimumSize(getPiece(layout, id));
  if (size.w < min.w || size.h < min.h) {
    return { ok: false, reason: 'too_small', message: `The minimum size is ${min.w}u wide by ${min.h}u tall.` };
  }
  return apply(layout, { ...p, w: snap(size.w, opts.fine), h: snap(size.h, opts.fine) });
}

export function swap(layout: Layout, a: string, b: string): Result {
  const first = getPlaced(layout, a);
  const second = getPlaced(layout, b);
  if (!first) return missing(a);
  if (!second) return missing(b);
  if (a === b) return { ok: false, reason: 'invalid', message: 'Choose two different pieces to swap.' };
  const nextA = { ...first, x: second.x, y: second.y, pinned: true };
  const nextB = { ...second, x: first.x, y: first.y, pinned: true };
  const trial = cloneLayout(layout);
  trial.placed[a] = nextA;
  trial.placed[b] = nextB;
  return failureFor(trial, nextA) ?? failureFor(trial, nextB) ?? { ok: true, layout: trial };
}

export interface Relative { beside?: string; below?: string; above?: string; side?: 'left' | 'right' }

export function placeRelative(layout: Layout, id: string, rel: Relative): Result {
  const p = getPlaced(layout, id);
  if (!p) return missing(id);
  const references = [rel.beside, rel.below, rel.above].filter((v): v is string => v !== undefined);
  if (references.length !== 1 || references[0] === id || (rel.side && !rel.beside)) {
    return { ok: false, reason: 'invalid', message: 'Choose one other piece and one direction.' };
  }
  const anchor = getPlaced(layout, references[0]);
  if (!anchor) return missing(references[0]);
  const right = rel.side !== 'left';
  const ideal: Point = rel.beside
    ? { x: right ? anchor.x + anchor.w : anchor.x - p.w, y: anchor.y }
    : { x: anchor.x, y: rel.below ? anchor.y + anchor.h : anchor.y - p.h };
  const others = Object.values(layout.placed).filter(other => other.id !== id);
  const occupied = new Occupancy(others);
  const bottom = Math.max(anchor.y + anchor.h, ...others.map(other => other.y + other.h));
  const maxY = rel.above ? anchor.y - p.h : rel.below ? Math.ceil(bottom / CELL) * CELL : anchor.y + anchor.h - 1;
  let best: Point | undefined;
  let distance = Infinity;
  // A nearest free row touches the preferred row or an obstacle edge. This keeps
  // searches finite even when someone has placed a piece very far down the canvas.
  const rows = new Set([0, Math.floor(ideal.y / CELL) * CELL, Math.ceil(ideal.y / CELL) * CELL]);
  for (const other of others) {
    rows.add(Math.ceil((other.y + other.h) / CELL) * CELL);
    rows.add(Math.floor((other.y - p.h) / CELL) * CELL);
  }
  for (const y of [...rows].filter(y => y >= 0 && y <= maxY).sort((a, b) => a - b)) {
    if (rel.beside && y + p.h <= anchor.y) continue;
    if (rel.below && y < anchor.y + anchor.h) continue;
    for (let x = 0; x + p.w <= GRID_WIDTH; x += CELL) {
      if (rel.beside && (right ? x < anchor.x + anchor.w : x + p.w > anchor.x)) continue;
      if (!rel.beside && (x + p.w <= anchor.x || x >= anchor.x + anchor.w)) continue;
      const nextDistance = Math.abs(x - ideal.x) + Math.abs(y - ideal.y);
      if (nextDistance < distance && !occupied.blockers({ ...p, x, y }).length) {
        best = { x, y };
        distance = nextDistance;
      }
    }
  }
  if (best) return apply(layout, { ...p, ...best });
  return { ok: false, reason: 'occupied', message: `There is no free spot ${rel.beside ? 'beside' : rel.above ? 'above' : 'below'} ${anchor.id}.` };
}

export function readingOrderForPhone(layout: Layout): string[] { return [...layout.order]; }
