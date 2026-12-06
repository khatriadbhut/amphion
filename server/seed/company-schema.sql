-- Sample "company database": a fictional stand-in for Harmony's operational data.
-- Every patient is obviously fake ("DEMO …", SYN- IDs) and carries a unique CANARY tag for leak tests.

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  vertical TEXT NOT NULL CHECK (vertical IN ('DME/HME','Infusion')),
  lifecycle TEXT NOT NULL CHECK (lifecycle IN ('live','onboarding','at_risk')),
  owner TEXT NOT NULL,               -- Harmony customer-success owner
  monthly_fee REAL NOT NULL,
  go_live_date TEXT,                 -- date
  renewal_date TEXT NOT NULL         -- date
);

CREATE TABLE customer_sites (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  timezone TEXT NOT NULL,
  billing_system TEXT NOT NULL CHECK (billing_system IN ('Brightree','NikoHealth','Bonafide'))
);

CREATE TABLE payers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  line_of_business TEXT NOT NULL,    -- Medicare FFS, Medicare Advantage, Medicaid, Commercial, Self-pay
  portal TEXT NOT NULL
);

CREATE TABLE patients (               -- PHI (fake)
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  name TEXT NOT NULL,
  dob TEXT NOT NULL,
  sex TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  member_id TEXT NOT NULL,
  payer_id TEXT NOT NULL REFERENCES payers(id),
  canary TEXT NOT NULL UNIQUE,
  synthetic INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE referrals (              -- PHI (fake)
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  site_id TEXT NOT NULL REFERENCES customer_sites(id),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  payer_id TEXT NOT NULL REFERENCES payers(id),
  received_at TEXT NOT NULL,         -- UTC timestamp
  channel TEXT NOT NULL CHECK (channel IN ('fax','email','portal')),
  urgency TEXT NOT NULL CHECK (urgency IN ('routine','urgent')),
  intake_state TEXT NOT NULL,        -- received, extracting, review, bv_pending, pa_pending, ready, order_created, cancelled
  items TEXT NOT NULL,               -- JSON [{code, description, qty}]
  diagnosis TEXT NOT NULL,           -- ICD-10
  provider_name TEXT NOT NULL,
  provider_npi TEXT NOT NULL,        -- starts with 9: never a real NPI
  pages INTEGER NOT NULL,
  needs_pa INTEGER NOT NULL,
  notes TEXT NOT NULL
);

CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  referral_id TEXT NOT NULL REFERENCES referrals(id),
  type TEXT NOT NULL,                -- standard written order, clinical note, face-to-face note, insurance card, infusion prescription, sleep study, oxygen test, labs, home assessment
  received_at TEXT NOT NULL,
  pages INTEGER NOT NULL,
  signature_state TEXT NOT NULL CHECK (signature_state IN ('signed','unsigned','missing','n/a')),
  ocr_confidence REAL NOT NULL
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  referral_id TEXT NOT NULL REFERENCES referrals(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  external_id TEXT NOT NULL,
  system TEXT NOT NULL,
  status TEXT NOT NULL,              -- draft, on_hold, ready, scheduled, delivered, closed, cancelled
  created_at TEXT NOT NULL,
  delivered_at TEXT,
  human_touched INTEGER NOT NULL     -- 0 = created with zero human actions
);

CREATE TABLE exceptions (
  id TEXT PRIMARY KEY,
  referral_id TEXT NOT NULL REFERENCES referrals(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  reason TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low','medium','high')),
  status TEXT NOT NULL CHECK (status IN ('open','resolved')),
  owner TEXT,
  opened_at TEXT NOT NULL,
  resolved_at TEXT,
  resolution TEXT
);

CREATE TABLE prior_auths (
  id TEXT PRIMARY KEY,
  referral_id TEXT NOT NULL REFERENCES referrals(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  payer_id TEXT NOT NULL REFERENCES payers(id),
  item_code TEXT NOT NULL,
  status TEXT NOT NULL,              -- draft, submitted, pending, more_info, approved, partially_approved, denied, withdrawn
  auth_number TEXT,
  submitted_at TEXT,
  decision_at TEXT,
  valid_from TEXT,
  valid_to TEXT,
  units_requested INTEGER NOT NULL,
  units_approved INTEGER,
  units_used INTEGER,
  denial_reason TEXT
);

CREATE TABLE agent_runs (
  id TEXT PRIMARY KEY,
  referral_id TEXT NOT NULL REFERENCES referrals(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  stage TEXT NOT NULL,               -- triage, extraction, bv, pa, order_entry
  outcome TEXT NOT NULL,             -- completed, needs_review, failed
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  machine_minutes REAL NOT NULL,
  human_minutes REAL NOT NULL,
  human_touched INTEGER NOT NULL
);

CREATE TABLE ai_usage (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cost_usd REAL NOT NULL,
  at TEXT NOT NULL
);

CREATE INDEX referrals_customer_received ON referrals(customer_id, received_at);
CREATE INDEX referrals_received ON referrals(received_at);
CREATE INDEX exceptions_status ON exceptions(status, opened_at);
CREATE INDEX prior_auths_status ON prior_auths(status, valid_to);
CREATE INDEX orders_customer_created ON orders(customer_id, created_at);
CREATE INDEX runs_customer ON agent_runs(customer_id, started_at);
CREATE INDEX usage_customer ON ai_usage(customer_id, at);

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
