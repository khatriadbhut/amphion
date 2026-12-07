import { describe, expect, it } from 'vitest';
import {
  addPieceToSection,
  alignPieces,
  autoPlace,
  distributePieces,
  equalWidths,
  inspectSectionCandidates,
  makeSection,
  moveGroup,
  moveSection,
  removeEmptySection,
  removePieceFromSection,
  resizeSection,
  setSpacing,
  toggleFillHeight,
  toggleSectionCollapse,
  toggleSticky,
  ungroupSection,
  validate,
  type Layout,
} from '../shared/layout/index.js';

function sampleLayout(): Layout {
  return autoPlace([
    { id: 'a', kind: 'number', size: 'small' },  // 12u x 4u
    { id: 'b', kind: 'number', size: 'small' },  // 12u x 4u
    { id: 'c', kind: 'number', size: 'small' },  // 12u x 4u
    { id: 'tbl', kind: 'table', size: 'full' },  // 48u x 12u
  ]);
}

describe('multi-select, alignment, equal widths, distribute, spacing', () => {
  it('moves a selected group together while preserving spacing and blocking collisions', () => {
    const base = sampleLayout();
    // Put a and b on row 0, c on row 0, tbl below; move a+b down onto empty rows below tbl
    const moved = moveGroup(base, ['a', 'b'], { x: 4, y: 20 });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.layout.placed.a.x).toBe(base.placed.a.x + 4);
    expect(moved.layout.placed.b.x).toBe(base.placed.b.x + 4);
    expect(moved.layout.placed.b.x - moved.layout.placed.a.x).toBe(base.placed.b.x - base.placed.a.x);
    expect(validate(moved.layout)).toEqual([]);

    // Moving a+b down by 4u collides with tbl
    const blocked = moveGroup(base, ['a', 'b'], { x: 0, y: 4 });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.blockers).toContain('tbl');
  });

  it('aligns left/centerX without pushing and matches widths to the widest selected piece', () => {
    const layout: Layout = {
      order: ['a', 'b'],
      pieces: {
        a: { id: 'a', kind: 'number', size: 'small' },
        b: { id: 'b', kind: 'number', size: 'medium' },
      },
      placed: {
        a: { id: 'a', x: 8, y: 0, w: 12, h: 4, pinned: true },
        b: { id: 'b', x: 16, y: 8, w: 20, h: 4, pinned: true },
      },
    };
    const left = alignPieces(layout, ['a', 'b'], 'left');
    expect(left.ok).toBe(true);
    if (left.ok) {
      expect(left.layout.placed.a.x).toBe(8);
      expect(left.layout.placed.b.x).toBe(8);
    }

    const eq = equalWidths(layout, ['a', 'b']);
    expect(eq.ok).toBe(true);
    if (eq.ok) {
      expect(eq.layout.placed.a.w).toBe(20);
      expect(eq.layout.placed.b.w).toBe(20);
    }
  });

  it('distributes three pieces evenly across the outer span and switches spacing presets', () => {
    const layout: Layout = {
      order: ['a', 'b', 'c'],
      pieces: {
        a: { id: 'a', kind: 'number', size: 'small' },
        b: { id: 'b', kind: 'number', size: 'small' },
        c: { id: 'c', kind: 'number', size: 'small' },
      },
      placed: {
        a: { id: 'a', x: 0, y: 0, w: 8, h: 4, pinned: true },
        b: { id: 'b', x: 8, y: 0, w: 8, h: 4, pinned: true },
        c: { id: 'c', x: 32, y: 0, w: 8, h: 4, pinned: true },
      },
    };
    const dist = distributePieces(layout, ['a', 'b', 'c'], 'x');
    expect(dist.ok).toBe(true);
    if (dist.ok) {
      expect(dist.layout.placed.a.x).toBe(0);
      expect(dist.layout.placed.b.x).toBe(16);
      expect(dist.layout.placed.c.x).toBe(32);
    }
    const roomy = setSpacing(layout, 'roomy');
    expect(roomy.spacing).toBe('roomy');
  });
});

describe('sections: make, move, shrink/reflow/restore, auto-shift vs pinned blocker, empty lifecycle', () => {
  it('detects unselected pieces inside the bounding box and creates one-level sections', () => {
    const layout: Layout = {
      order: ['a', 'mid', 'b'],
      pieces: {
        a: { id: 'a', kind: 'number', size: 'small' },
        mid: { id: 'mid', kind: 'number', size: 'small' },
        b: { id: 'b', kind: 'number', size: 'small' },
      },
      placed: {
        a: { id: 'a', x: 0, y: 0, w: 12, h: 4, pinned: true },
        mid: { id: 'mid', x: 12, y: 0, w: 12, h: 4, pinned: true },
        b: { id: 'b', x: 24, y: 0, w: 12, h: 4, pinned: true },
      },
    };
    const cand = inspectSectionCandidates(layout, ['a', 'b']);
    expect(cand?.insideUnselected).toEqual(['mid']);

    const made = makeSection(layout, ['a', 'mid', 'b'], 'Top numbers');
    expect(made.ok).toBe(true);
    if (!made.ok || !made.sectionId) return;
    expect(made.layout.sections?.[0].title).toBe('Top numbers');
    expect(made.layout.sections?.[0].w).toBe(36);

    // One-level rule: cannot nest a section inside a section
    const nested = makeSection(made.layout, ['a', 'b']);
    expect(nested.ok).toBe(false);

    // Move whole section down
    const moved = moveSection(made.layout, made.sectionId, { x: 4, y: 8 });
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      expect(moved.layout.placed.a.x).toBe(4);
      expect(moved.layout.placed.mid.x).toBe(16);
      expect(moved.layout.placed.b.x).toBe(28);
    }
  });

  it('shrinks by reflowing in reading order, restores original on widen, and respects auto vs pinned below', () => {
    const base: Layout = {
      order: ['a', 'b', 'below'],
      pieces: {
        a: { id: 'a', kind: 'number', size: 'medium' }, // min 8u x 4u
        b: { id: 'b', kind: 'number', size: 'medium' }, // min 8u x 4u
        below: { id: 'below', kind: 'table', size: 'full' },
      },
      placed: {
        a: { id: 'a', x: 0, y: 0, w: 16, h: 4, pinned: true },
        b: { id: 'b', x: 16, y: 0, w: 16, h: 4, pinned: true },
        below: { id: 'below', x: 0, y: 4, w: 48, h: 12, pinned: false }, // auto-placed below
      },
    };
    const made = makeSection(base, ['a', 'b'], 'Summary');
    expect(made.ok).toBe(true);
    if (!made.ok || !made.sectionId) return;

    // Cannot shrink narrower than widest member's minimum (8u = 2 cols)
    const tooNarrow = resizeSection(made.layout, made.sectionId, 4);
    expect(tooNarrow.ok).toBe(false);

    // Shrink to 16u: a and b stack vertically (height grows 4u -> 8u), pushing auto-placed `below` down by 4u
    const shrunk = resizeSection(made.layout, made.sectionId, 16);
    expect(shrunk.ok).toBe(true);
    if (!shrunk.ok) return;
    expect(shrunk.layout.placed.a).toMatchObject({ x: 0, y: 0, w: 16 });
    expect(shrunk.layout.placed.b).toMatchObject({ x: 0, y: 4, w: 16 });
    expect(shrunk.layout.placed.below.y).toBe(8);

    // Widen back to 32u: original side-by-side arrangement is restored intact!
    const restored = resizeSection(shrunk.layout, made.sectionId, 32);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.layout.placed.a).toMatchObject({ x: 0, y: 0, w: 16 });
      expect(restored.layout.placed.b).toMatchObject({ x: 16, y: 0, w: 16 });
    }

    // If `below` is PINNED, shrinking that would collide stops with a hint
    const pinnedBelow = structuredClone(made.layout);
    pinnedBelow.placed.below.pinned = true;
    const stopped = resizeSection(pinnedBelow, made.sectionId, 16);
    expect(stopped.ok).toBe(false);
    if (!stopped.ok) expect(stopped.blockers).toContain('below');
  });

  it('keeps an empty section alive as a dotted outline until removed separately, and supports collapse/ungroup', () => {
    const base = sampleLayout();
    const made = makeSection(base, ['a'], 'Solo');
    expect(made.ok).toBe(true);
    if (!made.ok || !made.sectionId) return;

    const collapsed = toggleSectionCollapse(made.layout, made.sectionId);
    expect(collapsed.ok && collapsed.layout.sections?.[0].collapsed).toBe(true);

    const emptied = removePieceFromSection(made.layout, made.sectionId, 'a');
    expect(emptied.ok && emptied.becameEmpty).toBe(true);
    if (!emptied.ok) return;
    expect(emptied.layout.sections?.[0].pieceIds).toEqual([]);

    // Dropping a piece back in keeps it alive
    const kept = addPieceToSection(emptied.layout, made.sectionId, 'b');
    expect(kept.ok && kept.layout.sections?.[0].pieceIds).toEqual(['b']);

    // Separate click outside removes an empty section cleanly
    const dismissed = removeEmptySection(emptied.layout, made.sectionId);
    expect(dismissed.ok && !dismissed.layout.sections).toBe(true);

    const ungrouped = ungroupSection(made.layout, made.sectionId);
    expect(ungrouped.ok && !ungrouped.layout.sections).toBe(true);
  });
});

describe('sticky bars and fill remaining height', () => {
  it('allows sticky only on compact kinds and fillHeight on one main scrollable piece', () => {
    const base = sampleLayout();
    expect(toggleSticky(base, 'a').ok).toBe(true);
    expect(toggleSticky(base, 'tbl').ok).toBe(false);

    const filled = toggleFillHeight(base, 'tbl');
    expect(filled.ok && filled.layout.fillHeight).toBe('tbl');
    expect(toggleFillHeight(base, 'a').ok).toBe(false);
  });
});
