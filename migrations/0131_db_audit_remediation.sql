-- Migration 0131: DB Audit Remediation (safe, additive, idempotent)
-- Matches the additive schema upgrades applied to BOTH live Cloudflare D1 (horse-registry)
-- AND Turso Canonical (horse-registry-canonical-20261122):
--   1 & 2. Bilingual name provenance on people + bilingual columns on racing_humans
--   3. Bilingual Iranian provinces, cities, and place aliases lookup tables
--   4. Separate co-owner records (horse_co_owners) with honest NULL share_percent
--   5. Unified doping sanctions & race-linked doping cases table
--   6. Normalized race media assets + primary Aparat video & photo-finish URLs

ALTER TABLE horses ADD COLUMN birth_province_code TEXT;
ALTER TABLE horses ADD COLUMN birth_city_code TEXT;
ALTER TABLE horses ADD COLUMN keeping_province_code TEXT;
ALTER TABLE horses ADD COLUMN keeping_city_code TEXT;

ALTER TABLE people ADD COLUMN name_native_status TEXT;

CREATE TABLE IF NOT EXISTS racing_humans (
  human_id TEXT PRIMARY KEY,
  name TEXT,
  role TEXT,
  certificates TEXT,
  starts INTEGER,
  p1 INTEGER,
  p2 INTEGER,
  p3 INTEGER,
  weight NUMERIC,
  nickname TEXT,
  insurance_date TEXT,
  last_weight_update TEXT,
  has_permission TEXT,
  iban_status TEXT,
  source TEXT,
  created_at TEXT
);
ALTER TABLE racing_humans ADD COLUMN name_native TEXT;
ALTER TABLE racing_humans ADD COLUMN name_latin TEXT;

ALTER TABLE racing_races ADD COLUMN location_city_code TEXT;
ALTER TABLE racing_races ADD COLUMN primary_video_url TEXT;
ALTER TABLE racing_races ADD COLUMN photo_finish_url TEXT;

ALTER TABLE horse_ownership_periods ADD COLUMN share_status TEXT DEFAULT 'unknown_unreported';
ALTER TABLE horse_ownership_periods ADD COLUMN group_index INTEGER;
ALTER TABLE horse_ownership_periods ADD COLUMN owner_name_raw TEXT;

CREATE TABLE IF NOT EXISTS geo_provinces (
  code TEXT PRIMARY KEY,
  amar_code TEXT,
  name_fa TEXT NOT NULL,
  name_en TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'IR',
  slug TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS geo_cities (
  code TEXT PRIMARY KEY,
  province_code TEXT NOT NULL REFERENCES geo_provinces(code),
  legacy_place_code TEXT,
  name_fa TEXT NOT NULL,
  name_en TEXT NOT NULL,
  slug TEXT NOT NULL,
  UNIQUE(province_code, slug)
);

CREATE TABLE IF NOT EXISTS geo_place_aliases (
  raw_value TEXT PRIMARY KEY,
  province_code TEXT REFERENCES geo_provinces(code),
  city_code TEXT REFERENCES geo_cities(code),
  country_code TEXT,
  confidence TEXT NOT NULL DEFAULT 'verified',
  notes TEXT
);

CREATE TABLE IF NOT EXISTS race_media_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  race_id TEXT NOT NULL,
  asset_type TEXT NOT NULL,
  provider TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT,
  camera_name TEXT,
  source_raw_type TEXT,
  UNIQUE(race_id, url)
);
CREATE INDEX IF NOT EXISTS idx_race_media_race ON race_media_assets(race_id);

CREATE TABLE IF NOT EXISTS racing_doping_sanctions (
  id INTEGER PRIMARY KEY,
  dedupe_key TEXT UNIQUE,
  slug TEXT,
  post_title TEXT,
  week_label TEXT,
  season TEXT,
  jalali_year INTEGER,
  location TEXT,
  horse_name TEXT,
  horse_id_asb TEXT,
  registry_horse_id INTEGER,
  race_no TEXT,
  rank_label TEXT,
  coach_name TEXT,
  coach_id_asb TEXT,
  drugs_fa TEXT,
  suspension_weeks INTEGER,
  fine_rial INTEGER,
  extra_penalty TEXT,
  raw_line TEXT,
  provenance TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS racing_doping_cases (
  case_id TEXT PRIMARY KEY,
  registry_horse_id INTEGER,
  race_id TEXT,
  horse_name_fa TEXT NOT NULL,
  coach_name_fa TEXT,
  season TEXT,
  jalali_year INTEGER,
  week_label TEXT,
  race_no_int INTEGER,
  rank_label TEXT,
  race_date_jalali TEXT,
  race_date_iso TEXT,
  location_raw TEXT,
  location_city_code TEXT,
  drugs_fa TEXT,
  drugs_en TEXT,
  suspension_weeks INTEGER,
  fine_rial INTEGER,
  ethics_referral INTEGER DEFAULT 0,
  horse_ban_raw TEXT,
  coach_fine_raw TEXT,
  doping_status TEXT DEFAULT 'CONFIRMED',
  source_system TEXT NOT NULL,
  source_url TEXT,
  url_verified INTEGER DEFAULT 0,
  match_method TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_doping_cases_horse ON racing_doping_cases(registry_horse_id);
CREATE INDEX IF NOT EXISTS idx_doping_cases_race ON racing_doping_cases(race_id);
CREATE INDEX IF NOT EXISTS idx_doping_cases_date ON racing_doping_cases(race_date_iso);

CREATE TABLE IF NOT EXISTS horse_co_owners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  horse_id INTEGER NOT NULL,
  legacy_person_id INTEGER,
  owner_name_native TEXT,
  owner_name_latin TEXT,
  owner_order INTEGER NOT NULL,
  share_percent REAL CHECK (share_percent IS NULL OR (share_percent > 0 AND share_percent <= 100)),
  share_status TEXT NOT NULL DEFAULT 'unknown_unreported',
  observed_date TEXT,
  source TEXT NOT NULL,
  raw_combined_text TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_hco_horse ON horse_co_owners(horse_id);

-- Drop exact duplicate index idx_rr_race (identical to idx_racing_results_race(race_id, rank))
DROP INDEX IF EXISTS idx_rr_race;
