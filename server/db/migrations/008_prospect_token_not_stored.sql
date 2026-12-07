-- Prospect link tokens are derived from the server key and never stored (only their hash). The old column keeps a
-- unique, non-secret placeholder. Links created before this change (local testing only) must be re-created.
UPDATE prospect_links SET token = 'derived:' || id;
