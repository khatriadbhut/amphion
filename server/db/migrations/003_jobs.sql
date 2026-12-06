CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  app_id TEXT REFERENCES apps(id),
  kind TEXT NOT NULL CHECK(kind IN ('create','change')),
  state TEXT NOT NULL,
  request TEXT NOT NULL,
  answers TEXT,
  pending_revision TEXT,
  error TEXT,
  budget TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  result TEXT,
  base_version_id TEXT,
  base_revision INTEGER
);
CREATE UNIQUE INDEX jobs_one_per_app ON jobs(app_id)
  WHERE app_id IS NOT NULL AND state NOT IN ('done','failed','cancelled');
CREATE TABLE job_events (
  job_id TEXT NOT NULL REFERENCES jobs(id),
  seq INTEGER NOT NULL,
  stage TEXT NOT NULL,
  text TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY(job_id, seq)
);
ALTER TABLE messages ADD COLUMN job_id TEXT REFERENCES jobs(id);
ALTER TABLE messages ADD COLUMN failed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN keeper_skipped INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN note TEXT NOT NULL DEFAULT '';
CREATE TABLE app_memory (
  app_id TEXT PRIMARY KEY REFERENCES apps(id),
  base_version_id TEXT,
  brief TEXT NOT NULL
);
-- Pending previews have no version and cannot grant saved-data access.
CREATE TABLE job_frames (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  revision_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  session_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL
);
