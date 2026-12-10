// The Amphion kit: the pieces generated apps are built from. Spec: docs/research/kit-patterns.md
// Every data piece has the same anatomy (header, body, status sentence) and the same four states.

import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ResponsiveContainer, ComposedChart, Area, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceDot } from 'recharts';
import { icons } from './icons.js';

import * as RechartsAll from 'recharts';

// Custom pieces get every Recharts component as K.Charts. A ResponsiveContainer sized as a percentage of its box
// grows forever inside Amphion's pieces (the box grows to fit its content, the chart grows with the box: a pie went
// 15,500 px tall, 10 Dec). Percentage or missing heights get a fixed chart height instead; pixel heights are kept.
function PieceResponsiveContainer(props: React.ComponentProps<typeof ResponsiveContainer>) {
  const h = props.height;
  const fixed = typeof h === 'number' ? h : Math.max(220, typeof props.minHeight === 'number' ? props.minHeight : 0, 260);
  return <ResponsiveContainer {...props} height={fixed} />;
}
export const Charts = { ...RechartsAll, ResponsiveContainer: PieceResponsiveContainer };

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
const fmt = (n: unknown, digits?: number) =>
  typeof n === 'number' && Number.isFinite(n)
    ? (Math.abs(n) >= 1e15 ? n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 })
      : n.toLocaleString('en-US', digits === undefined ? undefined : { minimumFractionDigits: digits, maximumFractionDigits: digits }))
    : typeof n === 'number' ? '—' : String(n ?? '');

export type Tone = 'done' | 'waiting' | 'blocked' | 'info' | 'neutral' | 'accent';

/** Hides visible scrollbars (via .k-scroll) and toggles edge-fade masks only while more content can scroll in that direction. */
function bindScrollFade(el: HTMLElement): () => void {
  let raf = 0;
  const setFlag = (name: string, on: boolean) => {
    if (on) { if (el.getAttribute(name) !== 'true') el.setAttribute(name, 'true'); }
    else if (el.hasAttribute(name)) el.removeAttribute(name);
  };
  const sync = () => {
    raf = 0;
    setFlag('data-scroll-top', el.scrollTop > 1);
    setFlag('data-scroll-bottom', el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    setFlag('data-scroll-left', el.scrollLeft > 1);
    setFlag('data-scroll-right', el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(sync); };
  sync();
  el.addEventListener('scroll', schedule, { passive: true });
  const ro = new ResizeObserver(schedule);
  ro.observe(el);
  const mo = new MutationObserver(schedule);
  mo.observe(el, { childList: true, subtree: true, characterData: true });
  return () => {
    if (raf) cancelAnimationFrame(raf);
    el.removeEventListener('scroll', schedule);
    ro.disconnect();
    mo.disconnect();
  };
}

function useScrollFade<T extends HTMLElement>() {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback((el: T | null) => {
    cleanup.current?.();
    cleanup.current = el ? bindScrollFade(el) : null;
  }, []);
}

/* ------------------------------------------------------------------ small parts */
export function Icon({ name, size = 16 }: { name: keyof typeof icons; size?: number }) {
  const C = icons[name];
  return C ? <C size={size} strokeWidth={1.75} aria-hidden /> : null;
}

export function Button({ children, kind = 'secondary', icon, busy, ...rest }: { children?: ReactNode; kind?: 'primary' | 'secondary' | 'quiet'; icon?: keyof typeof icons; busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={cx('k-btn', kind !== 'secondary' && kind)} disabled={busy || rest.disabled} {...rest}>
      {busy ? <Icon name="loader" /> : icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  );
}

export function Pill({ tone = 'neutral', bare, children }: { tone?: Tone; bare?: boolean; children: ReactNode }) {
  // bare: the dot beside plain words (inside titles and sentences); boxed pills are for table/list status cells
  return <span className={cx('k-pill', bare && 'bare')}><i className={cx('k-dot', tone)} aria-hidden />{children}</span>;
}

export const Count = ({ children }: { children: ReactNode }) => <span className="k-count">{children}</span>;
export const SampleTag = () => <span className="k-sample" title="Made-up rows for trying the app">Sample data</span>;

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const scrollRef = useScrollFade<HTMLDivElement>();
  return (
    <div ref={scrollRef} className="k-tabs k-scroll" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button key={t.id} ref={(el) => { refs.current[i] = el; }} role="tab" className="k-tab" aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (!d) return;
            const next = (i + d + tabs.length) % tabs.length;
            onChange(tabs[next].id); refs.current[next]?.focus();
          }}>
          {t.label}{t.count !== undefined && <Count>{t.count}</Count>}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ states */
export interface PieceState {
  loading?: boolean;
  error?: { message: string; retry?: () => void };
  empty?: { title: string; detail?: string; icon?: keyof typeof icons; action?: { label: string; onClick: () => void } };
}

function Skeleton({ shape }: { shape: 'rows' | 'number' | 'chart' | 'text' }) {
  if (shape === 'number') return <div className="k-body" aria-hidden><div className="k-skel" style={{ width: 72, height: 12 }} /><div className="k-skel" style={{ width: 140, height: 40, margin: '12px 0' }} /><div className="k-skel" style={{ width: 180, height: 12 }} /></div>;
  if (shape === 'chart') return <div className="k-body" aria-hidden><div className="k-skel" style={{ height: 200 }} /></div>;
  if (shape === 'text') return <div className="k-body" aria-hidden>{[90, 75, 82].map((w, i) => <div key={i} className="k-skel" style={{ width: `${w}%`, height: 12, margin: '8px 0' }} />)}</div>;
  return <div aria-hidden>{[0, 1, 2, 3, 4].map((i) => <div key={i} className="k-skelrow"><div className="k-skel" style={{ width: 28, height: 28, borderRadius: 8 }} /><div className="k-skel" style={{ flex: 1, height: 12, maxWidth: 260 - i * 18 }} /><div className="k-skel" style={{ width: 64, height: 12, marginLeft: 'auto' }} /></div>)}</div>;
}

function StateBlock({ state }: { state: PieceState }) {
  if (state.error) return (
    <div className="k-state error" role="alert">
      <span className="k-tile"><Icon name="alert" /></span>
      <span className="t">{state.error.message}</span>
      {state.error.retry && <Button icon="rotate" onClick={state.error.retry}>Try again</Button>}
    </div>
  );
  if (state.empty) return (
    <div className="k-state">
      <span className="k-tile"><Icon name={state.empty.icon ?? 'inbox'} /></span>
      <span className="t">{state.empty.title}</span>
      {state.empty.detail && <span className="d">{state.empty.detail}</span>}
      {state.empty.action && <Button onClick={state.empty.action.onClick}>{state.empty.action.label}</Button>}
    </div>
  );
  return null;
}

/* ------------------------------------------------------------------ the piece shell */
export interface PieceProps {
  title?: string;
  icon?: keyof typeof icons;       // small tile before the title; also the status-line glyph
  hero?: boolean;                 // the ONE main piece of an app (soft long shadow)
  scope?: string;                 // "This week", "Today"
  actions?: ReactNode;
  sample?: boolean;               // shows the "Sample data" tag
  status?: ReactNode;             // the one-sentence footer
  updated?: string;               // mono time at the end of the status line
  state?: PieceState;
  skeleton?: 'rows' | 'number' | 'chart' | 'text';
  flush?: boolean;                // body without side padding (tables, lists)
  style?: React.CSSProperties;
  className?: string;
  children?: ReactNode;
}

export function Piece({ title, icon, hero, scope, actions, sample, status, updated, state, skeleton = 'rows', flush, style, className, children }: PieceProps) {
  const busy = !!state?.loading;
  const blocked = busy || !!state?.error || !!state?.empty;
  return (
    <section className={cx('k-piece', hero && 'hero', className)} style={style} aria-busy={busy || undefined} aria-label={title}>
      {(title || actions || sample) && (
        <header className={cx('k-head', icon && 'with-icon')}>
          {icon && <span className="k-tile" aria-hidden><Icon name={icon} /></span>}
          <div className="k-titles">
            {title && <h2 className="k-title">{title}</h2>}
            {scope && <span className="k-scope" title={scope}>{scope}</span>}
            {sample && <SampleTag />}
          </div>
          {actions && <div className="k-actions">{actions}</div>}
        </header>
      )}
      {busy ? <Skeleton shape={skeleton} /> : blocked ? <StateBlock state={state!} /> : <div className={cx('k-body', flush && 'flush')}>{children}</div>}
      {(status || updated) && !blocked && (
        <footer className="k-status" aria-live="polite">
          <span className="k-glyph" aria-hidden><Icon name={icon ?? 'dot'} size={10} /></span>
          <span>{status}</span>
          {updated && <span className="mono">{updated}</span>}
        </footer>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ number */
export function NumberPiece({ label, value, unit, digits, caption, delta, spark, ...piece }: PieceProps & {
  label?: string; value: number | null | undefined; unit?: string; digits?: number; caption?: string;
  delta?: { direction: 'up' | 'down' | 'flat'; text: string }; spark?: number[];
}) {
  const missing = value === null || value === undefined || Number.isNaN(value);
  return (
    <Piece {...piece} skeleton="number" className="k-number">
      {label && <div className="k-label" style={{ color: 'var(--muted)', fontSize: 12, lineHeight: '16px' }}>{label}</div>}
      <div className="k-big">{missing ? <span style={{ fontSize: 20, color: 'var(--muted)' }}>No data yet</span> : <>{fmt(value, digits)}{unit && <span className="unit">{unit}</span>}</>}</div>
      {(delta || caption) && (
        <div className="cap">
          {delta && <span className="k-delta"><Icon name={delta.direction === 'up' ? 'arrowUp' : delta.direction === 'down' ? 'arrowDown' : 'minus'} size={14} />{delta.text}</span>}
          {delta && caption && ' '}{caption}
        </div>
      )}
      {spark && spark.length > 1 && <Sparkline values={spark} />}
    </Piece>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values), max = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${36 - ((v - min) / (max - min || 1)) * 32}`).join(' ');
  return <svg className="k-spark" viewBox="0 0 100 40" preserveAspectRatio="none" width="100%" aria-hidden><polyline points={pts} fill="none" stroke="var(--chart-line)" strokeOpacity=".6" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}

/* ------------------------------------------------------------------ stats strip */
/** Key numbers as one strip (Harmony's own stats block): big regular-weight numbers, caption under, hairlines between. */
export function Stats({ items, sample, state }: {
  items: { label: string; value: number | null | undefined; unit?: string; digits?: number; delta?: { direction: 'up' | 'down' | 'flat'; text: string }; note?: ReactNode }[];
  sample?: boolean; state?: PieceState;
}) {
  if (state?.loading || state?.error) return <Piece state={state} skeleton="number" />;
  return (
    <section className="k-stats" aria-label="Key numbers">
      {items.map((it, i) => {
        const missing = it.value === null || it.value === undefined || Number.isNaN(it.value);
        return (
          <div className="k-stat" key={it.label}>
            <div className="v">{missing ? <span style={{ fontSize: 20, color: 'var(--muted)' }}>No data yet</span> : <>{fmt(it.value, it.digits)}{it.unit && <span className="unit">{it.unit}</span>}</>}</div>
            <div className="l">{it.label}</div>
            {(it.delta || it.note || (sample && i === items.length - 1)) && (
              <div className="d">
                {it.delta && <span className="k-delta"><Icon name={it.delta.direction === 'up' ? 'arrowUp' : it.delta.direction === 'down' ? 'arrowDown' : 'minus'} size={13} />{it.delta.text}</span>}
                {it.note}
                {sample && i === items.length - 1 && <SampleTag />}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** A person as initials + name (owners, assignees). */
export function Person({ name }: { name?: string | null }) {
  if (!name) return <span className="muted">Not assigned</span>;
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return <span className="k-person"><span className="k-avatar" aria-hidden>{initials}</span>{name}</span>;
}

/** A percentage with a small bar, for table columns. */
export function InlineBar({ value, digits = 0 }: { value: number | null; digits?: number }) {
  if (value === null || value === undefined) return <span className="muted">No data</span>;
  return <span className="k-bar"><span className="num">{fmt(value, digits)}%</span><i aria-hidden><b style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></i></span>;
}

/* ------------------------------------------------------------------ table */
export interface Column<R> {
  key: keyof R & string;
  label: string;
  numeric?: boolean;
  nowrap?: boolean;              // compact, content-sized column; defaults to true for numeric columns
  className?: string;
  digits?: number;
  render?: (row: R) => ReactNode;
  sortable?: boolean;
  width?: number | string;
}

export function TablePiece<R extends Record<string, any>>({ columns, rows, onRowClick, rowClass, defaultSort, filters, searchable, pageSize = 50, ...piece }: PieceProps & {
  columns: Column<R>[]; rows: R[]; onRowClick?: (row: R) => void; rowClass?: (row: R) => string | undefined;
  defaultSort?: { key: keyof R & string; dir: 'asc' | 'desc' }; filters?: ReactNode; searchable?: boolean; pageSize?: number;
}) {
  const [sort, setSort] = useState(defaultSort);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const scrollRef = useScrollFade<HTMLDivElement>();
  const shown = useMemo(() => {
    let out = rows;
    if (q.trim()) { const n = q.toLowerCase(); out = out.filter((r) => columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(n))); }
    if (sort) out = [...out].sort((a, b) => { const x = a[sort.key], y = b[sort.key]; const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? '')); return sort.dir === 'asc' ? r : -r; });
    return out;
  }, [rows, q, sort, columns]);
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const slice = shown.slice(page * pageSize, page * pageSize + pageSize);
  const sortLabel = sort ? `${columns.find((c) => c.key === sort.key)?.label.toLowerCase()} ${sort.dir === 'asc' ? 'first to last' : 'last to first'}` : '';
  const noMatch = rows.length > 0 && shown.length === 0;
  return (
    <Piece {...piece} flush status={piece.status ?? (rows.length === 0 ? undefined : <>Showing <b>{fmt(Math.min(shown.length, (page + 1) * pageSize) - page * pageSize)}</b> of <b>{fmt(shown.length)}</b>{sortLabel && `, sorted by ${sortLabel}`}.</>)}>
      {(filters || searchable) && (
        <div className="k-filters">
          {searchable && <label className="k-search"><Icon name="search" /><span className="vh">Search</span><input className="k-input" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search" /></label>}
          {filters}
        </div>
      )}
      {noMatch ? (
        <StateBlock state={{ empty: { title: 'Nothing matches this search.', icon: 'search', action: { label: 'Clear search', onClick: () => setQ('') } } }} />
      ) : (
        <div ref={scrollRef} className="k-tablewrap k-scroll">
          <table className="k-table">
            <thead><tr>{columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <th key={c.key} className={cx(c.numeric && 'n', (c.nowrap ?? c.numeric) && 'k-nowrap', c.className)} style={{ width: c.width }} aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined} scope="col">
                  {c.sortable === false ? c.label : (
                    <button onClick={() => setSort({ key: c.key, dir: active && sort!.dir === 'asc' ? 'desc' : 'asc' })}>
                      {c.label}{active && <Icon name={sort!.dir === 'asc' ? 'arrowUp' : 'arrowDown'} size={12} />}
                    </button>
                  )}
                </th>
              );
            })}</tr></thead>
            <tbody>
              {slice.map((r, i) => (
                <tr key={(r.id as string) ?? i} className={rowClass?.(r)} onClick={() => onRowClick?.(r)} tabIndex={onRowClick ? 0 : undefined} onKeyDown={(e) => { if (e.key === 'Enter') onRowClick?.(r); }}>
                  {columns.map((c) => <td key={c.key} data-label={c.label} className={cx(c.numeric && 'n', (c.nowrap ?? c.numeric) && 'k-nowrap', c.className)}>{c.render ? c.render(r) : c.numeric ? fmt(r[c.key], c.digits) : String(r[c.key] ?? '')}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="k-filters" style={{ paddingTop: 12, justifyContent: 'flex-end' }}>
          <Button kind="quiet" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="muted">Page {page + 1} of {pages}</span>
          <Button kind="quiet" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </Piece>
  );
}

/* ------------------------------------------------------------------ list (Harmony inbox rows) */
export function ListPiece<I extends { id: string }>({ items, rowIcon, rowTitle, sub, pill, when, onPick, selected, ...piece }: PieceProps & {
  items: I[]; rowIcon?: (i: I) => keyof typeof icons; rowTitle: (i: I) => ReactNode; sub?: (i: I) => ReactNode;
  pill?: (i: I) => { tone: Tone; label: string } | undefined; when?: (i: I) => ReactNode; onPick?: (i: I) => void; selected?: string;
}) {
  const scrollRef = useScrollFade<HTMLUListElement>();
  return (
    <Piece {...piece} flush>
      <ul ref={scrollRef} className="k-list k-scroll" role="listbox" aria-label={piece.title}>
        {items.map((it) => {
          const p = pill?.(it);
          return (
            <li key={it.id} className="k-li" role="option" aria-selected={selected === it.id} tabIndex={0} onClick={() => onPick?.(it)} onKeyDown={(e) => { if (e.key === 'Enter') onPick?.(it); }}>
              {rowIcon && <span className="k-tile"><Icon name={rowIcon(it)} /></span>}
              <span className="what">{rowTitle(it)}{sub && <span className="sub">{sub(it)}</span>}</span>
              {p && <Pill tone={p.tone}>{p.label}</Pill>}
              {when && <span className="when">{when(it)}</span>}
            </li>
          );
        })}
      </ul>
    </Piece>
  );
}

/* ------------------------------------------------------------------ detail */
export function Fields({ groups }: { groups: { title?: string; fields: { label: string; value: ReactNode; mono?: boolean }[] }[] }) {
  return (
    <>
      {groups.map((g, gi) => (
        <div key={gi}>
          {g.title && <div className="k-section" style={gi === 0 ? { borderTop: 0, paddingTop: 0, marginTop: 4 } : undefined}>{g.title}</div>}
          <dl className="k-dl">{g.fields.map((f) => <div key={f.label}><dt>{f.label}</dt><dd className={f.mono ? 'mono' : undefined}>{f.value ?? '—'}</dd></div>)}</dl>
        </div>
      ))}
    </>
  );
}
export const DetailPiece = ({ groups, ...piece }: PieceProps & { groups: Parameters<typeof Fields>[0]['groups'] }) => <Piece {...piece} skeleton="text"><Fields groups={groups} /></Piece>;

/* ------------------------------------------------------------------ work queue (list + detail) */
export interface QueueRow { id: string; title: ReactNode; meta?: ReactNode; due?: { text: ReactNode; late?: boolean }; overdue?: boolean }

export function QueuePiece<R extends QueueRow>({ tabs, tab, onTab, rows, renderDetail, actions, keys, toolbar, ...piece }: PieceProps & {
  tabs?: { id: string; label: string; count?: number }[]; tab?: string; onTab?: (id: string) => void;
  rows: R[]; renderDetail: (row: R) => ReactNode; actions?: (row: R) => ReactNode;
  keys?: { key: string; label: string; run?: (row: R) => void }[]; toolbar?: ReactNode;
}) {
  const [sel, setSel] = useState<string | undefined>(rows[0]?.id);
  useEffect(() => { if (!rows.some((r) => r.id === sel)) setSel(rows[0]?.id); }, [rows, sel]);
  const current = rows.find((r) => r.id === sel);
  const listRef = useRef<HTMLDivElement>(null);
  const paneScrollRef = useScrollFade<HTMLDivElement>();
  const detailScrollRef = useScrollFade<HTMLDivElement>();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      const i = rows.findIndex((r) => r.id === sel);
      if (e.key === 'j' || e.key === 'ArrowDown') { const n = rows[Math.min(rows.length - 1, i + 1)]; if (n) { setSel(n.id); e.preventDefault(); } }
      else if (e.key === 'k' || e.key === 'ArrowUp') { const n = rows[Math.max(0, i - 1)]; if (n) { setSel(n.id); e.preventDefault(); } }
      else { const k = keys?.find((x) => x.key === e.key.toLowerCase()); if (k && current) { k.run?.(current); e.preventDefault(); } }
    };
    const el = listRef.current;
    el?.addEventListener('keydown', onKey);
    return () => el?.removeEventListener('keydown', onKey);
  }, [rows, sel, keys, current]);
  return (
    <Piece {...piece} flush>
      {tabs && tab && onTab && <Tabs tabs={tabs} value={tab} onChange={onTab} label={piece.title ?? 'Queue views'} />}
      <div className={cx('k-queue', rows.length === 0 && !toolbar && 'empty')} ref={listRef}>
        <div ref={paneScrollRef} className="pane k-scroll" role="listbox" aria-label="Items" tabIndex={0}>
          {toolbar && <div className="k-filters" style={{ paddingTop: 12 }}>{toolbar}</div>}
          {rows.length === 0 ? (
            <StateBlock state={{ empty: { title: 'All caught up.', detail: 'Nothing is waiting here right now.', icon: 'done' } }} />
          ) : rows.map((r) => (
            <div key={r.id} role="option" aria-selected={r.id === sel} className={cx('k-qrow', r.overdue && 'overdue')} onClick={() => setSel(r.id)}>
              <span className="t">{r.title}</span>
              {r.due && <span className={cx('due', r.due.late && 'late')}>{r.due.text}</span>}
              {r.meta && <span className="meta">{r.meta}</span>}
            </div>
          ))}
        </div>
        {(rows.length > 0 || toolbar) && <div className="pane">
          {current ? <div ref={detailScrollRef} className="k-detail k-scroll">{renderDetail(current)}</div> : <StateBlock state={{ empty: { title: 'Pick an item to see it here.' } }} />}
          {current && actions && <div className="k-actionbar">{actions(current)}</div>}
          {keys && keys.length > 0 && (
            <div className="k-status"><span className="k-keys">
              <span><span className="k-key">J</span><span className="k-key">K</span>move</span>
              {keys.map((k) => <span key={k.key}><span className="k-key">{k.key.toUpperCase()}</span>{k.label}</span>)}
            </span></div>
          )}
        </div>}
      </div>
    </Piece>
  );
}

/* ------------------------------------------------------------------ chart */
export function ChartPiece<R extends Record<string, any>>({ data, x, y, compare, target, kind = 'line', unit = '', legend, ...piece }: PieceProps & {
  data: R[]; x: keyof R & string; y: keyof R & string; compare?: keyof R & string; target?: { value: number; label: string };
  kind?: 'line' | 'bar'; unit?: string; legend?: [string, string?];
}) {
  const comparisonLabel = legend?.[1] ?? 'Comparison';
  const tip = ({ active, payload, label }: any) => active && payload?.length ? (
    <div className="k-tooltip"><div className="muted">{label}</div>{payload.map((p: any) => <div key={p.dataKey}><b>{fmt(p.value)}{unit}</b> {p.dataKey === compare ? comparisonLabel : legend?.[0] ?? ''}</div>)}</div>
  ) : null;
  const axis = { tickLine: false, axisLine: false, tick: { fontSize: 12 } } as const;
  return (
    <Piece {...piece} skeleton="chart">
      {legend && <div className={cx('k-legend', kind === 'bar' && 'bars')}><span><i />{legend[0]}</span>{compare && legend[1] && <span><i className="compare" />{legend[1]}</span>}</div>}
      <div className="k-chart">
        <ResponsiveContainer width="100%" height="100%">
          {kind === 'bar' ? (
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey={x} {...axis} /><YAxis {...axis} width={44} />
              <Tooltip content={tip} cursor={{ fill: 'var(--hover)' }} />
              <Bar dataKey={y} fill="var(--chart-bar)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
              {compare && <Bar dataKey={compare} fill="var(--chart-compare)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />}
              {target && <ReferenceLine y={target.value} stroke="var(--chart-compare)" strokeDasharray="4 4" label={{ value: target.label, position: 'insideTopLeft', fill: 'var(--muted)', fontSize: 12, dy: -14 }} />}
            </BarChart>
          ) : (
            <ComposedChart data={data} margin={{ top: 16, right: 60, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey={x} {...axis} minTickGap={28} /><YAxis {...axis} width={44} tickCount={4} />
              <Tooltip content={tip} cursor={{ stroke: 'var(--chart-grid)' }} />
              {compare && <Line dataKey={compare} stroke="var(--chart-compare)" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
              <Area dataKey={y} stroke="var(--chart-line)" strokeWidth={2} fill="var(--chart-area)" fillOpacity={1} dot={false} activeDot={{ r: 4, fill: 'var(--chart-line)', stroke: 'var(--piece)', strokeWidth: 2 }} isAnimationActive={false} />
              {target && <ReferenceLine y={target.value} stroke="var(--chart-compare)" strokeDasharray="4 4" label={{ value: target.label, position: 'insideTopLeft', fill: 'var(--muted)', fontSize: 12, dy: -14 }} />}
              {data.length > 0 && (
                <ReferenceDot x={data[data.length - 1][x]} y={data[data.length - 1][y]} r={4} fill="var(--chart-line)" stroke="var(--piece)" strokeWidth={2}
                  label={{ value: `${fmt(data[data.length - 1][y])}${unit}`, position: 'right', fill: 'var(--ink)', fontSize: 12.5, fontWeight: 510 }} />
              )}
            </ComposedChart>
          )}
        </ResponsiveContainer>
      </div>
      <div className="vh">
        <table>
          <caption>{piece.title}</caption>
          {(legend || compare) && <thead><tr><td /><th scope="col">{legend?.[0] ?? 'Value'}</th>{compare && <th scope="col">{comparisonLabel}</th>}</tr></thead>}
          <tbody>{data.map((d, i) => (
            <tr key={i}>
              <th scope="row">{String(d[x])}</th><td>{fmt(d[y])}{unit}</td>
              {compare && <td>{d[compare] == null ? '—' : `${fmt(d[compare])}${unit}`}</td>}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Piece>
  );
}

/* ------------------------------------------------------------------ checklist, timeline, progress */
export function ChecklistPiece({ items, onToggle, ...piece }: PieceProps & { items: { id: string; label: ReactNode; sub?: ReactNode; done: boolean }[]; onToggle: (id: string) => void }) {
  const done = items.filter((i) => i.done).length;
  return (
    <Piece {...piece} actions={piece.actions ?? <span className="muted num">{done} of {items.length} done</span>}>
      <div className="k-progress" style={{ marginBottom: 8 }} role="progressbar" aria-valuenow={done} aria-valuemax={items.length}><i style={{ width: `${(done / Math.max(1, items.length)) * 100}%` }} /></div>
      {items.map((i) => (
        <div key={i.id} className={cx('k-check', i.done && 'done')} role="checkbox" aria-checked={i.done} tabIndex={0} onClick={() => onToggle(i.id)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onToggle(i.id); } }}>
          <span className="k-box">{i.done && <Icon name="check" size={13} />}</span>
          <span><span className="lbl">{i.label}</span>{i.sub && <span className="sub">{i.sub}</span>}</span>
        </div>
      ))}
    </Piece>
  );
}

export function TimelinePiece({ events, ...piece }: PieceProps & { events: { id: string; when: ReactNode; what: ReactNode; pill?: { tone: Tone; label: string } }[] }) {
  return (
    <Piece {...piece} skeleton="text">
      <ol className="k-timeline">
        {events.map((e, i) => (
          <li key={e.id} className="k-event">
            <span className={cx('pin', i === 0 && 'on')} aria-hidden />
            <span><span className="when mono muted">{e.when}</span><span className="what">{e.what}</span>{e.pill && <> <Pill tone={e.pill.tone}>{e.pill.label}</Pill></>}</span>
          </li>
        ))}
      </ol>
    </Piece>
  );
}

export const Progress = ({ value, max, label }: { value: number; max: number; label: string }) => (
  <div>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span className="k-label">{label}</span><span className="muted num">{value} of {max}</span></div>
    <div className="k-progress" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemax={max}><i style={{ width: `${(value / Math.max(1, max)) * 100}%` }} /></div>
  </div>
);

/* ------------------------------------------------------------------ fields and forms */
export function Field({ label, hint, error, children, id }: { label: string; hint?: string; error?: string; children: React.ReactElement<any>; id: string }) {
  return (
    <div className="k-field">
      <label className="k-label" htmlFor={id}>{label}</label>
      {hint && <span className="k-hint" id={`${id}-hint`}>{hint}</span>}
      {error && <span className="k-error" id={`${id}-err`}><Icon name="alert" size={14} />{error}</span>}
      {React.cloneElement(children, { id, 'aria-invalid': !!error || undefined, 'aria-describedby': [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(' ') || undefined })}
    </div>
  );
}
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input className="k-input" {...p} />;
export const Select = ({ options, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: string[] }) => <select className="k-input" {...p}>{options.map((o) => <option key={o}>{o}</option>)}</select>;
export const TextArea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className="k-input" {...p} />;

export function Steps({ step, total, name }: { step: number; total: number; name: string }) {
  return (
    <div className="k-steps" aria-live="polite">
      <div><div className="of">Step {step} of {total}</div><div className="name">{name}</div></div>
      <div className="k-progress" aria-hidden><i style={{ width: `${(step / total) * 100}%` }} /></div>
    </div>
  );
}

export function ErrorSummary({ errors }: { errors: { id: string; message: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (errors.length) ref.current?.focus(); }, [errors.length]);
  if (!errors.length) return null;
  return (
    <div className="k-errorsummary" ref={ref} tabIndex={-1} role="alert">
      <h4>Check {errors.length === 1 ? 'this answer' : `these ${errors.length} answers`}</h4>
      {errors.map((e) => <div key={e.id}><a href={`#${e.id}`} onClick={(ev) => { ev.preventDefault(); document.getElementById(e.id)?.focus(); }}>{e.message}</a></div>)}
    </div>
  );
}

/* ------------------------------------------------------------------ result (calculators) */
/** The answer of a calculator: a big number, one plain sentence, the assumptions. Use inside a piece, or as ResultPiece. */
export function Result({ value, unit, digits, sentence, assumptions }: { value: number | null; unit?: string; digits?: number; sentence?: ReactNode; assumptions?: ReactNode[] }) {
  if (value === null) return <div className="k-state" style={{ padding: '8px 0 4px' }}><span className="t">Enter numbers to see the result.</span></div>;
  return (
    <div className="k-result" aria-live="polite">
      <div className="k-big num">{fmt(value, digits)}{unit && <span style={{ fontSize: '0.4em', color: 'var(--muted)', marginLeft: 6 }}>{unit}</span>}</div>
      {sentence && <p className="say">{sentence}</p>}
      {assumptions && <div className="k-assume">{assumptions.map((a, i) => <span key={i}>{a}</span>)}</div>}
    </div>
  );
}

export function ResultPiece({ value, unit, digits, sentence, assumptions, ...piece }: PieceProps & { value: number | null; unit?: string; digits?: number; sentence?: ReactNode; assumptions?: string[] }) {
  return <Piece {...piece} skeleton="number"><Result value={value} unit={unit} digits={digits} sentence={sentence} assumptions={assumptions} /></Piece>;
}

/* ------------------------------------------------------------------ layout */
export function App({ title, subtitle, actions, children }: { title: string; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const ro = new ResizeObserver(() => (window as any).app?.reportHeight?.(document.documentElement.scrollHeight));
    ro.observe(document.body);
    return () => ro.disconnect();
  }, []);
  return (
    <main className="k-app">
      <div className="k-apphead">
        <div><h1 className="k-apptitle">{title}</h1>{subtitle && <p className="k-appsub">{subtitle}</p>}</div>
        {actions && <div className="k-actions">{actions}</div>}
      </div>
      {children}
    </main>
  );
}

/** A piece's place on the 12-column grid (the layout engine computes these). */
export const Cell = ({ col, span, row, rows, children }: { col?: number; span: number; row?: number; rows?: number; children: ReactNode }) => (
  <div style={{ gridColumn: col ? `${col} / span ${span}` : `span ${span}`, gridRow: row ? `${row} / span ${rows ?? 1}` : rows ? `span ${rows}` : undefined, minWidth: 0, display: 'grid' }}>{children}</div>
);
export const Grid = ({ children }: { children: ReactNode }) => <div className="k-grid">{children}</div>;

export { SpecApp, useCollection, useQuery, DATA_TODAY } from './spec-app.js';
