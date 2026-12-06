-- A history preview may read sample data but can never change it.
ALTER TABLE frames ADD COLUMN read_only INTEGER NOT NULL DEFAULT 0;
