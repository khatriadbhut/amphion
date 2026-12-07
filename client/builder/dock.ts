// Vertical Mac-style spring dock, ported from the owner's design-library reference
// (docs/briefs/dock-reference/Element.jsx — Build UI magnified dock physics):
//   - Fixed-size icon boxes (zero layout change under the pointer, eliminating hover jitter).
//   - Damped harmonic oscillator integrated in 1 ms steps: mass 0.1, stiffness 170, damping 12.
//   - Pointer Y distance → scale [1, 1.56, 1] + neighbour Y slide via transforms only; origin left.
//   - Background tray stretches softly at the top/bottom ends through the same spring.
//   - Sleeps rAF automatically once all springs settle; disabled under prefers-reduced-motion
//     and gently rests to 1.0 while a dock panel is open.

export const DOCK_SPRING = { mass: 0.1, stiffness: 170, damping: 12 } as const;
export const DOCK_RANGE = 104;
export const DOCK_MAX_SCALE = 1.56;
export const DOCK_PUSH = 15;
export const DOCK_EDGE_STRETCH = 12;

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export function mapRange(v: number, [a, b, c]: readonly [number, number, number], [x, y, z]: readonly [number, number, number]): number {
  return v <= b
    ? x + (y - x) * clamp01((v - a) / (b - a))
    : y + (z - y) * clamp01((v - b) / (c - b));
}

/** Exact Build UI / Framer spring integrator in 1 ms steps. */
export class Spring {
  v: number;
  vel = 0;
  target: number;

  constructor(initial: number) {
    this.v = initial;
    this.target = initial;
  }

  step(dt: number): void {
    let t = Math.min(0.05, Math.max(0, dt));
    while (t > 0) {
      const h = Math.min(0.001, t);
      const f = -DOCK_SPRING.stiffness * (this.v - this.target) - DOCK_SPRING.damping * this.vel;
      this.vel += (f / DOCK_SPRING.mass) * h;
      this.v += this.vel * h;
      t -= h;
    }
  }

  get settled(): boolean {
    return Math.abs(this.v - this.target) < 0.001 && Math.abs(this.vel) < 0.01;
  }
}

export function iconTargets(mouseY: number, centerY: number): { scale: number; y: number } {
  if (!Number.isFinite(mouseY)) return { scale: 1, y: 0 };
  const dist = mouseY - centerY;
  const scale = mapRange(dist, [-DOCK_RANGE, 0, DOCK_RANGE], [1, DOCK_MAX_SCALE, 1]);
  const y = Math.abs(dist) > DOCK_RANGE
    ? -Math.sign(dist) * DOCK_PUSH
    : (-dist / DOCK_RANGE) * DOCK_PUSH * scale;
  return { scale, y };
}

export class VerticalDock {
  private mouseTop = -Infinity;
  private mouseBottom = -Infinity;
  private raf = 0;
  private last = 0;
  private paused = false;
  private items: { el: HTMLButtonElement; scale: Spring; y: Spring; nudgeAt: number }[];
  private topStretch = new Spring(0);
  private bottomStretch = new Spring(0);

  constructor(private rail: HTMLElement, private bg: HTMLElement) {
    this.items = [...rail.querySelectorAll<HTMLButtonElement>('button')].map((el) => ({
      el,
      scale: new Spring(1),
      y: new Spring(0),
      nudgeAt: 0,
    }));
    rail.addEventListener('pointerenter', this.onMove);
    rail.addEventListener('pointermove', this.onMove);
    rail.addEventListener('pointerleave', this.onLeave);
    for (const item of this.items) {
      item.el.addEventListener('click', () => {
        if (this.reducedMotion()) return;
        item.nudgeAt = performance.now();
        this.wake();
      });
    }
  }

  /** Called when a dock panel opens or closes: while open, icons settle calmly to 1.0. */
  setOpen(open: boolean): void {
    this.paused = open;
    if (open) {
      this.mouseTop = -Infinity;
      this.mouseBottom = -Infinity;
      this.wake();
    }
  }

  private reducedMotion(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private onMove = (e: PointerEvent): void => {
    if (this.paused || this.reducedMotion()) return;
    const r = this.rail.getBoundingClientRect();
    const ratio = this.rail.offsetHeight ? r.height / this.rail.offsetHeight : 1;
    this.mouseTop = (e.clientY - r.top) / ratio;
    this.mouseBottom = (r.bottom - e.clientY) / ratio;
    this.wake();
  };

  private onLeave = (): void => {
    this.mouseTop = -Infinity;
    this.mouseBottom = -Infinity;
    this.wake();
  };

  private wake(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;

    const active = !this.paused && !this.reducedMotion() && Number.isFinite(this.mouseTop);
    this.topStretch.target = active ? -DOCK_EDGE_STRETCH * clamp01(1 - this.mouseTop / 44) : 0;
    this.bottomStretch.target = active ? -DOCK_EDGE_STRETCH * clamp01(1 - this.mouseBottom / 44) : 0;
    this.topStretch.step(dt);
    this.bottomStretch.step(dt);
    this.bg.style.top = `${this.topStretch.v.toFixed(2)}px`;
    this.bg.style.bottom = `${this.bottomStretch.v.toFixed(2)}px`;

    let moving = !this.topStretch.settled || !this.bottomStretch.settled;
    for (const item of this.items) {
      const center = item.el.offsetTop + item.el.offsetHeight / 2;
      const t = active ? iconTargets(this.mouseTop, center) : { scale: 1, y: 0 };
      item.scale.target = t.scale;
      item.y.target = t.y;
      item.scale.step(dt);
      item.y.step(dt);

      let nudgeX = 0;
      if (item.nudgeAt) {
        const p = (now - item.nudgeAt) / 260;
        if (p >= 1) item.nudgeAt = 0;
        else { nudgeX = Math.sin(p * Math.PI) * 4; moving = true; }
      }

      if (!item.scale.settled || !item.y.settled) moving = true;
      const sc = item.scale.v;
      const ty = item.y.v;
      if (Math.abs(sc - 1) < 0.001 && Math.abs(ty) < 0.05 && nudgeX === 0) {
        item.el.style.transform = '';
        item.el.style.removeProperty('--sc');
      } else {
        item.el.style.setProperty('--sc', sc.toFixed(4));
        item.el.style.transform = `translate3d(${nudgeX.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
      }
    }

    if (moving) this.raf = requestAnimationFrame(this.tick);
  };

  destroy(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.rail.removeEventListener('pointerenter', this.onMove);
    this.rail.removeEventListener('pointermove', this.onMove);
    this.rail.removeEventListener('pointerleave', this.onLeave);
  }
}
