-- Optional SQLite/D1-only public facet cache. NOT a portable migration.
-- No horse/search/legacy analytics data is changed. Install before projection.
-- Never reseeds an existing row. Dropping/reinstalling changes epoch (ABA fence).
CREATE TABLE IF NOT EXISTS registry_public_facet_state (
  id INTEGER PRIMARY KEY CHECK(id=1),
  epoch TEXT NOT NULL CHECK(length(epoch)=32),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991),
  payload_revision INTEGER,
  audience_policy TEXT,
  payload_json TEXT
);
INSERT INTO registry_public_facet_state(id,epoch,revision)
SELECT 1,lower(hex(randomblob(16))),0
WHERE NOT EXISTS(SELECT 1 FROM registry_public_facet_state WHERE id=1);

CREATE TRIGGER IF NOT EXISTS public_facets_insert AFTER INSERT ON horses
WHEN NEW.deleted_at IS NULL AND NEW.is_active=1 BEGIN
  UPDATE registry_public_facet_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_facets_delete AFTER DELETE ON horses
WHEN OLD.deleted_at IS NULL AND OLD.is_active=1 BEGIN
  UPDATE registry_public_facet_state SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS public_facets_update AFTER UPDATE OF
  id,is_active,deleted_at,breed_desc,sex_desc,birth_place_desc,color_desc,
  main_strain_desc,imported_from_desc,birth_year,is_dead,is_imported,is_sport,is_stallion,has_sport_card ON horses
WHEN ((OLD.deleted_at IS NULL AND OLD.is_active=1) OR (NEW.deleted_at IS NULL AND NEW.is_active=1))
 AND (OLD.id IS NOT NEW.id OR OLD.is_active IS NOT NEW.is_active OR OLD.deleted_at IS NOT NEW.deleted_at
  OR OLD.breed_desc IS NOT NEW.breed_desc OR OLD.sex_desc IS NOT NEW.sex_desc
  OR OLD.birth_place_desc IS NOT NEW.birth_place_desc OR OLD.color_desc IS NOT NEW.color_desc
  OR OLD.main_strain_desc IS NOT NEW.main_strain_desc OR OLD.imported_from_desc IS NOT NEW.imported_from_desc
  OR OLD.birth_year IS NOT NEW.birth_year OR OLD.is_dead IS NOT NEW.is_dead
  OR OLD.is_imported IS NOT NEW.is_imported OR OLD.is_sport IS NOT NEW.is_sport
  OR OLD.is_stallion IS NOT NEW.is_stallion OR OLD.has_sport_card IS NOT NEW.has_sport_card) BEGIN
  UPDATE registry_public_facet_state SET revision=revision+1 WHERE id=1;
END;
