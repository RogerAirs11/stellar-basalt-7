-- 0133: Normalized people, multi-role junction table, and linked co-ownership shares
-- Additive, idempotent where SQLite allows; matches live Supabase & D1 schema applied directly.

ALTER TABLE people ADD COLUMN data_origin TEXT NOT NULL DEFAULT 'legacy_registry';
ALTER TABLE people ADD COLUMN external_ref TEXT;
ALTER TABLE people ADD COLUMN entity_type TEXT NOT NULL DEFAULT 'person'
  CHECK (entity_type IN ('person','farm','club','organization'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_people_origin_ref
  ON people(data_origin, external_ref)
  WHERE external_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS person_roles (
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'owner','breeder','rider','jockey','coach','trainer','referee','judge',
    'vet','farrier','handler','groom','agent','importer','passport_receiver',
    'club','farm','organization'
  )),
  source TEXT,
  is_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (person_id, role)
);

CREATE INDEX IF NOT EXISTS idx_person_roles_role ON person_roles(role, person_id);

ALTER TABLE horse_co_owners ADD COLUMN person_id INTEGER REFERENCES people(id) ON DELETE SET NULL;
ALTER TABLE horse_co_owners ADD COLUMN is_current INTEGER NOT NULL DEFAULT 1;
ALTER TABLE horse_co_owners ADD COLUMN updated_at TEXT;

CREATE INDEX IF NOT EXISTS idx_horse_co_owners_person_id
  ON horse_co_owners(person_id)
  WHERE person_id IS NOT NULL;
