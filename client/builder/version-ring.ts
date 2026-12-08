// Fluid Direction A rotary version ring (closest to the owner's ring.html):
//   - Fixed, restrained size (~144 px); NEVER scales up or maximises on hover.
//   - Quiet neutral smoked glass at rest; hover brightens, pops active/hovered slice,
//     and glides out the compact inline pill beside the ring.
//   - Scroll (40 px / 150 ms), arrow keys, or slice click turn smoothly; app mounts once settled.
//   - Press and hold the middle hub (~720 ms): pure white rises smoothly bottom-to-top inside
//     ONLY the middle circle (outer slices stay calm), inverting the text cleanly; early release
//     rewinds smoothly; publishing orbits a crisp white arc around the hub until complete.

import { FINAL_FLOW, isReducedMotion, spring as makeSpring } from './island.js';

export const TAU = Math.PI * 2;
const mod = (a: number, b: number) => ((a % b) + b) % b;

export const HOLD_PUBLISH_MS = 720;

export interface Spring { x: number; v: number }
export function spring(s: Spring, to: number, dt: number, w = 18) {
  const step = Math.min(0.032, dt);
  s.v += (w * w * (to - s.x) - 2 * w * s.v) * step;
  s.x += s.v * step;
  if (Math.abs(to - s.x) < 0.0008 && Math.abs(s.v) < 0.002) {
    s.x = to;
    s.v = 0;
  }
}

/** Damped harmonic oscillator matching the Dynamic Island's FINAL_FLOW spring physics. */
export function islandSpring(s: Spring, to: number, dt: number, stiffness: number, damping: number) {
  const step = Math.min(0.032, dt);
  // Sub-step twice for rock-solid numerical accuracy even on 30fps / 4x CPU frames
  const h = step * 0.5;
  for (let k = 0; k < 2; k++) {
    s.v += (stiffness * (to - s.x) - damping * s.v) * h;
    s.x += s.v * h;
  }
  if (Math.abs(to - s.x) < 0.0008 && Math.abs(s.v) < 0.004) {
    s.x = to;
    s.v = 0;
  }
}

/** Seamless full 360° ring path (used when a single version fills the entire ring). */
export function annulusPath(cx: number, cy: number, r0: number, r1: number): string {
  const f = (n: number) => n.toFixed(2);
  return [
    `M ${f(cx + r1)} ${f(cy)}`,
    `A ${f(r1)} ${f(r1)} 0 1 0 ${f(cx - r1)} ${f(cy)}`,
    `A ${f(r1)} ${f(r1)} 0 1 0 ${f(cx + r1)} ${f(cy)}`,
    `M ${f(cx + r0)} ${f(cy)}`,
    `A ${f(r0)} ${f(r0)} 0 1 1 ${f(cx - r0)} ${f(cy)}`,
    `A ${f(r0)} ${f(r0)} 0 1 1 ${f(cx + r0)} ${f(cy)} Z`,
  ].join(' ');
}

export function sectorPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, k: number) {
  const span = a1 - a0;
  if (span <= 0.04 || r1 - r0 <= 1.5) return '';
  const at = (r: number, a: number) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  k = Math.max(0.5, Math.min(k, (r1 - r0) / 2 - 0.5, (span * r0) / 2 - 0.5));
  const to = Math.asin(Math.min(0.99, k / (r1 - k)));
  const ti = Math.asin(Math.min(0.99, k / (r0 + k)));
  const dOut = Math.sqrt(Math.max(0.1, (r1 - k) ** 2 - k * k));
  const dIn = Math.sqrt(Math.max(0.1, (r0 + k) ** 2 - k * k));
  const p = [
    at(dOut, a0), at(r1, a0 + to), at(r1, a1 - to), at(dOut, a1),
    at(dIn, a1), at(r0, a1 - ti), at(r0, a0 + ti), at(dIn, a0),
  ];
  const point = (i: number) => p[i].map(n => n.toFixed(2)).join(' ');
  return `M ${point(0)} A ${k} ${k} 0 0 1 ${point(1)} A ${r1} ${r1} 0 ${span - 2 * to > Math.PI ? 1 : 0} 1 ${point(2)} A ${k} ${k} 0 0 1 ${point(3)} L ${point(4)} A ${k} ${k} 0 0 1 ${point(5)} A ${r0} ${r0} 0 ${span - 2 * ti > Math.PI ? 1 : 0} 0 ${point(6)} A ${k} ${k} 0 0 1 ${point(7)} Z`;
}

export function versionWindow<T>(versions: T[], index: number) {
  const start = Math.max(0, Math.min(index - 5, versions.length - 12));
  return { start, versions: versions.slice(start, start + 12) };
}

export function shortTurn(from: number, to: number, count: number) {
  return mod(to - from + count / 2, count) - count / 2;
}

export interface RingVersion { id: string; n: number; tags: string[]; health: string }

export interface RingHoldState {
  active: boolean;
  progress: number;
}

interface Slice {
  id: string;
  group: SVGGElement;
  path: SVGPathElement;
  label: SVGTextElement;
  live: SVGCircleElement;
  hi: Spring;
  presence: Spring;
}

const NS = 'http://www.w3.org/2000/svg';
function svg<K extends keyof SVGElementTagNameMap>(name: K) {
  return document.createElementNS(NS, name);
}

export interface VersionRingOptions {
  root: HTMLElement;
  dial: SVGSVGElement;
  onSelect: (id: string) => void;
  onTarget: (id: string) => void;
  onPublish: (id: string) => void;
  onHoldState?: (state: RingHoldState) => void;
}

export class VersionRing {
  private readonly root: HTMLElement;
  private readonly dial: SVGSVGElement;
  private readonly wheel: HTMLElement;
  private readonly hub: HTMLButtonElement;
  private readonly pill: HTMLElement;
  private readonly holdFill: HTMLElement | null;
  private readonly spinArc: SVGCircleElement | null;
  private readonly onSelect: (id: string) => void;
  private readonly onTarget: (id: string) => void;
  private readonly onPublish: (id: string) => void;
  private readonly onHoldState?: (state: RingHoldState) => void;

  private versions: RingVersion[] = [];
  private visible: RingVersion[] = [];
  private slices: Slice[] = [];
  private selected = '';
  private hoverId: string | null = null;
  private rotation: Spring = { x: 0, v: 0 };
  private target = 0;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private lastWheel = -Infinity;
  private pending = false;
  private disabled = false;
  private publishing = false;
  private isOpen = false;
  private pinnedOpen = false;
  private spinDeg = 0;

  // Middle-only press-and-hold liquid rise state
  private holding = false;
  private holdPointerId: number | null = null;
  private holdKey: string | null = null;
  private holdStart = 0;
  private holdProgress = 0;
  private holdFired = false;

  private pillAnim: Animation | null = null;
  private hubAnim: Animation | null = null;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(opts: VersionRingOptions) {
    this.root = opts.root;
    this.dial = opts.dial;
    this.wheel = this.root.querySelector<HTMLElement>('.ring-wheel')!;
    this.hub = this.root.querySelector<HTMLButtonElement>('#knob')!;
    this.pill = this.root.querySelector<HTMLElement>('#dial')!;
    this.holdFill = this.root.querySelector<HTMLElement>('#ringHoldFill');
    this.spinArc = this.root.querySelector<SVGCircleElement>('#ringSpinArc');
    this.onSelect = opts.onSelect;
    this.onTarget = opts.onTarget;
    this.onPublish = opts.onPublish;
    this.onHoldState = opts.onHoldState;

    this.root.addEventListener('mouseenter', () => this.open());
    this.root.addEventListener('mouseleave', () => {
      if (this.holding || this.publishing || this.pinnedOpen) return;
      this.close();
    });
    this.root.addEventListener('focusin', () => this.open());
    this.root.addEventListener('focusout', e => {
      if (this.root.contains(e.relatedTarget as Node)) return;
      setTimeout(() => {
        if (!this.holding && !this.publishing && !this.pinnedOpen && !this.root.contains(document.activeElement) && !this.root.matches(':hover')) {
          this.close();
        }
      }, 0);
    });

    this.root.addEventListener('keydown', e => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        this.cancelHold();
        if (e.key === 'Home' || e.key === 'End') {
          this.turn(this.versions[e.key === 'Home' ? 0 : this.versions.length - 1]?.id);
        } else {
          this.step(['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : -1);
        }
      }
    });

    this.wheel.addEventListener('wheel', e => {
      e.preventDefault();
      if (this.disabled) return;
      this.cancelHold();
      this.open();
      // Preserve the original's dominant-axis, 40px accumulator and 150ms throttle.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.dial.clientHeight : 1;
      this.acc += (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
      const now = performance.now();
      if (Math.abs(this.acc) >= 40 && now - this.lastWheel >= 150) {
        this.step(Math.sign(this.acc));
        this.acc = 0;
        this.lastWheel = now;
      }
    }, { passive: false });

    this.dial.addEventListener('pointerleave', () => {
      this.hoverId = null;
      this.kick();
    });

    // Press-and-hold on the center hub fills ONLY the middle circle white and publishes.
    this.hub.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !this.canPublishSelected()) return;
      e.preventDefault();
      this.open();
      this.holdPointerId = e.pointerId;
      try { this.hub.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      this.beginHold();
    });
    const endPointerHold = (e: PointerEvent) => {
      if (this.holdPointerId !== null && e.pointerId !== this.holdPointerId) return;
      if (this.holdPointerId !== null) {
        try { this.hub.releasePointerCapture(this.holdPointerId); } catch { /* ignore */ }
      }
      this.holdPointerId = null;
      this.cancelHold();
    };
    this.hub.addEventListener('pointerup', endPointerHold);
    this.hub.addEventListener('pointercancel', endPointerHold);

    this.hub.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
        if (!this.canPublishSelected()) return;
        e.preventDefault();
        this.open();
        this.holdKey = e.key;
        this.beginHold();
      }
    });
    this.hub.addEventListener('keyup', e => {
      if (this.holdKey && e.key === this.holdKey) {
        this.holdKey = null;
        this.cancelHold();
      }
    });
    this.hub.addEventListener('blur', () => {
      if (this.holdKey) {
        this.holdKey = null;
        this.cancelHold();
      }
    });

    this.reduce.addEventListener('change', () => this.kick());
  }

  get visibleIds(): Set<string> {
    return new Set(this.visible.map(v => v.id));
  }

  get isHolding(): boolean {
    return this.holding;
  }

  setPinned(pinned: boolean): void {
    this.pinnedOpen = pinned;
    if (pinned) this.open();
  }

  private canPublishSelected(): boolean {
    if (this.disabled || this.publishing || this.pending) return false;
    const v = this.versions.find(x => x.id === this.selected);
    if (!v) return false;
    return !v.tags.includes('Live');
  }

  private beginHold(): void {
    if (this.holding || !this.canPublishSelected()) return;
    this.holding = true;
    this.holdFired = false;
    this.holdStart = performance.now() - this.holdProgress * HOLD_PUBLISH_MS;
    this.root.dataset.holding = 'true';
    this.onHoldState?.({ active: true, progress: this.holdProgress });
    this.kick();
  }

  private cancelHold(): void {
    if (!this.holding) return;
    this.holding = false;
    this.root.dataset.holding = 'false';
    this.onHoldState?.({ active: false, progress: this.holdProgress });
    this.kick();
  }

  private animatePill(open: boolean): void {
    this.pillAnim?.cancel();
    this.pillAnim = null;

    if (isReducedMotion()) {
      this.pill.style.transform = 'none';
      const fromO = +getComputedStyle(this.pill).opacity;
      this.pill.style.visibility = 'visible';
      const anim = this.pill.animate([{ opacity: fromO }, { opacity: open ? 1 : 0 }], {
        duration: open ? 110 : 90,
        easing: 'ease-out',
        fill: 'forwards',
      });
      this.pillAnim = anim;
      if (!open) {
        anim.finished.then(() => {
          if (!this.isOpen && this.pillAnim === anim) {
            this.pill.style.visibility = 'hidden';
            this.pill.style.opacity = '0';
            anim.cancel();
            this.pillAnim = null;
          }
        }).catch(() => {});
      }
      return;
    }

    const sp = makeSpring(open ? FINAL_FLOW.open.w : FINAL_FLOW.close.w);
    const pillCs = getComputedStyle(this.pill);
    const pillFromO = Number.isFinite(+pillCs.opacity) ? +pillCs.opacity : (open ? 0 : 1);
    const pillFromTx = pillCs.transform === 'none' ? (open ? 10 : 0) : new DOMMatrix(pillCs.transform).e;
    this.pill.style.visibility = 'visible';

    if (open) {
      this.pillAnim = this.pill.animate(
        [
          { opacity: pillFromO, transform: `translate3d(${pillFromTx}px, 0, 0) scale(.97)` },
          { opacity: 1, transform: 'translate3d(0px, 0, 0) scale(1)' },
        ],
        { duration: sp.duration, easing: sp.easing, fill: 'forwards' },
      );
    } else {
      const anim = this.pill.animate(
        [
          { opacity: pillFromO, transform: `translate3d(${pillFromTx}px, 0, 0) scale(1)` },
          { opacity: 0, transform: 'translate3d(10px, 0, 0) scale(.97)' },
        ],
        { duration: Math.min(200, sp.duration), easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
      );
      this.pillAnim = anim;
      anim.finished.then(() => {
        if (!this.isOpen && this.pillAnim === anim) {
          this.pill.style.visibility = 'hidden';
          this.pill.style.opacity = '0';
          this.pill.style.transform = 'translate3d(10px, 0, 0)';
          anim.cancel();
          this.pillAnim = null;
        }
      }).catch(() => {});
    }
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.root.classList.add('open');
    this.hub.setAttribute('aria-expanded', 'true');
    this.pill.inert = false;
    this.animatePill(true);
    this.kick();
  }

  close() {
    this.cancelHold();
    this.pinnedOpen = false;
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('open');
    this.hub.setAttribute('aria-expanded', 'false');
    this.pill.inert = true;
    this.acc = 0;
    this.hoverId = null;
    this.animatePill(false);
    this.kick();
  }

  update(versions: RingVersion[], selected: string, disabled: boolean, publishing: boolean) {
    const prevIds = new Set(this.slices.map(s => s.id));
    const prevSelectedIdx = this.visible.findIndex(v => v.id === this.selected);
    const prevSelectedId = this.selected;
    this.versions = [...versions].sort((a, b) => a.n - b.n);
    this.disabled = disabled;
    this.root.setAttribute('aria-busy', String(publishing));
    this.root.dataset.loading = publishing ? (this.reduce.matches ? 'static' : 'travelling') : 'idle';
    const nextWin = versionWindow(this.versions, this.versions.findIndex(v => v.id === selected));
    // Same app gaining a version if at least one existing slice stays in the ring
    const sameApp = prevIds.size > 0 && nextWin.versions.some(v => prevIds.has(v.id));
    if (selected !== this.selected) {
      const addedNewSelected = sameApp && !prevIds.has(selected) && !this.reduce.matches;
      this.selected = selected;
      if (addedNewSelected && prevSelectedIdx >= 0 && nextWin.versions.length > 1) {
        // Keep angular continuity as the new version springs in between and glides to top-left
        const nextIdx = nextWin.versions.findIndex(v => v.id === selected);
        const prevStillIdx = nextWin.versions.findIndex(v => v.id === prevSelectedId);
        const shift = prevStillIdx >= 0 && nextIdx >= 0 ? shortTurn(prevStillIdx, nextIdx, nextWin.versions.length) : 1;
        this.target = 0;
        this.rotation = { x: -shift, v: 0 };
      } else {
        this.target = 0;
        this.rotation = { x: 0, v: 0 };
      }
      this.pending = false;
      this.root.dataset.settled = 'true';
      this.cancelHold();
    }
    if (publishing !== this.publishing) {
      this.spinDeg = 0;
      if (!publishing) {
        this.holdProgress = 0;
        this.holdFired = false;
      }
    }
    this.publishing = publishing;
    this.buildSlices(sameApp);
    this.updateMiddleVisuals();
    this.kick();
  }

  turn(id: string | undefined) {
    if (!id || this.disabled || id === this.selected) return;
    this.cancelHold();
    const from = this.visible.findIndex(v => v.id === this.selected);
    const to = this.visible.findIndex(v => v.id === id);
    const allFrom = this.versions.findIndex(v => v.id === this.selected);
    const allTo = this.versions.findIndex(v => v.id === id);
    if (allTo < 0) return;
    this.target += from >= 0 && to >= 0 ? shortTurn(from, to, Math.max(1, this.slices.length)) : Math.sign(allTo - allFrom);
    this.selected = id;
    this.pending = true;
    this.root.dataset.settled = 'false';
    this.buildSlices(true);
    this.onTarget(id);
    this.kick();
  }

  private step(direction: number) {
    const i = this.versions.findIndex(v => v.id === this.selected);
    this.turn(this.versions[mod(i + direction, this.versions.length)]?.id);
  }

  private createSlice(v: RingVersion, animateIn: boolean): Slice {
    const group = svg('g');
    const path = svg('path');
    const label = svg('text');
    const live = svg('circle');
    path.classList.add('petal');
    label.classList.add('slice-number');
    live.classList.add('slice-live');
    live.setAttribute('r', '2');
    group.append(path, label, live);
    const slice: Slice = {
      id: v.id,
      group,
      path,
      label,
      live,
      hi: { x: animateIn ? 0 : (v.id === this.selected ? 1 : 0), v: 0 },
      presence: { x: animateIn ? 0.001 : 1, v: 0 },
    };
    group.addEventListener('pointerenter', () => { this.hoverId = slice.id; this.kick(); });
    group.addEventListener('click', () => this.turn(slice.id));
    group.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.turn(slice.id);
      }
    });
    return slice;
  }

  private buildSlices(animateNew: boolean) {
    const win = versionWindow(this.versions, this.versions.findIndex(v => v.id === this.selected));
    this.visible = win.versions;
    const byId = new Map(this.slices.map(s => [s.id, s]));
    const nextIds = new Set(this.visible.map(v => v.id));

    // Remove slices no longer in the visible window
    for (const s of this.slices) {
      if (!nextIds.has(s.id)) s.group.remove();
    }

    // Reuse existing slices by version id so newly added versions fluidly spring in between
    const nextSlices: Slice[] = [];
    for (const v of this.visible) {
      const existing = byId.get(v.id);
      if (existing) {
        nextSlices.push(existing);
      } else {
        const created = this.createSlice(v, animateNew && !this.reduce.matches);
        this.dial.append(created.group);
        nextSlices.push(created);
      }
    }
    this.slices = nextSlices;

    this.slices.forEach((s, i) => {
      const v = this.visible[i];
      s.group.classList.remove('empty');
      s.group.classList.toggle('selected', v.id === this.selected);
      s.group.setAttribute('role', 'button');
      s.group.setAttribute('tabindex', !this.disabled ? '0' : '-1');
      s.group.setAttribute('aria-disabled', String(this.disabled));
      s.group.dataset.version = String(v.n);
      s.group.dataset.v = v.id;
      s.group.setAttribute('aria-label', `Version ${v.n}${v.tags.length ? ` · ${v.tags.join(' · ')}` : ''}${v.health === 'crashed' ? ' · Crashed' : ''}`);
      s.group.setAttribute('aria-pressed', String(v.id === this.selected));
      s.label.textContent = String(v.n).padStart(2, '0');
      liveHidden(s.live, !v.tags.includes('Live'));
    });
  }

  private updateMiddleVisuals(): void {
    const p = this.publishing ? 1 : this.holdProgress;
    this.root.style.setProperty('--hold', p.toFixed(3));
    if (this.holdFill) {
      const topPct = p <= 0.002 ? 100 : Math.max(0, (1 - p) * 100);
      this.holdFill.style.clipPath = `inset(${topPct.toFixed(2)}% 0 0 0)`;
    }
    if (this.spinArc) {
      if (this.publishing) {
        this.spinArc.style.opacity = '1';
        this.spinArc.style.strokeDasharray = this.reduce.matches ? '100' : '32 68';
        this.spinArc.style.transform = this.reduce.matches ? '' : `rotate(${this.spinDeg.toFixed(1)}deg)`;
      } else {
        this.spinArc.style.opacity = '0';
        this.spinArc.style.transform = '';
      }
    }
    if (!this.reduce.matches && !this.publishing && this.holdProgress > 0.005) {
      const s = 1 - 0.055 * this.holdProgress;
      this.hub.style.transform = `scale(${s.toFixed(4)})`;
    } else {
      this.hub.style.transform = '';
    }
  }

  private triggerPop(): void {
    if (isReducedMotion()) return;
    this.hubAnim?.cancel();
    const sp = makeSpring(FINAL_FLOW.popSpring);
    this.hubAnim = this.hub.animate(
      [
        { transform: 'scale(.93)' },
        { transform: 'scale(1.06)' },
        { transform: 'scale(1)' },
      ],
      { duration: sp.duration, easing: sp.easing },
    );
  }

  private kick() {
    if (!this.raf && this.slices.length) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(now => this.tick(now));
    }
  }

  private tick(now: number) {
    this.raf = 0;
    const dt = Math.min(0.032, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const count = this.slices.length;
    if (!count) return;

    // 1. Middle-only liquid rise progress
    let holdMoving = false;
    if (this.holding && !this.holdFired) {
      const raw = Math.min(1, (now - this.holdStart) / HOLD_PUBLISH_MS);
      this.holdProgress = this.reduce.matches ? raw : raw < 1 ? 1 - Math.pow(1 - raw, 1.25) : 1;
      holdMoving = true;
      if (raw >= 1) {
        this.holdProgress = 1;
        this.holding = false;
        this.holdFired = true;
        this.holdPointerId = null;
        this.holdKey = null;
        this.root.dataset.holding = 'false';
        this.onHoldState?.({ active: false, progress: 1 });
        this.triggerPop();
        this.onPublish(this.selected);
      }
    } else if (!this.publishing && this.holdProgress > 0) {
      this.holdProgress = this.reduce.matches ? 0 : Math.max(0, this.holdProgress - dt * 4.2);
      if (this.holdProgress > 0) holdMoving = true;
    }

    // 2. Orbiting white hub rim while publishing (outer slices stay calm)
    const loading = this.publishing && !this.reduce.matches;
    if (loading) this.spinDeg = (this.spinDeg + dt * 300) % 360;
    this.root.dataset.loading = this.publishing ? (loading ? 'travelling' : 'static') : 'idle';
    this.updateMiddleVisuals();

    // 3. Dynamic Island FINAL_FLOW springs (300/25, ratio ~0.72) for rotation, fisheye, and slice insertion
    const rotCfg = FINAL_FLOW.open.w;
    if (this.reduce.matches) {
      this.rotation.x = this.target;
      this.rotation.v = 0;
    } else {
      islandSpring(this.rotation, this.target, dt, rotCfg.stiffness, rotCfg.damping);
    }

    const current = Math.max(0, this.visible.findIndex(v => v.id === this.selected));
    const hoverIdx = this.hoverId ? this.slices.findIndex(s => s.id === this.hoverId) : -1;
    this.slices.forEach((s, i) => {
      const d = Math.abs(mod(i - current + count / 2, count) - count / 2);
      const to = i === current
        ? 1
        : !this.disabled && i === hoverIdx
          ? 0.58
          : count <= 2
            ? 0
            : Math.max(0, 0.22 * Math.cos(Math.min(d / 1.6, 1) * Math.PI / 2));
      if (this.reduce.matches) {
        s.hi.x = to;
        s.hi.v = 0;
        s.presence.x = 1;
        s.presence.v = 0;
      } else {
        islandSpring(s.hi, to, dt, rotCfg.stiffness, rotCfg.damping);
        islandSpring(s.presence, 1, dt, rotCfg.stiffness, rotCfg.damping);
      }
    });

    // Full 360° ring: slices always complete the full circle; fisheye scales gently for 2–3 slices
    const fisheyeGain = count <= 1 ? 0 : count === 2 ? 0.28 : count === 3 ? 0.42 : 0.65;
    const weights = this.slices.map(s => Math.max(0.0001, s.presence.x) * (1 + fisheyeGain * Math.max(0, s.hi.x)));
    const sum = weights.reduce((a, b) => a + b, 0);
    const spans = weights.map(w => (w / sum) * TAU);
    let a = -Math.PI * 0.75 + (this.target - this.rotation.x) * (TAU / count) - spans[current] / 2;

    for (let j = 0; j < count; j++) {
      const i = (current + j) % count;
      const s = this.slices[i];
      const h = Math.max(0, s.hi.x);
      const p = Math.max(0, s.presence.x);
      const mid = count === 1 ? -Math.PI * 0.75 : a + spans[i] / 2;
      const rc = 52 + h * 5.2 - Math.max(0, 1 - p) * 5;
      const hw = 15.5 * (1 + 0.14 * h) * Math.min(1.04, 0.72 + 0.28 * p);
      const pop = !this.disabled && i === hoverIdx ? 3.5 * h : 0;
      const cx = 80 + Math.cos(mid) * pop;
      const cy = 80 + Math.sin(mid) * pop;
      const isFullRing = count === 1 && spans[i] >= TAU - 0.04;
      if (isFullRing) {
        s.path.setAttribute('d', annulusPath(cx, cy, rc - hw, rc + hw));
        s.path.setAttribute('fill-rule', 'evenodd');
      } else {
        const gap = (1.5 / rc) * Math.min(1, p);
        s.path.setAttribute('d', sectorPath(cx, cy, rc - hw, rc + hw, a + gap, a + spans[i] - gap, 4.5));
        s.path.removeAttribute('fill-rule');
      }
      s.group.style.opacity = p >= 0.995 ? '' : Math.min(1, p * 1.35).toFixed(3);
      s.group.classList.toggle('hovered', i === hoverIdx);
      const x = cx + Math.cos(mid) * rc;
      const y = cy + Math.sin(mid) * rc;
      s.label.setAttribute('x', x.toFixed(2));
      s.label.setAttribute('y', (y + 0.5).toFixed(2));
      s.label.style.opacity = spans[i] < 0.24 ? '0' : '';
      s.live.setAttribute('cx', x.toFixed(2));
      s.live.setAttribute('cy', (y + 9).toFixed(2));
      a += spans[i];
    }

    const turning = this.rotation.x !== this.target || this.rotation.v !== 0;
    if (!turning && this.pending) {
      this.pending = false;
      this.root.dataset.settled = 'true';
      this.onSelect(this.selected);
    }
    const slicesMoving = this.slices.some(s => s.hi.v !== 0 || s.presence.v !== 0);
    if (!this.raf && (turning || loading || holdMoving || slicesMoving)) {
      this.raf = requestAnimationFrame(t => this.tick(t));
    }
  }
}

function liveHidden(el: SVGElement, hidden: boolean) {
  el.style.display = hidden ? 'none' : '';
}
