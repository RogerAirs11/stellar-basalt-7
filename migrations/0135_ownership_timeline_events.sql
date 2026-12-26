-- 0135: Ownership timeline transition metadata, superseding link, and ordering index.
-- Tracks why an ownership period started/changed (initial, acquisition, transfer,
-- share_change, legacy_import, correction), links replaced periods when share %
-- changes, records updated_at, and indexes (horse_id, start_value DESC, id DESC)
-- for fast chronological timeline reads.
ALTER TABLE horse_ownership_periods ADD COLUMN transition_type TEXT;
ALTER TABLE horse_ownership_periods ADD COLUMN superseded_by_period_id INTEGER REFERENCES horse_ownership_periods(id) ON DELETE SET NULL;
ALTER TABLE horse_ownership_periods ADD COLUMN updated_at TEXT;

CREATE INDEX IF NOT EXISTS idx_hop_horse_start
  ON horse_ownership_periods(horse_id, start_value DESC, id DESC);
