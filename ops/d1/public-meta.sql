-- Optional SQLite/D1-only public platform/meta cache. NOT a portable migration.
-- Eliminates multi-100k row scans on /api/platform/meta while keeping strict
-- trigger-fenced invalidation (same ABA/epoch/revision model as public-facets.sql).
-- Never reseeds an existing row. Dropping/reinstalling changes epoch (ABA fence).
CREATE TABLE IF NOT EXISTS registry_public_meta_state (
  id INTEGER PRIMARY KEY CHECK(id=1),
  epoch TEXT NOT NULL CHECK(length(epoch)=32),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991),
  payload_revision INTEGER,
  audience_policy TEXT,
  payload_json TEXT
);
INSERT INTO registry_public_meta_state(id,epoch,revision)
SELECT 1,lower(hex(randomblob(16))),0
WHERE NOT EXISTS(SELECT 1 FROM registry_public_meta_state WHERE id=1);

CREATE TRIGGER IF NOT EXISTS public_meta_horses_insert AFTER INSERT ON horses
WHEN NEW.deleted_at IS NULL AND NEW.is_active=1 BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_horses_delete AFTER DELETE ON horses
WHEN OLD.deleted_at IS NULL AND OLD.is_active=1 BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_horses_update AFTER UPDATE OF
  id,is_active,deleted_at,father_id,mother_id,dna_status,dna_desc ON horses
WHEN ((OLD.deleted_at IS NULL AND OLD.is_active=1) OR (NEW.deleted_at IS NULL AND NEW.is_active=1))
 AND (OLD.id IS NOT NEW.id OR OLD.is_active IS NOT NEW.is_active OR OLD.deleted_at IS NOT NEW.deleted_at
  OR OLD.father_id IS NOT NEW.father_id OR OLD.mother_id IS NOT NEW.mother_id
  OR OLD.dna_status IS NOT NEW.dna_status OR OLD.dna_desc IS NOT NEW.dna_desc) BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS public_meta_people_insert AFTER INSERT ON people
WHEN NEW.deleted_at IS NULL BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_people_delete AFTER DELETE ON people
WHEN OLD.deleted_at IS NULL BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_people_update AFTER UPDATE OF id,deleted_at ON people
WHEN (OLD.deleted_at IS NULL OR NEW.deleted_at IS NULL)
 AND (OLD.id IS NOT NEW.id OR OLD.deleted_at IS NOT NEW.deleted_at) BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS public_meta_hp_insert AFTER INSERT ON horse_people
WHEN NEW.role IN ('owner','breeder','importer','passport_receiver') BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_hp_delete AFTER DELETE ON horse_people
WHEN OLD.role IN ('owner','breeder','importer','passport_receiver') BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_hp_update AFTER UPDATE OF horse_id,role ON horse_people
WHEN (OLD.role IN ('owner','breeder','importer','passport_receiver')
   OR NEW.role IN ('owner','breeder','importer','passport_receiver'))
 AND (OLD.horse_id IS NOT NEW.horse_id OR OLD.role IS NOT NEW.role) BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS public_meta_dq_insert AFTER INSERT ON data_quality_issues
WHEN NEW.resolved_at IS NULL BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_dq_delete AFTER DELETE ON data_quality_issues
WHEN OLD.resolved_at IS NULL BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_dq_update AFTER UPDATE OF horse_id,resolved_at ON data_quality_issues
WHEN (OLD.resolved_at IS NULL OR NEW.resolved_at IS NULL)
 AND (OLD.horse_id IS NOT NEW.horse_id OR OLD.resolved_at IS NOT NEW.resolved_at) BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;

CREATE TRIGGER IF NOT EXISTS public_meta_si_insert AFTER INSERT ON source_imports BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_si_delete AFTER DELETE ON source_imports BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_meta_si_update AFTER UPDATE OF
  source_filename,source_sha256,source_sheet,source_rows,completed_at,status ON source_imports
WHEN OLD.source_filename IS NOT NEW.source_filename OR OLD.source_sha256 IS NOT NEW.source_sha256
  OR OLD.source_sheet IS NOT NEW.source_sheet OR OLD.source_rows IS NOT NEW.source_rows
  OR OLD.completed_at IS NOT NEW.completed_at OR OLD.status IS NOT NEW.status BEGIN
  UPDATE registry_public_meta_state SET revision=revision+1 WHERE id=1;
END;
