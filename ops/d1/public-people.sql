-- Optional SQLite/D1-only public people directory read model. NOT a portable migration.
-- Eliminates 26k-person x 110k-link GROUP BY scans on /api/people while keeping
-- strict trigger-fenced invalidation (same ABA/epoch/revision fence as public-facets.sql).
CREATE TABLE IF NOT EXISTS registry_public_people_state (
  id INTEGER PRIMARY KEY CHECK(id=1),
  epoch TEXT NOT NULL CHECK(length(epoch)=32),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991),
  ready_revision INTEGER,
  audience_policy TEXT,
  updated_at TEXT
);
INSERT INTO registry_public_people_state(id,epoch,revision)
SELECT 1,lower(hex(randomblob(16))),0
WHERE NOT EXISTS(SELECT 1 FROM registry_public_people_state WHERE id=1);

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
  ON registry_public_people_stats(has_name DESC, horse_count DESC, name_latin COLLATE NOCASE, person_id);
CREATE INDEX IF NOT EXISTS idx_public_people_breeder
  ON registry_public_people_stats(has_name DESC, horse_count DESC, name_latin COLLATE NOCASE, person_id)
  WHERE breeder_count > 0;

CREATE TRIGGER IF NOT EXISTS public_people_horses_insert AFTER INSERT ON horses
WHEN NEW.deleted_at IS NULL AND NEW.is_active=1 BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_people_horses_delete AFTER DELETE ON horses
WHEN OLD.deleted_at IS NULL AND OLD.is_active=1 BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_people_horses_update AFTER UPDATE OF id,is_active,deleted_at ON horses
WHEN ((OLD.deleted_at IS NULL AND OLD.is_active=1) OR (NEW.deleted_at IS NULL AND NEW.is_active=1))
 AND (OLD.id IS NOT NEW.id OR OLD.is_active IS NOT NEW.is_active OR OLD.deleted_at IS NOT NEW.deleted_at) BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS public_people_people_insert AFTER INSERT ON people
WHEN NEW.deleted_at IS NULL BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_people_people_delete AFTER DELETE ON people
WHEN OLD.deleted_at IS NULL BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_people_people_update AFTER UPDATE OF id,deleted_at,name_latin,name_native ON people
WHEN (OLD.deleted_at IS NULL OR NEW.deleted_at IS NULL)
 AND (OLD.id IS NOT NEW.id OR OLD.deleted_at IS NOT NEW.deleted_at
  OR OLD.name_latin IS NOT NEW.name_latin OR OLD.name_native IS NOT NEW.name_native) BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS public_people_hp_insert AFTER INSERT ON horse_people BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_people_hp_delete AFTER DELETE ON horse_people BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_people_hp_update AFTER UPDATE OF horse_id,person_id,role ON horse_people
WHEN OLD.horse_id IS NOT NEW.horse_id OR OLD.person_id IS NOT NEW.person_id OR OLD.role IS NOT NEW.role BEGIN
  UPDATE registry_public_people_state SET revision=revision+1 WHERE id=1;
END;
