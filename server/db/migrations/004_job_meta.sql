-- Operational reports survive failed jobs and restarts; never store row content here.
ALTER TABLE jobs ADD COLUMN meta TEXT NOT NULL DEFAULT '{}';
