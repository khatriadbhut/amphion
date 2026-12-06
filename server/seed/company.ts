// Generates the sample company database (data/company.db).
//   npm run seed           → NORMAL: 8 customers, 18 sites, ~5,000 referrals over 120 days
//   npm run seed:stress    → STRESS: ~25,000 referrals plus deliberate extremes
// Deterministic: fixed seed and fixed "today", so every run produces identical data.
// Patients are obviously fake ("DEMO …", SYN- IDs, example.invalid) and each carries a unique CANARY tag.

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { faker } from '@faker-js/faker';
import { companyDbPath } from '../config.js';
import {
  CUSTOMERS, DENIAL_REASONS, EXCEPTION_REASONS, ITEMS, PAYERS, PAYER_MIX, REVIEWERS, TZ_OFFSET_HOURS,
  type ItemDef, type PayerDef, type Vertical,
} from './catalog.js';

export const SEED = 20261206;
export const CLOCK = Date.parse('2026-12-04T17:00:00Z'); // the sample data's "now": a Friday, midday in the US
const DAY = 86_400_000;
const DAYS = 120;

export interface SeedOptions { stress?: boolean; file?: string }
export interface SeedResult { file: string; counts: Record<string, number> }

// ---------- deterministic randomness ----------
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateCompanyDb(opts: SeedOptions = {}): SeedResult {
  const stress = !!opts.stress;
  const file = opts.file ?? companyDbPath();
  const rnd = mulberry32(SEED + (stress ? 1 : 0));
  faker.seed(SEED + (stress ? 1 : 0));

  const chance = (p: number) => rnd() < p;
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const between = (lo: number, hi: number) => lo + rnd() * (hi - lo);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const weighted = <T,>(xs: readonly T[], w: (x: T) => number): T => {
    const total = xs.reduce((s, x) => s + w(x), 0);
    let r = rnd() * total;
    for (const x of xs) { r -= w(x); if (r <= 0) return x; }
    return xs[xs.length - 1];
  };
  const hex = (n: number) => Array.from({ length: n }, () => '0123456789ABCDEF'[int(0, 15)]).join('');
  const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const date = (ms: number) => iso(ms).slice(0, 10);
  const pad = (n: number, w = 5) => String(n).padStart(w, '0');

  // ---------- fresh database file (written to a temp file, then swapped in) ----------
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`]) fs.rmSync(f, { force: true });
  const db = new Database(tmp);
  db.pragma('journal_mode = OFF');
  db.pragma('synchronous = OFF');
  db.pragma('foreign_keys = ON');
  const schema = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'company-schema.sql'), 'utf8');
  db.exec(schema);

  const ins = (table: string, cols: string[]) =>
    db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`);
  const insCustomer = ins('customers', ['id', 'name', 'vertical', 'lifecycle', 'owner', 'monthly_fee', 'go_live_date', 'renewal_date']);
  const insSite = ins('customer_sites', ['id', 'customer_id', 'name', 'city', 'state', 'timezone', 'billing_system']);
  const insPayer = ins('payers', ['id', 'name', 'line_of_business', 'portal']);
  const insPatient = ins('patients', ['id', 'customer_id', 'name', 'dob', 'sex', 'phone', 'email', 'member_id', 'payer_id', 'canary', 'synthetic']);
  const insReferral = ins('referrals', ['id', 'customer_id', 'site_id', 'patient_id', 'payer_id', 'received_at', 'channel', 'urgency', 'intake_state', 'items', 'diagnosis', 'provider_name', 'provider_npi', 'pages', 'needs_pa', 'notes']);
  const insDoc = ins('documents', ['id', 'referral_id', 'type', 'received_at', 'pages', 'signature_state', 'ocr_confidence']);
  const insOrder = ins('orders', ['id', 'referral_id', 'customer_id', 'external_id', 'system', 'status', 'created_at', 'delivered_at', 'human_touched']);
  const insExc = ins('exceptions', ['id', 'referral_id', 'customer_id', 'reason', 'severity', 'status', 'owner', 'opened_at', 'resolved_at', 'resolution']);
  const insPa = ins('prior_auths', ['id', 'referral_id', 'customer_id', 'payer_id', 'item_code', 'status', 'auth_number', 'submitted_at', 'decision_at', 'valid_from', 'valid_to', 'units_requested', 'units_approved', 'units_used', 'denial_reason']);
  const insRun = ins('agent_runs', ['id', 'referral_id', 'customer_id', 'stage', 'outcome', 'started_at', 'ended_at', 'machine_minutes', 'human_minutes', 'human_touched']);
  const insUsage = ins('ai_usage', ['id', 'run_id', 'customer_id', 'provider', 'model', 'input_tokens', 'output_tokens', 'cost_usd', 'at']);

  const counts: Record<string, number> = {};
  const n = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);

  const run = db.transaction(() => {
    // ---------- payers ----------
    const payerIds = new Map<PayerDef, string>();
    PAYERS.forEach((p, i) => {
      const id = `pay_${pad(i + 1, 2)}`;
      payerIds.set(p, id);
      insPayer.run({ id, name: p.name, line_of_business: p.lob, portal: p.portal }); n('payers');
    });

    // ---------- customers & sites ----------
    const customers = CUSTOMERS.map((c, i) => {
      const profile = stress && i === 0 ? { ...c, weight: 0.6 } : c; // stress: one customer dominates
      const id = `cus_${pad(i + 1, 2)}`;
      insCustomer.run({
        id, name: c.name, vertical: c.vertical, lifecycle: c.lifecycle, owner: c.owner, monthly_fee: c.monthlyFee,
        go_live_date: date(CLOCK - c.goLiveDaysAgo * DAY), renewal_date: date(CLOCK + c.renewalInDays * DAY),
      }); n('customers');
      const sites = c.sites.map((s, j) => {
        const siteId = `site_${pad(i + 1, 2)}${j + 1}`;
        insSite.run({ id: siteId, customer_id: id, name: `${c.name.split(' ')[0]} ${s.name}`, city: s.city, state: s.state, timezone: s.tz, billing_system: c.billingSystem }); n('customer_sites');
        return { id: siteId, tz: s.tz };
      });
      return { id, profile, sites };
    });
    const totalWeight = customers.reduce((s, c) => s + c.profile.weight, 0);

    // ---------- day-level shape ----------
    const baseDaily = (stress ? 25_000 : 5_000) / (DAYS * 0.70); // ~80% effective days after weekends/holidays
    const holidays: Record<string, number> = { '2026-11-26': 0.12, '2026-11-27': 0.5, '2026-09-07': 0.2, '2026-10-12': 0.8 };
    const zeroDays = stress ? new Set(['2026-10-21', '2026-11-03', '2026-11-18']) : new Set<string>(); // stress: fax outages
    const portalOutageDay = '2026-11-12'; // exception spike: payer portal down most of the day

    let refN = 0, patN = 0, docN = 0, ordN = 0, excN = 0, paN = 0, runN = 0, useN = 0;
    const troubleAcc = new Map<string, number>();
    const usedTags = new Set<string>();
    const patientsByCustomer = new Map<string, { id: string; payer: PayerDef; payerId: string; canary: string }[]>();

    for (let d = DAYS - 1; d >= 0; d--) {
      const dayStart = Date.parse(date(CLOCK - d * DAY) + 'T00:00:00Z');
      const dayKey = date(dayStart);
      const dow = new Date(dayStart).getUTCDay();
      let dayFactor = dow === 0 ? 0.08 : dow === 6 ? 0.22 : 1;
      dayFactor *= holidays[dayKey] ?? 1;
      if (zeroDays.has(dayKey)) dayFactor = 0;
      const progress = 1 - d / (DAYS - 1); // 0 → 1 over the window

      for (const c of customers) {
        const p = c.profile;
        if (d > p.goLiveDaysAgo) continue; // not live yet
        const ramp = p.lifecycle === 'onboarding' ? Math.min(1, (p.goLiveDaysAgo - d) / p.goLiveDaysAgo + 0.2) : 1;
        const mean = baseDaily * (p.weight / totalWeight) * dayFactor * ramp * between(0.8, 1.2);
        const count = Math.max(0, Math.round(mean + between(-1, 1) * Math.sqrt(mean)));

        for (let k = 0; k < count; k++) {
          // received time: business hours local, morning-heavy
          const site = pick(c.sites);
          const localHour = Math.min(19.5, Math.max(6.5, 8 + Math.abs(between(-1, 1) + between(-1, 1)) * 3.2));
          const receivedMs = dayStart + (localHour - TZ_OFFSET_HOURS[site.tz]) * 3600_000 + int(0, 59) * 60_000;
          if (receivedMs > CLOCK) continue;
          const ageDays = (CLOCK - receivedMs) / DAY;

          // patient: mostly new, sometimes a returning patient of this customer
          const pool = patientsByCustomer.get(c.id) ?? [];
          let patient = pool.length > 20 && chance(0.12) ? pick(pool) : undefined;
          if (!patient) {
            patN++;
            const lob = weighted(Object.keys(PAYER_MIX[p.vertical]) as PayerDef['lob'][], (l) => PAYER_MIX[p.vertical][l]);
            const payer = pick(PAYERS.filter((x) => x.lob === lob));
            const sex = chance(0.52) ? 'F' : 'M';
            const first = faker.person.firstName(sex === 'F' ? 'female' : 'male');
            const last = faker.person.lastName();
            const longName = stress && chance(0.004);
            let tag = hex(10);
            while (usedTags.has(tag)) tag = hex(10);
            usedTags.add(tag);
            const canary = `CNRY-${tag}`; // the same tag sits in the name and the member ID, so any leak of either is caught
            const age = p.vertical === 'DME/HME' ? int(38, 92) : int(19, 84);
            const dob = date(CLOCK - age * 365.25 * DAY - int(0, 364) * DAY);
            const id = `pat_${pad(patN, 6)}`;
            insPatient.run({
              id, customer_id: c.id,
              name: `DEMO ${first} ${longName ? last + '-' + faker.person.lastName() + ' ' + faker.person.lastName() : last}-${tag}`,
              dob, sex, phone: `555-01${pad(int(0, 99), 2)}`, email: `demo.patient.${patN}@example.invalid`,
              member_id: payer.lob === 'Self-pay' ? `SYN-SELFPAY-${tag}` : `SYN-${tag}`,
              payer_id: payerIds.get(payer)!, canary, synthetic: 1,
            }); n('patients');
            patient = { id, payer, payerId: payerIds.get(payer)!, canary };
            pool.push(patient);
            patientsByCustomer.set(c.id, pool);
          }

          // items
          const catalog = ITEMS[p.vertical as Vertical];
          const primary: ItemDef = weighted(catalog, (x) => x.weight);
          const items = [primary];
          if (p.vertical === 'DME/HME' && primary.code === 'E0601' && chance(0.7)) items.push(catalog.find((x) => x.code === 'A7030')!);
          if (chance(0.08)) items.push(weighted(catalog, (x) => x.weight));
          const needsPa = items.some((it) => chance(it.paChance[patient!.payer.lob]));
          const urgent = chance(p.vertical === 'Infusion' ? 0.18 : 0.08);

          refN++;
          const refId = `ref_${pad(refN, 6)}`;
          const channel = weighted(['fax', 'email', 'portal'] as const, (x) => (x === 'fax' ? 0.82 : x === 'email' ? 0.1 : 0.08));

          // Does this referral need a person? Driven by the customer's automation rate (improving over
          // the window) and by how complex the referral is; problems then explain WHY a person stepped in.
          const autonomy = p.autonomyStart + (p.autonomyEnd - p.autonomyStart) * progress;
          const baseComplexity = items.length + (needsPa ? 1 : 0) + (urgent ? 0.5 : 0);
          // error diffusion (with jitter) keeps each customer's weekly rate close to its profile instead of coin-flip noise
          troubleAcc.set(c.id, (troubleAcc.get(c.id) ?? rnd()) + Math.min(0.95, (1 - autonomy) * (0.72 + 0.18 * baseComplexity)) + between(-0.2, 0.2));
          const trouble = troubleAcc.get(c.id)! >= 1;
          if (trouble) troubleAcc.set(c.id, troubleAcc.get(c.id)! - 1);
          const outage = dayKey === portalOutageDay && chance(0.7);
          type Reason = typeof EXCEPTION_REASONS[number];
          const reasonWeight: Record<Reason, number> = {
            'Missing clinical evidence': 26, 'Illegible field': 16, 'Missing signature': 12, 'Inactive coverage': 8,
            'Missing member ID': 7, 'Prior auth required': needsPa ? 14 : 0, 'Payer not matched': 5, 'Patient unreachable': 5,
            'Conflicting demographics': 4, 'Payer portal unavailable': 3, 'Duplicate referral': 2,
          };
          const reasonSet = new Set<Reason>();
          if (outage) reasonSet.add('Payer portal unavailable');
          if (trouble) {
            const k = (chance(0.65) ? 1 : chance(0.75) ? 2 : 3) + (outage ? 1 : 0);
            while (reasonSet.size < k) reasonSet.add(weighted(EXCEPTION_REASONS, (r) => reasonWeight[r]));
          }
          const reasons = [...reasonSet];

          // documents, consistent with the problems above
          const requiredDocs = ['standard written order', ...new Set(items.flatMap((it) => it.docs)), 'insurance card'];
          const missable = requiredDocs.filter((d) => d !== 'standard written order');
          const missing = reasonSet.has('Missing clinical evidence') && missable.length ? [pick(missable)] : [];
          const illegibleDoc = reasonSet.has('Illegible field') ? pick(requiredDocs.filter((d) => !missing.includes(d))) : '';
          const docsOut = requiredDocs.filter((type) => !missing.includes(type)).map((type) => ({
            type,
            sig: type === 'standard written order' ? (reasonSet.has('Missing signature') ? 'unsigned' : 'signed') : type.includes('note') || type === 'infusion prescription' ? 'signed' : 'n/a',
            conf: Math.round(between(type === illegibleDoc ? 0.48 : 0.87, type === illegibleDoc ? 0.78 : 0.995) * 1000) / 1000,
          }));
          const docPages = docsOut.map((doc) => doc.type === 'clinical note' || doc.type === 'face-to-face note' ? int(2, 9) : doc.type === 'sleep study' ? int(4, 14) : int(1, 3));
          const pages = docPages.reduce((s2, x) => s2 + x, 0);
          const complexity = baseComplexity + reasons.length;

          // ---------- one chronological lifecycle: intake → prior auth (if needed) → order ----------
          const lob = patient.payer.lob;
          const dropped = reasons.includes('Duplicate referral') || chance(0.04); // cancelled by the clinic or merged
          const touched = trouble || chance(0.03); // a few clean referrals still get a human look
          // when extraction, benefits check and any human review are finished
          const intakeDone = receivedMs + (between(0.05, 0.4) + (trouble ? between(2, 30) * p.exceptionRate : 0)) * 3600_000;

          let pa: undefined | { it: ItemDef; status: string; submitted: number; decision: number | null; requested: number; approvedUnits: number | null; validTo: number | null };
          if (needsPa && !dropped) {
            const it = items.find((x) => x.paChance[lob] > 0) ?? primary;
            const submitted = intakeDone + between(0.05, 1.5) * DAY;
            const decisionAt = submitted + (urgent ? between(0.5, 2) : between(1, 7) * (p.exceptionRate > 1.5 ? 1.4 : 1)) * DAY;
            let status: string, decision: number | null = null;
            if (submitted > CLOCK) status = 'draft';
            else if (decisionAt > CLOCK) status = chance(0.25) ? 'more_info' : chance(0.5) ? 'pending' : 'submitted';
            else {
              decision = decisionAt;
              status = weighted(['approved', 'partially_approved', 'denied', 'withdrawn'], (x) => ({ approved: 0.8, partially_approved: 0.07, denied: 0.11 * p.exceptionRate, withdrawn: 0.03 }[x]!));
            }
            const requested = int(it.units[0], it.units[1]);
            const approvedUnits = status === 'approved' ? requested : status === 'partially_approved' ? Math.round(requested * between(0.4, 0.8)) : null;
            let validTo = decision && approvedUnits ? decision + it.authDays * DAY : null;
            if (stress && validTo && chance(0.02)) validTo = Date.parse(date(CLOCK) + 'T23:59:00Z'); // expiring today
            pa = { it, status, submitted, decision, requested, approvedUnits, validTo };
          }
          const paCleared = !pa || pa.status === 'approved' || pa.status === 'partially_approved';
          const orderAt = paCleared ? Math.max(intakeDone, pa?.decision ?? 0) + between(0.1, touched ? 8 : 2) * 3600_000 : null;

          let state: string;
          if (CLOCK < intakeDone) state = ageDays < 0.04 ? pick(['received', 'extracting']) : trouble ? 'review' : 'bv_pending';
          else if (dropped) state = 'cancelled'; // cancellation lands when intake finishes
          else if (!paCleared) state = pa!.status === 'denied' || pa!.status === 'withdrawn' ? 'cancelled' : 'pa_pending';
          else if (orderAt! > CLOCK) state = 'ready';
          else state = 'order_created';

          const longNotes = stress && chance(0.01);
          const notes = [
            `Received by ${channel}; ${pages} pages.`,
            missing.length ? `Missing: ${missing.join(', ')}.` : 'All required documents present.',
            reasons.length ? `Flags: ${reasons.join('; ')}.` : '',
            `Patient ${patient.canary}.`,
            longNotes ? faker.lorem.paragraphs(int(8, 20)) : '',
          ].filter(Boolean).join(' ');

          insReferral.run({
            id: refId, customer_id: c.id, site_id: site.id, patient_id: patient.id, payer_id: patient.payerId,
            received_at: iso(receivedMs), channel, urgency: urgent ? 'urgent' : 'routine', intake_state: state,
            items: JSON.stringify(items.map((it) => ({ code: it.code, description: it.description, qty: it.units[0] > 1 ? int(it.units[0], it.units[1]) : 1 }))),
            diagnosis: pick(primary.diagnoses), provider_name: `Dr. ${faker.person.firstName()} ${faker.person.lastName()}`,
            provider_npi: `9${String(int(100_000_000, 999_999_999))}`, // real NPIs start with 1 or 2; 9 marks fictional
            pages, needs_pa: needsPa ? 1 : 0, notes,
          }); n('referrals');
          docsOut.forEach((doc, i) => {
            docN++;
            insDoc.run({ id: `doc_${pad(docN, 7)}`, referral_id: refId, type: doc.type, received_at: iso(receivedMs), pages: docPages[i], signature_state: doc.sig, ocr_confidence: doc.conf }); n('documents');
          });

          // exceptions: open until the step that clears them has happened
          for (const reason of reasons) {
            const opened = receivedMs + int(3, 40) * 60_000;
            if (opened > CLOCK) continue;
            excN++;
            // "Prior auth required" clears at the payer's decision (approved, denied or withdrawn); if the referral
            // was dropped before any submission, at intake; while the payer is still deciding it stays open
            let clearedAt: number | null = reason === 'Prior auth required' ? (pa ? pa.decision : intakeDone) : intakeDone;
            if (clearedAt !== null && clearedAt < opened) clearedAt = opened + int(5, 60) * 60_000;
            const open = clearedAt === null || clearedAt > CLOCK;
            insExc.run({
              id: `exc_${pad(excN, 6)}`, referral_id: refId, customer_id: c.id, reason,
              severity: reason === 'Inactive coverage' || reason === 'Missing signature' ? 'high' : reason === 'Payer portal unavailable' || reason === 'Duplicate referral' ? 'low' : 'medium',
              status: open ? 'open' : 'resolved', owner: open && chance(0.4) ? null : pick(REVIEWERS),
              opened_at: iso(opened), resolved_at: open ? null : iso(clearedAt!),
              resolution: open ? null : dropped ? (reason === 'Duplicate referral' ? 'Merged duplicate' : 'Referral cancelled')
                : reason === 'Prior auth required' && pa && !paCleared ? `Authorization ${pa.status}; referral cancelled`
                : ({ 'Missing signature': 'Clinic re-sent signed order', 'Missing clinical evidence': 'Clinic sent missing document', 'Inactive coverage': 'Coverage updated',
                     'Payer portal unavailable': 'Retried after portal recovered', 'Patient unreachable': 'Reached patient', 'Prior auth required': 'Authorization decided' } as Record<string, string>)[reason] ?? 'Corrected from source document',
            }); n('exceptions');
          }

          // agent runs + AI usage, following the same timeline
          const stagePlan: [string, number][] = [['triage', receivedMs], ['extraction', receivedMs + 60_000], ['bv', receivedMs + 5 * 60_000]];
          if (pa && pa.status !== 'draft') stagePlan.push(['pa', pa.submitted]);
          if (state === 'order_created') stagePlan.push(['order_entry', orderAt!]);
          for (const [stage, start] of stagePlan) {
            if (start > CLOCK) continue;
            runN++;
            const runId = `run_${pad(runN, 7)}`;
            const machine = Math.round(between(0.2, stage === 'extraction' ? 2.5 + pages * 0.15 : stage === 'pa' ? 6 : 1.5) * 100) / 100;
            const stageTouched = touched && (stage === 'extraction' || stage === 'bv' || chance(0.3));
            const human = stageTouched ? Math.round(between(2, 6 + complexity * 3) * 10) / 10 : 0;
            const failed = reasons.includes('Payer portal unavailable') && (stage === 'bv' || stage === 'pa') && chance(0.6);
            const end = Math.min(CLOCK, start + (machine + human) * 60_000);
            insRun.run({ id: runId, referral_id: refId, customer_id: c.id, stage, outcome: failed ? 'failed' : stageTouched ? 'needs_review' : 'completed', started_at: iso(start), ended_at: iso(end), machine_minutes: machine, human_minutes: human, human_touched: stageTouched ? 1 : 0 }); n('agent_runs');
            const calls = stage === 'extraction' ? int(1, 3) + Math.floor(pages / 6) : stage === 'pa' ? int(1, 2) : 1;
            for (let u = 0; u < calls; u++) {
              useN++;
              const large = stage === 'extraction' || stage === 'pa';
              const input = large ? int(3_000, 9_000) + pages * 1_200 : int(800, 2_500);
              const output = large ? int(400, 1_800) : int(80, 400);
              const cost = large ? input * 1.0e-6 + output * 5.0e-6 : input * 0.25e-6 + output * 1.25e-6;
              insUsage.run({ id: `use_${pad(useN, 7)}`, run_id: runId, customer_id: c.id, provider: 'model-vendor', model: large ? 'document-large' : 'routing-small', input_tokens: input, output_tokens: output, cost_usd: Math.round(cost * 1e6) / 1e6, at: iso(start) }); n('ai_usage');
            }
          }

          if (pa) {
            paN++;
            const elapsed = pa.decision ? Math.min(1, (CLOCK - pa.decision) / (pa.it.authDays * DAY)) : 0;
            insPa.run({
              id: `pa_${pad(paN, 6)}`, referral_id: refId, customer_id: c.id, payer_id: patient.payerId, item_code: pa.it.code, status: pa.status,
              auth_number: pa.approvedUnits ? `SYN-AUTH-${hex(8)}` : null,
              submitted_at: pa.status === 'draft' ? null : iso(pa.submitted), decision_at: pa.decision ? iso(pa.decision) : null,
              valid_from: pa.decision && pa.approvedUnits ? date(pa.decision) : null, valid_to: pa.validTo ? date(pa.validTo) : null,
              units_requested: pa.requested, units_approved: pa.approvedUnits,
              units_used: pa.approvedUnits && state === 'order_created' ? Math.min(pa.approvedUnits, Math.round(pa.approvedUnits * elapsed * between(0.6, 1.05))) : pa.approvedUnits ? 0 : null,
              denial_reason: pa.status === 'denied' ? (stress && chance(0.1) ? pick(DENIAL_REASONS) + '. ' + faker.lorem.paragraph(6) : pick(DENIAL_REASONS)) : null,
            }); n('prior_auths');
          }

          if (state === 'order_created') {
            ordN++;
            const created = orderAt!;
            const ageOrder = (CLOCK - created) / DAY;
            const status = chance(0.02) ? 'cancelled' : ageOrder > 30 ? 'closed' : ageOrder > 6 ? weighted(['delivered', 'closed'], (x) => (x === 'delivered' ? 0.7 : 0.3)) : weighted(['draft', 'on_hold', 'ready', 'scheduled', 'delivered'], (x) => ({ draft: 0.1, on_hold: 0.12, ready: 0.25, scheduled: 0.3, delivered: 0.23 }[x]!));
            const deliveredAt = status === 'delivered' || status === 'closed' ? created + between(0.5, 5) * DAY : null;
            insOrder.run({ id: `ord_${pad(ordN, 6)}`, referral_id: refId, customer_id: c.id, external_id: `${p.billingSystem.slice(0, 2).toUpperCase()}-${int(100000, 999999)}`, system: p.billingSystem,
              status: deliveredAt && deliveredAt > CLOCK ? 'scheduled' : status, created_at: iso(created), delivered_at: deliveredAt && deliveredAt <= CLOCK ? iso(deliveredAt) : null, human_touched: touched ? 1 : 0 }); n('orders');
          }
        }
      }
    }
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('seed', String(SEED));
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('mode', stress ? 'stress' : 'normal');
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('clock', iso(CLOCK));
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('note', 'Fictional sample data. Patients are fake (DEMO names, SYN- IDs) and carry CANARY tags for leak tests.');
  });
  run();
  db.close();
  for (const f of [`${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
  fs.renameSync(tmp, file);
  // Drafts read a separate sample copy (real data meets a new design only at Publish). Here both are fictional.
  if (!opts.file) fs.copyFileSync(file, file.replace(/\.db$/, '-sample.db'));
  return { file, counts };
}

// CLI
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const stress = process.argv.includes('--stress');
  const started = Date.now();
  const { file, counts } = generateCompanyDb({ stress });
  console.log(`Sample company database (${stress ? 'STRESS' : 'NORMAL'}) → ${path.relative(process.cwd(), file)} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  for (const [k, v] of Object.entries(counts)) console.log(`  ${k.padEnd(15)} ${v.toLocaleString()}`);
}
