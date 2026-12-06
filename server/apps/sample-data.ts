// OUR fake-data generator for app collections (locked harness item 6): drafts use made-up rows driven by
// the field types and hints — never rows written by the model, so real-looking patient data can't appear.
// Deterministic per app (seeded), patient-detail fields are obviously fake ("DEMO …").

import { faker } from '@faker-js/faker';
import type { AppSpec } from '../../shared/app-spec.js';

/** Plain, realistic intake notes (never lorem ipsum: sample text must read like the real thing). */
const NOTES = [
  'Called the clinic; they will re-send the signed order today.', 'Face-to-face note is from 2025, asked for a current one.',
  'Member ID on the fax does not match the card, checking with the payer.', 'Portal was down this morning, retry after lunch.',
  'Patient asked for a call after 3 pm.', 'Waiting on the sleep study pages, only page 1 came through.',
  'Prior auth submitted, decision expected Thursday.', 'Duplicate of yesterday’s referral, kept the newer one.', '',
];
const STAFF = ['Maya Okafor', 'Tom Reyes', 'Lena Fischer', 'Raj Mehta', 'Inés Duarte', 'Kai Lindqvist', 'Priya Natarajan', 'Diego Salas'];
const CLOCK = Date.parse('2026-12-04T17:00:00Z');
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
