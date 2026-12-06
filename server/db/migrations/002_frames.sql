-- A "frame" is one sealed showing of one app version to one signed-in person.
-- The builder page holds the frame id; the app inside never sees it. Every bridge call names the frame,
-- and the server derives app, version, person and mode from this row — never from what the app says.

CREATE TABLE frames (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  session_id TEXT NOT NULL,                 -- dies with the sign-in session
  mode TEXT NOT NULL CHECK (mode IN ('draft','published')),
  token_hash TEXT NOT NULL UNIQUE,          -- hash of the unguessable token in the frame's address
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  dead_at TEXT,                             -- set when the frame navigated away or was closed
  FOREIGN KEY (app_id, version_id) REFERENCES versions(app_id, id)
);
CREATE INDEX frames_by_user ON frames(user_id, created_at);
