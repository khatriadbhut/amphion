// Idle "ghost" demo: a fake pointer that drives the element through REAL DOM events (pointer/mouse/click),
// so the ghost runs exactly the same code path as a visitor. Stops the moment a real (trusted) pointer, touch,
// wheel or key event arrives on the card; resumes after `idle` ms without input. Disabled with ?noghost.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function startGhost(root, script, { idle = 5000, cursor = true } = {}) {
  if (new URLSearchParams(location.search).has('noghost')) return () => {};
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let alive = true, run = 0, timer = 0, over = null, x = -40, y = -40, pressed = false;
  const dot = document.createElement('div');
  dot.setAttribute('aria-hidden', 'true');
  dot.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M5 2.5v17.2l4.3-4.1 2.8 6.4 2.6-1.1-2.8-6.3h6z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  Object.assign(dot.style, { position: 'absolute', left: 0, top: 0, zIndex: 2147483647, pointerEvents: 'none', transition: 'opacity .3s', opacity: 0, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.3))' });
  if (cursor) root.appendChild(dot);
  const scale = () => { const r = root.getBoundingClientRect(); return { r, s: r.width / root.offsetWidth || 1 }; };
  const fire = (target, type, extra = {}) => {
    const { r, s } = scale();
    const init = { bubbles: true, cancelable: true, composed: true, clientX: r.left + x * s, clientY: r.top + y * s, button: 0, buttons: pressed ? 1 : 0, pointerId: 77, pointerType: 'mouse', isPrimary: true, view: window, ...extra };
    const E = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    target.dispatchEvent(new E(type, init));
  };
  const at = () => { const { r, s } = scale(); const el = document.elementFromPoint(r.left + x * s, r.top + y * s); return el && root.contains(el) && el !== dot ? el : null; };
  const g = {
    get x() { return x; }, get y() { return y; },
    check() { if (!alive || g.token !== run) throw new Error('ghost-stop'); },
    async wait(ms) { const end = performance.now() + ms; while (performance.now() < end) { g.check(); await sleep(Math.min(50, end - performance.now())); } },
    place(nx, ny) { x = nx; y = ny; dot.style.transform = `translate(${x - 5}px,${y - 2}px)`; dot.style.opacity = 1; g.hoverTo(); },
    hoverTo() {
      const el = at();
      if (el !== over) {
        if (over) { fire(over, 'pointerout', { relatedTarget: el }); fire(over, 'mouseout', { relatedTarget: el }); fire(over, 'pointerleave', { bubbles: false }); fire(over, 'mouseleave', { bubbles: false }); }
        if (el) { fire(el, 'pointerover', { relatedTarget: over }); fire(el, 'mouseover', { relatedTarget: over }); fire(el, 'pointerenter', { bubbles: false }); fire(el, 'mouseenter', { bubbles: false }); }
        over = el;
      }
      if (el) { fire(el, 'pointermove'); fire(el, 'mousemove'); }
      root.dispatchEvent(new CustomEvent('ghostmove', { detail: { x, y, down: pressed } }));
    },
    async move(nx, ny, ms = 600, fn = ease) {
      const x0 = x, y0 = y, t0 = performance.now();
      for (;;) { g.check(); const t = Math.min(1, (performance.now() - t0) / ms); const k = fn(t); x = x0 + (nx - x0) * k; y = y0 + (ny - y0) * k; dot.style.transform = `translate(${x - 5}px,${y - 2}px)`; dot.style.opacity = 1; g.hoverTo(); if (t >= 1) break; await new Promise(requestAnimationFrame); }
    },
    down() { g.check(); pressed = true; const el = at(); if (el) { fire(el, 'pointerdown'); fire(el, 'mousedown'); } dot.style.scale = '0.9'; },
    up(click = true) { g.check(); pressed = false; const el = at(); if (el) { fire(el, 'pointerup'); fire(el, 'mouseup'); if (click) fire(el, 'click'); } dot.style.scale = '1'; },
    async click() { g.down(); await g.wait(90); g.up(); },
    leave() { if (over) { fire(over, 'pointerout', { relatedTarget: null }); fire(over, 'mouseout', { relatedTarget: null }); fire(over, 'pointerleave', { bubbles: false }); fire(over, 'mouseleave', { bubbles: false }); over = null; } dot.style.opacity = 0; root.dispatchEvent(new CustomEvent('ghostleave')); },
    get el() { return root; },
  };
  const loop = async () => {
    const token = ++run; g.token = token;
    try { for (;;) { await script(g); g.check(); } } catch (e) { if (e.message !== 'ghost-stop') console.error(e); }
  };
  const takeover = (e) => {
    if (!e.isTrusted) return;
    if (run === g.token && dot.style.opacity !== '0') { g.token = -1; pressed = false; if (over) { const o = over; over = null; o.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: null })); } dot.style.opacity = 0; }
    g.token = -1; run++;
    clearTimeout(timer); timer = setTimeout(() => { if (alive) loop(); }, idle);
  };
  const evs = ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'];
  evs.forEach((t) => root.addEventListener(t, takeover, { capture: true, passive: true }));
  timer = setTimeout(loop, 600);
  return () => { alive = false; run++; clearTimeout(timer); evs.forEach((t) => root.removeEventListener(t, takeover, { capture: true })); dot.remove(); };
}
