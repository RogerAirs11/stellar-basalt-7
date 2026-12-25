-- 0134: Lossless people aliases/merges, owner-split audit backups, review queue,
-- and stricter uniqueness/index hygiene on horse_co_owners.
-- Note: Adding the missing FK constraint on horse_co_owners(horse_id) REFERENCES
-- horses(id) is PG-only (SQLite cannot ALTER TABLE ADD CONSTRAINT) and lives in
-- ops/postgres/ownership-integrity.sql.

CREATE TABLE IF NOT EXISTS person_aliases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  alias_latin TEXT,
  alias_native TEXT,
  alias_latin_norm TEXT NOT NULL DEFAULT '',
  alias_native_norm TEXT NOT NULL DEFAULT '',
  alias_type TEXT NOT NULL DEFAULT 'alternate',
  source TEXT NOT NULL DEFAULT 'normalization',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(person_id, alias_latin_norm, alias_native_norm)
);
CREATE INDEX IF NOT EXISTS idx_person_aliases_latin_norm ON person_aliases(alias_latin_norm);
CREATE INDEX IF NOT EXISTS idx_person_aliases_native_norm ON person_aliases(alias_native_norm);

CREATE TABLE IF NOT EXISTS person_merges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_person_id INTEGER NOT NULL,
  target_person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  batch_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  source_snapshot_json TEXT NOT NULL,
  moved_refs_json TEXT NOT NULL,
  merged_by TEXT NOT NULL DEFAULT 'system',
  merged_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  unmerged_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_person_merges_source ON person_merges(source_person_id);
CREATE INDEX IF NOT EXISTS idx_person_merges_target ON person_merges(target_person_id);
CREATE INDEX IF NOT EXISTS idx_person_merges_batch ON person_merges(batch_id);

CREATE TABLE IF NOT EXISTS owner_split_backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_key TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_owner_split_backups_batch ON owner_split_backups(batch_id, table_name);

CREATE TABLE IF NOT EXISTS owner_review_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id TEXT NOT NULL,
  source_table TEXT NOT NULL,
  source_id INTEGER NOT NULL,
  raw_text TEXT NOT NULL,
  classification TEXT NOT NULL,
  reason TEXT NOT NULL,
  candidate_parts_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','dismissed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT,
  UNIQUE(source_table, source_id, classification)
);
CREATE INDEX IF NOT EXISTS idx_owner_review_queue_status ON owner_review_queue(status, classification);

-- Drop redundant left-prefix index (covered by idx_hco_horse_current & idx_horse_co_owners_horse_order).
DROP INDEX IF EXISTS idx_hco_horse;

-- Prevent duplicate owner_order rows per horse across sources.
CREATE UNIQUE INDEX IF NOT EXISTS uq_horse_co_owners_horse_order
  ON horse_co_owners(horse_id, owner_order);

-- Prevent the same linked person from appearing twice as a current co-owner on one horse.
CREATE UNIQUE INDEX IF NOT EXISTS uq_horse_co_owners_current_person
  ON horse_co_owners(horse_id, person_id)
  WHERE person_id IS NOT NULL AND is_current = 1;
