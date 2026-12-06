import { useEffect, useRef, useState } from 'react';
import Viewport from './viewport.jsx';
import { startGhost } from './ghost.js';

// Build UI (Sam Selikoff) "Magnified Dock" recipe — rebuilt from the demo's shipped bundle (buildui.com/demos/magnified-dock).
// Per icon: d = mouseLeft − (offsetLeft + width/2); scale = map(d, [−110, 0, 110] → [1, 2.25, 1]) clamped;
// x = |d| > 110 ? −sign(d)·40 : −d/110·40·scale (pushes neighbours apart); both through useSpring {mass .1, stiffness 170,
// damping 12}. The dock background's left/right insets follow map(mouseLeft|mouseRight, [0,40] → [0,−40]) through the same
// spring, so the tray widens under the edge icons. Click bounces y [0,−40,0] ×3 (ease-out up, ease-in down, .7s).
const NAMES = ['Safari', 'Mail', 'Messages', 'Photos', 'Notes', 'Calendar', 'Reminders', 'Music'];
const SPRING = { mass: 0.1, stiffness: 170, damping: 12 };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const map = (v, [a, b, c], [x, y, z]) => (v <= b ? x + (y - x) * clamp01((v - a) / (b - a)) : y + (z - y) * clamp01((v - b) / (c - b)));

class Spring { // damped harmonic oscillator integrated in 1 ms steps (same physics as Framer's useSpring)
  constructor(v) { this.v = v; this.vel = 0; this.target = v; }
  step(dt) { let t = dt; while (t > 0) { const h = Math.min(0.001, t); const f = -SPRING.stiffness * (this.v - this.target) - SPRING.damping * this.vel; this.vel += (f / SPRING.mass) * h; this.v += this.vel * h; t -= h; } }
}

export default function Element({ full }) {
  const root = useRef(null), dock = useRef(null), bg = useRef(null);
  const btns = useRef([]);
  const [tip, setTip] = useState(-1);
  useEffect(() => {
    if (!document.getElementById('dms-font')) {
      const l = document.createElement('link'); l.id = 'dms-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@500&display=swap'; document.head.appendChild(l);
    }
  }, []);
  useEffect(() => {
    const d = dock.current; if (!d) return;
    let mouseL = -Infinity, mouseR = -Infinity, raf, last = performance.now();
    const S = NAMES.map(() => ({ scale: new Spring(1), x: new Spring(0), y: 0, bounce: null }));
    const L = new Spring(0), R = new Spring(0);
    const local = (e) => { const r = d.getBoundingClientRect(), s = r.width / d.offsetWidth; return [(e.clientX - r.left) / s, (r.right - e.clientX) / s]; };
    const onMove = (e) => { [mouseL, mouseR] = local(e); };
    const onLeave = () => { mouseL = -Infinity; mouseR = -Infinity; };
    d.addEventListener('mousemove', onMove); d.addEventListener('mouseleave', onLeave);
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      L.target = mouseL === -Infinity ? 0 : -40 * clamp01(mouseL / 40); R.target = mouseR === -Infinity ? 0 : -40 * clamp01(mouseR / 40);
      L.step(dt); R.step(dt);
      bg.current.style.left = L.v + 'px'; bg.current.style.right = R.v + 'px';
      btns.current.forEach((b, i) => {
        if (!b) return;
        const s = S[i], dist = mouseL === -Infinity ? -Infinity : mouseL - b.offsetLeft - b.offsetWidth / 2;
        const sc = dist === -Infinity ? 1 : map(dist, [-110, 0, 110], [1, 2.25, 1]);
        s.scale.target = sc;
        s.x.target = dist === -Infinity ? 0 : (dist < -110 || dist > 110 ? -Math.sign(dist) * 40 : (-dist / 110) * 40 * sc);
        s.scale.step(dt); s.x.step(dt);
        if (s.bounce) { // keyframes [0,-40,0] repeat 2, .7s each, ease [[0,0,.2,1],[.8,0,1,1]]
          const t = (now - s.bounce) / 700;
          if (t >= 3) { s.bounce = null; s.y = 0; } else { const p = t % 1; s.y = p < 0.5 ? -40 * bez(0, 0.2, p * 2) : -40 * (1 - bez(0.8, 1, (p - 0.5) * 2)); }
        }
        b.style.transform = `translateX(${s.x.v}px) translateY(${s.y}px) scale(${s.scale.v})`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    btns.current.forEach((b, i) => { b._click = () => { S[i].bounce = performance.now(); }; b.addEventListener('click', b._click); });
    const stopGhost = startGhost(root.current, async (g) => {
      const r = root.current.getBoundingClientRect(), s = r.width / root.current.offsetWidth, dr = d.getBoundingClientRect();
      const y = (dr.top - r.top) / s + 32, x0 = (dr.left - r.left) / s, x1 = (dr.right - r.left) / s;
      g.place(x0 + 60, y + 160); await g.wait(400);
      await g.move(x0 + 10, y + 4, 700); await g.move(x1 - 10, y, 2600, (t) => t); await g.wait(300);
      await g.move(x0 + (x1 - x0) * 0.45, y + 2, 1200); await g.wait(200); await g.click(); await g.wait(1800);
      await g.move(x0 + (x1 - x0) * 0.3, y + 150, 700); await g.wait(1300); g.leave(); await g.wait(800);
    });
    return () => { cancelAnimationFrame(raf); stopGhost(); d.removeEventListener('mousemove', onMove); d.removeEventListener('mouseleave', onLeave); btns.current.forEach((b) => b && b.removeEventListener('click', b._click)); };
  }, []);
  return (
    <Viewport full={full} vw={760} bg="rgb(30,41,59)">
      <div ref={root} style={{ position: 'absolute', inset: 0, background: 'rgb(30,41,59)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', font: '500 14px/20px Inter, ui-sans-serif, system-ui, sans-serif', WebkitFontSmoothing: 'antialiased' }}>
        <div ref={dock} style={{ position: 'relative', zIndex: 0, display: 'flex', height: 64, alignItems: 'flex-end', gap: 12, padding: '0 8px 12px', boxSizing: 'border-box' }}>
          <div ref={bg} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: 16, background: 'rgb(51,65,85)', border: '1px solid rgb(71,85,105)', zIndex: -1 }} />
          {NAMES.map((n, i) => (
              <button key={n} ref={(b) => (btns.current[i] = b)} aria-label={n} onMouseEnter={() => setTip(i)} onMouseLeave={() => setTip((t) => (t === i ? -1 : t))} onFocus={() => setTip(i)} onBlur={() => setTip(-1)}
                style={{ display: 'block', width: 40, height: 40, borderRadius: 9999, background: '#fff', border: 0, padding: 0, cursor: 'pointer', transformOrigin: '50% 100%', boxShadow: '0 1px 3px 0 rgba(0,0,0,.1), 0 1px 2px -1px rgba(0,0,0,.1)' }} />
          ))}
          {tip >= 0 && <Tip btn={btns.current[tip]} dock={dock.current} label={NAMES[tip]} />}
        </div>
      </div>
    </Viewport>
  );
}

// Radix tooltip (delayDuration 0, sideOffset 10) that tracks the scaled button every frame
function Tip({ btn, dock, label }) {
  const ref = useRef(null);
  useEffect(() => {
    let raf;
    const f = () => {
      if (btn && dock && ref.current) {
        const d = dock.getBoundingClientRect(), b = btn.getBoundingClientRect(), s = d.width / dock.offsetWidth;
        ref.current.style.left = ((b.left + b.width / 2 - d.left) / s) + 'px';
        ref.current.style.top = ((b.top - d.top) / s - 10) + 'px';
      }
      raf = requestAnimationFrame(f);
    };
    f(); return () => cancelAnimationFrame(raf);
  }, [btn, dock]);
  return (
    <div ref={ref} role="tooltip" style={{ position: 'absolute', transform: 'translate(-50%,-100%)', pointerEvents: 'none', zIndex: 5 }}>
      <div style={{ position: 'relative', background: 'rgb(51,65,85)', border: '1px solid rgb(71,85,105)', borderRadius: 4, padding: '6px 8px', whiteSpace: 'nowrap', boxShadow: '0 1px 3px 0 #000, 0 1px 2px -1px #000' }}>
        {label}
        <svg width="10" height="5" viewBox="0 0 30 10" preserveAspectRatio="none" style={{ position: 'absolute', left: '50%', top: '100%', transform: 'translateX(-50%)', display: 'block' }}><polygon points="0,0 30,0 15,10" /></svg>
      </div>
    </div>
  );
}

// cubic-bezier(x1,0,x2,1) solver for the bounce easings
function bez(x1, x2, t) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  let u = t; for (let i = 0; i < 8; i++) { const x = ((ax * u + bx) * u + cx) * u - t, dx = (3 * ax * u + 2 * bx) * u + cx; if (Math.abs(dx) < 1e-6) break; u -= x / dx; }
  u = Math.max(0, Math.min(1, u));
  const cy = 0, by = 3 * (1 - 0) - cy, ay = 1 - cy - by; return ((ay * u + by) * u + cy) * u;
}
