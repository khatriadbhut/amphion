// Sample rows for drafts. Two sources (item 6, AMENDED 2026-12-06 by the owner: "AI seed rows, guarded"):
//   • seed rows: values supplied by the person or examples written by the model, used through guardSeedRows();
//   • OUR fake-data generator (below): driven by field types and hints, deterministic per app.
// Patient-detail and person fields always come from our generator ("DEMO …"), never from the model.

import { faker } from '@faker-js/faker';
import type { AppSpec } from '../../shared/app-spec.js';
import { SpecError } from './generator.js';
/** Rows a person types or pastes become draft rows; cap them so a huge paste cannot bloat a draft (Claude, 10 Dec). */
const MAX_PROVIDED_ROWS = 500;

/** Plain, realistic intake notes (never lorem ipsum: sample text must read like the real thing). */
const NOTES = [
  'Called the clinic; they will re-send the signed order today.', 'Face-to-face note is from 2025, asked for a current one.',
  'Member ID on the fax does not match the card, checking with the payer.', 'Portal was down this morning, retry after lunch.',
  'Patient asked for a call after 3 pm.', 'Waiting on the sleep study pages, only page 1 came through.',
  'Prior auth submitted, decision expected Thursday.', 'Duplicate of yesterday’s referral, kept the newer one.', '',
];
const STAFF = ['Maya Okafor', 'Tom Reyes', 'Lena Fischer', 'Raj Mehta', 'Inés Duarte', 'Kai Lindqvist', 'Priya Natarajan', 'Diego Salas'];
/** The data clock: "now" for every draft's sample rows and for ctx.today. */
export const DATA_CLOCK = '2026-12-04T17:00:00Z';
const CLOCK = Date.parse(DATA_CLOCK);
const DAY = 86_400_000;

function seedOf(s: string) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export function sampleRows(spec: AppSpec, appId: string): Record<string, Record<string, unknown>[]> {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const c of spec.collections) {
    faker.seed(seedOf(`${appId}:${c.id}`));
    out[c.id] = Array.from({ length: c.sampleRows }, (_, i) => Object.fromEntries(c.fields.map((f) => [f.id, value(f, i)])));
  }
  return out;
}

export function fillSampleFields(appId: string, collection: string, fields: AppSpec['collections'][number]['fields'],
  row: Record<string, unknown>, index: number): Record<string, unknown> {
  const missing = fields.filter(f => !Object.hasOwn(row, f.id));
  if (!missing.length) return row;
  faker.seed(seedOf(`${appId}:${collection}:added_fields:${index}`));
  return { ...row, ...Object.fromEntries(missing.map(f => [f.id, value(f, index)])) };
}

function value(f: AppSpec['collections'][number]['fields'][number], i: number): unknown {
  const hint = `${f.id} ${f.label} ${f.sampleHint ?? ''}`.toLowerCase();
  switch (f.type) {
    case 'select': return f.options?.length ? faker.helpers.arrayElement(f.options) : null;
    case 'boolean': return faker.datatype.boolean({ probability: 0.4 });
    case 'number': return /minute/.test(hint) ? faker.number.int({ min: 2, max: 45 }) : /day/.test(hint) ? faker.number.int({ min: 0, max: 30 }) : faker.number.int({ min: 1, max: 400 });
    case 'money': return faker.number.int({ min: 50, max: 25_000 });
    case 'percent': return faker.number.float({ min: 5, max: 98, fractionDigits: 1 });
    case 'date': return new Date(CLOCK + faker.number.int({ min: -20, max: 25 }) * DAY).toISOString().slice(0, 10);
    case 'datetime': return new Date(CLOCK - faker.number.int({ min: 5, max: 60 * 24 * 5 }) * 60_000).toISOString();
    case 'person': return faker.helpers.arrayElement(STAFF);
    case 'email': return `${faker.internet.username().toLowerCase()}@example.invalid`;
    case 'phone': return `555-01${String(faker.number.int({ min: 0, max: 99 })).padStart(2, '0')}`;
  }
  // text / longtext
  if (f.patientDetail && /name|patient/.test(hint)) return `DEMO ${faker.person.firstName()} ${faker.person.lastName()}`;
  if (f.patientDetail && /member|insurance id/.test(hint)) return `SYN-${faker.string.alphanumeric({ length: 9, casing: 'upper' })}`;
  if (f.patientDetail && /birth|dob/.test(hint)) return new Date(CLOCK - faker.number.int({ min: 30, max: 90 }) * 365 * DAY).toISOString().slice(0, 10);
  if (/customer|company|account|practice|clinic/.test(hint)) return faker.helpers.arrayElement(['Alderbrook Home Medical', 'Larkspur Infusion Partners', 'Quillfield Respiratory', 'Corriveau Home Infusion', 'Tallowmere Medical Supply']);
  if (/payer|insurer|plan/.test(hint)) return faker.helpers.arrayElement(['Aetna Commercial', 'UnitedHealthcare Medicare Advantage', 'Humana Medicare Advantage', 'State Medicaid', 'Cigna']);
  if (/owner|assignee|rep|reviewer/.test(hint)) return faker.helpers.arrayElement(STAFF);
  if (/portal/.test(hint)) return faker.helpers.arrayElement(['Availity', 'UnitedHealthcare Provider Portal', 'myCGS', 'Noridian Medicare Portal', 'CignaforHCP']);
  if (/item|hcpcs|code/.test(hint)) return faker.helpers.arrayElement(['E0601 CPAP device', 'E1390 Oxygen concentrator', 'K0001 Standard wheelchair', 'J1569 Immune globulin', 'L1832 Knee orthosis']);
  if (/task|step/.test(hint)) return faker.helpers.arrayElement(['Fax forwarding set up', 'Test fax received', 'Field mapping checked', 'Portal logins working', 'Go-live call booked', 'Staff trained', 'First live referral processed']);
  if (/note|comment|blocker|reason/.test(hint)) return faker.helpers.arrayElement(NOTES);
  if (/name/.test(hint)) return faker.company.name();
  return f.type === 'longtext' ? faker.helpers.arrayElement(NOTES) : faker.helpers.arrayElement(['Follow up', 'Ready', 'In progress', 'Needs review', 'On hold', 'Booked']);
}


// ---------------------------------------------------------------- the guard for model-written seed rows
/** Patient-identifier patterns: any hit in a collection's seed text makes that collection fall back to our generator. */
export const IDENTIFIER_PATTERNS: [string, RegExp][] = [
  ['date of birth', /\b(dob|d\.o\.b\.?|date of birth|born( on)?)\b[^.]{0,20}\d/i],
  // an ID contains a digit: "Medicare Advantage" (a plan name) must not trip this (tuning run, PA cheat sheet)
  ['member or record id', /\b(member|mrn|medicare|medicaid|subscriber|policy)\s*(id|#|no\.?|number)?\s*[:#]?\s*(?=[a-z0-9-]*\d)[a-z0-9-]{6,}\b/i],
  ['ssn', /\b\d{3}-\d{2}-\d{4}\b/],
  ['phone', /(\(\d{3}\)\s*|\b\d{3}[-. ])\d{3}[-. ]\d{4}\b/],
  ['email', /\b[\w.+-]+@[\w-]+\.[\w.]+\b/],
  ['titled name', /\b(?:[Mm]rs?|[Mm]s|[Mm]iss|[Dd]r)\.?\s+[A-Z][a-z]+/],
];

export interface SeedReport { collection: string; used: 'seed' | 'generator'; reason?: string }

/** Guard draft seeds. Invented examples can fall back to the generator; supplied rows are kept or sent to repair. */
export function guardSeedRows(spec: AppSpec, appId: string, seeds: { collection: string; rows: unknown[]; provided?: boolean }[]): { rows: Record<string, Record<string, unknown>[]>; report: SeedReport[] } {
  const generated = sampleRows(spec, appId);
  const rows: Record<string, Record<string, unknown>[]> = {};
  const report: SeedReport[] = [];
  for (const c of spec.collections) {
    const seed = seeds.find(s => s.collection === c.id);
    const provided = seed?.provided === true;
    const objects = (seed?.rows ?? []).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r));
    if (!provided && objects.length < 3) { rows[c.id] = generated[c.id]; report.push({ collection: c.id, used: 'generator', reason: objects.length ? 'too few seed rows' : 'no seed rows' }); continue; }
    const safe: Record<string, unknown>[] = [];
    const seen = new Set<string>();
    const identityFields = c.fields.filter(f => !f.patientDetail && f.type !== 'person');
    let hit: string | undefined;
    faker.seed(seedOf(`${appId}:${c.id}:seed`));
    objects.slice(0, provided ? MAX_PROVIDED_ROWS : 40).forEach((r, i) => {
      const row: Record<string, unknown> = {};
      for (const f of c.fields) {
        // patient details and people always come from our generator, whatever the model wrote
        if (f.patientDetail || f.type === 'person') { row[f.id] = value(f, i); continue; }
        const raw = Object.hasOwn(r, f.id) ? r[f.id] : undefined;
        const v = coerce(raw, f, provided);
        if (provided && v === null && raw !== undefined && raw !== null && raw !== '') {
          throw new SpecError([`sample rows for "${c.id}", row ${i + 1}, field "${f.id}": supply a valid ${f.type} value`]);
        }
        if (typeof v === 'string') for (const [name, re] of IDENTIFIER_PATTERNS) if (re.test(v)) hit ??= name;
        row[f.id] = v ?? null;
      }
      if (provided) { safe.push(row); return; }
      // Compare the normalized non-person values in schema order. Generated names
      // must not disguise repeated model rows (or make key order significant).
      const key = JSON.stringify(identityFields.map(f => row[f.id]));
      if (!seen.has(key)) { seen.add(key); safe.push(row); }
    });
    if (provided && hit) throw new SpecError([`sample rows for "${c.id}": seed text looked like a ${hit}; omit identifiers from sample rows`]);
    if (hit) { rows[c.id] = generated[c.id]; report.push({ collection: c.id, used: 'generator', reason: `seed text looked like a ${hit}` }); continue; }
    if (!provided && safe.length < 3) { rows[c.id] = generated[c.id]; report.push({ collection: c.id, used: 'generator', reason: 'too few unique seed rows' }); continue; }
    rows[c.id] = safe;
    report.push({ collection: c.id, used: 'seed' });
  }
  return { rows, report };
}

function coerce(v: unknown, f: AppSpec['collections'][number]['fields'][number], provided: boolean): unknown {
  if (v === null || v === undefined || (!provided && v === '')) return null;
  switch (f.type) {
    case 'select': return typeof v === 'string' && f.options?.includes(v) ? v : null;
    case 'boolean': return typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : null;
    case 'number': case 'money': case 'percent': {
      const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
      return Number.isFinite(n) ? n : null;
    }
    case 'date': return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v)) ? v.slice(0, 10) : null;
    case 'datetime': return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
    default:
      if (typeof v === 'string') return v.slice(0, f.type === 'longtext' ? 2000 : provided ? 500 : 200);
      return typeof v === 'number' ? String(v) : null;
  }
}
