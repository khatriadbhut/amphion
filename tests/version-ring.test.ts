import { describe, expect, it } from 'vitest';
import { sectorPath, shortTurn, spring, versionWindow } from '../client/builder/version-ring.js';

describe('the portfolio ring geometry and motion', () => {
  it('uses true tangent fillets at the outer and inner radial corners', () => {
    const path = sectorPath(0, 0, 60, 110, 0, Math.PI / 3, 6);
    const commands = path.match(/[MLA][^MLAZ]+/g)!;
    const values = (i: number) => commands[i].slice(1).trim().split(/\s+/).map(Number);
    const start = values(0), outer = values(1).slice(-2), inner = values(6).slice(-2);
    // At the radial edge, each fillet's centre is k away from that edge.
    // Its distance from the ring centre must be r1-k (outer), r0+k (inner).
    expect(start[1]).toBe(0);
    expect(Math.hypot(start[0], 6)).toBeCloseTo(104, 2);
    expect(Math.hypot(...outer)).toBeCloseTo(110, 2);
    expect(Math.hypot(...inner)).toBeCloseTo(60, 2);
    const outerCentre = outer.map(v => v * 104 / 110);
    const innerCentre = inner.map(v => v * 66 / 60);
    expect(outerCentre[0]).toBeCloseTo(start[0], 2);
    expect(outerCentre[1]).toBeCloseTo(6, 2);
    expect(innerCentre[1]).toBeCloseTo(6, 2);
    expect(path.endsWith(' Z')).toBe(true);
  });
  it.each([.08, Math.PI / 6, Math.PI / 2, Math.PI * 1.5])('keeps narrow and wide slices finite (span %s)', span => {
    const path = sectorPath(130, 130, 60, 110, -.4, span - .4, 6);
    expect(path).not.toMatch(/NaN|Infinity/);
    expect(path.match(/ A /g)).toHaveLength(6);
  });
  it('omits degenerate slices', () => {
    expect(sectorPath(0, 0, 60, 110, 0, .01, 6)).toBe('');
    expect(sectorPath(0, 0, 60, 61, 0, 1, 6)).toBe('');
  });
  it.each([1 / 120, 1 / 60, .1])('settles without overshooting at frame interval %s', dt => {
    const s = { x: 0, v: 0 };
    let previous = 0;
    for (let i = 0; i < 240; i++) {
      spring(s, 1, dt);
      expect(s.x).toBeGreaterThanOrEqual(previous);
      expect(s.x).toBeLessThanOrEqual(1);
      previous = s.x;
    }
    expect(s).toEqual({ x: 1, v: 0 });
  });
  it('takes the short way across the seam', () => {
    expect(shortTurn(11, 0, 12)).toBe(1);
    expect(shortTurn(0, 11, 12)).toBe(-1);
    for (let from = 0; from < 12; from++) for (let to = 0; to < 12; to++) {
      const delta = shortTurn(from, to, 12);
      expect(Math.abs(delta)).toBeLessThanOrEqual(6);
      expect(((from + delta) % 12 + 12) % 12).toBe(to);
    }
  });
  it('shows the latest 12 at the draft and always includes each older selected version', () => {
    const versions = Array.from({ length: 40 }, (_, i) => i + 1);
    expect(versionWindow(versions, 39).versions).toEqual(versions.slice(-12));
    for (let i = 0; i < versions.length; i++) {
      const window = versionWindow(versions, i);
      expect(window.versions).toHaveLength(12);
      expect(window.versions).toContain(versions[i]);
      expect(window.versions).toEqual(versions.slice(window.start, window.start + 12));
    }
    expect(versionWindow([1], 0).versions).toEqual([1]);
  });
});
