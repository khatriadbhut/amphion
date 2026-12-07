// Geometry and w=22 spring from the owner's ring.html / AlertsRing.port.jsx.
// Versions replace icons; a moving 12-version window keeps the slices legible.
export const TAU = Math.PI * 2;
const mod = (a: number, b: number) => ((a % b) + b) % b;
export interface Spring { x: number; v: number }
export function spring(s: Spring, to: number, dt: number) {
  const w = 22;
  s.v += (w * w * (to - s.x) - 2 * w * s.v) * Math.min(.032, dt);
  s.x += s.v * Math.min(.032, dt);
  if (Math.abs(to - s.x) < .001 && Math.abs(s.v) < .002) { s.x = to; s.v = 0; }
}
export function sectorPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, k: number) {
  const span = a1 - a0;
  if (span <= .04 || r1 - r0 <= 2) return '';
  const at = (r: number, a: number) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  k = Math.max(.5, Math.min(k, (r1 - r0) / 2 - .5, span * r0 / 2 - .5));
  const to = Math.asin(Math.min(.99, k / (r1 - k))), ti = Math.asin(Math.min(.99, k / (r0 + k)));
  const dOut = Math.sqrt(Math.max(.1, (r1 - k) ** 2 - k * k)), dIn = Math.sqrt(Math.max(.1, (r0 + k) ** 2 - k * k));
  const p = [at(dOut, a0), at(r1, a0 + to), at(r1, a1 - to), at(dOut, a1), at(dIn, a1), at(r0, a1 - ti), at(r0, a0 + ti), at(dIn, a0)];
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
interface Slice { group: SVGGElement; path: SVGPathElement; label: SVGTextElement; live: SVGCircleElement; draft: SVGCircleElement; hi: Spring }
const NS = 'http://www.w3.org/2000/svg';
function svg<K extends keyof SVGElementTagNameMap>(name: K) { return document.createElementNS(NS, name); }

export class VersionRing {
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
  private loader = 0;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)');
  constructor(private root: HTMLElement, private dial: SVGSVGElement, private onSelect: (id: string) => void, private onTarget: (id: string) => void) {
    root.addEventListener('mouseenter', () => this.open());
    root.addEventListener('mouseleave', () => this.close());
    root.addEventListener('focusin', () => this.open());
    // A redraw (e.g. after Publish) removes the focused button and fires focusout with no target. Close only if,
    // after the redraw, focus really is elsewhere AND the pointer isn't on the ring (review: the card closed itself,
    // hiding a publish result or error).
    root.addEventListener('focusout', e => {
      if (root.contains(e.relatedTarget as Node)) return;
      setTimeout(() => { if (!root.contains(document.activeElement) && !root.matches(':hover')) this.close(); }, 0);
    });
    root.addEventListener('keydown', e => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'Home' || e.key === 'End') this.turn(this.versions[e.key === 'Home' ? 0 : this.versions.length - 1]?.id);
        else this.step(['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : -1);
      }
    });
    dial.parentElement!.addEventListener('wheel', e => {
      e.preventDefault();
      if (this.disabled) return;
      // Preserve the original's dominant-axis, 40px accumulator and 150ms throttle.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? dial.clientHeight : 1;
      this.acc += (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
      const now = performance.now();
      if (Math.abs(this.acc) >= 40 && now - this.lastWheel >= 150) { this.step(Math.sign(this.acc)); this.acc = 0; this.lastWheel = now; }
    }, { passive: false });
    dial.addEventListener('pointerleave', () => { this.hover = -1; this.kick(); });
    this.reduce.addEventListener('change', () => this.kick());
  }
  get visibleIds(): Set<string> { return new Set(this.visible.map(v => v.id)); }
  open() { this.root.classList.add('open'); this.root.querySelector('button')?.setAttribute('aria-expanded', 'true'); (this.root.querySelector('#dial') as HTMLElement).inert = false; }
  close() { this.root.classList.remove('open'); this.root.querySelector('button')?.setAttribute('aria-expanded', 'false'); (this.root.querySelector('#dial') as HTMLElement).inert = true; this.acc = 0; this.hover = -1; this.kick(); }
  update(versions: RingVersion[], selected: string, disabled: boolean, publishing: boolean) {
    this.versions = [...versions].sort((a, b) => a.n - b.n);
    this.disabled = disabled;
    this.root.setAttribute('aria-busy', String(publishing));
    this.root.dataset.loading = publishing ? this.reduce.matches ? 'static' : 'travelling' : 'idle';
    if (selected !== this.selected) { this.selected = selected; this.target = 0; this.rotation = { x: 0, v: 0 }; this.pending = false; this.root.dataset.settled = 'true'; }
    if (publishing !== this.publishing) this.loader = 0;
    this.publishing = publishing;
    this.buildSlices(); this.kick();
  }
  turn(id: string | undefined) {
    if (!id || this.disabled || id === this.selected) return;
    const from = this.visible.findIndex(v => v.id === this.selected), to = this.visible.findIndex(v => v.id === id);
    const allFrom = this.versions.findIndex(v => v.id === this.selected), allTo = this.versions.findIndex(v => v.id === id);
    if (allTo < 0) return;
    // Clicks take the shortest route around the visible wheel. Steps beyond the window
    // advance one slot and reveal older/newer versions, without shrinking their labels.
    this.target += from >= 0 && to >= 0 ? shortTurn(from, to, this.slices.length) : Math.sign(allTo - allFrom);
    this.selected = id; this.pending = true; this.root.dataset.settled = 'false';
    this.buildSlices(); this.onTarget(id); this.kick();
  }
  private step(direction: number) {
    const i = this.versions.findIndex(v => v.id === this.selected);
    this.turn(this.versions[mod(i + direction, this.versions.length)]?.id);
  }
  private buildSlices() {
    const window = versionWindow(this.versions, this.versions.findIndex(v => v.id === this.selected));
    this.visible = window.versions;
    const count = this.visible.length ? Math.max(6, this.visible.length) : 0;
    // Stable SVG nodes: animation must not steal a slice's keyboard focus or hover.
    while (this.slices.length < count) {
      const group = svg('g'), path = svg('path'), label = svg('text'), live = svg('circle'), draft = svg('circle');
      path.classList.add('petal'); label.classList.add('slice-number'); live.classList.add('slice-live'); draft.classList.add('slice-draft');
      live.setAttribute('r', '2.7'); draft.setAttribute('r', '2.7');
      group.append(path, label, live, draft); this.dial.append(group);
      const index = this.slices.length;
      group.addEventListener('pointerenter', () => { this.hover = index; this.kick(); });
      group.addEventListener('click', () => this.turn(this.visible[index]?.id));
      group.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.turn(this.visible[index]?.id); } });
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
        s.group.dataset.version = String(v.n); s.group.dataset.v = v.id;
        s.group.setAttribute('aria-label', `Version ${v.n}${v.tags.length ? ` · ${v.tags.join(' · ')}` : ''}${v.health === 'crashed' ? ' · Crashed' : ''}`);
        s.group.setAttribute('aria-pressed', String(v.id === this.selected));
      } else { delete s.group.dataset.version; delete s.group.dataset.v; s.group.removeAttribute('aria-label'); s.group.removeAttribute('aria-pressed'); }
      s.label.textContent = v ? String(v.n).padStart(2, '0') : '';
      liveHidden(s.live, !v?.tags.includes('Live')); liveHidden(s.draft, !v?.tags.includes('Draft'));
    });
  }
  private kick() { if (!this.raf && this.slices.length) { this.last = performance.now(); this.raf = requestAnimationFrame(now => this.tick(now)); } }
  private tick(now: number) {
    this.raf = 0;
    const dt = Math.min(.032, (now - this.last) / 1000); this.last = now;
    const count = this.slices.length;
    if (!count) return;
    if (this.reduce.matches) { this.rotation.x = this.target; this.rotation.v = 0; }
    else spring(this.rotation, this.target, dt);
    const current = Math.max(0, this.visible.findIndex(v => v.id === this.selected));
    const loading = this.publishing && !this.reduce.matches;
    if (loading) this.loader += dt * 4;
    this.root.dataset.loading = this.publishing ? loading ? 'travelling' : 'static' : 'idle';
    const active = loading ? Math.floor(this.loader) % count : current;
    this.slices.forEach((s, i) => {
      const d = Math.abs(mod(i - active + count / 2, count) - count / 2);
      const to = i === active ? 1 : !this.disabled && i === this.hover ? .55 : Math.max(0, .28 * Math.cos(Math.min(d / 1.6, 1) * Math.PI / 2));
      if (this.reduce.matches) { s.hi.x = to; s.hi.v = 0; } else spring(s.hi, to, dt);
    });
    const weights = this.slices.map(s => 1 + .75 * Math.max(0, s.hi.x)), sum = weights.reduce((a, b) => a + b, 0);
    const spans = weights.map(w => w / sum * TAU);
    // The selected slice faces its card, as the portfolio slice faces its projection.
    let a = -Math.PI * .75 + (this.target - this.rotation.x) * TAU / count - spans[current] / 2;
    for (let j = 0; j < count; j++) {
      const i = (current + j) % count, s = this.slices[i], h = Math.max(0, s.hi.x), mid = a + spans[i] / 2;
      const rc = 83 + h * 9, hw = 25 * (1 + .22 * h), gap = 1.5 / rc;
      const pop = !this.disabled && i === this.hover ? 5 * h : 0;
      const cx = 130 + Math.cos(mid) * pop, cy = 130 + Math.sin(mid) * pop;
      s.path.setAttribute('d', sectorPath(cx, cy, rc - hw, rc + hw, a + gap, a + spans[i] - gap, 6));
      s.group.style.setProperty('--heat', String(loading ? h : 0));
      s.group.classList.toggle('hovered', i === this.hover);
      const x = cx + Math.cos(mid) * rc, y = cy + Math.sin(mid) * rc;
      s.label.setAttribute('x', String(x)); s.label.setAttribute('y', String(y + 1));
      for (const [mark, offset] of [[s.live, -4], [s.draft, 4]] as const) { mark.setAttribute('cx', String(x + offset)); mark.setAttribute('cy', String(y + 13)); }
      a += spans[i];
    }
    const turning = this.rotation.x !== this.target || this.rotation.v !== 0;
    if (!turning && this.pending) { this.pending = false; this.root.dataset.settled = 'true'; this.onSelect(this.selected); }
    if (!this.raf && (turning || loading || this.slices.some(s => s.hi.v !== 0))) this.raf = requestAnimationFrame(t => this.tick(t));
  }
}
function liveHidden(el: SVGElement, hidden: boolean) { el.style.display = hidden ? 'none' : ''; }
