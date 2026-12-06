// Reference values for the sample company database.
// Item codes are real HCPCS / J-codes; payers are real insurer names; every customer, site,
// provider and patient is FICTIONAL. Sources: docs/research/sample-database.md.

export type Vertical = 'DME/HME' | 'Infusion';

export interface CustomerProfile {
  name: string;
  vertical: Vertical;
  lifecycle: 'live' | 'onboarding' | 'at_risk';
  owner: string;            // Harmony customer-success owner (fictional staff)
  monthlyFee: number;
  weight: number;           // share of referral volume
  exceptionRate: number;    // relative likelihood of problems
  autonomyStart: number;    // share of orders with zero human actions, 120 days ago
  autonomyEnd: number;      // … and today
  billingSystem: 'Brightree' | 'NikoHealth' | 'Bonafide';
  goLiveDaysAgo: number;
  renewalInDays: number;
  sites: { name: string; city: string; state: string; tz: string }[];
}

export const CUSTOMERS: CustomerProfile[] = [
  { name: 'Alderbrook Home Medical', vertical: 'DME/HME', lifecycle: 'live', owner: 'Lena Fischer', monthlyFee: 18500, weight: 0.27, exceptionRate: 0.9, autonomyStart: 0.52, autonomyEnd: 0.68, billingSystem: 'Brightree', goLiveDaysAgo: 410, renewalInDays: 210,
    sites: [{ name: 'Columbus', city: 'Columbus', state: 'OH', tz: 'America/New_York' }, { name: 'Dayton', city: 'Dayton', state: 'OH', tz: 'America/New_York' }, { name: 'Lexington', city: 'Lexington', state: 'KY', tz: 'America/New_York' }] },
  { name: 'Quillfield Respiratory', vertical: 'DME/HME', lifecycle: 'live', owner: 'Lena Fischer', monthlyFee: 9200, weight: 0.13, exceptionRate: 1.0, autonomyStart: 0.47, autonomyEnd: 0.61, billingSystem: 'Brightree', goLiveDaysAgo: 300, renewalInDays: 95,
    sites: [{ name: 'Tulsa', city: 'Tulsa', state: 'OK', tz: 'America/Chicago' }, { name: 'Wichita', city: 'Wichita', state: 'KS', tz: 'America/Chicago' }] },
  { name: 'Brackenmoor Mobility', vertical: 'DME/HME', lifecycle: 'at_risk', owner: 'Owen Castell', monthlyFee: 7400, weight: 0.10, exceptionRate: 1.9, autonomyStart: 0.41, autonomyEnd: 0.39, billingSystem: 'NikoHealth', goLiveDaysAgo: 220, renewalInDays: 38,
    sites: [{ name: 'Phoenix', city: 'Phoenix', state: 'AZ', tz: 'America/Phoenix' }, { name: 'Tucson', city: 'Tucson', state: 'AZ', tz: 'America/Phoenix' }] },
  { name: 'Larkspur Infusion Partners', vertical: 'Infusion', lifecycle: 'live', owner: 'Owen Castell', monthlyFee: 15800, weight: 0.15, exceptionRate: 1.0, autonomyStart: 0.38, autonomyEnd: 0.55, billingSystem: 'Bonafide', goLiveDaysAgo: 360, renewalInDays: 160,
    sites: [{ name: 'Denver', city: 'Denver', state: 'CO', tz: 'America/Denver' }, { name: 'Aurora', city: 'Aurora', state: 'CO', tz: 'America/Denver' }, { name: 'Boulder', city: 'Boulder', state: 'CO', tz: 'America/Denver' }] },
  { name: 'Wrenhaven Infusion Care', vertical: 'Infusion', lifecycle: 'at_risk', owner: 'Lena Fischer', monthlyFee: 6900, weight: 0.08, exceptionRate: 1.7, autonomyStart: 0.36, autonomyEnd: 0.37, billingSystem: 'Bonafide', goLiveDaysAgo: 190, renewalInDays: 52,
    sites: [{ name: 'Sacramento', city: 'Sacramento', state: 'CA', tz: 'America/Los_Angeles' }, { name: 'Fresno', city: 'Fresno', state: 'CA', tz: 'America/Los_Angeles' }] },
  { name: 'Tallowmere Medical Supply', vertical: 'DME/HME', lifecycle: 'live', owner: 'Owen Castell', monthlyFee: 8100, weight: 0.12, exceptionRate: 0.8, autonomyStart: 0.55, autonomyEnd: 0.70, billingSystem: 'Brightree', goLiveDaysAgo: 520, renewalInDays: 300,
    sites: [{ name: 'Raleigh', city: 'Raleigh', state: 'NC', tz: 'America/New_York' }, { name: 'Durham', city: 'Durham', state: 'NC', tz: 'America/New_York' }] },
  { name: 'Corriveau Home Infusion', vertical: 'Infusion', lifecycle: 'live', owner: 'Lena Fischer', monthlyFee: 7600, weight: 0.10, exceptionRate: 1.1, autonomyStart: 0.40, autonomyEnd: 0.52, billingSystem: 'NikoHealth', goLiveDaysAgo: 250, renewalInDays: 130,
    sites: [{ name: 'Minneapolis', city: 'Minneapolis', state: 'MN', tz: 'America/Chicago' }, { name: 'St. Paul', city: 'Saint Paul', state: 'MN', tz: 'America/Chicago' }] },
  { name: 'Ostrander Sleep & Oxygen', vertical: 'DME/HME', lifecycle: 'onboarding', owner: 'Owen Castell', monthlyFee: 5200, weight: 0.05, exceptionRate: 1.4, autonomyStart: 0.30, autonomyEnd: 0.44, billingSystem: 'NikoHealth', goLiveDaysAgo: 24, renewalInDays: 340,
    sites: [{ name: 'Spokane', city: 'Spokane', state: 'WA', tz: 'America/Los_Angeles' }, { name: 'Boise', city: 'Boise', state: 'ID', tz: 'America/Boise' }] },
];

export const TZ_OFFSET_HOURS: Record<string, number> = {
  'America/New_York': -5, 'America/Chicago': -6, 'America/Denver': -7, 'America/Boise': -7,
  'America/Phoenix': -7, 'America/Los_Angeles': -8,
};

export interface PayerDef { name: string; lob: 'Medicare FFS' | 'Medicare Advantage' | 'Medicaid' | 'Commercial' | 'Self-pay'; portal: string }

export const PAYERS: PayerDef[] = [
  { name: 'Medicare DME MAC Jurisdiction A (Noridian)', lob: 'Medicare FFS', portal: 'Noridian Medicare Portal' },
  { name: 'Medicare DME MAC Jurisdiction B (CGS)', lob: 'Medicare FFS', portal: 'myCGS' },
  { name: 'Medicare DME MAC Jurisdiction C (CGS)', lob: 'Medicare FFS', portal: 'myCGS' },
  { name: 'Medicare DME MAC Jurisdiction D (Noridian)', lob: 'Medicare FFS', portal: 'Noridian Medicare Portal' },
  { name: 'Humana Medicare Advantage', lob: 'Medicare Advantage', portal: 'Availity' },
  { name: 'UnitedHealthcare Medicare Advantage', lob: 'Medicare Advantage', portal: 'UnitedHealthcare Provider Portal' },
  { name: 'Aetna Medicare Advantage', lob: 'Medicare Advantage', portal: 'Availity' },
  { name: 'State Medicaid', lob: 'Medicaid', portal: 'State Medicaid portal' },
  { name: 'Medicaid Managed Care (Centene)', lob: 'Medicaid', portal: 'Availity' },
  { name: 'UnitedHealthcare Commercial', lob: 'Commercial', portal: 'UnitedHealthcare Provider Portal' },
  { name: 'Aetna Commercial', lob: 'Commercial', portal: 'Availity' },
  { name: 'Cigna', lob: 'Commercial', portal: 'CignaforHCP' },
  { name: 'Blue Cross Blue Shield (Anthem)', lob: 'Commercial', portal: 'Availity' },
  { name: 'Self-pay', lob: 'Self-pay', portal: 'none' },
];

/** Payer mix by vertical (share of referrals), from the research (assumed, not Harmony data). */
export const PAYER_MIX: Record<Vertical, Record<PayerDef['lob'], number>> = {
  'DME/HME': { 'Medicare FFS': 0.30, 'Medicare Advantage': 0.35, Medicaid: 0.15, Commercial: 0.18, 'Self-pay': 0.02 },
  Infusion: { 'Medicare FFS': 0.20, 'Medicare Advantage': 0.20, Medicaid: 0.10, Commercial: 0.48, 'Self-pay': 0.02 },
};

export interface ItemDef {
  code: string;
  description: string;
  weight: number;
  diagnoses: string[];      // ICD-10
  docs: string[];           // required supporting documents besides the written order
  paChance: Record<PayerDef['lob'], number>;
  authDays: number;         // how long an approval stays valid
  units: [number, number];  // units requested per authorization (billing units)
}

const pa = (mcr: number, ma: number, mcd: number, com: number) => ({ 'Medicare FFS': mcr, 'Medicare Advantage': ma, Medicaid: mcd, Commercial: com, 'Self-pay': 0 });

export const ITEMS: Record<Vertical, ItemDef[]> = {
  'DME/HME': [
    { code: 'E0601', description: 'CPAP device', weight: 22, diagnoses: ['G47.33'], docs: ['sleep study', 'face-to-face note'], paChance: pa(0, 0.35, 0.3, 0.4), authDays: 90, units: [1, 13] },
    { code: 'A7030', description: 'Full face mask (CPAP)', weight: 10, diagnoses: ['G47.33'], docs: [], paChance: pa(0, 0.1, 0.1, 0.15), authDays: 180, units: [2, 4] },
    { code: 'E0470', description: 'BiPAP device without backup rate', weight: 5, diagnoses: ['G47.33', 'J96.11'], docs: ['sleep study', 'face-to-face note'], paChance: pa(0, 0.5, 0.4, 0.55), authDays: 90, units: [1, 13] },
    { code: 'E1390', description: 'Oxygen concentrator', weight: 16, diagnoses: ['J44.9', 'J96.11'], docs: ['oxygen test', 'face-to-face note'], paChance: pa(0, 0.25, 0.2, 0.3), authDays: 365, units: [12, 36] },
    { code: 'E0431', description: 'Portable gaseous oxygen system', weight: 6, diagnoses: ['J44.9'], docs: ['oxygen test'], paChance: pa(0, 0.25, 0.2, 0.3), authDays: 365, units: [12, 36] },
    { code: 'K0001', description: 'Standard wheelchair', weight: 8, diagnoses: ['R26.89', 'M62.81'], docs: ['face-to-face note'], paChance: pa(0, 0.2, 0.3, 0.3), authDays: 180, units: [1, 13] },
    { code: 'K0823', description: 'Power wheelchair, group 2 standard', weight: 4, diagnoses: ['G82.20', 'G35'], docs: ['face-to-face note', 'home assessment'], paChance: pa(1, 0.9, 0.9, 0.9), authDays: 180, units: [1, 1] },
    { code: 'E0260', description: 'Hospital bed, semi-electric', weight: 6, diagnoses: ['M62.81', 'I50.9'], docs: ['face-to-face note'], paChance: pa(0, 0.3, 0.4, 0.35), authDays: 180, units: [1, 13] },
    { code: 'E0143', description: 'Walker, folding, wheeled', weight: 9, diagnoses: ['R26.89', 'M17.11'], docs: [], paChance: pa(0, 0.05, 0.1, 0.1), authDays: 180, units: [1, 1] },
    { code: 'L1832', description: 'Knee orthosis, adjustable', weight: 7, diagnoses: ['M17.11', 'M23.91'], docs: ['clinical note'], paChance: pa(1, 0.6, 0.5, 0.6), authDays: 60, units: [1, 1] },
    { code: 'A4253', description: 'Blood glucose test strips (50)', weight: 7, diagnoses: ['E11.9', 'E11.65'], docs: [], paChance: pa(0, 0.05, 0.1, 0.1), authDays: 180, units: [3, 6] },
  ],
  Infusion: [
    { code: 'J1569', description: 'Immune globulin (Gammagard), 500 mg', weight: 20, diagnoses: ['D83.9', 'G61.81'], docs: ['infusion prescription', 'labs', 'clinical note'], paChance: pa(0.2, 0.85, 0.8, 0.95), authDays: 180, units: [480, 1680] },
    { code: 'J1561', description: 'Immune globulin (Gamunex-C), 500 mg', weight: 10, diagnoses: ['D83.9', 'G61.81'], docs: ['infusion prescription', 'labs', 'clinical note'], paChance: pa(0.2, 0.85, 0.8, 0.95), authDays: 180, units: [480, 1680] },
    { code: 'J1745', description: 'Infliximab, 10 mg', weight: 18, diagnoses: ['K50.90', 'M05.79', 'K51.90'], docs: ['infusion prescription', 'labs', 'clinical note'], paChance: pa(0.1, 0.8, 0.85, 0.95), authDays: 180, units: [200, 640] },
    { code: 'J1756', description: 'Iron sucrose, 1 mg', weight: 16, diagnoses: ['D50.9', 'N18.4'], docs: ['infusion prescription', 'labs'], paChance: pa(0, 0.4, 0.5, 0.6), authDays: 90, units: [500, 1000] },
    { code: 'J2350', description: 'Ocrelizumab, 1 mg', weight: 9, diagnoses: ['G35'], docs: ['infusion prescription', 'clinical note', 'labs'], paChance: pa(0.1, 0.9, 0.9, 0.95), authDays: 365, units: [600, 1200] },
    { code: 'J0129', description: 'Abatacept, 10 mg', weight: 8, diagnoses: ['M06.9', 'M05.79'], docs: ['infusion prescription', 'labs'], paChance: pa(0.1, 0.8, 0.85, 0.95), authDays: 180, units: [150, 300] },
  ],
};

export const EXCEPTION_REASONS = [
  'Illegible field',
  'Missing member ID',
  'Missing signature',
  'Payer not matched',
  'Inactive coverage',
  'Missing clinical evidence',
  'Prior auth required',
  'Payer portal unavailable',
  'Patient unreachable',
  'Duplicate referral',
  'Conflicting demographics',
] as const;

export const DENIAL_REASONS = [
  'Insufficient medical necessity documentation',
  'Incomplete submission: missing face-to-face note',
  'Benefit excluded under plan',
  'Non-preferred drug; step therapy required',
  'Site of care restriction',
  'Prescriber not enrolled with plan',
];

export const REVIEWERS = ['Tom Reyes', 'Priya Natarajan', 'Diego Salas', 'Hannah Okoro'];
