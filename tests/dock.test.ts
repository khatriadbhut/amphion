import { describe, expect, it } from 'vitest';
import { DOCK_MAX_SCALE, DOCK_PUSH, Spring, iconTargets } from '../client/builder/dock.js';

describe('VerticalDock spring magnification physics', () => {
  it('peaks at DOCK_MAX_SCALE directly over an icon and pushes neighbours apart symmetrically', () => {
    const onIcon = iconTargets(100, 100);
    expect(onIcon.scale).toBeCloseTo(DOCK_MAX_SCALE, 4);
    expect(onIcon.y).toBeCloseTo(0, 4);

    const above = iconTargets(100, 48); // icon above pointer slides up (negative y)
    const below = iconTargets(100, 152); // icon below pointer slides down (positive y)
    expect(above.scale).toBeCloseTo(below.scale, 4);
    expect(above.scale).toBeGreaterThan(1);
    expect(above.scale).toBeLessThan(DOCK_MAX_SCALE);
    expect(above.y).toBeLessThan(0);
    expect(below.y).toBeCloseTo(-above.y, 4);

    const farAbove = iconTargets(300, 20);
    expect(farAbove.scale).toBe(1);
    expect(farAbove.y).toBe(-DOCK_PUSH);

    const idle = iconTargets(-Infinity, 100);
    expect(idle).toEqual({ scale: 1, y: 0 });
  });

  it('spring converges smoothly to its target and marks itself settled', () => {
    const s = new Spring(1);
    s.target = DOCK_MAX_SCALE;
    for (let i = 0; i < 60; i++) s.step(1 / 60);
    expect(s.v).toBeCloseTo(DOCK_MAX_SCALE, 2);
    expect(s.settled).toBe(true);

    s.target = 1;
    for (let i = 0; i < 60; i++) s.step(1 / 60);
    expect(s.v).toBeCloseTo(1, 2);
    expect(s.settled).toBe(true);
  });
});
