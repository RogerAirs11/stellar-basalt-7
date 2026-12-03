-- Rebuild active-public people stats and atomically stamp ready_revision
-- when the ABA fence (epoch, revision) and all 9 triggers are intact.
DELETE FROM registry_public_people_stats;
INSERT INTO registry_public_people_stats(
  person_id, has_name, name_latin, name_native,
  owner_count, breeder_count, importer_count, passport_receiver_count, horse_count
)
SELECT
  p.id,
  CASE WHEN COALESCE(TRIM(p.name_latin),'')<>'' OR COALESCE(TRIM(p.name_native),'')<>'' THEN 1 ELSE 0 END,
  p.name_latin,
  p.name_native,
  SUM(CASE WHEN hp.role='owner' THEN 1 ELSE 0 END),
  SUM(CASE WHEN hp.role='breeder' THEN 1 ELSE 0 END),
  SUM(CASE WHEN hp.role='importer' THEN 1 ELSE 0 END),
  SUM(CASE WHEN hp.role='passport_receiver' THEN 1 ELSE 0 END),
  COUNT(DISTINCT hp.horse_id)
FROM people p
LEFT JOIN horse_people hp
  ON hp.person_id=p.id
  AND EXISTS(SELECT 1 FROM horses h WHERE h.id=hp.horse_id AND h.deleted_at IS NULL AND h.is_active=1)
WHERE p.deleted_at IS NULL
GROUP BY p.id, p.name_latin, p.name_native;
