// Approved island dock motion, ported from docs/prototypes/island/flow.html (?flow=final).
// Single fixed-size glass layer revealed by an animated rounded clip-path: inset(...) with a
// hidden overshoot margin, per-axis springs, gliding highlight with velocity stretch/squash,
// staggered blur/rise content reveal, icon pop, and ResizeObserver-driven height re-morphing.

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass?: number;
}

export interface SpringCurve {
  duration: number;
  value: (ms: number) => number;
  easing: string;
  ratio: number;
}

export interface ShapeBox {
  w: number;
  h: number;
  r: number;
}

export interface AxisSpringConfig {
  w: SpringConfig;
  h: SpringConfig;
}

export const FINAL_FLOW = {
  open: {
    w: { stiffness: 300, damping: 25 },
    h: { stiffness: 180, damping: 20 },
  },
  close: {
    w: { stiffness: 280, damping: 27 },
    h: { stiffness: 340, damping: 30 },
  },
  slide: { stiffness: 400, damping: 27 },
  stretch: 0.5,
  squash: 0.1,
  stagger: 38,
  rise: 14,
  blur: 6,
  press: true,
  appScale: 0.985,
  pop: true,
  popSpring: { stiffness: 600, damping: 22 },
} as const;

export const PW = 300;
export const PH = 40;
export const PANEL_W = 460;
export const R_PILL = 20;
export const R_PANEL = 26;
export const R_PILL_LIGHT = 7;
export const R_PANEL_LIGHT = 8;
export const M = 34;
export const SHAPE_W = PANEL_W + 2 * M;

const DEFAULT_PANEL_H: Record<string, number> = {
  apps: 280,
  about: 380,
  share: 460,
  connect: 420,
  settings: 560,
};

/** Damped harmonic oscillator simulated once: value(ms) samples progress; easing is CSS linear(). */
export function spring({ stiffness, damping, mass = 1 }: SpringConfig): SpringCurve {
  const dt = 1 / 240;
  let x = 0;
  let v = 0;
  let t = 0;
  const pts = [0];
  while (t < 3) {
    const a = -stiffness * (x - 1) - damping * v;
    v += (a / mass) * dt;
    x += v * dt;
    t += dt;
    pts.push(x);
    if (t > 0.08 && Math.abs(x - 1) < 0.0006 && Math.abs(v) < 0.02) break;
  }
  const duration = Math.round(t * 1000);
  const value = (ms: number): number => {
    const i = ms / 1000 / dt;
    if (i >= pts.length - 1) return 1;
    const a = Math.floor(i);
    const f = i - a;
    return pts[a] + (pts[a + 1] - pts[a]) * f;
  };
  const n = 48;
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(+value((duration * i) / n).toFixed(4));
  out[0] = 0;
  out[n] = 1;
  return {
    duration,
    value,
    easing: `linear(${out.join(', ')})`,
    ratio: damping / (2 * Math.sqrt(stiffness * mass)),
  };
}

function isLightTheme(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light';
}

export function box(open: boolean, h = PH, light = isLightTheme()): ShapeBox {
  return open
    ? { w: PANEL_W, h, r: light ? R_PANEL_LIGHT : R_PANEL }
    : { w: PW, h: PH, r: light ? R_PILL_LIGHT : R_PILL };
}

export function parseClip(c: string, shapeH: number): ShapeBox | null {
  const m = c.match(/inset\(([^r)]*)round\s*([\d.]+)px/);
  if (!m) return null;
  const v = m[1].trim().split(/\s+/).map(parseFloat);
  const [t, r, b] = v.length === 1
    ? [v[0], v[0], v[0]]
    : v.length === 2
      ? [v[0], v[1], v[0]]
      : [v[0], v[1], v[2]];
  return { w: SHAPE_W - 2 * r, h: shapeH - b - t, r: +m[2] };
}

/** Whether the user prefers reduced motion. */
export function isReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 1px hollow rounded-rect path (outer CW + inner CCW) for a crisp hairline that tracks clip-path. */
export function roundedHairlinePath(boxW: number, w: number, h: number, r: number, topOffset = 0): string {
  const x = (boxW - w) / 2;
  const y = topOffset;
  const cr = Math.max(0, Math.min(r, w / 2, h / 2));
  const f = (n: number) => n.toFixed(2);
  const outer = `M${f(x + cr)} ${f(y)}H${f(x + w - cr)}A${f(cr)} ${f(cr)} 0 0 1 ${f(x + w)} ${f(y + cr)}V${f(y + h - cr)}A${f(cr)} ${f(cr)} 0 0 1 ${f(x + w - cr)} ${f(y + h)}H${f(x + cr)}A${f(cr)} ${f(cr)} 0 0 1 ${f(x)} ${f(y + h - cr)}V${f(y + cr)}A${f(cr)} ${f(cr)} 0 0 1 ${f(x + cr)} ${f(y)}Z`;
  const ix = x + 1;
  const iy = y + 1;
  const iw = Math.max(0, w - 2);
  const ih = Math.max(0, h - 2);
  const ir = Math.max(0, Math.min(cr - 1, iw / 2, ih / 2));
  const inner = `M${f(ix + ir)} ${f(iy)}A${f(ir)} ${f(ir)} 0 0 0 ${f(ix)} ${f(iy + ir)}V${f(iy + ih - ir)}A${f(ir)} ${f(ir)} 0 0 0 ${f(ix + ir)} ${f(iy + ih)}H${f(ix + iw - ir)}A${f(ir)} ${f(ir)} 0 0 0 ${f(ix + iw)} ${f(iy + ih - ir)}V${f(iy + ir)}A${f(ir)} ${f(ir)} 0 0 0 ${f(ix + iw - ir)} ${f(iy)}Z`;
  return `path("${outer} ${inner}")`;
}

function hairlinePath(w: number, h: number, r: number): string {
  return roundedHairlinePath(SHAPE_W, w, h, r, 0);
}

export interface IslandOptions {
  island: HTMLElement;
  shape: HTMLElement;
  ring: HTMLElement;
  dim: HTMLElement;
  dock: HTMLElement;
  sheet: HTMLElement;
  body: HTMLElement;
  toast?: HTMLElement;
  onRequestClose: () => void;
}

export class IslandDock {
  private readonly shape: HTMLElement;
  private readonly ring: HTMLElement;
  private readonly dim: HTMLElement;
  private readonly dock: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly body: HTMLElement;
  private readonly toastEl: HTMLElement | null;
  private readonly ind: HTMLSpanElement;
  private readonly motionQuery: MediaQueryList | null;
  private readonly resizeObserver: ResizeObserver;
  private readonly lastHeights = new Map<string, number>();

  private shapeH: number;
  private anims: Animation[] = [];
  private indAnim: Animation | null = null;
  private contentAnims: Animation[] = [];
  private switchAnim: Animation | null = null;
  private closeAnim: Animation | null = null;
  private toastAnim: Animation | null = null;

  private isOpen = false;
  private toastActive = false;
  private currentPanel: string | null = null;
  private activeTool: string | null = null;
  private switching = false;
  private loading = false;
  private headRevealed = false;
  private openedAt = 0;
  private loadingTimer: ReturnType<typeof setTimeout> | undefined;

  private currentBox: ShapeBox = box(false);
  private lastStartBox: ShapeBox = box(false);
  private animStartedAt = 0;
  private targetH = PH;

  constructor(opts: IslandOptions) {
    this.shape = opts.shape;
    this.ring = opts.ring;
    this.dim = opts.dim;
    this.dock = opts.dock;
    this.sheet = opts.sheet;
    this.body = opts.body;
    this.toastEl = opts.toast ?? null;
    this.motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

    this.shapeH = Math.max(840, this.maxPanelH() + 120);
    this.applySurfaceGeometry();
    this.syncReducedMotionVars();

    // One gliding highlight inside the tool row (transform only, GPU-accelerated).
    this.ind = document.createElement('span');
    this.ind.className = 'island-ind';
    this.ind.setAttribute('aria-hidden', 'true');
    this.dock.prepend(this.ind);

    this.dim.addEventListener('click', () => {
      if (this.isOpen) opts.onRequestClose();
    });

    this.motionQuery?.addEventListener('change', this.onMotionChange);
    window.addEventListener('resize', this.onWindowResize);

    // Re-morph smoothly when async content or inner tabs change the panel's natural height.
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.isOpen || this.switching || this.loading) return;
      const h = this.measurePanelHeight();
      if (this.currentPanel) this.lastHeights.set(this.currentPanel, h);
      this.morphToHeight(h);
    });
    this.resizeObserver.observe(this.sheet);

    this.snapShape(box(false));
  }

  private reducedMotion(): boolean {
    return !!this.motionQuery?.matches;
  }

  private syncReducedMotionVars(): void {
    document.documentElement.style.setProperty('--app-scale', this.reducedMotion() ? '1' : String(FINAL_FLOW.appScale));
  }

  private onMotionChange = (): void => {
    this.syncReducedMotionVars();
  };

  private maxPanelH(): number {
    return Math.max(PH + 120, window.innerHeight - 120);
  }

  private applySurfaceGeometry(): void {
    const base = {
      width: `${SHAPE_W}px`,
      height: `${this.shapeH}px`,
      left: `${-M}px`,
      transform: 'none',
      borderRadius: '0',
    };
    Object.assign(this.shape.style, base);
    Object.assign(this.ring.style, base);
  }

  private ins(w: number, h: number, r: number): string {
    const side = (SHAPE_W - w) / 2;
    const bottom = Math.max(0, this.shapeH - h);
    return `inset(0px ${side}px ${bottom}px ${side}px round ${r}px)`;
  }

  private snapShape(target: ShapeBox): void {
    this.anims.forEach((a) => a.cancel());
    this.anims = [];
    this.shape.style.clipPath = this.ins(target.w, target.h, target.r);
    this.ring.style.clipPath = hairlinePath(target.w, target.h, target.r);
    this.currentBox = target;
    this.lastStartBox = target;
    this.targetH = target.h;
  }

  private measureToast(): { w: number; h: number } {
    if (!this.toastEl || !this.toastActive) return { w: PW, h: 0 };
    if (this.isOpen) {
      this.toastEl.style.width = `${PANEL_W}px`;
      return { w: PANEL_W, h: Math.ceil(this.toastEl.offsetHeight) };
    }
    this.toastEl.style.width = '';
    const w = Math.max(PW, Math.min(PANEL_W, Math.ceil(this.toastEl.offsetWidth)));
    this.toastEl.style.width = `${w}px`;
    return { w, h: Math.ceil(this.toastEl.offsetHeight) };
  }

  private restingBox(panelH?: number): ShapeBox {
    if (this.isOpen) {
      const baseH = panelH ?? this.measurePanelHeight();
      if (this.toastEl && this.toastActive) {
        const { h } = this.measureToast();
        this.toastEl.style.top = `${baseH}px`;
        return box(true, Math.min(this.shapeH - 8, baseH + h));
      }
      return box(true, baseH);
    }
    if (this.toastEl && this.toastActive) {
      const { w, h } = this.measureToast();
      this.toastEl.style.top = `${PH}px`;
      const light = isLightTheme();
      const r = light ? R_PILL_LIGHT : Math.round(R_PILL + ((w - PW) / (PANEL_W - PW)) * 4);
      return { w, h: PH + h, r };
    }
    return box(false);
  }

  /** Whether an integrated Island toast banner is currently active. */
  get hasToast(): boolean {
    return this.toastActive;
  }

  /** Morph the Dynamic Island smoothly to reveal #toast as a slim built-in banner. */
  showToast(): void {
    if (!this.toastEl) return;
    this.toastAnim?.cancel();
    this.toastAnim = null;
    this.toastActive = true;
    document.body.classList.add('island-toast');

    this.toastEl.style.visibility = 'visible';
    this.toastEl.style.opacity = '1';
    this.toastEl.style.transform = 'none';

    const target = this.restingBox(this.isOpen ? this.measurePanelHeight() : undefined);
    this.animateShape(this.currentBox, target, FINAL_FLOW.open);

    if (this.reducedMotion()) {
      this.toastAnim = this.toastEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100, easing: 'ease-out' });
      return;
    }
    const anim = this.toastEl.animate(
      [
        { opacity: 0, transform: 'translateY(-6px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 240, delay: 45, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' },
    );
    this.toastAnim = anim;
    anim.finished.then(() => {
      if (this.toastAnim === anim) { this.toastAnim = null; anim.cancel(); }
    }).catch(() => {});
  }

  /** Smoothly tuck #toast back into the Island pill (or active Island panel). */
  hideToast(): void {
    if (!this.toastEl || !this.toastActive) return;
    this.toastActive = false;
    document.body.classList.remove('island-toast');
    this.toastAnim?.cancel();
    this.toastAnim = null;

    const finishHide = () => {
      if (!this.toastEl || this.toastActive) return;
      this.toastEl.classList.remove('show', 'alert');
      this.toastEl.style.opacity = '0';
      this.toastEl.style.visibility = 'hidden';
      this.toastEl.style.transform = '';
      this.toastEl.style.width = '';
      this.toastEl.style.top = '';
    };

    const target = this.restingBox(this.isOpen ? this.measurePanelHeight() : undefined);
    if (this.reducedMotion()) {
      finishHide();
      this.snapShape(target);
      return;
    }

    const fromO = +getComputedStyle(this.toastEl).opacity;
    if (fromO > 0.01) {
      const anim = this.toastEl.animate(
        [{ opacity: fromO, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-5px)' }],
        { duration: 130, easing: 'ease-in', fill: 'forwards' },
      );
      this.toastAnim = anim;
      anim.finished.then(() => {
        if (this.toastAnim === anim) { this.toastAnim = null; anim.cancel(); finishHide(); }
      }).catch(() => {});
    } else {
      finishHide();
    }

    this.animateShape(this.currentBox, target, FINAL_FLOW.close);
  }

  /** Smoothly morph island corners when switching Dark (pill) <-> Light (schematic). */
  syncThemeCorners(animate = true): void {
    const target = this.restingBox(this.isOpen ? this.measurePanelHeight() : undefined);
    if (!animate || this.reducedMotion()) {
      this.snapShape(target);
      return;
    }
    const live = parseClip(getComputedStyle(this.shape).clipPath, this.shapeH) ?? this.currentBox;
    if (Math.abs(live.r - target.r) < 0.25 && Math.abs(live.w - target.w) < 0.5 && Math.abs(live.h - target.h) < 0.5) {
      return;
    }
    this.anims.forEach((a) => a.cancel());
    this.anims = [];
    this.lastStartBox = live;
    this.animStartedAt = performance.now();
    this.currentBox = target;
    this.targetH = target.h;

    const D = 520;
    const N = 32;
    const shapeFrames: Keyframe[] = [];
    const ringFrames: Keyframe[] = [];
    // Smooth exponential ease-out matching the builder's 520ms corner & colour morph
    const ease = (t: number) => 1 - Math.pow(1 - t, 3.2);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const e = ease(t);
      const w = live.w + (target.w - live.w) * e;
      const h = live.h + (target.h - live.h) * e;
      const r = live.r + (target.r - live.r) * e;
      shapeFrames.push({ offset: t, clipPath: this.ins(w, h, r) });
      ringFrames.push({ offset: t, clipPath: hairlinePath(w, h, r) });
    }
    this.anims.push(
      this.shape.animate(shapeFrames, { duration: D, easing: 'linear', fill: 'forwards' }),
      this.ring.animate(ringFrames, { duration: D, easing: 'linear', fill: 'forwards' }),
    );
  }

  /** Interruptible per-axis spring morph (ported verbatim from flow.html). */
  animateShape(from: ShapeBox, to: ShapeBox, cfg: AxisSpringConfig): void {
    if (this.reducedMotion()) {
      this.snapShape(to);
      return;
    }
    const running = this.anims.some((a) => a.playState === 'running');
    if (running) {
      if (performance.now() - this.animStartedAt < 4) {
        from = this.lastStartBox;
      } else {
        const live = parseClip(getComputedStyle(this.shape).clipPath, this.shapeH);
        if (live) from = live;
      }
    }
    this.anims.forEach((a) => a.cancel());
    this.anims = [];
    this.lastStartBox = from;
    this.animStartedAt = performance.now();
    this.currentBox = to;
    this.targetH = to.h;

    const sw = spring(cfg.w);
    const sh = spring(cfg.h);
    const D = Math.max(sw.duration, sh.duration, 1);
    const N = Math.max(24, Math.round(D / 14));
    const shapeFrames: Keyframe[] = [];
    const ringFrames: Keyframe[] = [];
    for (let i = 0; i <= N; i++) {
      const ms = (D * i) / N;
      const ew = sw.value(ms);
      const eh = sh.value(ms);
      const w = Math.max(60, from.w + (to.w - from.w) * ew);
      const h = Math.max(24, from.h + (to.h - from.h) * eh);
      const r = Math.min(h / 2, from.r + (to.r - from.r) * Math.min(1, Math.max(0, (ew + eh) / 2)));
      shapeFrames.push({ offset: i / N, clipPath: this.ins(w, h, r) });
      ringFrames.push({ offset: i / N, clipPath: hairlinePath(w, h, r) });
    }
    this.anims.push(
      this.shape.animate(shapeFrames, { duration: D, easing: 'linear', fill: 'forwards' }),
      this.ring.animate(ringFrames, { duration: D, easing: 'linear', fill: 'forwards' }),
    );
  }

  /** Gliding highlight with velocity stretch/squash (ported from flow.html). */
  slideTo(k: string | null): void {
    const b = k ? this.dock.querySelector<HTMLButtonElement>(`button[data-panel="${k}"]`) : null;
    const cs = getComputedStyle(this.ind);
    const m0 = new DOMMatrix(cs.transform === 'none' ? undefined : cs.transform);
    const fromO = +cs.opacity;
    this.indAnim?.cancel();

    if (this.reducedMotion()) {
      if (!b) {
        this.indAnim = this.ind.animate(
          [{ transform: `translateX(${m0.e}px)`, opacity: fromO }, { transform: `translateX(${m0.e}px)`, opacity: 0 }],
          { duration: 90, easing: 'ease-out', fill: 'forwards' },
        );
        return;
      }
      const x1 = b.offsetLeft;
      this.indAnim = this.ind.animate(
        [{ transform: `translateX(${x1}px)`, opacity: fromO < 0.05 ? 0 : 1 }, { transform: `translateX(${x1}px)`, opacity: 1 }],
        { duration: fromO < 0.05 ? 90 : 1, easing: 'ease-out', fill: 'forwards' },
      );
      return;
    }

    if (!b) {
      this.indAnim = this.ind.animate(
        [
          { transform: `translateX(${m0.e}px)`, opacity: fromO },
          { transform: `translateX(${m0.e}px) scale(.82)`, opacity: 0 },
        ],
        { duration: 180, easing: 'ease-out', fill: 'forwards' },
      );
      return;
    }

    const x1 = b.offsetLeft;
    const sp = spring(FINAL_FLOW.slide);
    if (fromO < 0.05) {
      this.indAnim = this.ind.animate(
        [
          { transform: `translateX(${x1}px) scale(.82)`, opacity: 0 },
          { transform: `translateX(${x1}px) scale(1)`, opacity: 1 },
        ],
        { duration: sp.duration, easing: sp.easing, fill: 'forwards' },
      );
      return;
    }

    const x0 = m0.e;
    const dist = Math.abs(x1 - x0);
    const N = 30;
    const frames: Keyframe[] = [];
    const dt = sp.duration / N;
    let vmax = 1e-6;
    const vel: number[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i * dt;
      const v = Math.abs(sp.value(t + 4) - sp.value(t));
      vel.push(v);
      vmax = Math.max(vmax, v);
    }
    const reach = Math.min(1, dist / 120);
    for (let i = 0; i <= N; i++) {
      const e = sp.value(i * dt);
      const vn = vel[i] / vmax;
      const sx = 1 + FINAL_FLOW.stretch * vn * reach;
      const sy = 1 - FINAL_FLOW.squash * vn * reach;
      frames.push({
        offset: i / N,
        transform: `translateX(${x0 + (x1 - x0) * e}px) scale(${sx}, ${sy})`,
        opacity: i === 0 ? fromO : 1,
      });
    }
    this.indAnim = this.ind.animate(frames, { duration: sp.duration, easing: 'linear', fill: 'forwards' });
  }

  /** Active icon spring pop (ported from flow.html). */
  popIcon(k: string | null): void {
    const svg = k ? this.dock.querySelector<SVGSVGElement>(`button[data-panel="${k}"] svg`) : null;
    if (!svg || !FINAL_FLOW.pop || this.reducedMotion()) return;
    const sp = spring(FINAL_FLOW.popSpring);
    svg.animate([{ transform: 'scale(.8)' }, { transform: 'scale(1)' }], { duration: sp.duration, easing: sp.easing });
  }

  /** Sync active tool highlight across both island panels and Code/Data split views. */
  syncActive(active: string | null): void {
    const changed = active !== this.activeTool;
    this.activeTool = active;
    this.dock.querySelectorAll<HTMLButtonElement>('button[data-panel]').forEach((b) => {
      b.classList.toggle('on', b.dataset.panel === active);
    });
    if (!changed) return;
    this.slideTo(active);
    if (active) this.popIcon(active);
  }

  private cancelContentAnims(): void {
    this.contentAnims.forEach((a) => a.cancel());
    this.contentAnims = [];
  }

  private collectRows(includeHead: boolean): HTMLElement[] {
    const rows: HTMLElement[] = [];
    if (includeHead) {
      const head = this.sheet.querySelector<HTMLElement>('.sheet-head');
      if (head) rows.push(head);
    }
    const pushChildren = (container: Element): void => {
      for (const child of Array.from(container.children)) {
        if (!(child instanceof HTMLElement) || child.hidden) continue;
        if (
          child.classList.contains('list') ||
          child.classList.contains('connections-panel') ||
          child.id === 'briefForm' ||
          child.hasAttribute('data-share-body')
        ) {
          pushChildren(child);
        } else {
          rows.push(child);
        }
      }
    };
    pushChildren(this.body);
    if (!this.body.children.length) rows.push(this.body);
    return rows;
  }

  /** Staggered rise + blur row entrance (ported from flow.html). */
  bringIn(delay: number, includeHead = true): void {
    this.cancelContentAnims();
    this.sheet.getAnimations().forEach((a) => a.cancel());
    this.body.getAnimations().forEach((a) => a.cancel());
    this.sheet.style.visibility = 'visible';
    this.sheet.style.opacity = '1';
    this.sheet.style.transform = 'none';

    if (this.reducedMotion()) {
      this.headRevealed = true;
      const anim = this.sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
      this.contentAnims.push(anim);
      return;
    }

    const rows = this.collectRows(includeHead);
    if (includeHead) this.headRevealed = true;
    rows.forEach((el, i) => {
      const idx = Math.min(i, 10);
      const anim = el.animate(
        [
          { opacity: 0, transform: `translateY(${-FINAL_FLOW.rise}px)`, filter: FINAL_FLOW.blur ? `blur(${FINAL_FLOW.blur}px)` : 'none' },
          { opacity: 1, transform: 'none', filter: FINAL_FLOW.blur ? 'blur(0px)' : 'none' },
        ],
        { duration: 340, delay: delay + idx * FINAL_FLOW.stagger, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' },
      );
      this.contentAnims.push(anim);
      anim.finished.then(() => {
        if (this.contentAnims.includes(anim)) anim.cancel();
      }).catch(() => {});
    });
  }

  measurePanelHeight(): number {
    const raw = PH + this.sheet.offsetHeight;
    const cap = this.maxPanelH() - (this.toastActive ? 48 : 0);
    return Math.max(PH + 72, Math.min(cap, raw));
  }

  private morphToHeight(h: number): void {
    if (!this.isOpen) return;
    const target = this.restingBox(h);
    if (Math.abs(target.h - this.targetH) < 2 && this.currentBox.w === target.w) return;
    this.animateShape(this.currentBox, target, FINAL_FLOW.open);
  }

  /** Cross-fade out current panel body before switching to another tool (90ms, matching flow.html). */
  async fadeOutForSwitch(): Promise<void> {
    clearTimeout(this.loadingTimer);
    this.switching = true;
    this.switchAnim?.cancel();
    this.cancelContentAnims();
    if (this.reducedMotion()) {
      this.sheet.style.opacity = '0';
      return;
    }
    const fromO = +getComputedStyle(this.sheet).opacity;
    const anim = this.sheet.animate([{ opacity: fromO }, { opacity: 0 }], { duration: 90, fill: 'forwards' });
    this.switchAnim = anim;
    await anim.finished.catch(() => {});
  }

  /** Begin opening a panel (starts shape morph immediately on fresh open; holds height briefly while switching). */
  open(name: string, switching: boolean): void {
    clearTimeout(this.loadingTimer);
    this.switchAnim?.cancel();
    this.switchAnim = null;
    this.closeAnim?.cancel();
    this.closeAnim = null;
    this.cancelContentAnims();
    this.sheet.getAnimations().forEach((a) => a.cancel());

    this.isOpen = true;
    this.currentPanel = name;
    this.switching = false;
    this.loading = true;
    this.headRevealed = false;
    this.openedAt = performance.now();

    this.sheet.style.visibility = 'visible';
    this.sheet.style.opacity = '0';
    this.sheet.style.transform = 'none';

    if (!switching && this.reducedMotion()) {
      this.dim.getAnimations().forEach((a) => a.cancel());
      const targetDimO = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--island-dim-opacity')) || 0.62;
      this.dim.animate([{ opacity: 0 }, { opacity: targetDimO }], { duration: 110, easing: 'ease-out' });
    }

    if (!switching) {
      const est = Math.min(this.maxPanelH(), this.lastHeights.get(name) ?? DEFAULT_PANEL_H[name] ?? 360);
      this.animateShape(this.currentBox, this.restingBox(est), FINAL_FLOW.open);
    }

    // If an async panel takes longer than ~100ms, show the header + "Loading…" placeholder smoothly.
    this.loadingTimer = setTimeout(() => {
      if (!this.isOpen || !this.loading || this.currentPanel !== name) return;
      this.loading = false;
      this.morphToHeight(this.measurePanelHeight());
      this.bringIn(switching ? 0 : 15, true);
    }, switching ? 120 : 95);
  }

  /** Called once panel() finishes populating #sheetBody for the current panel. */
  revealContent(name: string, switching: boolean): void {
    if (!this.isOpen || this.currentPanel !== name) return;
    clearTimeout(this.loadingTimer);
    this.loading = false;

    const h = this.measurePanelHeight();
    this.lastHeights.set(name, h);
    this.morphToHeight(h);

    const delay = switching ? 0 : Math.max(0, 110 - Math.round(performance.now() - this.openedAt));
    this.bringIn(delay, !this.headRevealed);
  }

  /** Close the island back into its compact top-centre pill. */
  close(): void {
    clearTimeout(this.loadingTimer);
    this.switchAnim?.cancel();
    this.switchAnim = null;
    this.closeAnim?.cancel();
    this.closeAnim = null;
    this.cancelContentAnims();
    this.sheet.getAnimations().forEach((a) => a.cancel());

    this.isOpen = false;
    this.currentPanel = null;
    this.switching = false;
    this.loading = false;
    this.headRevealed = false;

    if (this.reducedMotion()) {
      this.sheet.style.opacity = '0';
      this.sheet.style.visibility = 'hidden';
      this.snapShape(this.restingBox());
      this.dim.getAnimations().forEach((a) => a.cancel());
      const targetDimO = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--island-dim-opacity')) || 0.62;
      this.dim.animate([{ opacity: targetDimO }, { opacity: 0 }], { duration: 100, easing: 'ease-out' });
      return;
    }

    const fromO = +getComputedStyle(this.sheet).opacity;
    if (fromO > 0.01) {
      const anim = this.sheet.animate(
        [{ opacity: fromO, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px)' }],
        { duration: 110, easing: 'ease-in', fill: 'forwards' },
      );
      this.closeAnim = anim;
      anim.finished.then(() => {
        if (!this.isOpen && this.closeAnim === anim) {
          this.sheet.style.opacity = '0';
          this.sheet.style.visibility = 'hidden';
          anim.cancel();
        }
      }).catch(() => {});
    } else {
      this.sheet.style.opacity = '0';
      this.sheet.style.visibility = 'hidden';
    }

    this.animateShape(this.currentBox, this.restingBox(), FINAL_FLOW.close);
  }

  private onWindowResize = (): void => {
    const nextShapeH = Math.max(840, this.maxPanelH() + 120);
    if (nextShapeH !== this.shapeH) {
      this.shapeH = nextShapeH;
      this.applySurfaceGeometry();
      if (this.isOpen) {
        const h = this.measurePanelHeight();
        if (this.currentPanel) this.lastHeights.set(this.currentPanel, h);
        this.snapShape(this.restingBox(h));
      } else {
        this.snapShape(this.restingBox());
      }
    } else if (this.isOpen && !this.switching && !this.loading) {
      const h = this.measurePanelHeight();
      this.morphToHeight(h);
    } else if (this.toastActive) {
      this.snapShape(this.restingBox());
    }
  };

  destroy(): void {
    clearTimeout(this.loadingTimer);
    this.resizeObserver.disconnect();
    this.motionQuery?.removeEventListener('change', this.onMotionChange);
    window.removeEventListener('resize', this.onWindowResize);
    this.anims.forEach((a) => a.cancel());
    this.indAnim?.cancel();
    this.cancelContentAnims();
    this.switchAnim?.cancel();
    this.closeAnim?.cancel();
    this.toastAnim?.cancel();
  }
}
