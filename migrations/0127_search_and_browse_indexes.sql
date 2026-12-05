-- Read/search efficiency indexes for SQLite/D1 & Turso.
-- Fixes full-table scans on COLLATE NOCASE exact/prefix search, birth_year
-- lookups, and single-facet browse filtering/sorting.

CREATE INDEX IF NOT EXISTS idx_horses_name_nocase
  ON horses(name_latin COLLATE NOCASE, id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_horses_reg_nocase
  ON horses(register_no COLLATE NOCASE, id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_horses_birth_year_active
  ON horses(birth_year, id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_horses_active_breed_nocase
  ON horses(breed_desc COLLATE NOCASE, id)
  WHERE deleted_at IS NULL AND is_active=1;

CREATE INDEX IF NOT EXISTS idx_horses_active_color_nocase
  ON horses(color_desc COLLATE NOCASE, id)
  WHERE deleted_at IS NULL AND is_active=1;

CREATE INDEX IF NOT EXISTS idx_horses_active_sex_nocase
  ON horses(sex_desc COLLATE NOCASE, id)
  WHERE deleted_at IS NULL AND is_active=1;

CREATE INDEX IF NOT EXISTS idx_horses_active_place_nocase
  ON horses(birth_place_desc COLLATE NOCASE, id)
  WHERE deleted_at IS NULL AND is_active=1;

CREATE INDEX IF NOT EXISTS idx_horses_active_strain_nocase
  ON horses(main_strain_desc COLLATE NOCASE, id)
  WHERE deleted_at IS NULL AND is_active=1;

CREATE INDEX IF NOT EXISTS idx_horses_active_import_nocase
  ON horses(imported_from_desc COLLATE NOCASE, id)
  WHERE deleted_at IS NULL AND is_active=1;

CREATE INDEX IF NOT EXISTS idx_horses_active_year_filter
  ON horses(birth_year, id)
  WHERE deleted_at IS NULL AND is_active=1;
