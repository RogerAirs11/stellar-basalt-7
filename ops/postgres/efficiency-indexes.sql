-- Covering indexes on Supabase Postgres matching ops/d1/efficiency-indexes.sql
CREATE INDEX IF NOT EXISTS idx_rr_cover
  ON racing_results (registry_horse_id, is_run, week_date DESC, rank)
  WHERE registry_horse_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_rr_race
  ON racing_results (race_id, rank);

CREATE INDEX IF NOT EXISTS idx_horses_active_id
  ON horses (id)
  WHERE deleted_at IS NULL AND is_active = 1;

CREATE INDEX IF NOT EXISTS idx_horses_name_latin_lower
  ON horses (LOWER(name_latin))
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_horses_register_no_lower
  ON horses (LOWER(register_no))
  WHERE deleted_at IS NULL;
