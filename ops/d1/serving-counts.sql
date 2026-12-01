-- D1/SQLite-specific optional serving accelerator, NOT a portable migration.
-- Install once in a quiet period; IF NOT EXISTS does not silently reseed a
-- live counter. Roll back by dropping these six triggers and this derived table.
-- Canonical horses and search source rows are never changed by this script.
CREATE TABLE IF NOT EXISTS registry_serving_counts (
  id INTEGER PRIMARY KEY CHECK(id=1),
  horses INTEGER NOT NULL CHECK(horses>=0),
  search_rows INTEGER NOT NULL CHECK(search_rows>=0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO registry_serving_counts(id,horses,search_rows)
SELECT 1,
  (SELECT COUNT(*) FROM horses WHERE deleted_at IS NULL AND is_active=1),
  (SELECT COUNT(*) FROM horse_search_source s JOIN horses h ON h.id=s.horse_id WHERE h.deleted_at IS NULL AND h.is_active=1)
WHERE NOT EXISTS(SELECT 1 FROM registry_serving_counts WHERE id=1);

CREATE TRIGGER IF NOT EXISTS serving_counts_horse_insert AFTER INSERT ON horses BEGIN
  UPDATE registry_serving_counts SET
    horses=horses+CASE WHEN NEW.is_active=1 AND NEW.deleted_at IS NULL THEN 1 ELSE 0 END,
    search_rows=search_rows+CASE WHEN NEW.is_active=1 AND NEW.deleted_at IS NULL AND EXISTS(SELECT 1 FROM horse_search_source WHERE horse_id=NEW.id) THEN 1 ELSE 0 END,
    updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS serving_counts_horse_delete BEFORE DELETE ON horses BEGIN
  -- BEFORE avoids losing the search row to ON DELETE CASCADE before counting it.
  UPDATE registry_serving_counts SET
    horses=horses-CASE WHEN OLD.is_active=1 AND OLD.deleted_at IS NULL THEN 1 ELSE 0 END,
    search_rows=search_rows-CASE WHEN OLD.is_active=1 AND OLD.deleted_at IS NULL AND EXISTS(SELECT 1 FROM horse_search_source WHERE horse_id=OLD.id) THEN 1 ELSE 0 END,
    updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS serving_counts_horse_visibility AFTER UPDATE OF is_active,deleted_at ON horses BEGIN
  UPDATE registry_serving_counts SET
    horses=horses+(CASE WHEN NEW.is_active=1 AND NEW.deleted_at IS NULL THEN 1 ELSE 0 END)-(CASE WHEN OLD.is_active=1 AND OLD.deleted_at IS NULL THEN 1 ELSE 0 END),
    search_rows=search_rows+((CASE WHEN NEW.is_active=1 AND NEW.deleted_at IS NULL THEN 1 ELSE 0 END)-(CASE WHEN OLD.is_active=1 AND OLD.deleted_at IS NULL THEN 1 ELSE 0 END))*(SELECT COUNT(*) FROM horse_search_source WHERE horse_id=NEW.id),
    updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS serving_counts_search_insert AFTER INSERT ON horse_search_source BEGIN
  UPDATE registry_serving_counts SET search_rows=search_rows+(SELECT COUNT(*) FROM horses WHERE id=NEW.horse_id AND is_active=1 AND deleted_at IS NULL),updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS serving_counts_search_delete AFTER DELETE ON horse_search_source BEGIN
  -- A cascading horse delete has already been accounted for BEFORE its removal.
  UPDATE registry_serving_counts SET search_rows=search_rows-(SELECT COUNT(*) FROM horses WHERE id=OLD.horse_id AND is_active=1 AND deleted_at IS NULL),updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS serving_counts_search_move AFTER UPDATE OF horse_id ON horse_search_source BEGIN
  UPDATE registry_serving_counts SET search_rows=search_rows+(SELECT COUNT(*) FROM horses WHERE id=NEW.horse_id AND is_active=1 AND deleted_at IS NULL)-(SELECT COUNT(*) FROM horses WHERE id=OLD.horse_id AND is_active=1 AND deleted_at IS NULL),updated_at=CURRENT_TIMESTAMP WHERE id=1;
END;
