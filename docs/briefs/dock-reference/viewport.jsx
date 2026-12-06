import { useLayoutEffect, useRef, useState } from 'react';

// Renders children in a "virtual browser window". Solo/full: the real size at 1:1 (so it can be filmed next to the
// original at 1440x900). Card: a smaller virtual window (vw CSS px wide, same aspect as the card) scaled down to fit,
// exactly like looking at the site in a smaller window — same component, same CSS, just scaled.
export default function Viewport({ full, vw = 800, bg = '#fff', children, style }) {
  const outer = useRef(null);
  // Render immediately with a provisional box so the parent's effects find their refs on the first commit;
  // the layout effect corrects it before the first paint.
  const [box, setBox] = useState(() => ({ w: vw, h: Math.round(vw * 0.75), s: 1 }));
  useLayoutEffect(() => {
    const el = outer.current;
    const fit = () => {
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      const s = full ? 1 : r.width / vw;
      setBox({ w: r.width / s, h: r.height / s, s });
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [full, vw]);
  return (
    <div ref={outer} style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: bg }}>
      {box && (
        <div data-vp="" style={{ position: 'absolute', left: 0, top: 0, width: box.w, height: box.h, transform: `scale(${box.s})`, transformOrigin: '0 0', overflow: 'hidden', ...style }}>
          {typeof children === 'function' ? children(box) : children}
        </div>
      )}
    </div>
  );
}
