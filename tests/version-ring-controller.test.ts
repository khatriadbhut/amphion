// Exercise the animation clock and input handling offline. The minimal DOM surface
// here doesn't validate layout or browser hit testing; Playwright covers those.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VersionRing, type RingVersion } from '../client/builder/version-ring.js';

class Element extends EventTarget {
  children: Element[] = [];
  parentElement?: Element;
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  classes = new Set<string>();
  classList = {
    add: (c: string) => { this.classes.add(c); },
    remove: (c: string) => { this.classes.delete(c); },
    toggle: (c: string, on: boolean) => { if (on) this.classes.add(c); else this.classes.delete(c); },
  };
  style = { display: '', setProperty: (k: string, v: string) => { this.attrs.set(k, v); } };
  inert = true;
  clientHeight = 260;
  textContent = '';
  constructor(readonly tag: string) { super(); }
  append(...elements: Element[]) { for (const el of elements) { el.parentElement = this; this.children.push(el); } }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(el => el !== this); }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  removeAttribute(k: string) { this.attrs.delete(k); }
  contains(el: Element): boolean { return this === el || this.children.some(child => child.contains(el)); }
  querySelector(selector: string): Element | undefined {
    return this.children.find(el => selector === 'button' ? el.tag === 'button' : el.attrs.get('id') === selector.slice(1))
      ?? this.children.map(el => el.querySelector(selector)).find(Boolean);
  }
  fire(type: string, props: Record<string, unknown> = {}) { this.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)); }
}

function fixture(count = 7, reducedMotion = false) {
  let now = 0, sequence = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const media = Object.assign(new EventTarget(), { matches: reducedMotion });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal('document', { createElementNS: (_ns: string, tag: string) => new Element(tag) });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++sequence, cb); return sequence; });
  const root = new Element('div'), wheel = new Element('div'), dial = new Element('svg'), hub = new Element('button'), card = new Element('div');
  card.setAttribute('id', 'dial'); wheel.append(dial, hub); root.append(wheel, card);
  const versions: RingVersion[] = Array.from({ length: count }, (_, i) => ({ id: `v${i + 1}`, n: i + 1, tags: i === count - 1 ? ['Draft'] : [], health: 'ok' }));
  const select = vi.fn(), target = vi.fn();
  const ring = new VersionRing(root as unknown as HTMLElement, dial as unknown as SVGSVGElement, select, target);
  ring.update(versions, `v${count}`, false, false);
  const advance = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      now += 16;
      const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(cb => cb(now));
      expect(frames.size).toBeLessThanOrEqual(1);
    }
  };
  const paths = () => dial.children.map(group => group.children[0].attrs.get('d'));
  return { root, wheel, dial, card, hub, versions, ring, select, target, advance, frames, paths, media };
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('version ring input and animation lifecycle', () => {
  it('opens on hover or keyboard focus and closes on pointer exit', () => {
    const f = fixture();
    f.root.fire('mouseenter'); expect(f.root.classes.has('open')).toBe(true); expect(f.card.inert).toBe(false);
    f.root.fire('mouseleave'); expect(f.root.classes.has('open')).toBe(false); expect(f.card.inert).toBe(true);
    f.root.fire('focusin'); expect(f.root.classes.has('open')).toBe(true);
  });
  it('accumulates wheel input on the hub, throttles both axes, and commits only the final settled version', () => {
    const f = fixture(); f.advance(100);
    const wheel = (x: number, y: number) => f.wheel.fire('wheel', { deltaX: x, deltaY: y, deltaMode: 0 });
    wheel(0, -20); expect(f.target).not.toHaveBeenCalled();
    wheel(0, -20); expect(f.target).toHaveBeenLastCalledWith('v6');
    wheel(-40, 0); expect(f.target).toHaveBeenCalledTimes(1);
    f.advance(10); wheel(-1, 0); expect(f.target).toHaveBeenLastCalledWith('v5');
    expect(f.select).not.toHaveBeenCalled();
    f.advance(100); expect(f.select.mock.calls).toEqual([['v5']]);
    expect(f.root.dataset.settled).toBe('true');
  });
  it('has only one animation loop when committing the preview updates the ring', () => {
    const f = fixture();
    f.select.mockImplementation(id => f.ring.update(f.versions, id, false, false));
    f.ring.turn('v4'); f.advance(100);
    expect(f.select).toHaveBeenCalledExactlyOnceWith('v4');
    expect(f.frames.size).toBe(0);
  });
  it('keeps all versions reachable by keyboard while limiting visible slices', () => {
    const f = fixture(30, true);
    expect(f.dial.children).toHaveLength(12);
    f.root.fire('keydown', { key: 'Home' }); f.advance();
    expect(f.select).toHaveBeenLastCalledWith('v1');
    expect(f.dial.children[0].dataset.version).toBe('1');
    f.root.fire('keydown', { key: 'ArrowRight' }); f.advance();
    expect(f.select).toHaveBeenLastCalledWith('v2');
    f.root.fire('keydown', { key: 'End' }); f.advance();
    expect(f.select).toHaveBeenLastCalledWith('v30');
    expect(f.dial.children).toHaveLength(12);
  });
  it.each([false, true])('publishes with reduced motion = %s, blocks turning, then stops and moves Live', reduced => {
    const f = fixture(7, reduced); f.advance(100);
    f.ring.update(f.versions, 'v7', true, true); f.advance(2);
    const initial = f.paths(); f.advance(30);
    expect(f.root.dataset.loading).toBe(reduced ? 'static' : 'travelling');
    if (reduced) expect(f.paths()).toEqual(initial); else expect(f.paths()).not.toEqual(initial);
    f.ring.turn('v2'); expect(f.target).not.toHaveBeenCalled();
    f.versions[6].tags.push('Live'); f.ring.update(f.versions, 'v7', false, false); f.advance(100);
    expect(f.root.dataset.loading).toBe('idle'); expect(f.frames.size).toBe(0);
    expect(f.dial.children[6].attrs.get('aria-label')).toContain('Live');
    expect(f.dial.children[6].children[2].style.display).toBe('');
  });
  it('cancels pending scrubs when a new build or app replaces the selection', () => {
    const f = fixture(); f.ring.turn('v4');
    f.ring.update(f.versions, 'v7', true, false); f.advance(100);
    expect(f.select).not.toHaveBeenCalled(); expect(f.root.dataset.settled).toBe('true');
  });
});
