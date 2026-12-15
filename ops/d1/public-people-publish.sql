-- Read-only canonical projection. Never delete the serving table in place.
-- tools/public_people_protocol.py owns local delta publication, readback and
-- generation stamping in a single transaction. Not a hosted install script.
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
GROUP BY p.id, p.name_latin, p.name_native
ORDER BY p.id;
