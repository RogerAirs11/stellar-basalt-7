-- Optional PostgreSQL read models mirroring ops/d1/public-*.sql so Supabase
-- failover & Hyperdrive reads enjoy the same O(1) trigger-fenced read models
-- as D1 and Turso without altering canonical tables.

CREATE TABLE IF NOT EXISTS registry_serving_counts (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  horses INTEGER NOT NULL DEFAULT 0,
  search_rows INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS registry_public_meta_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  epoch TEXT NOT NULL CHECK (length(epoch) = 32),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  payload_revision INTEGER,
  audience_policy TEXT,
  payload_json TEXT
);

CREATE TABLE IF NOT EXISTS registry_public_people_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  epoch TEXT NOT NULL CHECK (length(epoch) = 32),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  ready_revision INTEGER,
  audience_policy TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS registry_public_people_stats (
  person_id INTEGER PRIMARY KEY,
  has_name INTEGER NOT NULL,
  name_latin TEXT,
  name_native TEXT,
  owner_count INTEGER NOT NULL DEFAULT 0,
  breeder_count INTEGER NOT NULL DEFAULT 0,
  importer_count INTEGER NOT NULL DEFAULT 0,
  passport_receiver_count INTEGER NOT NULL DEFAULT 0,
  horse_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_public_people_rank
  ON registry_public_people_stats (has_name DESC, horse_count DESC, name_latin, person_id);
CREATE INDEX IF NOT EXISTS idx_public_people_breeder
  ON registry_public_people_stats (has_name DESC, horse_count DESC, name_latin, person_id)
  WHERE breeder_count > 0;
CREATE INDEX IF NOT EXISTS idx_public_people_name_latin_trgm
  ON registry_public_people_stats USING gin (name_latin gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_public_people_name_native_trgm
  ON registry_public_people_stats USING gin (name_native gin_trgm_ops);

CREATE TABLE IF NOT EXISTS horse_registry_people_summary (
  horse_id INTEGER PRIMARY KEY,
  source_revision TEXT NOT NULL,
  owner_name TEXT,
  owner_name_native TEXT,
  breeder_name TEXT,
  breeder_name_native TEXT,
  importer_name TEXT,
  importer_name_native TEXT,
  passport_receiver_name TEXT,
  passport_receiver_name_native TEXT
);

CREATE TABLE IF NOT EXISTS registry_public_facet_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  epoch TEXT NOT NULL CHECK (length(epoch) = 32),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  payload_revision INTEGER,
  audience_policy TEXT,
  payload_json TEXT
);

CREATE TABLE IF NOT EXISTS registry_public_racing_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  total_races INTEGER NOT NULL DEFAULT 0 CHECK (total_races >= 0)
);
