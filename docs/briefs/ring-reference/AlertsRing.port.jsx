import { useEffect, useRef, useState } from 'react';
import ScribeNib from './ScribeNib.jsx';

const TAU = Math.PI * 2;

// Exact true-filleted rounded annular sector from Adbhut's portfolio (ring.html):
// Every corner fillet circle is mathematically tangent to both its radial edge and its circular arc.
function sectorPath(cx, cy, r0, r1, a0, a1, k) {
  const span = a1 - a0;
  if (span <= 0.04 || r1 - r0 <= 2) return '';
  const at = (r, a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  k = Math.min(k, (r1 - r0) / 2 - 0.5, (span * r0) / 2 - 0.5);
  if (k < 0.5) k = 0.5;

  const to = Math.asin(Math.min(0.99, k / (r1 - k)));
  const ti = Math.asin(Math.min(0.99, k / (r0 + k)));
  const dOut = Math.sqrt(Math.max(0.1, (r1 - k) ** 2 - k * k));
  const dIn = Math.sqrt(Math.max(0.1, (r0 + k) ** 2 - k * k));

  const p0 = at(dOut, a0);
  const p1 = at(r1, a0 + to);
  const p2 = at(r1, a1 - to);
  const p3 = at(dOut, a1);
  const p4 = at(dIn, a1);
  const p5 = at(r0, a1 - ti);
  const p6 = at(r0, a0 + ti);
  const p7 = at(dIn, a0);

  const largeOuter = span - 2 * to > Math.PI ? 1 : 0;
  const largeInner = span - 2 * ti > Math.PI ? 1 : 0;

  const f = (n) => n.toFixed(2);
  return [
    `M ${f(p0[0])} ${f(p0[1])}`,
    `A ${f(k)} ${f(k)} 0 0 1 ${f(p1[0])} ${f(p1[1])}`,
    `A ${f(r1)} ${f(r1)} 0 ${largeOuter} 1 ${f(p2[0])} ${f(p2[1])}`,
    `A ${f(k)} ${f(k)} 0 0 1 ${f(p3[0])} ${f(p3[1])}`,
    `L ${f(p4[0])} ${f(p4[1])}`,
    `A ${f(k)} ${f(k)} 0 0 1 ${f(p5[0])} ${f(p5[1])}`,
    `A ${f(r0)} ${f(r0)} 0 ${largeInner} 0 ${f(p6[0])} ${f(p6[1])}`,
    `A ${f(k)} ${f(k)} 0 0 1 ${f(p7[0])} ${f(p7[1])}`,
    'Z',
  ].join(' ');
}

// Arc path for crisp curved text along a sector's midline (always upright / right-side-up)
function labelArcPath(cx, cy, r, a0, a1, flipBottom) {
  const f = (n) => n.toFixed(2);
  const at = (a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
  if (!flipBottom) {
    const s = at(a0);
    const e = at(a1);
    return `M ${f(s[0])} ${f(s[1])} A ${f(r)} ${f(r)} 0 ${large} 1 ${f(e[0])} ${f(e[1])}`;
  } else {
    // Draw right-to-left on bottom half so characters stay upright
    const s = at(a1);
    const e = at(a0);
    return `M ${f(s[0])} ${f(s[1])} A ${f(r)} ${f(r)} 0 ${large} 0 ${f(e[0])} ${f(e[1])}`;
  }
}

function getRingLevel(cfg) {
  if (!cfg.bypassDnd && !cfg.maxVol) return 0;
  if (cfg.bypassDnd && !cfg.maxVol) return 1;
  return 2;
}

function setRingLevel(lvl) {
  if (lvl === 0) return { bypassDnd: false, maxVol: false };
  if (lvl === 1) return { bypassDnd: true, maxVol: false };
  return { bypassDnd: true, maxVol: true };
}

// Critically damped spring hook (w = 22, exact same feel as ring.html!)
function useSprings(targets) {
  const stateRef = useRef(targets.map((x) => ({ x, v: 0 })));
  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  const [vals, setVals] = useState(targets);

  useEffect(() => {
    if (stateRef.current.length !== targets.length) {
      stateRef.current = targets.map((x) => ({ x, v: 0 }));
    }
    let raf = 0;
    let last = performance.now();
    const w = 22;

    const tick = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      const tg = targetsRef.current;
      let moving = false;

      for (let i = 0; i < st.length; i++) {
        const s = st[i];
        const to = tg[i] ?? 0;
        const a = w * w * (to - s.x) - 2 * w * s.v;
        s.v += a * dt;
        s.x += s.v * dt;
        if (Math.abs(to - s.x) > 0.001 || Math.abs(s.v) > 0.002) {
          moving = true;
        } else {
          s.x = to;
          s.v = 0;
        }
      }
      setVals(st.map((s) => s.x));
      if (moving) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [targets.join(',')]);

  return vals;
}

const CAPTIONS = [
  'Respects silent mode & current alarm volume',
  'Overrides Silent & DND at alarm volume',
  'Overrides Silent & DND · boosts to 100% & restores',
];

/**
 * Scribe Alerts Ring — True-filleted annular sector ring (ported from Adbhut's portfolio ring.html)
 * variant:
 *   'split'      — Top 2 (Walk-ins, Shortlists) + Bottom 3 fisheye escalation (Standard, Break DND, Max 100%)
 *   'continuous' — Unbroken 360° 5-sector fisheye ring
 *   'quad'       — Symmetric 4-sector ring (Walk-ins, Shortlists, Break DND, 100% Vol)
 */
export function AlertsRingSheet({
  config,
  onChange,
  onTest,
  variant = 'split',
  uid = 'r0',
}) {
  const [hoverIdx, setHoverIdx] = useState(-1);
  const [showTopic, setShowTopic] = useState(false);

  const level = getRingLevel(config);
  const armed = config.armed;

  // Build logical slice descriptors per variant
  const slices =
    variant === 'quad'
      ? [
          {
            id: 'walkin',
            label: 'Walk-ins',
            sub: config.walkin ? 'On' : 'Off',
            active: armed && config.walkin,
            bottom: false,
            onClick: () => onChange({ armed: true, walkin: !config.walkin }),
          },
          {
            id: 'shortlist',
            label: 'Shortlists',
            sub: config.shortlist ? 'On' : 'Off',
            active: armed && config.shortlist,
            bottom: false,
            onClick: () => onChange({ armed: true, shortlist: !config.shortlist }),
          },
          {
            id: 'vol',
            label: '100% Vol',
            sub: config.maxVol ? 'Force' : 'System',
            active: armed && config.maxVol,
            bottom: true,
            onClick: () => onChange({ armed: true, maxVol: !config.maxVol }),
          },
          {
            id: 'dnd',
            label: 'Break DND',
            sub: config.bypassDnd ? 'Bypass' : 'Respect',
            active: armed && config.bypassDnd,
            bottom: true,
            onClick: () => onChange({ armed: true, bypassDnd: !config.bypassDnd }),
          },
        ]
      : [
          // Top hemisphere (left -> right): Walk-ins, Shortlists
          {
            id: 'walkin',
            label: 'Walk-ins',
            group: 'top',
            active: armed && config.walkin,
            bottom: false,
            onClick: () => onChange({ armed: true, walkin: !config.walkin }),
          },
          {
            id: 'shortlist',
            label: 'Shortlists',
            group: 'top',
            active: armed && config.shortlist,
            bottom: false,
            onClick: () => onChange({ armed: true, shortlist: !config.shortlist }),
          },
          // Bottom hemisphere (right -> left in clockwise radians from 0..PI): Max 100%, Break DND, Standard
          // Wait: clockwise from 0 (3 o'clock) to PI (9 o'clock) goes RIGHT -> CENTER -> LEFT!
          // So visually left-to-right on bottom is: Standard (left), Break DND (bottom-center), Max 100% (right).
          {
            id: 'max',
            label: 'Max 100%',
            group: 'bot',
            active: armed && level === 2,
            bottom: true,
            onClick: () => onChange({ armed: true, ...setRingLevel(2) }),
          },
          {
            id: 'dnd',
            label: 'Break DND',
            group: 'bot',
            active: armed && level === 1,
            bottom: true,
            onClick: () => onChange({ armed: true, ...setRingLevel(1) }),
          },
          {
            id: 'std',
            label: 'Standard',
            group: 'bot',
            active: armed && level === 0,
            bottom: true,
            onClick: () => onChange({ armed: true, ...setRingLevel(0) }),
          },
        ];

  const targets = slices.map((s, i) => {
    if (!armed) return hoverIdx === i ? 0.2 : 0;
    if (s.active) return 1;
    if (hoverIdx === i) return 0.42;
    return 0;
  });

  const hi = useSprings(targets);

  // Geometry constants
  const size = 276;
  const cx = size / 2;
  const cy = size / 2;
  const Rm = 94;
  const halfBand = 25;
  const hubR = 54;

  // Compute angular spans [a0, a1] for each slice
  const angles = [];
  if (variant === 'split') {
    // Top hemisphere: -PI + splitGap to 0 - splitGap (left to right across top)
    const hemiGap = 0.085; // clean subtle notch separating Listen vs Ring Behavior
    const topStart = -Math.PI + hemiGap;
    const topSpan = Math.PI - hemiGap * 2;
    const topWeights = [1 + 0.14 * hi[0], 1 + 0.14 * hi[1]];
    const topSum = topWeights[0] + topWeights[1];
    let a = topStart;
    for (let i = 0; i < 2; i++) {
      const sp = (topWeights[i] / topSum) * topSpan;
      angles[i] = [a, a + sp];
      a += sp;
    }

    // Bottom hemisphere: 0 + hemiGap to PI - hemiGap (clockwise: right -> center -> left)
    // Stronger fisheye swell (0.48) on active escalation stop, just like ring.html!
    const botStart = hemiGap;
    const botSpan = Math.PI - hemiGap * 2;
    const botWeights = [1 + 0.46 * hi[2], 1 + 0.46 * hi[3], 1 + 0.46 * hi[4]];
    const botSum = botWeights[0] + botWeights[1] + botWeights[2];
    a = botStart;
    for (let j = 0; j < 3; j++) {
      const sp = (botWeights[j] / botSum) * botSpan;
      angles[2 + j] = [a, a + sp];
      a += sp;
    }
  } else if (variant === 'continuous') {
    // Unbroken 360° 5-sector fisheye ring starting from 9 o'clock (-PI)
    const weights = slices.map((s, i) => 1 + (s.group === 'bot' ? 0.34 : 0.18) * hi[i]);
    const sum = weights.reduce((acc, v) => acc + v, 0);
    let a = -Math.PI;
    for (let i = 0; i < slices.length; i++) {
      const sp = (weights[i] / sum) * TAU;
      angles[i] = [a, a + sp];
      a += sp;
    }
  } else {
    // Quad: 4 symmetric slices anchored around 12 o'clock (-PI/2) so top-2 / bottom-2 stay level
    const weights = slices.map((_, i) => 1 + 0.14 * hi[i]);
    const sum = weights.reduce((acc, v) => acc + v, 0);
    const spans = weights.map((w) => (w / sum) * TAU);
    let a = -Math.PI / 2 - spans[0];
    for (let i = 0; i < slices.length; i++) {
      angles[i] = [a, a + spans[i]];
      a += spans[i];
    }
  }

  const captionText = !armed
    ? 'Alerts paused — tap center hub to arm'
    : variant === 'quad'
      ? `${config.bypassDnd ? 'Breaks DND' : 'Respects silent'} · ${config.maxVol ? '100% volume (restores)' : 'System volume'}`
      : CAPTIONS[level];

  return (
    <div className="dir-sheet-inner">
      <div className="tray-grabber" />

      <div className="ring-head">
        <div>
          <div className="orig-title">Alerts</div>
          <div className="orig-sub">{armed ? 'Connected · ntfy' : 'Paused · ntfy'}</div>
        </div>
        <div className="ring-head-meta">
          {armed
            ? `${config.walkin && config.shortlist ? 'All triggers' : config.walkin ? 'Walk-ins' : config.shortlist ? 'Shortlists' : 'No triggers'}`
            : 'Off'}
        </div>
      </div>

      {/* THE PORTFOLIO-STYLE ROUNDED ANNULAR SECTOR RING */}
      <div className="ring-stage">
        {variant === 'split' && (
          <>
            <span className="ring-hemi-lbl top">LISTEN FOR</span>
            <span className="ring-hemi-lbl bot">RING BEHAVIOR</span>
          </>
        )}

        <svg
          className="ring-svg"
          viewBox={`0 0 ${size} ${size}`}
          width={size}
          height={size}
          role="group"
          aria-label="Alert controls ring"
        >
          <defs>
            {slices.map((s, i) => {
              const h = Math.max(0, hi[i]);
              const pop = s.active ? 5.5 * h : 2.2 * h;
              const rc = Rm + pop;
              const [raw0, raw1] = angles[i];
              const gap = 3.2 / rc;
              const a0 = raw0 + gap;
              const a1 = raw1 - gap;
              // Slightly pad text arc inside sector so labels never touch rounded corners
              const pad = 0.06;
              const midR = rc;
              return (
                <path
                  key={s.id}
                  id={`${uid}-arc-${s.id}`}
                  d={labelArcPath(cx, cy, midR, a0 + pad, a1 - pad, s.bottom)}
                  fill="none"
                />
              );
            })}
          </defs>

          {/* Subtle dark recessed ring bed */}
          <circle
            cx={cx}
            cy={cy}
            r={Rm}
            fill="none"
            stroke="rgba(255,255,255,0.035)"
            strokeWidth={halfBand * 2 + 6}
          />

          {/* Rounded annular sectors with exact ring.html fillet geometry & radial pop-out */}
          {slices.map((s, i) => {
            const h = Math.max(0, hi[i]);
            const pop = s.active ? 5.5 * h : 2.2 * h;
            const rc = Rm + pop;
            const hw = halfBand + 1.8 * h;
            const [raw0, raw1] = angles[i];
            const gap = 3.2 / rc;
            const a0 = raw0 + gap;
            const a1 = raw1 - gap;
            const d = sectorPath(cx, cy, rc - hw, rc + hw, a0, a1, 8);

            const isHover = hoverIdx === i;
            const fill = s.active
              ? '#EDECE6'
              : isHover
                ? '#272723'
                : '#1F1F1C';
            const stroke = s.active
              ? 'rgba(255,255,255,0.32)'
              : isHover
                ? 'rgba(255,255,255,0.16)'
                : 'rgba(255,255,255,0.07)';
            const textColor = s.active
              ? '#0F0F0E'
              : armed
                ? isHover
                  ? '#EDECE6'
                  : 'rgba(237,236,230,0.62)'
                : 'rgba(237,236,230,0.3)';

            return (
              <g
                key={s.id}
                className="ring-slice"
                onClick={s.onClick}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(-1)}
                role="button"
                tabIndex={0}
                aria-pressed={s.active}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    s.onClick();
                  }
                }}
              >
                <path
                  d={d}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={1}
                  style={{
                    filter: s.active
                      ? 'drop-shadow(0 6px 14px rgba(0,0,0,0.45))'
                      : 'none',
                  }}
                />
                <text
                  fill={textColor}
                  fontSize={s.active ? 12.2 : 11.6}
                  fontWeight={s.active ? 600 : 500}
                  letterSpacing="-0.01em"
                  dominantBaseline="central"
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  <textPath
                    href={`#${uid}-arc-${s.id}`}
                    startOffset="50%"
                    textAnchor="middle"
                  >
                    {s.label}
                  </textPath>
                </text>
              </g>
            );
          })}

          {/* Center Hub — Tap to Arm / Disarm */}
          <g
            className="ring-hub"
            onClick={() => onChange({ armed: !armed })}
            role="button"
            tabIndex={0}
            aria-pressed={armed}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onChange({ armed: !armed });
              }
            }}
          >
            <circle
              cx={cx}
              cy={cy}
              r={hubR}
              fill={armed ? '#141413' : '#121211'}
              stroke={armed ? 'rgba(237,236,230,0.22)' : 'rgba(255,255,255,0.07)'}
              strokeWidth={1}
            />
          </g>
        </svg>

        {/* Crisp HTML center hub content (Scribe Nib + Armed/Off) */}
        <button
          type="button"
          className={`ring-hub-btn ${armed ? 'armed' : ''}`}
          onClick={() => onChange({ armed: !armed })}
          aria-label={armed ? 'Pause alerts' : 'Arm alerts'}
        >
          <ScribeNib height={20} color={armed ? '#EDECE6' : '#5B5A55'} />
          <span className="ring-hub-state">{armed ? 'Armed' : 'Off'}</span>
        </button>
      </div>

      <div className="ring-caption">{captionText}</div>

      <div className="orig-div" />
      <div className="orig-tests">
        <button type="button" className="orig-test-btn" onClick={() => onTest('walkin')}>
          Test walk-in
        </button>
        <button type="button" className="orig-test-btn" onClick={() => onTest('shortlist')}>
          Test shortlist
        </button>
      </div>

      <button type="button" className="orig-adv-btn" onClick={() => setShowTopic((v) => !v)}>
        {showTopic ? 'Hide topic' : 'Topic & recent alerts'}
      </button>

      {showTopic && (
        <div className="orig-topic-box">
          <span>iitr-alert-1bf8a83d3bba5ba5</span>
        </div>
      )}
    </div>
  );
}

export const RING_VARIANTS = [
  {
    id: 'split',
    num: 'R1',
    name: 'Split Escalation Ring',
    sub: '01 wrapped into your portfolio ring · Top 2 triggers, Bottom 3 fisheye levels',
    note: 'Active sector swells angularly and pops outward radially with w=22 spring physics. Tap center hub to arm/pause.',
  },
  {
    id: 'continuous',
    num: 'R2',
    name: 'Continuous 360° Ring',
    sub: 'Unbroken 5-slice ring.html geometry · Uniform 3px gaps all around',
    note: 'Purest echo of your portfolio wheel — one continuous closed ring of 5 rounded annular sectors.',
  },
  {
    id: 'quad',
    num: 'R3',
    name: '4-Sector Symmetric Ring',
    sub: '4 large equal annular petals · Walk-ins, Shortlists, Break DND, 100% Vol',
    note: 'Independent binary petals with huge thumb targets; zero sub-modes, pure ink-invert on pop-out.',
  },
];

export default function RingShowcase({ selectedRing, onSelectRing, onOpenAlarm }) {
  const [cfgs, setCfgs] = useState({
    split: { armed: true, walkin: true, shortlist: true, bypassDnd: false, maxVol: false },
    continuous: { armed: true, walkin: true, shortlist: true, bypassDnd: true, maxVol: false },
    quad: { armed: true, walkin: true, shortlist: true, bypassDnd: false, maxVol: false },
  });

  const patch = (id, p) =>
    setCfgs((prev) => ({ ...prev, [id]: { ...prev[id], ...p } }));

  return (
    <div className="dirs-page">
      <div className="dirs-intro">
        <div>
          <h1>Alerts Ring · Portfolio Annular Sector Geometry</h1>
          <p>
            Exact true-fillet rounded annular sectors &amp; critically damped spring swell (w = 22) from your portfolio
            <code className="inline-code">ring.html</code>, adapted to Scribe’s matte dark Alerts sheet. Tap any slice or the center nib hub.
          </p>
        </div>
      </div>

      <div className="dirs-grid">
        {RING_VARIANTS.map((v) => {
          const isPicked = selectedRing === v.id;
          return (
            <div key={v.id} className={`dir-card ${isPicked ? 'picked' : ''}`}>
              <div className="dir-meta">
                <div className="dir-meta-top">
                  <span className="dir-num">{v.num}</span>
                  <span className="dir-name">{v.name}</span>
                  <button
                    type="button"
                    className={`dir-pick-btn ${isPicked ? 'picked' : ''}`}
                    onClick={() => onSelectRing(v.id)}
                  >
                    {isPicked ? 'In Studio' : 'Use in Studio'}
                  </button>
                </div>
                <div className="dir-el">{v.sub}</div>
              </div>

              <div className="dir-sheet-frame">
                <div className="dir-sheet-shell">
                  <AlertsRingSheet
                    variant={v.id}
                    uid={`ring-${v.id}`}
                    config={cfgs[v.id]}
                    onChange={(p) => patch(v.id, p)}
                    onTest={(k) => onOpenAlarm(v.id, k)}
                  />
                </div>
              </div>

              <div className="dir-note">{v.note}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
