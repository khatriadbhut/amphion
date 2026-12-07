import { GRID_WIDTH, minimumSize } from './defaults.js';
import { getPiece, inside, overlaps } from './geometry.js';
import type { Issue, Layout } from './types.js';

export function validate(layout: Layout, maxW = GRID_WIDTH): Issue[] {
  const issues: Issue[] = [];
  const ordered = new Set<string>();
  for (const id of layout.order) {
    if (ordered.has(id)) issues.push({ reason: 'duplicate', ids: [id], message: `${id} appears more than once in reading order.` });
    ordered.add(id);
    if (!Object.hasOwn(layout.placed, id)) issues.push({ reason: 'missing', ids: [id], message: `${id} has no placement.` });
  }
  const entries = Object.entries(layout.placed);
  for (const [id, p] of entries) {
    if (!ordered.has(id)) issues.push({ reason: 'missing', ids: [id], message: `${id} is missing from reading order.` });
    if (p.id !== id) issues.push({ reason: 'id_mismatch', ids: [id, p.id], message: `Placement key ${id} does not match its id ${p.id}.` });
    if (!inside(p, maxW)) issues.push({ reason: 'outside', ids: [id], message: `${id} must have integer geometry inside the ${maxW}u-wide grid.` });
    const min = minimumSize(getPiece(layout, id));
    if (p.w < min.w || p.h < min.h) issues.push({ reason: 'too_small', ids: [id], message: `${id} needs at least ${min.w}u by ${min.h}u.` });
  }
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const [a, first] = entries[i];
      const [b, second] = entries[j];
      if (overlaps(first, second)) issues.push({ reason: 'overlap', ids: [a, b], message: `${a} overlaps ${b}.` });
    }
  }
  return issues;
}
