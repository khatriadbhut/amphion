-- Amphion builder database: foundations.
-- Apps own their data; versions are immutable snapshots of an app's design and code.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,                       -- role at the company, e.g. "Implementation lead"
  groups TEXT NOT NULL DEFAULT '[]',         -- JSON array of directory groups
  is_admin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,                       -- random, sent only as an HttpOnly cookie on the builder host
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE apps (
  id TEXT PRIMARY KEY,                       -- stable for the app's whole life
  title TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  draft_version_id TEXT,                     -- what editors see; restore moves this pointer
  published_version_id TEXT,                 -- what users see; changes only on Publish
  revision INTEGER NOT NULL DEFAULT 0,       -- bumps on every change; stale writes are rejected
  data_schema_version INTEGER NOT NULL DEFAULT 1,
  access TEXT NOT NULL DEFAULT '{"use":[],"edit":[]}', -- JSON: directory groups / user ids
  archived INTEGER NOT NULL DEFAULT 0,
  -- a pointer can only name one of THIS app's versions
  FOREIGN KEY (id, draft_version_id) REFERENCES versions(app_id, id),
  FOREIGN KEY (id, published_version_id) REFERENCES versions(app_id, id)
);

CREATE TABLE versions (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps(id),
  n INTEGER NOT NULL,                        -- 1, 2, 3… per app
  parent_id TEXT,                            -- the version this change was made on
  based_on_id TEXT,                          -- set when the parent was a restored older version
  kind TEXT NOT NULL CHECK (kind IN ('generate','edit','manual','layout','data_migration')),
  prompt TEXT,                               -- what the person asked for (null for hand edits)
  summary TEXT NOT NULL,                     -- one line shown in the versions list
  spec TEXT NOT NULL,                        -- JSON app format (layout + pieces + logic + data shape)
  source TEXT NOT NULL,                      -- generated React source
  bundle TEXT NOT NULL,                      -- compiled JavaScript served to the sealed frame
  data_schema TEXT NOT NULL DEFAULT '{}',    -- JSON: collections and fields this version expects
  data_schema_version INTEGER NOT NULL,
  health TEXT NOT NULL DEFAULT 'unchecked' CHECK (health IN ('unchecked','ok','crashed')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  meta TEXT NOT NULL DEFAULT '{}',           -- JSON: timings, AI calls, repairs
  UNIQUE (app_id, n),
  UNIQUE (app_id, id),
  -- ancestry never crosses apps
  FOREIGN KEY (app_id, parent_id) REFERENCES versions(app_id, id),
  FOREIGN KEY (app_id, based_on_id) REFERENCES versions(app_id, id)
);

-- Versions never change once saved (only their crash-check health can be recorded).
-- (recursive_triggers is ON for every connection, so INSERT OR REPLACE also hits the delete guard.)
CREATE TRIGGER versions_are_immutable
BEFORE UPDATE OF id, app_id, n, parent_id, based_on_id, kind, prompt, summary, spec, source, bundle,
                 data_schema, data_schema_version, created_by, created_at, meta ON versions
BEGIN
  SELECT RAISE(ABORT, 'versions are immutable');
END;

CREATE TRIGGER versions_are_never_deleted
BEFORE DELETE ON versions
BEGIN
  SELECT RAISE(ABORT, 'versions are never deleted');
END;

CREATE TABLE messages (                      -- the refine-by-chat thread of each app
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps(id),
  role TEXT NOT NULL CHECK (role IN ('person','amphion')),
  text TEXT NOT NULL,
  version_id TEXT REFERENCES versions(id),   -- the version this message produced, if any
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE app_data (                      -- what people type into apps; belongs to the app, not a version
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps(id),
  collection TEXT NOT NULL,
  row TEXT NOT NULL,                         -- JSON
  rev INTEGER NOT NULL DEFAULT 1,
  is_sample INTEGER NOT NULL DEFAULT 0,      -- drafts use sample rows
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL
);
CREATE INDEX app_data_by_collection ON app_data(app_id, collection, is_sample);

CREATE TABLE ai_calls (                      -- every model call: timing, tokens, cost; never content
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,                  -- groups the calls of one person request
  app_id TEXT,
  purpose TEXT NOT NULL,                     -- plan, build, custom_piece, repair, keeper
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved','ok','failed')),
  reserved_usd REAL NOT NULL,                -- worst-case cost held before sending
  cost_usd REAL,                             -- actual cost once settled
  input_tokens INTEGER,
  cached_tokens INTEGER,
  output_tokens INTEGER,                     -- includes thinking tokens
  ms INTEGER,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX ai_calls_by_request ON ai_calls(request_id);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL                        -- JSON
);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  user_id TEXT,
  app_id TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}'          -- JSON; never patient details
);
CREATE INDEX audit_by_app ON audit_log(app_id, at);
