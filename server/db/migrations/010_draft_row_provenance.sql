-- Draft rows can hold supplied data as well as invented examples.
ALTER TABLE app_data ADD COLUMN provided INTEGER NOT NULL DEFAULT 0 CHECK (provided IN (0, 1));

-- A prior author or a revision above one can indicate direct entry or editing.
-- Older jobs recorded both invented and supplied seed batches as 'seed'. Treat
-- those indistinguishable batches as supplied so we neither expose nor fill them.
UPDATE app_data AS draft SET provided = 1 WHERE is_sample = 1 AND (updated_by IS NOT NULL OR rev > 1 OR EXISTS (
  SELECT 1 FROM jobs AS job, json_each(job.meta, '$.seedReport') AS seed
  WHERE job.app_id = draft.app_id AND job.state = 'done'
    AND json_extract(seed.value, '$.collection') = draft.collection
    AND json_extract(seed.value, '$.used') = 'seed'
));
