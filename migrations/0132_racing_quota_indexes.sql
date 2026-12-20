-- 0132: Composite covering indexes for filtered public racing archive browse.
-- Eliminates full 13k+ row scans on /api/racing/races?location|season|status=...
-- and protects D1/Turso/Supabase free-tier row-read quotas.

CREATE INDEX IF NOT EXISTS idx_racing_races_location_date
  ON racing_races(location, week_date DESC, race_id ASC);

CREATE INDEX IF NOT EXISTS idx_racing_races_season_date
  ON racing_races(season, week_date DESC, race_id ASC);

CREATE INDEX IF NOT EXISTS idx_racing_races_status_date
  ON racing_races(status, week_date DESC, race_id ASC);
