-- A prospect link pins one immutable published design and only explicitly selected frozen data.
CREATE TABLE prospect_links (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  prospect_name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  token TEXT NOT NULL UNIQUE, -- bearer address retained so editors can copy an existing link
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  preview INTEGER NOT NULL DEFAULT 0 CHECK (preview IN (0,1)),
  FOREIGN KEY (app_id, version_id) REFERENCES versions(app_id, id)
);
CREATE INDEX prospect_links_by_app ON prospect_links(app_id, created_at);

CREATE TABLE prospect_snapshots (
  link_id TEXT NOT NULL REFERENCES prospect_links(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('collection','query')),
  name TEXT NOT NULL,
  params TEXT NOT NULL DEFAULT '{}',
  payload TEXT NOT NULL, -- JSON: frozen rows (and query column metadata); no unselected sources
  PRIMARY KEY (link_id, source_id)
);

CREATE TABLE prospect_opens (
  id TEXT PRIMARY KEY,
  link_id TEXT NOT NULL REFERENCES prospect_links(id),
  at TEXT NOT NULL
);
CREATE INDEX prospect_opens_by_link ON prospect_opens(link_id, at);
