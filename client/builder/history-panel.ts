// Single conversation view growing up out of the bottom bar using the island's Final spring.
// Reuses spring(), FINAL_FLOW, M, isReducedMotion(), and roundedHairlinePath() from island.ts.
// Animates only clip-path, transform, and opacity; interruptible from its live shape.

import {
  FINAL_FLOW,
  M,
  isReducedMotion,
  roundedHairlinePath,
  spring,
  type AxisSpringConfig,
} from './island.js';
import { refreshScrollFade } from './scroll-fade.js';

interface ClipRect {
  w: number;
  h: number;
  b: number;
  r: number;
}

export interface HistoryPanelOptions {
  root: HTMLElement;
  shape: HTMLElement;
  ring: HTMLElement;
  inner: HTMLElement;
  body: HTMLElement;
  bar: HTMLElement;
  button: HTMLButtonElement;
  onVisibilityChange?: (open: boolean) => void;
}

const GAP = 8;

export class HistoryPanel {
  private readonly root: HTMLElement;
  private readonly shape: HTMLElement;
  private readonly ring: HTMLElement;
  private readonly inner: HTMLElement;
  private readonly body: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly onVisibilityChange?: (open: boolean) => void;
  private readonly resizeObserver: ResizeObserver;

  private openState = false;
  private boxW = 700;
  private boxH = 520;
  private barW = 600;
  private barH = 46;
  private barR = 24;
  private panelW = 648;
  private panelR = 18;
  private maxH = 380;

  private clipAnims: Animation[] = [];
  private contentAnims: Animation[] = [];
  private rootAnim: Animation | null = null;
  private currentClip: ClipRect | null = null;
  private lastStartClip: ClipRect | null = null;
  private animStartedAt = 0;

  constructor(opts: HistoryPanelOptions) {
    this.root = opts.root;
    this.shape = opts.shape;
    this.ring = opts.ring;
    this.inner = opts.inner;
    this.body = opts.body;
    this.bar = opts.bar;
    this.button = opts.button;
    this.onVisibilityChange = opts.onVisibilityChange;

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.openState) return;
      this.morphToContentHeight();
    });
    this.resizeObserver.observe(this.inner);

    window.addEventListener('resize', this.onWindowResize);
  }

  get isOpen(): boolean {
    return this.openState;
  }

  private measureGeometry(): void {
    const barRect = this.bar.getBoundingClientRect();
    const barStyle = getComputedStyle(this.bar);
    const rootStyle = getComputedStyle(document.documentElement);

    this.barW = Math.max(160, Math.round(barRect.width || Math.min(640, window.innerWidth - 220)));
    this.barH = Math.max(36, Math.round(barRect.height || 46));
    this.barR = parseFloat(barStyle.borderTopLeftRadius) || 18;
    const barBottom = Math.max(0, Math.round(window.innerHeight - (barRect.bottom || window.innerHeight - 14)));

    this.panelW = Math.min(window.innerWidth - 32, Math.max(this.barW, this.barW + 48));
    this.panelR = parseFloat(rootStyle.getPropertyValue('--card-r')) || 18;
    this.maxH = Math.min(
      Math.round(window.innerHeight * 0.56),
      Math.max(180, window.innerHeight - barBottom - this.barH - GAP - 84),
    );

    this.boxW = Math.max(this.panelW, this.barW) + 2 * M;
    this.boxH = this.barH + GAP + this.maxH + 2 * M;

    this.root.style.width = `${this.boxW}px`;
    this.root.style.height = `${this.boxH}px`;
    this.root.style.bottom = `${barBottom - M}px`;
    this.root.style.marginLeft = `${-this.boxW / 2}px`;

    this.inner.style.left = `${(this.boxW - this.panelW) / 2}px`;
    this.inner.style.width = `${this.panelW}px`;
    this.inner.style.bottom = `${M + this.barH + GAP}px`;
    this.inner.style.maxHeight = `${this.maxH}px`;
  }

  private closedClip(): ClipRect {
    return { w: this.barW, h: this.barH, b: M, r: this.barR };
  }

  private openClip(contentH: number): ClipRect {
    return { w: this.panelW, h: contentH, b: M + this.barH + GAP, r: this.panelR };
  }

  private measureContentHeight(): number {
    const raw = this.inner.offsetHeight;
    return Math.max(120, Math.min(this.maxH, raw));
  }

  private clipCss(c: ClipRect): string {
    const top = Math.max(0, this.boxH - c.b - c.h);
    const side = Math.max(0, (this.boxW - c.w) / 2);
    const bottom = Math.max(0, c.b);
    return `inset(${top}px ${side}px ${bottom}px ${side}px round ${c.r}px)`;
  }

  private parseLiveClip(): ClipRect | null {
    const c = getComputedStyle(this.shape).clipPath;
    const m = c.match(/inset\(([^r)]*)round\s*([\d.]+)px/);
    if (!m) return null;
    const v = m[1].trim().split(/\s+/).map(parseFloat);
    const [t, r, b] = v.length === 1
      ? [v[0], v[0], v[0]]
      : v.length === 2
        ? [v[0], v[1], v[0]]
        : [v[0], v[1], v[2]];
    return { w: this.boxW - 2 * r, h: this.boxH - b - t, b, r: +m[2] };
  }

  private snapClip(target: ClipRect): void {
    this.clipAnims.forEach((a) => a.cancel());
    this.clipAnims = [];
    const top = Math.max(0, this.boxH - target.b - target.h);
    this.shape.style.clipPath = this.clipCss(target);
    this.ring.style.clipPath = roundedHairlinePath(this.boxW, target.w, target.h, target.r, top);
    this.currentClip = target;
    this.lastStartClip = target;
  }

  private cancelContentAnims(): void {
    this.contentAnims.forEach((a) => a.cancel());
    this.contentAnims = [];
  }

  private animateClip(from: ClipRect, to: ClipRect, cfg: AxisSpringConfig, onFinish?: () => void): void {
    const running = this.clipAnims.some((a) => a.playState === 'running');
    if (running) {
      if (performance.now() - this.animStartedAt < 4 && this.lastStartClip) {
        from = this.lastStartClip;
      } else {
        const live = this.parseLiveClip();
        if (live) from = live;
      }
    }
    this.clipAnims.forEach((a) => a.cancel());
    this.clipAnims = [];
    this.lastStartClip = from;
    this.animStartedAt = performance.now();
    this.currentClip = to;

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
      const w = Math.max(80, from.w + (to.w - from.w) * ew);
      const h = Math.max(28, from.h + (to.h - from.h) * eh);
      const b = Math.max(0, from.b + (to.b - from.b) * eh);
      const r = Math.min(h / 2, from.r + (to.r - from.r) * Math.min(1, Math.max(0, (ew + eh) / 2)));
      const top = Math.max(0, this.boxH - b - h);
      const side = Math.max(0, (this.boxW - w) / 2);
      shapeFrames.push({ offset: i / N, clipPath: `inset(${top}px ${side}px ${b}px ${side}px round ${r}px)` });
      ringFrames.push({ offset: i / N, clipPath: roundedHairlinePath(this.boxW, w, h, r, top) });
    }

    const sAnim = this.shape.animate(shapeFrames, { duration: D, easing: 'linear', fill: 'forwards' });
    const rAnim = this.ring.animate(ringFrames, { duration: D, easing: 'linear', fill: 'forwards' });
    this.clipAnims.push(sAnim, rAnim);

    if (onFinish) {
      sAnim.finished.then(() => {
        if (this.clipAnims.includes(sAnim)) onFinish();
      }).catch(() => {});
    }
  }

  private bringInContent(): void {
    this.cancelContentAnims();
    this.inner.getAnimations().forEach((a) => a.cancel());
    this.inner.style.visibility = 'visible';
    this.inner.style.opacity = '1';
    this.inner.style.transform = 'none';

    if (isReducedMotion()) {
      const anim = this.inner.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
      this.contentAnims.push(anim);
      return;
    }

    const rows: HTMLElement[] = [];
    const head = this.inner.querySelector<HTMLElement>('.sheet-head');
    if (head) rows.push(head);
    const msgs = Array.from(this.body.children).filter((el): el is HTMLElement => el instanceof HTMLElement);
    // Reveal the newest visible messages at the bottom first-in-view without staggering dozens of offscreen rows.
    const visibleTail = msgs.slice(-8);
    rows.push(...visibleTail);

    rows.forEach((el, i) => {
      const anim = el.animate(
        [
          {
            opacity: 0,
            transform: `translateY(${FINAL_FLOW.rise}px)`,
            filter: FINAL_FLOW.blur ? `blur(${FINAL_FLOW.blur}px)` : 'none',
          },
          {
            opacity: 1,
            transform: 'none',
            filter: FINAL_FLOW.blur ? 'blur(0px)' : 'none',
          },
        ],
        {
          duration: 320,
          delay: 75 + Math.min(i, 8) * FINAL_FLOW.stagger,
          easing: 'cubic-bezier(.2,.8,.2,1)',
          fill: 'both',
        },
      );
      this.contentAnims.push(anim);
      anim.finished.then(() => {
        if (this.contentAnims.includes(anim)) anim.cancel();
      }).catch(() => {});
    });
  }

  private morphToContentHeight(): void {
    if (!this.openState) return;
    const h = this.measureContentHeight();
    if (this.currentClip && Math.abs(h - this.currentClip.h) < 2 && this.currentClip.w === this.panelW) return;
    const to = this.openClip(h);
    if (isReducedMotion()) {
      this.snapClip(to);
    } else {
      this.animateClip(this.currentClip ?? this.closedClip(), to, FINAL_FLOW.open);
    }
    refreshScrollFade(this.body);
  }

  open(focusClose = false): void {
    const wasRunning = this.clipAnims.some((a) => a.playState === 'running');
    const live = wasRunning ? this.parseLiveClip() : null;

    this.rootAnim?.cancel();
    this.rootAnim = null;
    this.root.style.opacity = '1';

    this.openState = true;
    this.root.hidden = false;
    this.root.classList.add('open');
    this.button.classList.add('on');
    this.button.setAttribute('aria-expanded', 'true');
    this.onVisibilityChange?.(true);

    this.measureGeometry();
    this.body.scrollTop = this.body.scrollHeight;
    const targetH = this.measureContentHeight();
    const to = this.openClip(targetH);

    if (isReducedMotion()) {
      this.snapClip(to);
      this.inner.style.visibility = 'visible';
      this.inner.style.opacity = '1';
      this.rootAnim = this.root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
    } else {
      const from = live ?? this.closedClip();
      this.animateClip(from, to, FINAL_FLOW.open);
      this.bringInContent();
    }

    refreshScrollFade(this.body);
    if (focusClose) {
      this.root.querySelector<HTMLButtonElement>('#historyClose')?.focus();
    }
  }

  close(focusButton = false): void {
    const wasVisible = !this.root.hidden;
    if (!this.openState && !wasVisible) return;

    const wasRunning = this.clipAnims.some((a) => a.playState === 'running');
    const live = wasRunning ? this.parseLiveClip() : this.currentClip;

    this.openState = false;
    this.root.classList.remove('open');
    this.button.classList.remove('on');
    this.button.setAttribute('aria-expanded', 'false');
    this.cancelContentAnims();
    this.rootAnim?.cancel();
    this.rootAnim = null;
    this.onVisibilityChange?.(false);

    if (focusButton) this.button.focus();

    if (!wasVisible) return;

    if (isReducedMotion()) {
      const fromO = +getComputedStyle(this.root).opacity;
      const anim = this.root.animate([{ opacity: fromO }, { opacity: 0 }], { duration: 100, easing: 'ease-out', fill: 'forwards' });
      this.rootAnim = anim;
      anim.finished.then(() => {
        if (!this.openState && this.rootAnim === anim) {
          this.root.hidden = true;
          this.root.style.opacity = '';
          anim.cancel();
          this.rootAnim = null;
        }
      }).catch(() => {});
      return;
    }

    const fromO = +getComputedStyle(this.inner).opacity;
    if (fromO > 0.01) {
      const fade = this.inner.animate(
        [{ opacity: fromO, transform: 'none' }, { opacity: 0, transform: 'translateY(5px)' }],
        { duration: 110, easing: 'ease-in', fill: 'forwards' },
      );
      this.contentAnims.push(fade);
    } else {
      this.inner.style.opacity = '0';
    }

    this.measureGeometry();
    const from = live ?? this.openClip(this.measureContentHeight());
    const to = this.closedClip();
    this.animateClip(from, to, FINAL_FLOW.close, () => {
      if (this.openState) return;
      this.clipAnims.forEach((a) => a.cancel());
      this.clipAnims = [];
      this.cancelContentAnims();
      this.inner.style.opacity = '0';
      this.inner.style.visibility = 'hidden';
      this.root.hidden = true;
    });
  }

  toggle(focusClose = false): void {
    if (this.openState) this.close(false);
    else this.open(focusClose);
  }

  syncContent(): void {
    this.body.scrollTop = this.body.scrollHeight;
    if (this.openState) {
      this.measureGeometry();
      this.morphToContentHeight();
    }
    refreshScrollFade(this.body);
  }

  syncPosition(): void {
    if (this.root.hidden) return;
    this.measureGeometry();
    if (this.openState) {
      const h = this.measureContentHeight();
      this.snapClip(this.openClip(h));
      refreshScrollFade(this.body);
    }
  }

  private onWindowResize = (): void => {
    this.syncPosition();
  };

  destroy(): void {
    window.removeEventListener('resize', this.onWindowResize);
    this.resizeObserver.disconnect();
    this.clipAnims.forEach((a) => a.cancel());
    this.cancelContentAnims();
    this.rootAnim?.cancel();
  }
}
