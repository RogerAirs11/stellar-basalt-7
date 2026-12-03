-- Optional SQLite/D1-only covering and partial indexes for peak free-tier efficiency.
-- NOT a portable migration; safe to run idempotently on D1.
CREATE INDEX IF NOT EXISTS idx_quality_open_cover
  ON data_quality_issues(severity, issue_code, horse_id)
  WHERE resolved_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_rr_race_cover
  ON racing_results(race_id, is_run, rank, registry_horse_id);

CREATE INDEX IF NOT EXISTS idx_horses_active_id
  ON horses(id)
  WHERE deleted_at IS NULL AND is_active=1;
