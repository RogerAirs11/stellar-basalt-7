-- Attributed source observations, NOT accepted registry identities or ratings.
-- The old (horse,distance,date,rating) key loses conflicting notes/week dates.
-- Full-content digests retain each variant; occurrences retain duplicate lines.
CREATE TABLE IF NOT EXISTS source_evidence_imports (
  import_id TEXT PRIMARY KEY,
  source_name TEXT NOT NULL,
  source_uri TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  expected_rows INTEGER NOT NULL CHECK(expected_rows>=0),
  expected_events INTEGER NOT NULL CHECK(expected_events>=0),
  status TEXT NOT NULL DEFAULT 'staging' CHECK(status IN ('staging','complete')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);
CREATE TABLE IF NOT EXISTS asb_rating_event_evidence (
  content_sha256 TEXT PRIMARY KEY CHECK(length(content_sha256)=64),
  source_horse_id TEXT NOT NULL,
  distance_raw TEXT NOT NULL,
  jalali_date_raw TEXT NOT NULL,
  week_date_raw TEXT NOT NULL,
  rating_raw TEXT NOT NULL,
  note_raw TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_asb_rating_evidence_source_horse
  ON asb_rating_event_evidence(source_horse_id,jalali_date_raw,distance_raw);
CREATE TABLE IF NOT EXISTS asb_rating_event_occurrences (
  import_id TEXT NOT NULL REFERENCES source_evidence_imports(import_id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL CHECK(row_number>=1),
  content_sha256 TEXT NOT NULL REFERENCES asb_rating_event_evidence(content_sha256),
  PRIMARY KEY(import_id,row_number)
);
