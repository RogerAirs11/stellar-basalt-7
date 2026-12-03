-- Optional SQLite/D1-only invalidation triggers for horse_registry_people_summary.
-- Deleting the invalidated horse_id lets registryHorseProjectionSql fall back
-- immediately to live horse_people SQL while all unchanged rows skip subqueries.
CREATE TRIGGER IF NOT EXISTS public_horse_people_summary_hp_insert AFTER INSERT ON horse_people BEGIN
  DELETE FROM horse_registry_people_summary WHERE horse_id = NEW.horse_id;
END;
CREATE TRIGGER IF NOT EXISTS public_horse_people_summary_hp_delete AFTER DELETE ON horse_people BEGIN
  DELETE FROM horse_registry_people_summary WHERE horse_id = OLD.horse_id;
END;
CREATE TRIGGER IF NOT EXISTS public_horse_people_summary_hp_update AFTER UPDATE OF horse_id,person_id,role,is_current ON horse_people BEGIN
  DELETE FROM horse_registry_people_summary WHERE horse_id IN (OLD.horse_id, NEW.horse_id);
END;
CREATE TRIGGER IF NOT EXISTS public_horse_people_summary_people_update AFTER UPDATE OF deleted_at,name_latin,name_native ON people
WHEN OLD.deleted_at IS NOT NEW.deleted_at OR OLD.name_latin IS NOT NEW.name_latin OR OLD.name_native IS NOT NEW.name_native BEGIN
  DELETE FROM horse_registry_people_summary WHERE horse_id IN (SELECT horse_id FROM horse_people WHERE person_id = NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS public_horse_people_summary_people_delete AFTER DELETE ON people BEGIN
  DELETE FROM horse_registry_people_summary WHERE horse_id IN (SELECT horse_id FROM horse_people WHERE person_id = OLD.id);
END;
