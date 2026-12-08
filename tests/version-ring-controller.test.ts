// Exercise the animation clock and input handling offline. The minimal DOM surface
// here doesn't validate layout or browser hit testing; Playwright covers those.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOLD_PUBLISH_MS, VersionRing, type RingVersion } from '../client/builder/version-ring.js';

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
  style: Record<string, any> = {
    display: '',
    transform: '',
    opacity: '',
    visibility: '',
    strokeDasharray: '',
    strokeDashoffset: '',
    setProperty: (k: string, v: string) => { this.attrs.set(k, v); },
  };
  inert = true;
  clientHeight = 240;
  textContent = '';
  constructor(readonly tag: string) { super(); }
  append(...elements: Element[]) { for (const el of elements) { el.parentElement = this; this.children.push(el); } }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(el => el !== this); }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  removeAttribute(k: string) { this.attrs.delete(k); }
  contains(el: Element): boolean { return this === el || this.children.some(child => child.contains(el)); }
  animate() {
    return { cancel() {}, finished: Promise.resolve(), playState: 'finished' } as unknown as Animation;
  }
  querySelector(selector: string): Element | undefined {
    const match = (el: Element) => {
      if (selector === 'button') return el.tag === 'button';
      if (selector.startsWith('#')) return el.attrs.get('id') === selector.slice(1);
      if (selector.startsWith('.')) return el.classes.has(selector.slice(1));
      return el.tag === selector;
    };
    return this.children.find(match) ?? this.children.map(el => el.querySelector(selector)).find(Boolean);
  }
  fire(type: string, props: Record<string, unknown> = {}) { this.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)); }
}

function fixture(count = 7, reducedMotion = false) {
  let now = 0, sequence = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const media = Object.assign(new EventTarget(), { matches: reducedMotion });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal('getComputedStyle', (el: Element) => ({ transform: el.style.transform || 'none', opacity: el.style.opacity || '1' }));
  vi.stubGlobal('DOMMatrix', class { a = 0.38; e = 0; });
  vi.stubGlobal('document', { createElementNS: (_ns: string, tag: string) => new Element(tag) });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++sequence, cb); return sequence; });
  const root = new Element('div');
  const wheel = new Element('div'); wheel.classList.add('ring-wheel');
  const dial = new Element('svg'); dial.setAttribute('id', 'ringSvg');
  const hub = new Element('button'); hub.setAttribute('id', 'knob');
  const holdFill = new Element('span'); holdFill.setAttribute('id', 'ringHoldFill');
  const spinArc = new Element('circle'); spinArc.setAttribute('id', 'ringSpinArc');
  const card = new Element('div'); card.setAttribute('id', 'dial');
  hub.append(holdFill);
  wheel.append(dial, spinArc, hub);
  root.append(card, wheel);
  const versions: RingVersion[] = Array.from({ length: count }, (_, i) => ({ id: `v${i + 1}`, n: i + 1, tags: i === count - 1 ? ['Draft'] : [], health: 'ok' }));
  const select = vi.fn(), target = vi.fn(), publish = vi.fn();
  const ring = new VersionRing({
    root: root as unknown as HTMLElement,
    dial: dial as unknown as SVGSVGElement,
    onSelect: select,
    onTarget: target,
    onPublish: publish,
  });
  ring.update(versions, `v${count}`, false, false);
  const advance = (ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      now += 16;
      const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(cb => cb(now));
      expect(frames.size).toBeLessThanOrEqual(1);
    }
  };
  const paths = () => dial.children.map(group => group.children[0].attrs.get('d'));
  return { root, wheel, dial, card, hub, holdFill, spinArc, versions, ring, select, target, publish, advance, frames, paths, media };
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
    f.advance(120); expect(f.select.mock.calls).toEqual([['v5']]);
    expect(f.root.dataset.settled).toBe('true');
  });
  it('has only one animation loop when committing the preview updates the ring', () => {
    const f = fixture();
    f.select.mockImplementation(id => f.ring.update(f.versions, id, false, false));
    f.ring.turn('v4'); f.advance(120);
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
  it('press-and-hold on the hub fills the circular loader and publishes after HOLD_PUBLISH_MS; early release rewinds without publishing', () => {
    const f = fixture(); f.advance(100);
    // Short hold + release: does not publish and smoothly rewinds to 0
    f.hub.fire('pointerdown', { button: 0, pointerId: 1 });
    f.advance(15); // 240 ms < 720 ms
    expect(f.publish).not.toHaveBeenCalled();
    expect(Number(f.root.attrs.get('--hold'))).toBeGreaterThan(0.2);
    f.hub.fire('pointerup', { pointerId: 1 });
    f.advance(40);
    expect(f.publish).not.toHaveBeenCalled();
    expect(Number(f.root.attrs.get('--hold'))).toBe(0);

    // Full hold: fires onPublish once
    f.hub.fire('pointerdown', { button: 0, pointerId: 2 });
    f.advance(Math.ceil(HOLD_PUBLISH_MS / 16) + 2);
    expect(f.publish).toHaveBeenCalledExactlyOnceWith('v7');
  });
  it('does not start hold-to-publish when the selected version is already Live', () => {
    const f = fixture();
    f.versions[6].tags.push('Live');
    f.ring.update(f.versions, 'v7', false, false);
    f.advance(100);
    f.hub.fire('pointerdown', { button: 0, pointerId: 1 });
    f.advance(60);
    expect(f.publish).not.toHaveBeenCalled();
    expect(f.ring.isHolding).toBe(false);
  });
  it.each([false, true])('publishes with reduced motion = %s, blocks turning, orbits only the middle hub rim, then stops and moves Live', reduced => {
    const f = fixture(7, reduced); f.advance(100);
    f.ring.update(f.versions, 'v7', true, true); f.advance(2);
    const initialSpin = f.spinArc.style.transform;
    const initialPaths = f.paths();
    f.advance(30);
    expect(f.root.dataset.loading).toBe(reduced ? 'static' : 'travelling');
    // Outer slices stay calm during publishing; only the middle hub rim orbits
    expect(f.paths()).toEqual(initialPaths);
    if (reduced) expect(f.spinArc.style.transform).toBe(initialSpin);
    else expect(f.spinArc.style.transform).not.toBe(initialSpin);
    f.ring.turn('v2'); expect(f.target).not.toHaveBeenCalled();
    f.versions[6].tags.push('Live'); f.ring.update(f.versions, 'v7', false, false); f.advance(120);
    expect(f.root.dataset.loading).toBe('idle'); expect(f.frames.size).toBe(0);
    expect(f.dial.children[6].attrs.get('aria-label')).toContain('Live');
    expect(f.dial.children[6].children[2].style.display).toBe('');
  });
  it('cancels pending scrubs when a new build or app replaces the selection', () => {
    const f = fixture(); f.ring.turn('v4');
    f.ring.update(f.versions, 'v7', true, false); f.advance(120);
    expect(f.select).not.toHaveBeenCalled(); expect(f.root.dataset.settled).toBe('true');
  });
  it('completes the full ring with no empty slices and springs newly added versions in between', () => {
    const f = fixture(3, false);
    f.advance(80);
    // 3 versions -> exactly 3 slices completing the full ring, zero empty placeholder slices
    expect(f.dial.children).toHaveLength(3);
    expect(f.dial.children.every(g => !g.classes.has('empty'))).toBe(true);
    const v3NodeBefore = f.dial.children[2];

    // Adding v4 reuses existing slice nodes and springs v4 smoothly in between
    const nextVersions: RingVersion[] = [
      ...f.versions.map(v => ({ ...v, tags: [] })),
      { id: 'v4', n: 4, tags: ['Draft'], health: 'ok' },
    ];
    f.ring.update(nextVersions, 'v4', false, false);
    expect(f.dial.children).toHaveLength(4);
    expect(f.dial.children[2]).toBe(v3NodeBefore);
    f.advance(2); // early birth frame: v4 is emerging (partial opacity, narrow arc)
    const earlyOpacity = Number(f.dial.children[3].style.opacity || '1');
    expect(earlyOpacity).toBeLessThan(0.9);
    const earlyPath = f.dial.children[3].children[0].attrs.get('d');
    f.advance(10); // mid-spring
    expect(f.dial.children[3].children[0].attrs.get('d')).not.toBe(earlyPath);
    f.advance(100); // settled
    expect(f.dial.children[3].style.opacity).toBe('');
    expect(f.frames.size).toBe(0);
  });
});
