-- 0133 (PostgreSQL / Supabase): Normalized people, 18 canonical roles, linked co-ownership shares

ALTER TABLE people ADD COLUMN IF NOT EXISTS data_origin text NOT NULL DEFAULT 'legacy_registry';
ALTER TABLE people ADD COLUMN IF NOT EXISTS external_ref text;
ALTER TABLE people ADD COLUMN IF NOT EXISTS entity_type text NOT NULL DEFAULT 'person';
ALTER TABLE people DROP CONSTRAINT IF EXISTS people_entity_type_check;
ALTER TABLE people ADD CONSTRAINT people_entity_type_check
  CHECK (entity_type IN ('person','farm','club','organization'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_people_origin_ref
  ON people(data_origin, external_ref)
  WHERE external_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS person_roles (
  person_id bigint NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN (
    'owner','breeder','rider','jockey','coach','trainer','referee','judge',
    'vet','farrier','handler','groom','agent','importer','passport_receiver',
    'club','farm','organization'
  )),
  source text,
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (person_id, role)
);

CREATE INDEX IF NOT EXISTS idx_person_roles_role ON person_roles(role, person_id);

ALTER TABLE horse_people DROP CONSTRAINT IF EXISTS horse_people_role_check;
ALTER TABLE horse_people ADD CONSTRAINT horse_people_role_check
  CHECK (role IN (
    'owner','breeder','rider','jockey','coach','trainer','referee','judge',
    'vet','farrier','handler','groom','agent','importer','passport_receiver',
    'club','farm','organization'
  ));

ALTER TABLE horse_co_owners ADD COLUMN IF NOT EXISTS person_id bigint REFERENCES people(id) ON DELETE SET NULL;
ALTER TABLE horse_co_owners ADD COLUMN IF NOT EXISTS is_current boolean NOT NULL DEFAULT true;
ALTER TABLE horse_co_owners ADD COLUMN IF NOT EXISTS updated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_horse_co_owners_person_id
  ON horse_co_owners(person_id)
  WHERE person_id IS NOT NULL;

ALTER TABLE horse_ownership_periods ADD COLUMN IF NOT EXISTS share_status text;
ALTER TABLE horse_ownership_periods ADD COLUMN IF NOT EXISTS group_index integer;
ALTER TABLE horse_ownership_periods ADD COLUMN IF NOT EXISTS owner_name_raw text;

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_people_name_latin_trgm ON people USING gin (name_latin gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_people_name_native_trgm ON people USING gin (name_native gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_public_people_name_latin_trgm ON registry_public_people_stats USING gin (name_latin gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_public_people_name_native_trgm ON registry_public_people_stats USING gin (name_native gin_trgm_ops);
