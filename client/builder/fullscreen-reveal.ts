// Full-screen preview edge-reveal controller for the island (top), bar (bottom),
// and ring (bottom-right corner). Slides chrome off-screen and springs it back in
// using island.ts's Final spring when the pointer enters within ~24px of its edge,
// then hides again 600ms after the pointer leaves.

import { FINAL_FLOW, isReducedMotion, spring } from './island.js';

export type EdgeSlotName = 'island' | 'bar' | 'ring';

export interface FullscreenRevealOptions {
  island: HTMLElement;
  bar: HTMLElement;
  ring: HTMLElement;
  isPinned: Record<EdgeSlotName, () => boolean>;
}

interface SlotSpec {
  el: HTMLElement;
  sensor: HTMLDivElement;
  hiddenX: number;
  hiddenY: number;
  prefix: string;
  shown: boolean;
  hovered: boolean;
  anim: Animation | null;
  hideTimer: ReturnType<typeof setTimeout> | undefined;
}

const EDGE_PX = 24;
const CORNER_PX = 44;
const HIDE_DELAY_MS = 600;

export class FullscreenReveal {
  private readonly slots: Record<EdgeSlotName, SlotSpec>;
  private readonly isPinned: Record<EdgeSlotName, () => boolean>;
  private active = false;

  constructor(opts: FullscreenRevealOptions) {
    this.isPinned = opts.isPinned;

    const makeSensor = (cls: string, slot: EdgeSlotName) => {
      const div = document.createElement('div');
      div.className = `fs-edge ${cls}`;
      div.setAttribute('aria-hidden', 'true');
      div.hidden = true;
      div.addEventListener('pointerenter', () => {
        if (this.active) this.reveal(slot);
      });
      div.addEventListener('pointermove', () => {
        if (this.active) this.reveal(slot);
      });
      document.body.append(div);
      return div;
    };

    this.slots = {
      island: {
        el: opts.island,
        sensor: makeSensor('fs-edge-top', 'island'),
        hiddenX: 0,
        hiddenY: -76,
        prefix: '',
        shown: true,
        hovered: false,
        anim: null,
        hideTimer: undefined,
      },
      bar: {
        el: opts.bar,
        sensor: makeSensor('fs-edge-bottom', 'bar'),
        hiddenX: 0,
        hiddenY: 84,
        prefix: 'translateX(-50%) ',
        shown: true,
        hovered: false,
        anim: null,
        hideTimer: undefined,
      },
      ring: {
        el: opts.ring,
        sensor: makeSensor('fs-edge-corner', 'ring'),
        hiddenX: 116,
        hiddenY: 116,
        prefix: '',
        shown: true,
        hovered: false,
        anim: null,
        hideTimer: undefined,
      },
    };

    for (const name of ['island', 'bar', 'ring'] as const) {
      const s = this.slots[name];
      s.el.addEventListener('pointerenter', () => {
        s.hovered = true;
        clearTimeout(s.hideTimer);
        if (this.active) this.reveal(name);
      });
      s.el.addEventListener('pointerleave', () => {
        s.hovered = false;
        if (this.active) this.scheduleHide(name);
      });
      s.el.addEventListener('focusin', () => {
        clearTimeout(s.hideTimer);
        if (this.active) this.reveal(name);
      });
      s.el.addEventListener('focusout', () => {
        if (this.active) this.scheduleHide(name);
      });
    }

    document.addEventListener('pointermove', this.onDocPointerMove, { passive: true });
  }

  private onDocPointerMove = (e: PointerEvent): void => {
    if (!this.active) return;
    const x = e.clientX;
    const y = e.clientY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const nearTop = y <= EDGE_PX;
    const nearCorner = !this.slots.ring.el.hidden && vw - x <= CORNER_PX && vh - y <= CORNER_PX;
    const nearBottom = y >= vh - EDGE_PX && !nearCorner;

    if (nearTop) this.reveal('island');
    if (nearBottom) this.reveal('bar');
    if (nearCorner) this.reveal('ring');
  };

  private transformFor(slot: SlotSpec, x: number, y: number): string {
    return `${slot.prefix}translate3d(${x}px, ${y}px, 0)`;
  }

  private liveOffset(name: EdgeSlotName): { x: number; y: number; o: number } {
    const s = this.slots[name];
    const cs = getComputedStyle(s.el);
    const o = Number.isFinite(+cs.opacity) ? +cs.opacity : (s.shown ? 1 : 0);
    if (cs.transform === 'none') {
      return { x: 0, y: 0, o };
    }
    const m = new DOMMatrix(cs.transform);
    // Bar's prefix already carries translateX(-50%), so only vertical offset is animated.
    const x = name === 'bar' ? 0 : m.e;
    const y = m.f;
    return { x, y, o };
  }

  private setSlotShown(name: EdgeSlotName, show: boolean, exiting = false): void {
    const s = this.slots[name];
    if (s.shown === show && !exiting) return;

    const live = this.liveOffset(name);
    s.anim?.cancel();
    s.anim = null;
    s.shown = show;
    s.el.classList.toggle('edge-hidden', !show);
    s.sensor.style.pointerEvents = !this.active || show ? 'none' : 'auto';

    if (exiting && Math.abs(live.x) < 0.5 && Math.abs(live.y) < 0.5 && live.o > 0.99) {
      s.el.style.transform = '';
      s.el.style.opacity = '';
      return;
    }

    if (isReducedMotion()) {
      s.el.style.transform = '';
      if (exiting) {
        s.el.style.opacity = '';
        return;
      }
      const targetO = show ? 1 : 0;
      const anim = s.el.animate([{ opacity: live.o }, { opacity: targetO }], {
        duration: show ? 110 : 100,
        easing: 'ease-out',
        fill: 'forwards',
      });
      s.anim = anim;
      return;
    }

    const toX = show ? 0 : s.hiddenX;
    const toY = show ? 0 : s.hiddenY;
    const toO = show ? 1 : 0;
    const sp = spring(show ? FINAL_FLOW.open.w : FINAL_FLOW.close.w);

    const anim = s.el.animate(
      [
        { transform: this.transformFor(s, live.x, live.y), opacity: live.o },
        { transform: this.transformFor(s, toX, toY), opacity: toO },
      ],
      { duration: sp.duration, easing: sp.easing, fill: 'forwards' },
    );
    s.anim = anim;
    if (exiting) {
      anim.finished.then(() => {
        if (s.anim !== anim || this.active) return;
        anim.cancel();
        s.anim = null;
        s.el.style.transform = '';
        s.el.style.opacity = '';
      }).catch(() => {});
    }
  }

  reveal(name: EdgeSlotName): void {
    const s = this.slots[name];
    clearTimeout(s.hideTimer);
    if (!this.active) return;
    if (name === 'ring' && s.el.hidden) return;
    this.setSlotShown(name, true);
    if (!s.hovered && !this.isPinned[name]()) {
      this.scheduleHide(name);
    }
  }

  scheduleHide(name: EdgeSlotName): void {
    const s = this.slots[name];
    clearTimeout(s.hideTimer);
    if (!this.active) return;
    s.hideTimer = setTimeout(() => {
      if (!this.active) return;
      if (s.hovered || this.isPinned[name]()) return;
      this.setSlotShown(name, false);
    }, HIDE_DELAY_MS);
  }

  /** Re-evaluate auto-hide after a pinned surface (panel, history, ring, input) closes. */
  recheck(name?: EdgeSlotName): void {
    if (!this.active) return;
    const list: EdgeSlotName[] = name ? [name] : ['island', 'bar', 'ring'];
    for (const key of list) {
      const s = this.slots[key];
      if (this.isPinned[key]()) {
        clearTimeout(s.hideTimer);
        if (!s.shown) this.setSlotShown(key, true);
      } else if (s.shown && !s.hovered) {
        this.scheduleHide(key);
      }
    }
  }

  setActive(on: boolean): void {
    if (this.active === on) return;
    this.active = on;
    for (const name of ['island', 'bar', 'ring'] as const) {
      const s = this.slots[name];
      clearTimeout(s.hideTimer);
      s.hovered = false;
      s.sensor.hidden = !on || (name === 'ring' && s.el.hidden);
      if (on) {
        if (this.isPinned[name]()) {
          this.setSlotShown(name, true);
        } else {
          this.setSlotShown(name, false);
        }
      } else {
        s.sensor.style.pointerEvents = 'none';
        this.setSlotShown(name, true, true);
      }
    }
  }

  destroy(): void {
    document.removeEventListener('pointermove', this.onDocPointerMove);
    for (const name of ['island', 'bar', 'ring'] as const) {
      const s = this.slots[name];
      clearTimeout(s.hideTimer);
      s.anim?.cancel();
      s.sensor.remove();
    }
  }
}
