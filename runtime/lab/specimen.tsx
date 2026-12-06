// Kit specimen: every piece of the kit, in Harmony's product language, on real sample data.
// Written the way generated apps will be written (kit pieces on the 12-column grid).
import { useEffect, useMemo, useState } from 'react';
import {
  App, Grid, Cell, Piece, NumberPiece, Stats, Person, InlineBar, TablePiece, QueuePiece, ChartPiece, ChecklistPiece, TimelinePiece, ResultPiece, Result, ListPiece,
  Fields, Pill, Button, Field, Input, Select, Steps, ErrorSummary, Progress, Icon, type Tone,
} from '@amphion/kit';

declare const app: any;

const CLOCK = Date.parse('2026-12-04T17:00:00Z'); // the sample data's "now"
const ago = (iso: string) => { const m = Math.round((CLOCK - Date.parse(iso)) / 60000); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
const SLA_H: Record<string, number> = { high: 1, medium: 2, low: 4 }; // hours to review a flag
function due(openedAt: string, severity: string) {
  const left = (Date.parse(openedAt) + SLA_H[severity] * 3600_000 - CLOCK) / 3600_000;
  if (left < 0) { const h = Math.abs(left); return { text: h < 1 ? `${Math.max(1, Math.round(h * 60))}m overdue` : h < 24 ? `${Math.round(h)}h overdue` : `${Math.round(h / 24)}d overdue`, late: true }; }
  return { text: left < 1 ? `${Math.max(1, Math.round(left * 60))}m left` : `${Math.round(left)}h left`, late: false };
}
const shortName = (n: string) => n.replace(/^DEMO /, '');
const reasonIcon = (r: string): any => (/signature/i.test(r) ? 'edit' : /evidence|document/i.test(r) ? 'documents' : /member|demograph/i.test(r) ? 'person' : /payer|coverage/i.test(r) ? 'shield' : /auth/i.test(r) ? 'clipboardCheck' : /portal/i.test(r) ? 'portal' : /unreachable/i.test(r) ? 'phone' : /duplicate/i.test(r) ? 'copy' : 'alert');

type Opt = { status: 'earthy' | 'bright'; surface: 'pieces' | 'sheet'; density: 'comfortable' | 'compact' };

function Options({ opt, set }: { opt: Opt; set: (o: Opt) => void }) {
  const seg = <K extends keyof Opt>(k: K, vals: [Opt[K], string][]) => (
    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
      {vals.map(([v, label]) => <button key={String(v)} className={`k-chip${opt[k] === v ? ' on' : ''}`} onClick={() => set({ ...opt, [k]: v })}>{label}</button>)}
    </div>
  );
  const group = (label: string, el: JSX.Element) => <div style={{ display: 'flex', gap: 8, alignItems: 'center', whiteSpace: 'nowrap' }}><span className="muted">{label}</span>{el}</div>;
  return (
    <div style={{ display: 'flex', gap: '10px 24px', flexWrap: 'wrap', alignItems: 'center' }}>
      {group('Status colours', seg('status', [['earthy', 'Earthy'], ['bright', 'Harmony bright']]))}
      {group('Pieces', seg('surface', [['pieces', 'Own surface'], ['sheet', 'One sheet']]))}
      {group('Rows', seg('density', [['comfortable', '44 px'], ['compact', '36 px']]))}
    </div>
  );
}

export default function Specimen() {
  const [opt, setOpt] = useState<Opt>({ status: 'bright', surface: 'pieces', density: 'comfortable' });
  useEffect(() => {
    const d = document.documentElement;
    d.dataset.status = opt.status; d.dataset.surface = opt.surface; d.dataset.density = opt.density;
  }, [opt]);

  const [flagged, setFlagged] = useState<any[] | null>(null);
  const [health, setHealth] = useState<any[] | null>(null);
  const [weeks, setWeeks] = useState<any[] | null>(null);
  const [faxes, setFaxes] = useState<any[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = () => {
    setLoadError(null);
    Promise.all([
      app.query('flagged_referrals_today'), app.query('customer_health'),
      app.query('autonomy_rate_by_customer_week', { weeks: 10 }), app.query('faxes_received_today'),
    ]).then(([f, h, w, x]) => { setFlagged(f.rows); setHealth(h.rows); setWeeks(w.rows); setFaxes(x.rows); })
      .catch((e: Error) => setLoadError(e.message));
  };
  useEffect(load, []);

  // ---------- derived ----------
  const [tab, setTab] = useState('waiting');
  const [done, setDone] = useState<Record<string, true>>({});
  const queue = useMemo(() => (flagged ?? []).map((r) => ({
    id: r.exception_id, raw: r, overdue: due(r.opened_at, r.severity).late,
    title: <><span className="k-tile" aria-hidden><Icon name={reasonIcon(r.reason)} /></span><span>{r.reason} <span className="muted">·</span> {shortName(r.patient_name)}</span></>,
    due: due(r.opened_at, r.severity),
    meta: <><span className="mono">{r.referral_id.replace('ref_', 'REF-')}</span><span>{r.customer}</span><Pill tone={r.severity === 'high' ? 'blocked' : r.severity === 'medium' ? 'waiting' : 'neutral'}>{r.severity === 'high' ? 'High' : r.severity === 'medium' ? 'Medium' : 'Low'}</Pill></>,
  })), [flagged]);
  const waiting = queue.filter((q) => !done[q.id]);
  const shown = tab === 'waiting' ? waiting : tab === 'overdue' ? waiting.filter((q) => q.overdue) : queue.filter((q) => done[q.id]);
  const overdue = waiting.filter((q) => q.overdue).length;

  const weekly = useMemo(() => {
    if (!weeks) return null;
    const by: Record<string, { orders: number; auto: number }> = {};
    for (const r of weeks) { const w = (by[r.week] ??= { orders: 0, auto: 0 }); w.orders += r.orders; w.auto += r.autonomous_orders; }
    return Object.entries(by).map(([week, v]) => ({ week: `W${week.split('-W')[1]}`, rate: Math.round((v.auto / v.orders) * 1000) / 10 }));
  }, [weeks]);
  const thisWeek = weekly?.[weekly.length - 1]?.rate ?? null, lastWeek = weekly?.[weekly.length - 2]?.rate ?? null;
  const faxTotal = faxes?.find((f) => f.customer === 'All customers');

  const [tasks, setTasks] = useState([
    { id: 't1', label: 'Fax forwarding set up', sub: 'eFax account forwards to the intake address', done: true },
    { id: 't2', label: 'Test fax received in the right queue', sub: 'Sent from the clinic’s machine', done: true },
    { id: 't3', label: 'Brightree field mapping checked', done: false },
    { id: 't4', label: 'Payer portal logins working', sub: '6 of 9 portals', done: false },
    { id: 't5', label: 'Go-live call booked with the customer', done: false },
  ]);

  // calculator
  const [refs, setRefs] = useState('800');
  const [mins, setMins] = useState('25');
  const hours = Number(refs) > 0 && Number(mins) > 4 ? Math.round((Number(refs) * (Number(mins) - 4)) / 60 * 0.84 * 10) / 10 : null;

  // step form
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ practice: '', npi: '', payer: 'Aetna Commercial' });
  const [errors, setErrors] = useState<{ id: string; message: string }[]>([]);
  const next = () => {
    const e: { id: string; message: string }[] = [];
    if (!form.practice.trim()) e.push({ id: 'practice', message: 'Enter the referring practice name' });
    if (!/^\d{10}$/.test(form.npi)) e.push({ id: 'npi', message: 'Enter the 10-digit NPI' });
    setErrors(e);
    if (!e.length) setStep(2);
  };

  const L = loadError ? { error: { message: 'Couldn’t load the company data.', retry: load } } : !flagged ? { loading: true } : undefined;

  return (
    <App title="Kit specimen" subtitle="Every piece of the kit on the sample company data. Pick the options above each section to compare." actions={<Options opt={opt} set={setOpt} />}>
      <Grid>
        <Cell span={12}>
          <Stats sample state={L} items={[
            { label: 'Referrals waiting for a person today', value: flagged ? waiting.length : null, note: flagged ? <span>{overdue} past their review time</span> : undefined },
            { label: 'Orders processed with no human steps, this week', value: thisWeek, unit: '%', digits: 1,
              delta: thisWeek !== null && lastWeek !== null ? { direction: thisWeek >= lastWeek ? 'up' : 'down', text: `${Math.abs(Math.round((thisWeek - lastWeek) * 10) / 10)} pts vs last week` } : undefined },
            { label: 'Faxes received today', value: faxTotal?.faxes ?? null, note: faxes ? <span>from {faxes.length - 1} customers, latest {new Date(faxTotal?.latest_at ?? 0).toISOString().slice(11, 16)} UTC</span> : undefined },
          ]} />
        </Cell>

        <Cell span={12}>
          <QueuePiece title="Flagged referrals" icon="flag" hero scope="Today" sample state={L}
            tabs={[{ id: 'waiting', label: 'Waiting', count: waiting.length }, { id: 'overdue', label: 'Overdue', count: overdue }, { id: 'done', label: 'Reviewed', count: Object.keys(done).length }]}
            tab={tab} onTab={setTab} rows={shown}
            toolbar={<><button className="k-chip">Oldest first <Icon name="chevronDown" size={14} /></button><button className="k-chip">Customer <Icon name="chevronDown" size={14} /></button><button className="k-chip add"><Icon name="plus" size={14} />Filter</button></>}
            renderDetail={(r) => (
              <>
                <h3>{r.raw.reason}</h3>
                <p className="muted" style={{ margin: '0 0 16px' }}>Flagged <b style={{ color: 'var(--ink)', fontWeight: 510 }}>{ago(r.raw.opened_at)}</b> ago. {r.due?.late ? 'Past its review time.' : `Review within ${r.due?.text.replace(' left', '')}.`}</p>
                <Fields groups={[
                  { title: 'Patient', fields: [{ label: 'Name', value: shortName(r.raw.patient_name) }, { label: 'Payer', value: r.raw.payer }] },
                  { title: 'Referral', fields: [{ label: 'Referral', value: r.raw.referral_id.replace('ref_', 'REF-'), mono: true }, { label: 'Customer', value: r.raw.customer },
                    { label: 'Items', value: JSON.parse(r.raw.items).map((i: any) => `${i.code} ${i.description}`).join(', ') }, { label: 'Owner', value: <Person name={r.raw.owner} /> }] },
                ]} />
              </>
            )}
            actions={(r) => <><Button kind="primary" icon="check" onClick={() => setDone({ ...done, [r.id]: true })}>Mark reviewed</Button><Button icon="person">Assign</Button><Button kind="quiet">Open referral</Button></>}
            keys={[{ key: 'r', label: 'mark reviewed', run: (r) => setDone({ ...done, [r.id]: true }) }, { key: 'a', label: 'assign' }]}
            status={<><b>{waiting.length} waiting</b>, {overdue} overdue. Times are counted from when the flag opened.</>} updated="17:00 UTC" />
        </Cell>

        <Cell span={8}>
          <ChartPiece title="Orders with no human steps" icon="lineChart" scope="Last 10 weeks" data={weekly ?? []} x="week" y="rate" unit="%" target={{ value: 60, label: 'Target 60%' }}
            legend={['All customers']} state={!weekly ? { loading: true } : undefined} sample
            status={thisWeek !== null ? <>This week <b>{thisWeek}%</b>, {thisWeek >= 60 ? 'above' : 'below'} the 60% target.</> : undefined} />
        </Cell>
        <Cell span={4}>
          <ChecklistPiece title="Go-live" icon="checklist" scope="Ostrander Sleep & Oxygen" items={tasks} onToggle={(id) => setTasks(tasks.map((t) => t.id === id ? { ...t, done: !t.done } : t))}
            status={<>Go-live target <b>Mon 14 Dec</b>.</>} />
        </Cell>

        <Cell span={12}>
          <TablePiece title="Customer health" icon="building" scope="Last 7 days" sample searchable state={!health ? { loading: true } : undefined}
            rows={health ?? []} defaultSort={{ key: 'days_to_renewal', dir: 'asc' }}
            rowClass={(r) => (r.days_to_renewal < 45 && r.autonomy_7d < 45 ? 'overdue' : undefined)}
            columns={[
              { key: 'customer', label: 'Customer', render: (r) => <><span className="primary">{r.customer}</span><span className="sub">{r.vertical}</span></> },
              { key: 'lifecycle', label: 'Status', render: (r) => <Pill tone={r.lifecycle === 'at_risk' ? 'blocked' : r.lifecycle === 'onboarding' ? 'info' : 'done'}>{r.lifecycle === 'at_risk' ? 'At risk' : r.lifecycle === 'onboarding' ? 'Onboarding' : 'Live'}</Pill> },
              { key: 'orders_7d', label: 'Orders', numeric: true },
              { key: 'autonomy_7d', label: 'No human steps', numeric: true, render: (r) => <InlineBar value={r.autonomy_7d} digits={1} /> },
              { key: 'open_backlog', label: 'Open flags', numeric: true },
              { key: 'days_to_renewal', label: 'Renewal', numeric: true, render: (r) => <span className="num">{r.days_to_renewal} days</span> },
              { key: 'owner', label: 'Owner', render: (r) => <Person name={r.owner} /> },
            ]} />
        </Cell>

        <Cell span={4}>
          <TimelinePiece title="Referral activity" icon="activity" scope="REF-004936" events={[
            { id: 'e1', when: '17:02', what: <><b>Intake agent</b> flagged a missing signature on the written order.</>, pill: { tone: 'blocked', label: 'Needs review' } },
            { id: 'e2', when: '16:58', what: <><b>Benefits check</b> found active coverage with Aetna.</> },
            { id: 'e3', when: '16:55', what: <><b>Triage agent</b> read 9 pages and found 3 documents.</> },
            { id: 'e4', when: '16:54', what: <><b>Fax</b> arrived from Dr. Patel Pulmonology.</> },
          ]} status={<>Newest first.</>} />
        </Cell>
        <Cell span={4}>
          <Piece title="New referring practice" icon="hospital" status={<>Answers are kept if you go back.</>}>
            <Steps step={step} total={3} name={step === 1 ? 'Practice details' : 'Payers they send'} />
            <ErrorSummary errors={errors} />
            {step === 1 ? (
              <>
                <Field id="practice" label="Practice name" error={errors.find((e) => e.id === 'practice')?.message}><Input value={form.practice} onChange={(e) => setForm({ ...form, practice: e.target.value })} /></Field>
                <Field id="npi" label="NPI" hint="10 digits, on the practice letterhead" error={errors.find((e) => e.id === 'npi')?.message}><Input inputMode="numeric" value={form.npi} onChange={(e) => setForm({ ...form, npi: e.target.value })} style={{ maxWidth: 180 }} /></Field>
                <div style={{ display: 'flex', gap: 8 }}><Button kind="primary" onClick={next}>Continue</Button></div>
              </>
            ) : (
              <>
                <Field id="payer" label="Main payer"><Select options={['Aetna Commercial', 'UnitedHealthcare Commercial', 'Medicare DME MAC Jurisdiction B (CGS)', 'State Medicaid']} value={form.payer} onChange={(e) => setForm({ ...form, payer: e.target.value })} /></Field>
                <div style={{ display: 'flex', gap: 8 }}><Button onClick={() => setStep(1)} icon="arrowLeft">Back</Button><Button kind="primary">Continue</Button></div>
              </>
            )}
          </Piece>
        </Cell>
        <Cell span={4}>
          <Piece title="Hours saved" icon="calculator" scope="Sales calculator" status={<>Harmony’s published figure: about 4 minutes per referral.</>}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field id="refs" label="Referrals a month"><Input inputMode="numeric" value={refs} onChange={(e) => setRefs(e.target.value)} /></Field>
              <Field id="mins" label="Minutes each today"><Input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} /></Field>
            </div>
            <Result value={hours} unit="hours a month" digits={0}
              sentence={hours !== null ? <>About <b>{Math.round(hours / 160 * 10) / 10} people’s time</b> back each month at {Number(refs).toLocaleString()} referrals.</> : undefined}
              assumptions={['4 min with Harmony', '84% handled fully', '160 working hours a month']} />
          </Piece>
        </Cell>

        <Cell span={6}>
          <ListPiece title="Intake inbox" icon="inbox" actions={<span className="k-count">6 new</span>} items={[
            { id: 'i1', kind: 'fax', what: 'Referral · Dr. Patel Pulmonology', tag: 'Referral', when: '2m' },
            { id: 'i2', kind: 'email', what: 'Infusion order · IVIG 2 g/kg', tag: 'Order', when: '4m' },
            { id: 'i3', kind: 'portal', what: 'Records request · MRI lumbar spine', tag: 'Records', when: '9m' },
            { id: 'i4', kind: 'fax', what: 'Signed order · home oxygen', tag: 'Documents', when: '12m' },
          ]} rowIcon={(i: any) => i.kind} rowTitle={(i: any) => i.what} pill={(i: any) => ({ tone: 'accent', label: i.tag })} when={(i: any) => i.when}
            status={<><b>Triage agent</b> routed 6 items to 3 queues.</>} updated="just now" />
        </Cell>
        <Cell span={6}>
          <Piece title="Go-live progress" icon="target" scope="All onboarding customers" status={<>One customer is onboarding.</>}>
            <div style={{ display: 'grid', gap: 18 }}>
              <Progress label="Ostrander Sleep & Oxygen" value={2} max={5} />
              <Progress label="Field mapping, all customers" value={7} max={8} />
              <Progress label="Payer portal logins" value={6} max={9} />
            </div>
          </Piece>
        </Cell>
      </Grid>

      <h2 className="k-title" style={{ margin: '40px 0 4px' }}>Every state</h2>
      <p className="muted" style={{ margin: '0 0 16px' }}>Each data piece has the same four states, said in plain words.</p>
      <Grid>
        <Cell span={3}><TablePiece title="Loading" columns={[{ key: 'a', label: 'Customer' }]} rows={[]} state={{ loading: true }} /></Cell>
        <Cell span={3}><TablePiece title="Nothing yet" columns={[{ key: 'a', label: 'Customer' }]} rows={[]} state={{ empty: { title: 'No referrals yet.', detail: 'They’ll appear here as faxes arrive.' } }} /></Cell>
        <Cell span={3}><TablePiece title="No match" columns={[{ key: 'a', label: 'Customer' }]} rows={[]} state={{ empty: { title: 'Nothing matches these filters.', icon: 'search', action: { label: 'Clear filters', onClick: () => {} } } }} /></Cell>
        <Cell span={3}><TablePiece title="Error" columns={[{ key: 'a', label: 'Customer' }]} rows={[]} state={{ error: { message: 'Couldn’t load referrals.', retry: () => {} } }} /></Cell>
        <Cell span={3}><NumberPiece title="No data" label="Share of orders" value={null} caption="This customer has no orders yet" /></Cell>
        <Cell span={3}><QueuePiece title="Queue done" rows={[]} renderDetail={() => null} /></Cell>
        <Cell span={3}><ResultPiece title="Before inputs" value={null} /></Cell>
        <Cell span={3}><Piece title="No access" state={{ empty: { icon: 'lock', title: 'You don’t have access to this data.', detail: 'It’s limited to the teams that work with referrals.' } }} /></Cell>
      </Grid>
    </App>
  );
}
