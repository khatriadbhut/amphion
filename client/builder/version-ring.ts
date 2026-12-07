// Fluid rotary version ring: true-filleted annular sectors from the owner's ring.html,
// rebuilt on island.ts's Final spring motion language.
//   - Rest: compact bottom-right wheel (~91 px). Hover/focus peeks out gently (~120 px), never maximises.
//   - Scroll (40 px / 150 ms), arrow keys, or slice click turn smoothly; app mounts once settled.
//   - Press and hold the center hub (~720 ms) fills a circular arc and publishes the selected version;
//     early release smoothly rewinds the arc; publishing runs a circular loader until complete.

import { FINAL_FLOW, isReducedMotion, spring as makeSpring } from './island.js';

export const TAU = Math.PI * 2;
const mod = (a: number, b: number) => ((a % b) + b) % b;

export const HOLD_PUBLISH_MS = 720;
const REST_SCALE = 0.38;
const PEEK_SCALE = 0.50;
const PEEK_NUDGE = -3;

export interface Spring { x: number; v: number }
export function spring(s: Spring, to: number, dt: number, w = 18) {
  const step = Math.min(0.032, dt);
  s.v += (w * w * (to - s.x) - 2 * w * s.v) * step;
  s.x += s.v * step;
  if (Math.abs(to - s.x) < 0.001 && Math.abs(s.v) < 0.002) {
    s.x = to;
    s.v = 0;
  }
}

export function sectorPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, k: number) {
  const span = a1 - a0;
  if (span <= 0.04 || r1 - r0 <= 2) return '';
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
  group: SVGGElement;
  path: SVGPathElement;
  label: SVGTextElement;
  live: SVGCircleElement;
  draft: SVGCircleElement;
  hi: Spring;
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
  private readonly holdArc: SVGCircleElement | null;
  private readonly onSelect: (id: string) => void;
  private readonly onTarget: (id: string) => void;
  private readonly onPublish: (id: string) => void;
  private readonly onHoldState?: (state: RingHoldState) => void;

  private versions: RingVersion[] = [];
  private visible: RingVersion[] = [];
  private slices: Slice[] = [];
  private selected = '';
  private hover = -1;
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
  private loader = 0;
  private spinDeg = 0;

  // Press-and-hold state
  private holding = false;
  private holdPointerId: number | null = null;
  private holdKey: string | null = null;
  private holdStart = 0;
  private holdProgress = 0;
  private holdFired = false;

  // WAAPI animations for smooth interruptible peek & pill reveal
  private wheelAnim: Animation | null = null;
  private pillAnim: Animation | null = null;
  private hubAnim: Animation | null = null;
  private wheelScale = REST_SCALE;
  private wheelNudge = 0;

  private reduce = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(opts: VersionRingOptions) {
    this.root = opts.root;
    this.dial = opts.dial;
    this.wheel = this.root.querySelector<HTMLElement>('.ring-wheel')!;
    this.hub = this.root.querySelector<HTMLButtonElement>('#knob')!;
    this.pill = this.root.querySelector<HTMLElement>('#dial')!;
    this.holdArc = this.root.querySelector<SVGCircleElement>('#ringHoldArc');
    this.onSelect = opts.onSelect;
    this.onTarget = opts.onTarget;
    this.onPublish = opts.onPublish;
    this.onHoldState = opts.onHoldState;

    this.wheel.style.transform = `translate3d(0px, 0px, 0) scale(${REST_SCALE})`;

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
      this.hover = -1;
      this.kick();
    });

    // Press-and-hold on the hub to publish the selected version.
    this.hub.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !this.canPublishSelected()) return;
      e.preventDefault();
      this.open();
      this.holdPointerId = e.pointerId;
      try { this.hub.setPointerCapture(e.pointerId); } catch { /* synthetic events may not capture */ }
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

    // Keyboard press-and-hold (Enter or Space held on focused hub).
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

  private liveWheelTransform(): { scale: number; nudge: number } {
    const cs = getComputedStyle(this.wheel);
    if (cs.transform === 'none') return { scale: this.wheelScale, nudge: this.wheelNudge };
    const m = new DOMMatrix(cs.transform);
    return { scale: m.a || this.wheelScale, nudge: m.e || this.wheelNudge };
  }

  private animateOpenState(open: boolean): void {
    const toScale = open ? PEEK_SCALE : REST_SCALE;
    const toNudge = open ? PEEK_NUDGE : 0;
    const from = this.liveWheelTransform();
    this.wheelAnim?.cancel();
    this.wheelAnim = null;
    this.wheelScale = toScale;
    this.wheelNudge = toNudge;

    this.pillAnim?.cancel();
    this.pillAnim = null;

    if (isReducedMotion()) {
      this.wheel.style.transform = `translate3d(${toNudge}px, ${toNudge}px, 0) scale(${toScale})`;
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
    this.wheelAnim = this.wheel.animate(
      [
        { transform: `translate3d(${from.nudge}px, ${from.nudge}px, 0) scale(${from.scale})` },
        { transform: `translate3d(${toNudge}px, ${toNudge}px, 0) scale(${toScale})` },
      ],
      { duration: sp.duration, easing: sp.easing, fill: 'forwards' },
    );

    const pillCs = getComputedStyle(this.pill);
    const pillFromO = Number.isFinite(+pillCs.opacity) ? +pillCs.opacity : (open ? 0 : 1);
    const pillFromTx = pillCs.transform === 'none' ? (open ? 12 : 0) : new DOMMatrix(pillCs.transform).e;
    this.pill.style.visibility = 'visible';

    if (open) {
      this.pillAnim = this.pill.animate(
        [
          { opacity: pillFromO, transform: `translate3d(${pillFromTx}px, 0, 0) scale(.96)` },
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
        { duration: Math.min(220, sp.duration), easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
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
    this.animateOpenState(true);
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
    this.hover = -1;
    this.animateOpenState(false);
    this.kick();
  }

  update(versions: RingVersion[], selected: string, disabled: boolean, publishing: boolean) {
    this.versions = [...versions].sort((a, b) => a.n - b.n);
    this.disabled = disabled;
    this.root.setAttribute('aria-busy', String(publishing));
    this.root.dataset.loading = publishing ? (this.reduce.matches ? 'static' : 'travelling') : 'idle';
    if (selected !== this.selected) {
      this.selected = selected;
      this.target = 0;
      this.rotation = { x: 0, v: 0 };
      this.pending = false;
      this.root.dataset.settled = 'true';
      this.cancelHold();
    }
    if (publishing !== this.publishing) {
      this.loader = 0;
      this.spinDeg = 0;
      if (!publishing) {
        this.holdProgress = 0;
        this.holdFired = false;
        this.updateHoldVisuals();
      }
    }
    this.publishing = publishing;
    this.buildSlices();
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
    this.target += from >= 0 && to >= 0 ? shortTurn(from, to, this.slices.length) : Math.sign(allTo - allFrom);
    this.selected = id;
    this.pending = true;
    this.root.dataset.settled = 'false';
    this.buildSlices();
    this.onTarget(id);
    this.kick();
  }

  private step(direction: number) {
    const i = this.versions.findIndex(v => v.id === this.selected);
    this.turn(this.versions[mod(i + direction, this.versions.length)]?.id);
  }

  private buildSlices() {
    const win = versionWindow(this.versions, this.versions.findIndex(v => v.id === this.selected));
    this.visible = win.versions;
    const count = this.visible.length ? Math.max(6, this.visible.length) : 0;
    while (this.slices.length < count) {
      const group = svg('g');
      const path = svg('path');
      const label = svg('text');
      const live = svg('circle');
      const draft = svg('circle');
      path.classList.add('petal');
      label.classList.add('slice-number');
      live.classList.add('slice-live');
      draft.classList.add('slice-draft');
      live.setAttribute('r', '2.7');
      draft.setAttribute('r', '2.7');
      group.append(path, label, live, draft);
      this.dial.append(group);
      const index = this.slices.length;
      group.addEventListener('pointerenter', () => { this.hover = index; this.kick(); });
      group.addEventListener('click', () => this.turn(this.visible[index]?.id));
      group.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.turn(this.visible[index]?.id);
        }
      });
      this.slices.push({ group, path, label, live, draft, hi: { x: 0, v: 0 } });
    }
    while (this.slices.length > count) this.slices.pop()!.group.remove();
    this.slices.forEach((s, i) => {
      const v = this.visible[i];
      s.group.classList.toggle('empty', !v);
      s.group.classList.toggle('selected', v?.id === this.selected);
      s.group.classList.toggle('crashed', v?.health === 'crashed');
      s.group.setAttribute('role', v ? 'button' : 'presentation');
      s.group.setAttribute('tabindex', v && !this.disabled ? '0' : '-1');
      s.group.setAttribute('aria-disabled', String(this.disabled));
      if (v) {
        s.group.dataset.version = String(v.n);
        s.group.dataset.v = v.id;
        s.group.setAttribute('aria-label', `Version ${v.n}${v.tags.length ? ` · ${v.tags.join(' · ')}` : ''}${v.health === 'crashed' ? ' · Crashed' : ''}`);
        s.group.setAttribute('aria-pressed', String(v.id === this.selected));
      } else {
        delete s.group.dataset.version;
        delete s.group.dataset.v;
        s.group.removeAttribute('aria-label');
        s.group.removeAttribute('aria-pressed');
      }
      s.label.textContent = v ? String(v.n).padStart(2, '0') : '';
      liveHidden(s.live, !v?.tags.includes('Live'));
      liveHidden(s.draft, !v?.tags.includes('Draft'));
    });
  }

  private updateHoldVisuals(): void {
    const arc = this.holdArc;
    const p = this.holdProgress;
    this.root.style.setProperty('--hold', p.toFixed(3));
    if (this.publishing) {
      if (arc) {
        arc.style.opacity = '1';
        if (this.reduce.matches) {
          arc.style.strokeDasharray = '100';
          arc.style.strokeDashoffset = '0';
          arc.style.transform = '';
        } else {
          arc.style.strokeDasharray = '34 66';
          arc.style.strokeDashoffset = '0';
          arc.style.transform = `rotate(${this.spinDeg.toFixed(1)}deg)`;
        }
      }
      this.hub.style.transform = 'translate(-50%, -50%)';
      return;
    }
    if (arc) {
      arc.style.transform = '';
      arc.style.strokeDasharray = '100';
      arc.style.strokeDashoffset = (100 * (1 - p)).toFixed(2);
      arc.style.opacity = p > 0.005 ? '1' : '0';
    }
    if (!this.reduce.matches) {
      const s = 1 - 0.055 * p;
      this.hub.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)})`;
    } else {
      this.hub.style.transform = 'translate(-50%, -50%)';
    }
  }

  private triggerPop(): void {
    if (isReducedMotion()) return;
    this.hubAnim?.cancel();
    const sp = makeSpring(FINAL_FLOW.popSpring);
    this.hubAnim = this.hub.animate(
      [
        { transform: 'translate(-50%, -50%) scale(.93)' },
        { transform: 'translate(-50%, -50%) scale(1.04)' },
        { transform: 'translate(-50%, -50%) scale(1)' },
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

    // 1. Update press-and-hold progress smoothly
    let holdMoving = false;
    if (this.holding && !this.holdFired) {
      const raw = Math.min(1, (now - this.holdStart) / HOLD_PUBLISH_MS);
      // Slight gentle curve so it feels responsive from frame 1 and builds tension cleanly
      this.holdProgress = this.reduce.matches ? raw : raw < 1 ? 1 - Math.pow(1 - raw, 1.35) : 1;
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
      // Smooth rewind on early release
      this.holdProgress = this.reduce.matches ? 0 : Math.max(0, this.holdProgress - dt * 3.8);
      if (this.holdProgress > 0) holdMoving = true;
    }

    // 2. Slice rotation & fisheye highlight springs
    if (this.reduce.matches) {
      this.rotation.x = this.target;
      this.rotation.v = 0;
    } else {
      spring(this.rotation, this.target, dt, 18);
    }

    const current = Math.max(0, this.visible.findIndex(v => v.id === this.selected));
    const loading = this.publishing && !this.reduce.matches;
    if (loading) {
      this.loader += dt * 4.2;
      this.spinDeg = (this.spinDeg + dt * 260) % 360;
    }
    this.root.dataset.loading = this.publishing ? (loading ? 'travelling' : 'static') : 'idle';
    this.updateHoldVisuals();

    const active = loading ? Math.floor(this.loader) % count : current;
    this.slices.forEach((s, i) => {
      const d = Math.abs(mod(i - active + count / 2, count) - count / 2);
      const to = i === active
        ? 1
        : !this.disabled && i === this.hover
          ? 0.55
          : Math.max(0, 0.28 * Math.cos(Math.min(d / 1.6, 1) * Math.PI / 2));
      if (this.reduce.matches) {
        s.hi.x = to;
        s.hi.v = 0;
      } else {
        spring(s.hi, to, dt, 18);
      }
    });

    const weights = this.slices.map(s => 1 + 0.65 * Math.max(0, s.hi.x));
    const sum = weights.reduce((a, b) => a + b, 0);
    const spans = weights.map(w => (w / sum) * TAU);
    // Selected slice faces top-left toward the canvas & inline pill
    let a = -Math.PI * 0.75 + (this.target - this.rotation.x) * (TAU / count) - spans[current] / 2;
    const holdPull = this.reduce.matches ? 0 : this.holdProgress * 3.5;

    for (let j = 0; j < count; j++) {
      const i = (current + j) % count;
      const s = this.slices[i];
      const h = Math.max(0, s.hi.x);
      const mid = a + spans[i] / 2;
      const rc = 81 + h * 7 - holdPull;
      const hw = 23 * (1 + 0.18 * h);
      const gap = 1.6 / rc;
      const pop = !this.disabled && i === this.hover ? 4 * h : 0;
      const cx = 120 + Math.cos(mid) * pop;
      const cy = 120 + Math.sin(mid) * pop;
      s.path.setAttribute('d', sectorPath(cx, cy, rc - hw, rc + hw, a + gap, a + spans[i] - gap, 6));
      s.group.style.setProperty('--heat', String(loading ? h : this.holdProgress * (i === current ? 1 : 0.45)));
      s.group.classList.toggle('hovered', i === this.hover);
      const x = cx + Math.cos(mid) * rc;
      const y = cy + Math.sin(mid) * rc;
      s.label.setAttribute('x', x.toFixed(2));
      s.label.setAttribute('y', (y + 1).toFixed(2));
      for (const [mark, offset] of [[s.live, -4], [s.draft, 4]] as const) {
        mark.setAttribute('cx', (x + offset).toFixed(2));
        mark.setAttribute('cy', (y + 13).toFixed(2));
      }
      a += spans[i];
    }

    const turning = this.rotation.x !== this.target || this.rotation.v !== 0;
    if (!turning && this.pending) {
      this.pending = false;
      this.root.dataset.settled = 'true';
      this.onSelect(this.selected);
    }
    if (!this.raf && (turning || loading || holdMoving || this.slices.some(s => s.hi.v !== 0))) {
      this.raf = requestAnimationFrame(t => this.tick(t));
    }
  }
}

function liveHidden(el: SVGElement, hidden: boolean) {
  el.style.display = hidden ? 'none' : '';
}
