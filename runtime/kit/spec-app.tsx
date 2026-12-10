import { checkLogicExamples, fixedExampleProblem } from '../logic-checks.js';
import { days, withCalendarDays } from '../calendar-days.js';
// SpecApp: renders an app from its app format (shared/app-spec.ts). The generated file passes the spec,
// the logic functions (as real code) and custom pieces; this component loads data through the bridge,
// keeps calculator inputs, runs logic safely and draws every piece with the kit.

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { applyContentHeights } from '../../shared/layout/content.js';
import { CELL } from '../../shared/layout/defaults.js';
import { engineKind } from '../../shared/layout/for-spec.js';
import { MAX_12_COL_WIDTH, columnsForWidth, reflow, type ColumnCount, type ReflowPiece } from '../../shared/layout/reflow.js';
import { SPACING_GAPS } from '../../shared/layout/arrange.js';
import type { Layout, Section } from '../../shared/layout/types.js';
import type { QueryColumn } from '../../shared/query.js';
import {
  App, Grid, Cell, Piece, Stats, NumberPiece, TablePiece, QueuePiece, ListPiece, ChartPiece, ChecklistPiece, TimelinePiece,
  Result, Fields, Field, Input, Select, TextArea, Steps, Tabs, ErrorSummary, Progress, Pill, Person, InlineBar, Button, type Tone, type PieceState,
} from './index.js';

declare const app: any;
type Row = Record<string, any> & { id: string; _rev?: number };
type Spec = any; // validated on the server (AppSpecSchema); kept loose here to stay small in the frame
type LogicFn = (ctx: any) => any;

export const DATA_TODAY = '2026-12-04T17:00:00Z'; // the sample data's clock ("today" in apps)

/* ------------------------------------------------------------------ data hooks */
export function useCollection(id: string | undefined) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { if (!id) return; setError(null); app.list(id).then(setRows, (e: Error) => setError(e.message)); }, [id]);
  useEffect(load, [load]);
  useEffect(() => {
    const onReload = () => load();
    window.addEventListener('amphion:data-changed', onReload);
    return () => window.removeEventListener('amphion:data-changed', onReload);
  }, [load]);
  const save = async (row: Record<string, any>, existing?: Row) => {
    const { id: rid, _rev, _updatedAt, ...clean } = { ...(existing ?? {}), ...row } as any;
    const saved = await app.save(id, clean, existing ? { id: existing.id, rev: existing._rev } : {});
    setRows((rs) => existing ? (rs ?? []).map((r) => r.id === saved.id ? saved : r) : [...(rs ?? []), saved]);
    return saved;
  };
  const remove = async (r: Row) => { await app.remove(id, r.id, r._rev); setRows((rs) => (rs ?? []).filter((x) => x.id !== r.id)); };
  return { rows, error, reload: load, save, remove };
}

export function useQuery(name: string | undefined, params?: Record<string, any>) {
  const [result, setResult] = useState<{ rows: Row[] | null; columns: QueryColumn[] }>({ rows: null, columns: [] });
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(params ?? {});
  const load = useCallback(() => {
    if (!name) return; setError(null);
    app.query(name, params).then((r: any) => setResult({
      rows: r.rows.map((x: any, i: number) => ({ id: String(x.id ?? x[Object.keys(x)[0]] ?? i), ...x })),
      columns: r.columns ?? [],
    }), (e: Error) => setError(e.message));
  }, [name, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  return { ...result, error, reload: load };
}

/** An approved outside site as rows (connections): fetched once per source through the builder's proxy, stale results
 *  ignored, a plain message on failure, and rows only when the site really returns a list of records. */
export function useSite(src: { site: string; path: string; params?: Record<string, string | number> } | undefined) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = src ? JSON.stringify(src) : '';
  const load = useCallback(() => {
    if (!src) return () => {};
    let live = true; setError(null);
    const query = src.params ? Object.fromEntries(Object.entries(src.params).map(([k, v]) => [k, String(v)])) : undefined;
    app.fetch(src.site, src.path, query ? { query } : undefined).then((r: any) => {
      if (!live) return;
      if (!r || r.status >= 400) { setError('This site is unavailable right now.'); return; }
      const d = r.data, list = Array.isArray(d) ? d : d && typeof d === 'object' ? (Object.values(d).find(Array.isArray) as unknown[] | undefined) : undefined;
      if (!list || !list.every((x) => x && typeof x === 'object' && !Array.isArray(x))) { setError('This site sent data this app can’t read.'); return; }
      setRows((list as Row[]).slice(0, 2000).map((x, i) => ({ id: String((x as any).id ?? i), ...x })));
    }, () => { if (live) setError('This site is unavailable right now.'); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  return { rows, error, columns: [] as QueryColumn[], reload: () => { load(); } };
}

/** A send, only ever from a click: copies only the named fields (or the message), returns a plain result line. */
async function sendOnClick(send: { connection: string; fields?: string[]; message?: string }, row: Row | undefined, fill: (t?: string) => string | undefined): Promise<string> {
  const payload: Record<string, unknown> = {};
  for (const f of send.fields ?? []) if (row && f in row) payload[f] = row[f];
  if (send.message) payload.text = fill(send.message);
  try {
    const r: any = await app.send(send.connection, payload);
    return r?.status === 'cancelled' ? 'Not sent.' : 'Sent.';
  } catch (e) { return (e as Error).message || 'Couldn’t send.'; }
}

/** Runs a logic function safely: a throw becomes a visible error (and a crash-check report), never a blank app. */
function runLogic(fns: Record<string, LogicFn>, name: string, ctx: any): { value: any; error?: string } {
  try {
    const v = fns[name]?.(ctx);
    if (typeof v === 'number' && !Number.isFinite(v)) return { value: null, error: `"${name}" gave a value that isn't a number` };
    return { value: v };
  } catch (e: any) {
    app?.reportError?.(`logic ${name}: ${e?.message ?? e}`);
    return { value: null, error: `"${name}" couldn’t be worked out` };
  }
}

/* ------------------------------------------------------------------ formatting */
export const humanize = (id: string) => id.replace(/_/g, ' ').replace(/\b(7d|id|npi)\b/gi, (m) => m.toUpperCase()).replace(/^./, (c) => c.toUpperCase());
/** "5d", "3h", "12m": how long ago, against the data clock. */
export const age = (iso: any) => {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return '';
  const m = Math.max(0, Math.round((Date.parse(DATA_TODAY) - t) / 60000));
  return m < 60 ? `${m}m` : m < 72 * 60 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; // hours up to 3 days, so near-limit waits don't round to the same "2d"
};
// Numbers that aren't numbers show "—" (never NaN); very large ones are shortened ("1.2 quadrillion") so a cell
// can't overflow; impossible dates ("2026-02-30") show "—" instead of rolling over to a real-looking day (edge tests, 10 Dec).
const EMPTY = <span className="muted">—</span>;
const num = (v: any, opts: Intl.NumberFormatOptions = {}): string | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/,/g, '')) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.abs(n) >= 1e15 ? n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }) : n.toLocaleString('en-US', opts);
};
const validDate = (v: any): Date | null => {
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) return null;
  const m = typeof v === 'string' ? v.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  // a calendar date that doesn't exist rolls over in JavaScript; catch it by reading the parts back
  if (m && (date.getUTCFullYear() !== +m[1] || date.getUTCMonth() + 1 !== +m[2] || date.getUTCDate() !== +m[3])) return null;
  return date;
};
const fmtValue = (v: any, type?: string): ReactNode => {
  if (v === null || v === undefined || v === '') return EMPTY;
  if (type === 'boolean') return v ? 'Yes' : 'No';
  if (type === 'money') { const t = num(v, { maximumFractionDigits: 2 }); return t === null ? EMPTY : <span className="num">${t}</span>; }
  if (type === 'percent') { const t = num(v, { maximumFractionDigits: 1 }); return t === null ? EMPTY : <span className="num">{t}%</span>; }
  if (type === 'number') { const t = num(v); return t === null ? EMPTY : <span className="num">{t}</span>; }
  if (type === 'date' || type === 'datetime') {
    const date = validDate(v);
    if (!date) return EMPTY;
    const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short',
      year: date.getFullYear() === new Date(DATA_TODAY).getFullYear() ? undefined : 'numeric' };
    return type === 'date' ? date.toLocaleDateString('en-US', options)
      : date.toLocaleString('en-US', { ...options, hour: 'numeric', minute: '2-digit' });
  }
  if (type === 'person') return <Person name={String(v)} />;
  return String(v);
};
/** Both collection fields and query columns use the same formatting, including status tones. */
const fmtField = (v: any, field?: { type?: string; tones?: Record<string, string> }, format = field?.type, bare = false): ReactNode => {
  if (v === null || v === undefined || v === '') return fmtValue(v);
  if (format === 'status' || field?.tones) return <Pill bare={bare} tone={(field?.tones?.[v] ?? 'neutral') as Tone}>{String(v)}</Pill>;
  if (format === 'bar') return <InlineBar value={v} />;
  if (format === 'mono') return <span className="mono">{String(v)}</span>;
  return fmtValue(v, format);
};
const template = (s: string | undefined, fill: (key: string) => any): ReactNode => {
  if (!s) return undefined;
  return s.split(/(\{[a-z_.:0-9]+\})/gi).map((part, i) => {
    const m = part.match(/^\{([a-z_.:0-9]+)\}$/i);
    if (!m) return part;
    const v = fill(m[1]);
    const shown = v === null || v === undefined ? '–' : typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 1 }) : String(v);
    return <b key={i}>{shown}</b>; // the filled-in values are what people read out
  });
};
const matches = (r: Row, c: any) => {
  if (!c) return true;
  const v = r[c.field];
  switch (c.op) {
    case 'eq': return v === c.value; case 'neq': return v !== c.value;
    case 'empty': return v === null || v === undefined || v === ''; case 'notEmpty': return !(v === null || v === undefined || v === '');
    case 'before_today': return !!v && Date.parse(v) < Date.parse(DATA_TODAY); case 'after_today': return !!v && Date.parse(v) > Date.parse(DATA_TODAY);
    case 'lt': return Number(v) < Number(c.value); case 'gt': return Number(v) > Number(c.value);
    case 'older_than_days': {
      const count = days(v, DATA_TODAY);
      return count !== null && count > Number(c.value);
    }
  } return true;
};

/* ------------------------------------------------------------------ default spans (until the layout engine places pieces) */
const SPAN: Record<string, Record<string, number>> = {
  number: { small: 3, medium: 4, large: 6, full: 12 }, stats: { small: 6, medium: 12, large: 12, full: 12 }, chart: { small: 4, medium: 6, large: 8, full: 12 },
  queue: { small: 8, medium: 12, large: 12, full: 12 }, table: { small: 4, medium: 6, large: 8, full: 12 },
};
const spanOf = (p: any) => (SPAN[p.kind] ?? { small: 4, medium: 6, large: 8, full: 12 })[p.size] ?? 6;

/** A failed piece keeps its grid footprint and identifies itself to the pending-revision checker. */
class PieceBoundary extends React.Component<{ id: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { app.reportError(`piece "${this.props.id}": ${error.message}`); }
  render() { return this.state.failed ? <div role="alert">This piece couldn't open.</div> : this.props.children; }
}
function PieceRender({ render }: { render: () => ReactNode }) { return <>{render()}</>; }

/* ------------------------------------------------------------------ the app */
export function SpecApp({ spec, logic, custom = {} }: { spec: Spec; logic: Record<string, LogicFn>; custom?: Record<string, React.ComponentType<any>> }) {
  // inputs of calculator pieces live at app level, so results anywhere can use them
  const initialInputs = useMemo(() => Object.fromEntries(spec.pieces.filter((p: any) => p.kind === 'inputs').flatMap((p: any) => p.fields.map((f: any) => [f.id, f.initial]))), [spec]);
  const [inputs, setInputs] = useState<Record<string, any>>(initialInputs);

  const collections = Object.fromEntries(spec.collections.map((c: any) => [c.id, c]));
  const colIds: string[] = spec.collections.map((c: any) => c.id);
  const queryIds: string[] = spec.capabilities.queries ?? [];
  // one hook per collection / query, in a fixed order (hook rules)
  const colData = colIds.map((c) => useCollection(c)); // eslint-disable-line react-hooks/rules-of-hooks
  const qData = queryIds.map((q) => useQuery(q, spec.pieces.find((p: any) => p.source?.query === q)?.source?.params)); // eslint-disable-line react-hooks/rules-of-hooks
  const data: Record<string, ReturnType<typeof useCollection> | ReturnType<typeof useQuery>> = {};
  colIds.forEach((c, i) => { data[c] = colData[i]; });
  queryIds.forEach((q, i) => { data[q] = qData[i]; });
  // approved outside sites, named so formulas read ctx.rows.<name> (one hook per site source, fixed order)
  const siteSrcs: any[] = [...new Map(spec.pieces.filter((p: any) => p.source?.site).map((p: any) => [p.source.name, p.source])).values()];
  const sData = siteSrcs.map((src) => useSite(src)); // eslint-disable-line react-hooks/rules-of-hooks
  siteSrcs.forEach((src, i) => { (data as any)[src.name] = sData[i]; });

  const logicData = { inputs, rows: Object.fromEntries(Object.entries(data).map(([k, d]) => [k, d.rows ?? []])), today: DATA_TODAY };
  const ctx = withCalendarDays(logicData);
  // The generic mount's early ready signal must not precede data/example validation.
  useLayoutEffect(() => { document.getElementById('root')!.dataset.specManaged = 'true'; }, []);
  const checked = useRef(false);
  const settled = Object.values(data).every(d => d.rows !== null || d.error);
  useEffect(() => {
    if (!settled || checked.current) return;
    checked.current = true;
    const pending = document.documentElement.dataset.pendingPreview === 'true';
    const problems = [
      ...Object.entries(data).filter(([, d]) => d.error).map(([id, d]) => `data "${id}": ${d.error}`),
      ...checkLogicExamples(spec.logic ?? [], logic, logicData, pending),
    ];
    if (pending && problems.length && problems.every(fixedExampleProblem)) {
      // Send complete diagnostics within the bridge's 2,000-character limit.
      app.reportError(problems.slice(0, 5).join('\n'));
    } else if (problems.length) problems.forEach(p => app.reportError(p));
    else requestAnimationFrame(() => requestAnimationFrame(() => app.ready()));
  }, [settled]);
  const L = (name: string) => runLogic(logic, name, ctx);
  const fill = (k: string) => k.startsWith('logic:') ? L(k.slice(6)).value : k.startsWith('inputs.') ? inputs[k.slice(7)] : undefined;

  const sourceOf = (p: any) => (p.source?.collection ? data[p.source.collection] : p.source?.query ? data[p.source.query] : p.source?.site ? (data as any)[p.source.name] : p.collection ? data[p.collection] : undefined);
  const fieldsOf = (p: any): Record<string, any> => {
    if (p.source?.query) {
      const query = data[p.source.query] as ReturnType<typeof useQuery> | undefined;
      return Object.fromEntries((query?.columns ?? []).map((c) => [c.name, c]));
    }
    const cid = p.source?.collection ?? p.collection;
    return cid ? Object.fromEntries(collections[cid].fields.map((f: any) => [f.id, f])) : {};
  };
  const stateOf = (d: any, emptyTitle: string): PieceState | undefined =>
    d?.error ? { error: { message: 'Couldn’t load this data.', retry: d.reload } } : d && d.rows === null ? { loading: true } : d && d.rows.length === 0 ? { empty: { title: emptyTitle } } : undefined;

  const render = (p: any): ReactNode => {
    const common = { title: p.title, icon: p.icon, scope: p.scope, hero: p.hero, status: template(p.status, fill) };
    const d = sourceOf(p) as any;
    const F = fieldsOf(p);
    const label = (f: string) => F[f]?.label ?? humanize(f);
    switch (p.kind) {
      case 'stats':
        return <Stats items={p.items.map((it: any) => ({ label: it.label, value: L(it.logic).value, unit: it.unit, digits: it.digits, note: it.note }))} />;
      case 'number': { const r = L(p.logic); return <NumberPiece {...common} label={p.label} value={r.value} unit={p.unit} digits={p.digits} caption={r.error ?? p.caption} />; }
      case 'table': {
        const tableRows: Row[] = d?.rows ?? [];
        const collection = p.source?.collection ? collections[p.source.collection] : p.collection ? collections[p.collection] : undefined;
        return <TableFromSpec p={p} common={common} rows={tableRows} F={F} label={label} collection={collection} save={d?.save} remove={d?.remove} state={stateOf(d, 'Nothing here yet.')} />;
      }
      case 'queue': {
        const rows: Row[] = d?.rows ?? [];
        return <QueueFromSpec p={p} common={common} rows={rows} F={F} label={label} save={d?.save} state={stateOf(d, 'All caught up.')} />;
      }
      case 'list':
        return <ListPiece {...common} state={stateOf(d, 'Nothing here yet.')} items={(d?.rows ?? []).filter((r: Row) => matches(r, p.where))} rowIcon={p.rowIcon ? () => p.rowIcon : undefined}
          rowTitle={(r: Row) => fmtField(r[p.titleField], F[p.titleField])} sub={p.subtitleField ? (r: Row) => fmtField(r[p.subtitleField], F[p.subtitleField]) : undefined}
          pill={p.pillField ? (r: Row) => ({ tone: (F[p.pillField]?.tones?.[r[p.pillField]] ?? 'info') as Tone, label: String(r[p.pillField] ?? '') }) : undefined}
          when={p.valueField ? (r: Row) => fmtField(r[p.valueField], F[p.valueField], p.valueFormat ?? F[p.valueField]?.type)
            : p.timeField ? (r: Row) => age(r[p.timeField]) : undefined} />;
      case 'detail': {
        const r = d?.rows?.[0];
        return <Piece {...common} skeleton="text" state={stateOf(d, 'Nothing to show yet.')}>{r && <Fields groups={p.groups.map((g: any) => ({ title: g.title, fields: g.fields.map((f: string) => ({ label: label(f), value: fmtField(r[f], F[f]), mono: /(_id|code|npi)$/.test(f) })) }))} />}</Piece>;
      }
      case 'chart': { const r = L(p.logic); const series = Array.isArray(r.value) ? r.value : [];
        return <ChartPiece {...common} data={series} x="x" y="y" compare={series.some((s: any) => s.compare !== undefined) ? 'compare' : undefined} kind={p.chart} unit={p.unit} target={p.target} legend={p.legend}
          state={r.error ? { error: { message: r.error } } : series.length === 0 ? { empty: { title: 'No data for this chart yet.', icon: 'lineChart' } } : undefined} />; }
      case 'inputs':
        return <Piece {...common}><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '0 12px' }}>
          {p.fields.map((f: any) => <Field key={f.id} id={`in-${f.id}`} label={f.label} hint={f.hint}>{f.type === 'select'
            ? <Select options={f.options ?? []} value={inputs[f.id]} onChange={(e) => setInputs({ ...inputs, [f.id]: e.target.value })} />
            : f.type === 'boolean' ? <Select options={['Yes', 'No']} value={inputs[f.id] ? 'Yes' : 'No'} onChange={(e) => setInputs({ ...inputs, [f.id]: e.target.value === 'Yes' })} />
            : <Input inputMode="decimal" value={inputs[f.id] ?? ''} onChange={(e) => setInputs({ ...inputs, [f.id]: e.target.value === '' ? '' : Number(e.target.value) })} />}</Field>)}
        </div></Piece>;
      case 'result': { const r = L(p.logic);
        return <Piece {...common} skeleton="number"><Result value={typeof r.value === 'number' ? r.value : null} unit={p.unit} digits={p.digits} sentence={template(p.sentence, fill)} assumptions={p.assumptions?.map((s: string) => template(s, fill))} /></Piece>; }
      case 'checklist': {
        const rows: Row[] = d?.rows ?? [];
        return <ChecklistPiece {...common} state={stateOf(d, 'No items yet.')} items={rows.map((r) => ({ id: r.id, label: r[p.labelField], sub: p.subField ? r[p.subField] : undefined, done: !!r[p.doneField] }))}
          onToggle={(id: string) => { const r = rows.find((x) => x.id === id); if (r) d.save({ [p.doneField]: !r[p.doneField] }, r); }} />;
      }
      case 'timeline':
        return <TimelinePiece {...common} state={stateOf(d, 'No activity yet.')} events={(d?.rows ?? []).map((r: Row) => ({ id: r.id, when: fmtField(r[p.timeField], F[p.timeField]), what: fmtField(r[p.textField], F[p.textField]),
          pill: p.pillField && r[p.pillField] ? { tone: (F[p.pillField]?.tones?.[r[p.pillField]] ?? 'info') as Tone, label: String(r[p.pillField]) } : undefined }))} />;
      case 'form':
        return <FormFromSpec p={p} common={common} collection={collections[p.collection]} save={(data as any)[p.collection]?.save} />;
      case 'text':
        return <Piece {...common}><div style={{ maxWidth: '68ch' }}>{p.markdown.split(/\n{2,}/).map((para: string, i: number) => <p key={i} style={{ margin: '0 0 10px' }}>{para.split(/(\*\*[^*]+\*\*)/).map((s, j) => s.startsWith('**') ? <b key={j} style={{ color: 'var(--ink)', fontWeight: 510 }}>{s.slice(2, -2)}</b> : s)}</p>)}</div></Piece>;
      case 'progress':
        return <Piece {...common}><div style={{ display: 'grid', gap: 18 }}>{p.items.map((it: any) => { const v = L(it.logic).value ?? { value: 0, max: 1 }; return <Progress key={it.label} label={it.label} value={v.value} max={v.max} />; })}</div></Piece>;
      case 'button': return <SendButton p={p} common={common} enabled={p.enabledWhen ? L(p.enabledWhen).value === true : true} fill={(t?: string) => template(t, fill)} />;
      case 'custom': { const C = custom[p.id]; return C ? <Piece {...common}><C ctx={ctx} inputs={inputs} setInputs={setInputs} /></Piece> : <Piece {...common} state={{ error: { message: 'This custom piece is missing its code.' } }} />; }
    }
    return null;
  };

  const layout = spec.layout as Layout | undefined;
  const layoutPieces = useMemo<ReflowPiece[]>(
    () => spec.pieces.map((p: any) => ({
      id: p.id,
      kind: engineKind(p.kind),
      specKind: p.kind,
      size: p.size,
      ...(typeof p.minW === 'number' ? { minW: p.minW } : {}),
      ...(typeof p.minH === 'number' ? { minH: p.minH } : {}),
    })),
    [spec.pieces],
  );
  return (
    <App title={spec.title} subtitle={spec.subtitle}>
      {layout?.placed
        ? <SquareGrid layout={layout} pieces={layoutPieces} render={(id) => <PieceBoundary id={id}><PieceRender render={() => render(spec.pieces.find((p: any) => p.id === id))} /></PieceBoundary>} />
        : <Grid>{spec.pieces.map((p: any) => <Cell key={p.id} span={spanOf(p)}><PieceBoundary id={p.id}><PieceRender render={() => render(p)} /></PieceBoundary></Cell>)}</Grid>}
    </App>
  );
}

/* ------------------------------------------------------------------ the square grid */
// Canonical layout is 12 square columns (48 quarter-cell units); Arrange always edits 12 columns
// (capped to 1679 px and centred on screens wider than the 12-column band).
// When viewing, column count follows the grid width (640–759 → 8; 760–1679 → 12; 1680–2239 → 16; 2240+ → 20);
// under 640 px pieces stack in reading order. Stored heights are minimums and grow from content.
const GAP = 12;
function SquareGrid({ layout: saved, pieces, render }: { layout: Layout; pieces: readonly ReflowPiece[]; render: (id: string) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // While arranging, the builder's arrange layer (runtime/builder-controls) drives positions through this event, so
  // React stays the one owner of layout and the usual transitions animate every move. null = back to the saved one.
  const [override, setOverride] = useState<Layout | null>(null);
  const [liveCollapsed, setLiveCollapsed] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const on = (e: Event) => setOverride(((e as CustomEvent).detail as Layout | null) ?? null);
    window.addEventListener('amphion:layout', on);
    return () => window.removeEventListener('amphion:layout', on);
  }, []);
  const arranged = !!override;
  const cols: ColumnCount = arranged || !width || width < 640 ? 12 : columnsForWidth(width);
  const reflowed = !arranged && cols !== 12;
  const layout = useMemo(
    () => (arranged ? override! : cols === 12 ? saved : reflow(saved, pieces, cols)),
    [arranged, override, cols, saved, pieces],
  );
  const gap = SPACING_GAPS[layout.spacing ?? 'normal'] ?? GAP;
  const [need, setNeed] = useState<Record<string, number>>({});
  const gridUnits = cols * CELL;
  const gridWidth = arranged && width > MAX_12_COL_WIDTH ? MAX_12_COL_WIDTH : width;
  const u = (gridWidth + gap) / gridUnits; // one quarter-cell, including its share of the gutter

  // Measure every piece's NATURAL height in one pass: switch the fill off, read, switch it back on —
  // all before paint. Recomputed from scratch on any width or content change, so pieces shrink back
  // as well as grow (no sticky heights, no fill-feeds-measure loop).
  const measure = useCallback(() => {
    const el = box.current; if (!el || !u) return;
    el.setAttribute('data-measuring', '');
    const next: Record<string, number> = {};
    el.querySelectorAll<HTMLElement>('[data-area]').forEach((area) => {
      if (area.hidden || !area.firstElementChild) return;
      // Out-of-flow descendants can extend the area's scroll bounds beyond the piece's border box.
      const height = area.scrollHeight > area.clientHeight ? area.scrollHeight : area.getBoundingClientRect().height;
      next[area.dataset.area!] = Math.max(1, Math.ceil((height + gap) / u));
    });
    el.removeAttribute('data-measuring');
    // Arrange mode (builder controls) uses this to start from the sizes people see.
    window.dispatchEvent(new CustomEvent('amphion:content-heights', { detail: next }));
    setNeed((n) => (Object.keys(next).length === Object.keys(n).length && Object.keys(next).every((k) => n[k] === next[k]) ? n : next));
  }, [u, gap]);

  const measureRef = useRef(measure);
  measureRef.current = measure;
  const sectionsRef = useRef(layout.sections);
  sectionsRef.current = layout.sections;
  const overrideRef = useRef(override);
  overrideRef.current = override;
  const liveCollapsedRef = useRef(liveCollapsed);
  liveCollapsedRef.current = liveCollapsed;
  const resizingRef = useRef(false);

  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    let frame = 0;
    let widthFrame = 0;
    let resizeMeasureTimer = 0;
    let lastW = el.clientWidth;
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => measureRef.current()); };
    // Create observers once per grid mount (never tear down on width changes).
    // While width is actively resizing (split glide / drag), pause transitions & skip per-frame
    // data-measuring reflows so pieces track the frame edge 1:1, then re-measure smoothly on settle.
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      if (w === lastW) return;
      lastW = w;
      resizingRef.current = true;
      el.setAttribute('data-resizing', '');
      cancelAnimationFrame(widthFrame);
      widthFrame = requestAnimationFrame(() => setWidth(w));
      clearTimeout(resizeMeasureTimer);
      resizeMeasureTimer = window.setTimeout(() => {
        resizingRef.current = false;
        el.removeAttribute('data-resizing');
        later();
      }, 170);
    });
    ro.observe(el);
    // content changes (data arriving, a tab switch, a row added) don't resize a filled piece, so watch them too.
    // Ignore mutations inside the arrange overlay (.k-arrange) so dragging/drawing doesn't fire data-measuring mid-animation.
    const mo = new MutationObserver((records) => {
      if (records.every((r) => (r.target as Element)?.closest?.('.k-arrange') || r.target.parentElement?.closest?.('.k-arrange'))) return;
      if (!resizingRef.current) later();
      // Collapsing never hides validation errors: if an alert/error appears inside a collapsed section, expand it (Astra 21).
      const secs = sectionsRef.current ?? [];
      if (secs.length) {
        for (const s of secs) {
          const isCol = overrideRef.current ? !!s.collapsed : (liveCollapsedRef.current[s.id] ?? !!s.collapsed);
          if (!isCol) continue;
          const hasErr = s.pieceIds.some((pid) => el.querySelector(`[data-area="${pid}"] [role="alert"], [data-area="${pid}"] .k-error`));
          if (hasErr) setLiveCollapsed((c) => ({ ...c, [s.id]: false }));
        }
      }
    });
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    setWidth(el.clientWidth);
    return () => {
      ro.disconnect(); mo.disconnect();
      cancelAnimationFrame(frame); cancelAnimationFrame(widthFrame); clearTimeout(resizeMeasureTimer);
      resizingRef.current = false;
      el.removeAttribute('data-resizing');
    };
  }, []);
  // On normal loads/layout updates (not mid-width-resize), measure synchronously before paint so heights fit without flashing.
  // While arranging (override is set), let the 230 ms CSS squeeze transition finish before measuring natural heights,
  // otherwise data-measuring's `transition: none` cancels the animation on the very frame the layout changes.
  const hasWidth = width > 0;
  useLayoutEffect(() => {
    if (!hasWidth || resizingRef.current) return;
    if (!arranged) { measureRef.current(); return; }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { measureRef.current(); return; }
    const t = window.setTimeout(() => measureRef.current(), 370);
    return () => clearTimeout(t);
  }, [hasWidth, layout, arranged, gap]);

  // Non-empty sections only (empty sections stay hidden in normal use; arrange mode draws their dotted outline)
  const visibleSections: Section[] = useMemo(() => (layout.sections ?? []).filter((s) => s.pieceIds.length > 0), [layout.sections]);
  const sectionCollapsed = useCallback((s: Section) => (arranged ? !!s.collapsed : (liveCollapsed[s.id] ?? !!s.collapsed)), [arranged, liveCollapsed]);
  const hiddenByCollapse = useMemo(() => {
    const hidden = new Set<string>();
    for (const s of visibleSections) if (sectionCollapsed(s)) s.pieceIds.forEach((id) => hidden.add(id));
    return hidden;
  }, [visibleSections, sectionCollapsed]);

  // When viewing (not arranging), let unpinned pieces hug their natural content height instead of
  // holding dead bottom space from coarse cell defaults, and only align row-neighbour bottoms when
  // they are already close (<= 2 quarter-cells) so a short card never stretches beside a tall table.
  const { layout: effective, blockedGrowth } = useMemo(() => {
    let base = layout;
    if (!arranged) {
      let shrank = false;
      const placed = Object.fromEntries(Object.entries(layout.placed).map(([k, v]) => [k, { ...v }]));
      const byTop = Object.values(layout.placed).sort((a, b) => a.y - b.y || a.x - b.x);
      for (const orig of byTop) {
        const cur = placed[orig.id];
        const natural = need[orig.id] ?? 0;
        if (!cur.pinned && natural > 0 && natural < cur.h) {
          cur.h = Math.max(2, natural);
          shrank = true;
        }
      }
      if (shrank) {
        for (const orig of byTop) {
          const cur = placed[orig.id];
          if (cur.pinned) continue;
          let minGap = Infinity;
          let lowest = 0;
          for (const above of byTop) {
            if (above.id === orig.id || above.y + above.h > orig.y) continue;
            const overlapsX = above.x < orig.x + orig.w && orig.x < above.x + above.w;
            if (!overlapsX) continue;
            const prev = placed[above.id];
            minGap = Math.min(minGap, orig.y - (above.y + above.h));
            lowest = Math.max(lowest, prev.y + prev.h);
          }
          if (minGap !== Infinity) cur.y = Math.min(cur.y, lowest + minGap);
        }
        base = { ...layout, placed };
      }
    }

    const grown: Record<string, number> = {};
    if (reflowed) {
      for (const p of Object.values(base.placed)) {
        const h = need[p.id] ?? 0;
        if (h > p.h) grown[p.id] = h;
      }
    } else {
      const rows = new Map<number, string[]>();
      for (const p of Object.values(base.placed)) rows.set(p.y, [...(rows.get(p.y) ?? []), p.id]);
      for (const ids of rows.values()) {
        const heights = ids.map((id) => Math.max(need[id] ?? 0, base.placed[id].h));
        const tallest = Math.max(...heights);
        const shortest = Math.min(...heights);
        const alignRow = ids.length > 1 && tallest - shortest <= 2;
        ids.forEach((id, idx) => {
          const target = alignRow ? tallest : heights[idx];
          if (target > base.placed[id].h) grown[id] = target;
        });
      }
    }
    const growth = Object.keys(grown).length ? applyContentHeights(base, grown, gridUnits) : undefined;
    let next = growth?.layout ?? base;
    if (visibleSections.length) {
      const placed = Object.fromEntries(Object.entries(next.placed).map(([k, v]) => [k, { ...v }]));
      const orderedSecs = [...visibleSections].sort((a, b) => a.y - b.y);
      const HEADER_CLEARANCE = 2; // 2 quarter-cell units (~36–48 px) for the 28 px section header + gap
      for (const s of orderedSecs) {
        const memberSet = new Set(s.pieceIds);
        const members = s.pieceIds.map((id) => placed[id]).filter(Boolean);
        if (!members.length) continue;
        // Align members that started on the same baseline row (so one pushed member shifts its section partner too)
        const baseTop = Math.min(...s.pieceIds.map((id) => layout.placed[id]?.y ?? Infinity));
        const topRowIds = s.pieceIds.filter((id) => layout.placed[id]?.y === baseTop);
        const maxTopRowY = Math.max(...topRowIds.map((id) => placed[id]?.y ?? 0));
        for (const id of topRowIds) {
          if (placed[id] && placed[id].y < maxTopRowY) placed[id].y = maxTopRowY;
        }
        const sx = Math.min(...members.map((p) => p.x));
        const sr = Math.max(...members.map((p) => p.x + p.w));
        const sy = Math.min(...members.map((p) => p.y));
        const oldBottom = Math.max(...members.map((p) => p.y + p.h));
        let minTop = sy;
        for (const other of Object.values(placed)) {
          if (memberSet.has(other.id)) continue;
          const overlapsX = other.x < sr && other.x + other.w > sx;
          if (!overlapsX) continue;
          const origOther = layout.placed[other.id];
          const wasAbove = origOther ? origOther.y < baseTop : other.y < sy;
          if (wasAbove) minTop = Math.max(minTop, other.y + other.h + HEADER_CLEARANCE);
        }
        const dy = minTop - sy;
        if (dy > 0) {
          for (const id of s.pieceIds) if (placed[id]) placed[id].y += dy;
          const newBottom = oldBottom + dy;
          for (const other of Object.values(placed)) {
            if (memberSet.has(other.id)) continue;
            if (other.x < sr && other.x + other.w > sx && other.y >= oldBottom && other.y < newBottom) {
              other.y += newBottom - other.y;
            }
          }
        }
      }
      next = { ...next, placed };
    }
    return { layout: next, blockedGrowth: new Set(growth?.conflicts.map(c => c.id)) };
  }, [layout, need, visibleSections, gridUnits, reflowed, arranged]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('amphion:layout-rendered'));
  }, [effective, width]);

  const stickyIds = useMemo(() => new Set(!arranged ? (layout.sticky ?? []) : []), [arranged, layout.sticky]);

  if (width && width < 640) {
    const inSection = new Set(visibleSections.flatMap((s) => s.pieceIds));
    return (
      <div ref={box} style={{ display: 'grid', gap }}>
        {visibleSections.map((s) => (
          <section key={s.id} className="k-sec-mobile">
            {s.title && <div className="k-sec-head"><span>{s.title}</span></div>}
            <div style={{ display: 'grid', gap }}>{s.pieceIds.map((id) => <div key={id} data-area={id} style={{ display: 'grid' }}>{render(id)}</div>)}</div>
          </section>
        ))}
        {layout.order.filter((id) => !inSection.has(id)).map((id) => <div key={id} data-area={id} style={{ display: 'grid' }}>{render(id)}</div>)}
      </div>
    );
  }

  const bottom = Math.max(0, ...Object.values(effective.placed).map((p) => p.y + p.h));
  const hasTopSection = visibleSections.some((s) => s.y === 0);
  return (
    <>
      {!arranged && stickyIds.size > 0 && (
        <div className="k-sticky-band" style={{ gap }}>
          {layout.order.filter((id) => stickyIds.has(id)).map((id) => (
            <div key={id} data-area={id} className="k-sticky-item">{render(id)}</div>
          ))}
        </div>
      )}
      <div ref={box} className="k-grid-squares" style={{ position: 'relative', height: gridWidth ? bottom * u - gap : undefined, marginTop: hasTopSection ? 28 : undefined,
        ...(arranged ? { maxWidth: MAX_12_COL_WIDTH, marginLeft: 'auto', marginRight: 'auto' } : {}),
        // the dot grid (decided): one dot at every CELL CORNER of the 12 square columns, in the middle of the gutter,
        // so every piece edge lines up with the dots. Pitch = one cell = 4 finest units.
        ...(gridWidth ? { '--cell': `${4 * u}px`, '--u': `${u}px`, '--gutter-half': `${gap / 2}px` } as React.CSSProperties : {}) }}
        data-cols={cols} data-unit={u || undefined} data-gap={gap} data-spacing={layout.spacing ?? 'normal'}>
        {width > 0 && visibleSections.map((s) => {
          const members = s.pieceIds.map((id) => effective.placed[id]).filter(Boolean);
          if (!members.length) return null;
          const sx = Math.min(...members.map((p) => p.x));
          const sy = Math.min(...members.map((p) => p.y));
          const sr = Math.max(...members.map((p) => p.x + p.w));
          const sb = Math.max(...members.map((p) => p.y + p.h));
          const collapsed = sectionCollapsed(s);
          return (
            <div key={s.id} data-section={s.id} className={`k-sec-frame${collapsed ? ' collapsed' : ''}`}
              style={{ left: sx * u - 8, top: sy * u - 28, width: (sr - sx) * u - gap + 16, height: collapsed ? 32 : (sb - sy) * u - gap + 36 }}>
              <button type="button" className="k-sec-toggle" aria-expanded={!collapsed}
                onClick={() => setLiveCollapsed((c) => ({ ...c, [s.id]: !collapsed }))}>
                <span className="k-sec-chev">{collapsed ? '▸' : '▾'}</span>
                <span>{s.title || 'Section'}</span>
                {collapsed && <span className="k-sec-count">{s.pieceIds.length} {s.pieceIds.length === 1 ? 'piece' : 'pieces'}</span>}
              </button>
            </div>
          );
        })}
        {width > 0 && effective.order.map((id) => {
          if (stickyIds.has(id)) return null;
          const p = effective.placed[id]; if (!p) return null;
          const isFill = layout.fillHeight === id;
          const blocked = blockedGrowth.has(id);
          const collapsed = hiddenByCollapse.has(id);
          const boxTop = box.current ? box.current.getBoundingClientRect().top : 140;
          const fillPx = isFill && !blocked && !arranged && !reflowed ? Math.max(p.h * u - gap, Math.max(320, window.innerHeight - (boxTop + p.y * u) - 24)) : undefined;
          return (
            <div key={id} data-area={id} data-fill={isFill ? 'true' : undefined} data-content-conflict={blocked || undefined} hidden={collapsed}
              style={{ position: 'absolute', left: p.x * u, top: p.y * u, width: p.w * u - gap, height: fillPx ?? (p.h * u - gap), display: collapsed ? 'none' : 'flex', flexDirection: 'column', transition: 'top 340ms cubic-bezier(.16,1,.3,1), left 340ms cubic-bezier(.16,1,.3,1), width 340ms cubic-bezier(.16,1,.3,1), height 340ms cubic-bezier(.16,1,.3,1), transform 180ms cubic-bezier(.16,1,.3,1), outline-color 280ms cubic-bezier(.22,1,.36,1), box-shadow 280ms cubic-bezier(.22,1,.36,1)' }}>
              {render(id)}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ table from spec (with inline row edit for collections) */
function TableFromSpec({ p, common, rows, F, label, collection, save, remove, state }: any) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const editRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (editingId) requestAnimationFrame(() => editRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }, [editingId]);
  const editable = !!save && !!collection;
  const editingRow = editingId ? rows.find((r: Row) => r.id === editingId) : undefined;
  const editFields: any[] = useMemo(() => {
    if (!collection) return [];
    const seen = new Set<string>();
    const ordered: any[] = [];
    for (const c of p.columns ?? []) {
      const f = collection.fields.find((x: any) => x.id === c.field);
      if (f && !seen.has(f.id)) { seen.add(f.id); ordered.push(f); }
    }
    for (const f of collection.fields ?? []) {
      if (!seen.has(f.id)) { seen.add(f.id); ordered.push(f); }
    }
    return ordered;
  }, [collection, p.columns]);

  const startEdit = (r: Row) => {
    if (!editable) return;
    if (editingId === r.id) { setEditingId(null); setErr(null); return; }
    const next: Record<string, any> = {};
    for (const f of editFields) next[f.id] = r[f.id] ?? '';
    setEditingId(r.id);
    setDraft(next);
    setErr(null);
  };
  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow || !save) return;
    setBusy(true); setErr(null);
    try {
      const patch: Record<string, any> = {};
      for (const f of editFields) {
        const raw = draft[f.id];
        if (f.type === 'boolean') patch[f.id] = raw === true || raw === 'Yes';
        else if (['number', 'money', 'percent'].includes(f.type)) patch[f.id] = raw === '' || raw === null || raw === undefined ? null : Number(raw);
        else patch[f.id] = raw;
      }
      await save(patch, editingRow);
      setEditingId(null);
    } catch (ex: any) {
      setErr(ex?.message || 'Could not save changes.');
    } finally {
      setBusy(false);
    }
  };
  const deleteRow = async () => {
    if (!editingRow || !remove) return;
    setBusy(true); setErr(null);
    try {
      await remove(editingRow);
      setEditingId(null);
    } catch (ex: any) {
      setErr(ex?.message || 'Could not remove this entry.');
    } finally {
      setBusy(false);
    }
  };

  let markedPrimary = false;
  const columns = p.columns.map((c: any) => {
    const fmt = c.format ?? F[c.field]?.type ?? 'text';
    const isText = ['text', 'longtext'].includes(fmt);
    const hasTones = !!F[c.field]?.tones;
    const longest = fmt === 'select' && !hasTones
      ? rows.reduce((m: number, r: Row) => Math.max(m, String(r[c.field] ?? '').length), 0)
      : 0;
    const longSelect = fmt === 'select' && !hasTones && longest > 16;
    const nowrap = (!isText && !longSelect) || hasTones;
    const isPrimary = !markedPrimary && isText && !hasTones;
    if (isPrimary) markedPrimary = true;
    return {
      key: c.field, label: c.label ?? label(c.field), numeric: ['number', 'money', 'percent', 'bar'].includes(fmt),
      nowrap, className: isPrimary ? 'k-primary-col' : isText && !hasTones ? 'k-text-col' : longSelect ? 'k-compact-col' : undefined,
      render: (r: Row) => fmtField(r[c.field], F[c.field], fmt),
    };
  });

  return (
    <div className="k-table-host">
      <TablePiece {...common} searchable={p.searchable} rows={rows} state={state}
        status={common.status ?? (rows.length > 0 && editable ? <>Showing <b>{rows.length}</b>. Click a row to edit.</> : undefined)}
        defaultSort={p.sort ? { key: p.sort.field, dir: p.sort.dir } : undefined}
        onRowClick={editable ? startEdit : undefined}
        rowClass={(r: Row) => [p.highlight && matches(r, p.highlight) ? 'overdue' : '', editingId === r.id ? 'editing' : ''].filter(Boolean).join(' ') || undefined}
        columns={columns} />
      {editable && editingRow && (
        <form ref={editRef} className="k-row-edit" onSubmit={submitEdit} onKeyDown={(e) => { if (e.key === 'Escape') { setEditingId(null); setErr(null); } }}>
          <div className="k-row-edit-grid">
            {editFields.map((f: any) => {
              const val = draft[f.id];
              const set = (v: any) => setDraft((prev) => ({ ...prev, [f.id]: v }));
              const control = f.type === 'select'
                ? <Select options={['', ...(f.options ?? [])]} value={val ?? ''} onChange={(e) => set(e.target.value)} />
                : f.type === 'boolean'
                  ? <Select options={['Yes', 'No']} value={val === true || val === 'Yes' ? 'Yes' : 'No'} onChange={(e) => set(e.target.value === 'Yes')} />
                  : f.type === 'longtext'
                    ? <TextArea value={val ?? ''} onChange={(e) => set(e.target.value)} />
                    : <Input type={f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'}
                        inputMode={['number', 'money', 'percent'].includes(f.type) ? 'decimal' : undefined}
                        value={val ?? ''} onChange={(e) => set(e.target.value)} />;
              return <Field key={f.id} id={`re-${f.id}`} label={f.label}>{control}</Field>;
            })}
          </div>
          {err && <div className="k-error" role="alert">{err}</div>}
          <div className="k-row-edit-acts">
            <Button type="submit" kind="primary" busy={busy}>Save</Button>
            <Button type="button" kind="quiet" onClick={() => { setEditingId(null); setErr(null); }}>Cancel</Button>
            {remove && <Button type="button" kind="quiet" onClick={deleteRow} disabled={busy} style={{ marginLeft: 'auto', color: 'var(--s-blocked)' }}>Remove</Button>}
          </div>
        </form>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ queue from spec */
function QueueFromSpec({ p, common, rows, F, label, save, state }: any) {
  const [tab, setTab] = useState(0);
  const tabs = p.tabs ?? [];
  const shown = tabs.length ? rows.filter((r: Row) => matches(r, tabs[tab]?.where)) : rows;
  const late = (r: Row) => (p.overdueWhen ? matches(r, p.overdueWhen) : false);
  const [sendNote, setSendNote] = useState<string>('');
  const act = async (a: any, r: Row) => {
    if (a.set && Object.keys(a.set).length) await save?.(a.set, r);
    if (a.send) setSendNote(await sendOnClick(a.send, r, (t) => t));
  };
  return (
    <QueuePiece {...common} status={sendNote || common.status} state={state} rows={shown.map((r: Row) => ({
      id: r.id, raw: r, overdue: late(r),
      // Harmony's "Type · Subject" line
      title: <span>{fmtField(r[p.titleField], F[p.titleField], undefined, true)}{p.subtitleField && r[p.subtitleField] ? <> <span className="muted">·</span> {fmtField(r[p.subtitleField], F[p.subtitleField])}</> : null}</span>,
      // a queue shows how long something has waited, not when it arrived
      due: p.dueField ? { text: ['date', 'datetime'].includes(F[p.dueField]?.type) && r[p.dueField] ? `${age(r[p.dueField])} waiting` : fmtField(r[p.dueField], F[p.dueField]), late: late(r) } : undefined,
      meta: <>{p.metaFields.map((f: string) => <span key={f}>{fmtField(r[f], F[f])}</span>)}</>,
    }))}
      tabs={tabs.length ? tabs.map((t: any, i: number) => ({ id: String(i), label: t.label, count: rows.filter((r: Row) => matches(r, t.where)).length })) : undefined}
      tab={String(tab)} onTab={(id: string) => setTab(Number(id))}
      renderDetail={(q: any) => <>
        <h3>{fmtField(q.raw[p.titleField], F[p.titleField], undefined, true)}</h3>
        <p className="muted" style={{ margin: '0 0 16px' }}>{p.subtitleField ? fmtField(q.raw[p.subtitleField], F[p.subtitleField]) : null}{p.dueField && q.raw[p.dueField] ? <>{p.subtitleField ? ', ' : ''}waiting <b style={{ color: 'var(--ink)', fontWeight: 510 }}>{age(q.raw[p.dueField])}</b></> : null}</p>
        <Fields groups={p.detail.map((g: any) => ({ title: g.title, fields: g.fields.map((f: string) => ({ label: label(f), value: fmtField(q.raw[f], F[f]) })) }))} />
      </>}
      actions={p.actions.length ? (q: any) => <>{p.actions.map((a: any, i: number) => <Button key={a.label} kind={i === 0 ? 'primary' : 'secondary'} onClick={() => act(a, q.raw)}>{a.label}</Button>)}</> : undefined}
      keys={p.actions.filter((a: any) => a.key).map((a: any) => ({ key: a.key, label: a.label.toLowerCase(), run: (q: any) => act(a, q.raw) }))} />
  );
}

/* ------------------------------------------------------------------ form from spec (page / steps / tabs) */
function FormFromSpec({ p, common, collection, save }: any) {
  const F: Record<string, any> = Object.fromEntries(collection.fields.map((f: any) => [f.id, f]));
  const [values, setValues] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<{ id: string; message: string }[]>([]);
  const [step, setStep] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const groups = p.groups;
  const check = (gs: any[]) => gs.flatMap((g) => g.fields).filter((f: string) => F[f]?.required && (values[f] === undefined || values[f] === '')).map((f: string) => ({ id: `f-${f}`, message: `Enter ${F[f].label.toLowerCase()}` }));
  const submit = async () => {
    const e = check(groups); setErrors(e); if (e.length) return;
    setBusy(true);
    try { await save(values); setSaved('Saved.'); setValues({}); setStep(0); } catch (err: any) { setErrors([{ id: 'form', message: err.message }]); } finally { setBusy(false); }
  };
  const fieldEl = (f: string) => {
    const d = F[f]; const err = errors.find((x) => x.id === `f-${f}`)?.message;
    const set = (v: any) => { setValues({ ...values, [f]: v }); setSaved(null); };
    const control = d.type === 'select' ? <Select options={['', ...(d.options ?? [])]} value={values[f] ?? ''} onChange={(e) => set(e.target.value)} />
      : d.type === 'longtext' ? <TextArea value={values[f] ?? ''} onChange={(e) => set(e.target.value)} />
      : d.type === 'boolean' ? <Select options={['', 'Yes', 'No']} value={values[f] === undefined ? '' : values[f] ? 'Yes' : 'No'} onChange={(e) => set(e.target.value === '' ? undefined : e.target.value === 'Yes')} />
      : <Input type={d.type === 'date' ? 'date' : d.type === 'email' ? 'email' : d.type === 'phone' ? 'tel' : 'text'} inputMode={['number', 'money', 'percent'].includes(d.type) ? 'decimal' : undefined}
          value={values[f] ?? ''} onChange={(e) => set(['number', 'money', 'percent'].includes(d.type) && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />;
    return <Field key={f} id={`f-${f}`} label={d.label + (d.required ? '' : ' (optional)')} hint={d.hint} error={err}>{control}</Field>;
  };
  const group = (g: any) => <div key={g.title}>{groups.length > 1 && p.shape === 'page' && <div className="k-section" style={{ borderTop: 0, paddingTop: 0 }}>{g.title}</div>}{g.fields.map(fieldEl)}</div>;
  const footer = saved ? <>{saved}</> : common.status;
  if (p.shape === 'steps') {
    const last = step === groups.length - 1;
    return <Piece {...common} status={footer}>
      <Steps step={step + 1} total={groups.length} name={groups[step].title} /><ErrorSummary errors={errors} />{group(groups[step])}<div hidden aria-hidden="true">{groups.filter((_: any, i: number) => i !== step).map(group)}</div>
      <div style={{ display: 'flex', gap: 8 }}>{step > 0 && <Button icon="arrowLeft" onClick={() => setStep(step - 1)}>Back</Button>}
        <Button kind="primary" busy={busy} onClick={() => { if (last) return submit(); const e = check([groups[step]]); setErrors(e); if (!e.length) setStep(step + 1); }}>{last ? p.submitLabel : 'Continue'}</Button></div>
    </Piece>;
  }
  if (p.shape === 'tabs') {
    return <Piece {...common} flush status={footer}>
      <Tabs tabs={groups.map((g: any, i: number) => ({ id: String(i), label: g.title }))} value={String(step)} onChange={(id) => setStep(Number(id))} label={common.title ?? 'Form'} />
      <div className="k-body"><ErrorSummary errors={errors} />{group(groups[step])}<div hidden aria-hidden="true">{groups.filter((_: any, i: number) => i !== step).map(group)}</div><Button kind="primary" busy={busy} onClick={submit}>{p.submitLabel}</Button></div>
    </Piece>;
  }
  return <Piece {...common} status={footer}><ErrorSummary errors={errors} />{groups.map(group)}<Button kind="primary" busy={busy} onClick={submit}>{p.submitLabel}</Button></Piece>;
}

/** The button piece: one click sends to an approved connection; enabledWhen keeps it inactive until the condition holds. */
function SendButton({ p, common, enabled, fill }: { p: any; common: any; enabled: boolean; fill: (t?: string) => string | undefined }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  return <Piece {...common} status={note || common.status}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <Button kind="primary" busy={busy} disabled={!enabled || busy} onClick={async () => { setBusy(true); setNote(await sendOnClick(p.send, undefined, fill)); setBusy(false); }}>{p.label}</Button>
      {!enabled && <span className="muted">Not needed right now.</span>}
    </div>
  </Piece>;
}
