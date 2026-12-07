CREATE TABLE connection_sites (
  domain TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK(mode IN ('read', 'read_send')),
  secret TEXT NOT NULL DEFAULT '',
  approved INTEGER NOT NULL DEFAULT 0 CHECK(approved IN (0,1))
);
CREATE TABLE send_connections (
  id TEXT PRIMARY KEY,
  destination TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0 CHECK(approved IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE connection_controls (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  sends_enabled INTEGER NOT NULL DEFAULT 1 CHECK(sends_enabled IN (0,1))
);
INSERT INTO connection_controls(id) VALUES (1);
CREATE TABLE app_send_quotas (
  app_id TEXT PRIMARY KEY REFERENCES apps(id),
  per_hour INTEGER NOT NULL CHECK(per_hour BETWEEN 0 AND 10000)
);
CREATE TABLE app_site_usage (
  app_id TEXT NOT NULL REFERENCES apps(id),
  version_id TEXT NOT NULL REFERENCES versions(id),
  domain TEXT NOT NULL,
  PRIMARY KEY(app_id, version_id, domain)
);
CREATE TABLE site_requests (
  app_id TEXT NOT NULL REFERENCES apps(id),
  domain TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  PRIMARY KEY(app_id, domain)
);
CREATE TABLE held_sends (
  id TEXT PRIMARY KEY,
  frame_id TEXT NOT NULL REFERENCES frames(id),
  connection_id TEXT NOT NULL REFERENCES send_connections(id),
  connection_revision INTEGER NOT NULL,
  payload TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'held' CHECK(state IN ('held','sent','cancelled'))
);
-- This is the local delivery sink, not an audit log. It deliberately holds message content.
CREATE TABLE sent_messages (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL REFERENCES apps(id),
  connection_id TEXT REFERENCES send_connections(id),
  destination TEXT NOT NULL,
  payload TEXT NOT NULL,
  is_sample INTEGER NOT NULL,
  sent_by TEXT NOT NULL REFERENCES users(id),
  sent_at TEXT NOT NULL
);
CREATE INDEX sent_by_app_time ON sent_messages(app_id, sent_at);
CREATE TABLE outbound_usage (
  app_id TEXT NOT NULL REFERENCES apps(id),
  at TEXT NOT NULL
);
CREATE INDEX outbound_by_app_time ON outbound_usage(app_id, at);
