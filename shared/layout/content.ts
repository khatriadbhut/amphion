import { GRID_WIDTH } from './defaults.js';
import { cloneLayout, inside, overlaps } from './geometry.js';
import type { ContentHeightResult, Layout, Placed } from './types.js';

const sharesColumns = (a: Placed, b: Placed): boolean => a.x < b.x + b.w && b.x < a.x + a.w;

export function applyContentHeights(layout: Layout, heights: Record<string, number>, maxW = GRID_WIDTH): ContentHeightResult {
  let rendered = cloneLayout(layout);
  const conflicts: ContentHeightResult['conflicts'] = [];
  const baseline = Object.values(layout.placed).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const source of baseline) {
    const height = Math.ceil(heights[source.id] ?? source.h);
    if (!Number.isSafeInteger(height) || height <= source.h) continue;
    const trial = cloneLayout(rendered);
    trial.placed[source.id].h = height;
    if (!inside(trial.placed[source.id], maxW)) continue;
    // Original vertical order defines the dependency chain; independent columns stay put.
    for (const original of baseline) {
      const current = trial.placed[original.id];
      if (current.pinned) continue;
      // A piece moves down just enough to clear everything above it in its columns, keeping its
      // SMALLEST original gap (the person's spacing to the nearest piece). Keeping every gap would also
      // keep the slack under a shorter row neighbour, pushing pieces further than the row grew.
      let minGap = Infinity;
      let lowest = -Infinity;
      for (const above of baseline) {
        if (above.id === original.id || above.y + above.h > original.y || !sharesColumns(above, original)) continue;
        const previous = trial.placed[above.id];
        minGap = Math.min(minGap, original.y - above.y - above.h);
        lowest = Math.max(lowest, previous.y + previous.h);
      }
      if (minGap !== Infinity) current.y = Math.max(current.y, lowest + minGap);
    }
    const blockers = new Set<string>();
    for (const pinned of Object.values(trial.placed).filter(p => p.pinned)) {
      for (const other of Object.values(trial.placed)) {
        if (pinned.id !== source.id && other.id !== pinned.id && overlaps(pinned, other)) blockers.add(pinned.id);
      }
    }
    if (blockers.size) {
      // Roll back the entire growth chain: the renderer scrolls this source instead.
      conflicts.push({ id: source.id, blockers: [...blockers],
        message: `${source.id} cannot grow because ${[...blockers].join(', ')} is pinned.` });
    } else if (Object.values(trial.placed).every(p => inside(p, maxW))) rendered = trial;
  }
  return { layout: rendered, savedLayout: cloneLayout(layout), conflicts };
}
