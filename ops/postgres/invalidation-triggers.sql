-- Lightweight, idempotent PostgreSQL invalidation triggers mirroring
-- ops/d1/serving-counts.sql, public-facets.sql, and public-meta.sql.
-- Zero table scans; O(1) primary-key lookups and single-row fence bumps.

-- 1. registry_serving_counts (horses + horse_search_source)
CREATE OR REPLACE FUNCTION pg_serving_counts_on_horses() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_vis INTEGER := 0;
  new_vis INTEGER := 0;
  delta_h INTEGER := 0;
  delta_s INTEGER := 0;
  has_old_s INTEGER := 0;
  has_new_s INTEGER := 0;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    IF OLD.deleted_at IS NULL AND COALESCE(OLD.is_active, 0) = 1 THEN
      old_vis := 1;
      SELECT 1 INTO has_old_s FROM horse_search_source WHERE horse_id = OLD.id LIMIT 1;
      has_old_s := COALESCE(has_old_s, 0);
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, 0) = 1 THEN
      new_vis := 1;
      SELECT 1 INTO has_new_s FROM horse_search_source WHERE horse_id = NEW.id LIMIT 1;
      has_new_s := COALESCE(has_new_s, 0);
    END IF;
  END IF;
  delta_h := new_vis - old_vis;
  delta_s := (new_vis * has_new_s) - (old_vis * has_old_s);
  IF delta_h <> 0 OR delta_s <> 0 THEN
    UPDATE registry_serving_counts
    SET horses = GREATEST(0, horses + delta_h),
        search_rows = GREATEST(0, search_rows + delta_s),
        updated_at = now()
    WHERE id = 1;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_serving_counts_horses_ins ON horses;
CREATE TRIGGER trg_serving_counts_horses_ins
  AFTER INSERT ON horses FOR EACH ROW
  EXECUTE FUNCTION pg_serving_counts_on_horses();

DROP TRIGGER IF EXISTS trg_serving_counts_horses_del ON horses;
CREATE TRIGGER trg_serving_counts_horses_del
  BEFORE DELETE ON horses FOR EACH ROW
  EXECUTE FUNCTION pg_serving_counts_on_horses();

DROP TRIGGER IF EXISTS trg_serving_counts_horses_upd ON horses;
CREATE TRIGGER trg_serving_counts_horses_upd
  AFTER UPDATE OF is_active, deleted_at ON horses FOR EACH ROW
  WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION pg_serving_counts_on_horses();

CREATE OR REPLACE FUNCTION pg_serving_counts_on_search() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  delta_s INTEGER := 0;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    IF EXISTS (SELECT 1 FROM horses WHERE id = OLD.horse_id AND deleted_at IS NULL AND is_active = 1) THEN
      delta_s := delta_s - 1;
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF EXISTS (SELECT 1 FROM horses WHERE id = NEW.horse_id AND deleted_at IS NULL AND is_active = 1) THEN
      delta_s := delta_s + 1;
    END IF;
  END IF;
  IF delta_s <> 0 THEN
    UPDATE registry_serving_counts
    SET search_rows = GREATEST(0, search_rows + delta_s),
        updated_at = now()
    WHERE id = 1;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_serving_counts_search_ins ON horse_search_source;
CREATE TRIGGER trg_serving_counts_search_ins
  AFTER INSERT ON horse_search_source FOR EACH ROW
  EXECUTE FUNCTION pg_serving_counts_on_search();

DROP TRIGGER IF EXISTS trg_serving_counts_search_del ON horse_search_source;
CREATE TRIGGER trg_serving_counts_search_del
  AFTER DELETE ON horse_search_source FOR EACH ROW
  EXECUTE FUNCTION pg_serving_counts_on_search();

DROP TRIGGER IF EXISTS trg_serving_counts_search_upd ON horse_search_source;
CREATE TRIGGER trg_serving_counts_search_upd
  AFTER UPDATE OF horse_id ON horse_search_source FOR EACH ROW
  WHEN (OLD.horse_id IS DISTINCT FROM NEW.horse_id)
  EXECUTE FUNCTION pg_serving_counts_on_search();

-- 2. Facet, meta & analytics invalidation on horses
CREATE OR REPLACE FUNCTION pg_invalidate_public_models_on_horses() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  was_pub BOOLEAN := FALSE;
  is_pub  BOOLEAN := FALSE;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    was_pub := (OLD.deleted_at IS NULL AND COALESCE(OLD.is_active, 0) = 1);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    is_pub := (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, 0) = 1);
  END IF;
  IF NOT was_pub AND NOT is_pub THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  UPDATE registry_public_facet_state SET revision = revision + 1 WHERE id = 1;
  UPDATE registry_public_meta_state SET revision = revision + 1 WHERE id = 1;
  UPDATE registry_state
  SET analytics_stale = 1,
      canonical_revision = canonical_revision + 1,
      updated_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
  WHERE id = 1;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_public_inval_horses_ins ON horses;
CREATE TRIGGER trg_public_inval_horses_ins
  AFTER INSERT ON horses FOR EACH ROW
  EXECUTE FUNCTION pg_invalidate_public_models_on_horses();

DROP TRIGGER IF EXISTS trg_public_inval_horses_del ON horses;
CREATE TRIGGER trg_public_inval_horses_del
  AFTER DELETE ON horses FOR EACH ROW
  EXECUTE FUNCTION pg_invalidate_public_models_on_horses();

DROP TRIGGER IF EXISTS trg_public_inval_horses_upd ON horses;
CREATE TRIGGER trg_public_inval_horses_upd
  AFTER UPDATE OF id, is_active, deleted_at, breed_desc, sex_desc, birth_place_desc,
    color_desc, main_strain_desc, imported_from_desc, birth_year, is_dead,
    is_imported, is_sport, is_stallion, has_sport_card, father_id, mother_id,
    dna_status, dna_desc ON horses FOR EACH ROW
  WHEN (
    OLD.id IS DISTINCT FROM NEW.id OR OLD.is_active IS DISTINCT FROM NEW.is_active OR
    OLD.deleted_at IS DISTINCT FROM NEW.deleted_at OR OLD.breed_desc IS DISTINCT FROM NEW.breed_desc OR
    OLD.sex_desc IS DISTINCT FROM NEW.sex_desc OR OLD.birth_place_desc IS DISTINCT FROM NEW.birth_place_desc OR
    OLD.color_desc IS DISTINCT FROM NEW.color_desc OR OLD.main_strain_desc IS DISTINCT FROM NEW.main_strain_desc OR
    OLD.imported_from_desc IS DISTINCT FROM NEW.imported_from_desc OR OLD.birth_year IS DISTINCT FROM NEW.birth_year OR
    OLD.is_dead IS DISTINCT FROM NEW.is_dead OR OLD.is_imported IS DISTINCT FROM NEW.is_imported OR
    OLD.is_sport IS DISTINCT FROM NEW.is_sport OR OLD.is_stallion IS DISTINCT FROM NEW.is_stallion OR
    OLD.has_sport_card IS DISTINCT FROM NEW.has_sport_card OR OLD.father_id IS DISTINCT FROM NEW.father_id OR
    OLD.mother_id IS DISTINCT FROM NEW.mother_id OR OLD.dna_status IS DISTINCT FROM NEW.dna_status OR
    OLD.dna_desc IS DISTINCT FROM NEW.dna_desc
  )
  EXECUTE FUNCTION pg_invalidate_public_models_on_horses();

-- 3. Public meta invalidation on people, horse_people, data_quality_issues, source_imports
CREATE OR REPLACE FUNCTION pg_bump_public_meta_rev() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE registry_public_meta_state SET revision = revision + 1 WHERE id = 1;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_public_meta_people ON people;
CREATE TRIGGER trg_public_meta_people
  AFTER INSERT OR DELETE OR UPDATE OF id, deleted_at ON people FOR EACH ROW
  EXECUTE FUNCTION pg_bump_public_meta_rev();

DROP TRIGGER IF EXISTS trg_public_meta_horse_people ON horse_people;
CREATE TRIGGER trg_public_meta_horse_people
  AFTER INSERT OR DELETE OR UPDATE OF horse_id, role ON horse_people FOR EACH ROW
  EXECUTE FUNCTION pg_bump_public_meta_rev();

DROP TRIGGER IF EXISTS trg_public_meta_dq ON data_quality_issues;
CREATE TRIGGER trg_public_meta_dq
  AFTER INSERT OR DELETE OR UPDATE OF horse_id, resolved_at ON data_quality_issues FOR EACH ROW
  EXECUTE FUNCTION pg_bump_public_meta_rev();

DROP TRIGGER IF EXISTS trg_public_meta_source_imports ON source_imports;
CREATE TRIGGER trg_public_meta_source_imports
  AFTER INSERT OR DELETE OR UPDATE OF source_filename, source_sha256, source_sheet, source_rows, completed_at, status ON source_imports FOR EACH ROW
  EXECUTE FUNCTION pg_bump_public_meta_rev();
