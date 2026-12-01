-- Synthetic, non-client demo fixture. Safe to commit/share.
--
-- IMPORTANT SAFETY RULE:
-- This file MUST NOT clear or rebuild the global search indexes. Older versions
-- deleted horse_search_source/FTS/trigram wholesale and then repopulated only
-- the demo rows. Running `npm run db:seed:local` on a real 78k client D1 could
-- therefore make search appear to lose the registry even though the horse table
-- itself was still intact.
--
-- Demo IDs use a reserved high positive range so normal positive-HorseNo routes can
-- exercise the exact same profile/pedigree paths as production. The known client
-- registry occupies a far lower range; the seed touches only these reserved rows.
-- Never change this range without first checking the target registry for collisions.
PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO horses(id,name_latin,name_native,birth_year,birth_place_desc,breed_desc,sex_desc,color_desc,father_id,mother_id,description)
VALUES
  (900000001,'AURORA VALE','آرورا ویل',2018,'Shiraz','Arabian','Mare','Grey',900000002,900000003,'Synthetic demo horse.'),
  (900000002,'NORTH STAR',NULL,2009,'Tehran','Arabian','Stallion','Bay',900000004,900000005,'Synthetic demo sire.'),
  (900000003,'SILVER LILAC',NULL,2011,'Esfahan','Arabian','Mare','Grey',900000006,900000007,'Synthetic demo dam.'),
  (900000004,'DESERT KING',NULL,1999,'Yazd','Arabian','Stallion','Chestnut',NULL,NULL,NULL),
  (900000005,'MOON RIVER',NULL,2001,'Tehran','Arabian','Mare','Bay',NULL,NULL,NULL),
  (900000006,'ROYAL ECHO',NULL,2000,'Isfahan','Arabian','Stallion','Grey',NULL,NULL,NULL),
  (900000007,'DAWN SONG',NULL,2002,'Shiraz','Arabian','Mare','Grey',NULL,NULL,NULL),
  (900000010,'AURORA SKY',NULL,2022,'Shiraz','Arabian','Colt','Grey',900000011,900000001,'Synthetic offspring for descendant navigation.'),
  (900000011,'EMBER WIND',NULL,2016,'Kerman','Arabian','Stallion','Chestnut',NULL,NULL,'Synthetic demo sire.');

INSERT OR IGNORE INTO people(id,name_latin,name_native) VALUES
  (990000001,'Reza Demo','رضا نمونه'),
  (990000002,'Sara Example','سارا نمونه');
INSERT OR IGNORE INTO horse_people(horse_id,person_id,role) VALUES
  (900000001,990000001,'owner'),(900000001,990000002,'breeder'),(900000010,990000001,'owner');

-- Refresh ONLY the reserved demo search rows. Never clear client search rows.
DELETE FROM horse_search_fts WHERE rowid IN (900000001,900000002,900000003,900000004,900000005,900000006,900000007,900000010,900000011);
DELETE FROM horse_search_trigram WHERE rowid IN (900000001,900000002,900000003,900000004,900000005,900000006,900000007,900000010,900000011);
DELETE FROM horse_search_source WHERE horse_id IN (900000001,900000002,900000003,900000004,900000005,900000006,900000007,900000010,900000011);

INSERT INTO horse_search_source(horse_id,name_latin,name_native,identifiers,owners,breeders,father_name,mother_name,places,breed,all_text)
SELECT h.id, lower(h.name_latin), lower(COALESCE(h.name_native,'')),
       lower(trim(COALESCE(h.register_no,'') || ' ' || COALESCE(h.uel_no,'') || ' ' || COALESCE(h.life_number,''))),
       lower(COALESCE((SELECT group_concat(COALESCE(p.name_latin,p.name_native,''),' ') FROM horse_people hp JOIN people p ON p.id=hp.person_id WHERE hp.horse_id=h.id AND hp.role='owner'),'')),
       lower(COALESCE((SELECT group_concat(COALESCE(p.name_latin,p.name_native,''),' ') FROM horse_people hp JOIN people p ON p.id=hp.person_id WHERE hp.horse_id=h.id AND hp.role='breeder'),'')),
       lower(COALESCE(f.name_latin,'')), lower(COALESCE(m.name_latin,'')), lower(COALESCE(h.birth_place_desc,'')), lower(COALESCE(h.breed_desc,'')),
       lower(trim(h.id || ' ' || h.name_latin || ' ' || COALESCE(h.name_native,'') || ' ' || COALESCE(h.birth_year,'') || ' ' || COALESCE(h.birth_place_desc,'') || ' ' || COALESCE(h.breed_desc,'') || ' ' || COALESCE(f.name_latin,'') || ' ' || COALESCE(m.name_latin,'') || ' ' || COALESCE((SELECT group_concat(COALESCE(p.name_latin,p.name_native,''),' ') FROM horse_people hp JOIN people p ON p.id=hp.person_id WHERE hp.horse_id=h.id),'')))
FROM horses h LEFT JOIN horses f ON f.id=h.father_id LEFT JOIN horses m ON m.id=h.mother_id
WHERE h.id IN (900000001,900000002,900000003,900000004,900000005,900000006,900000007,900000010,900000011) AND h.deleted_at IS NULL;

INSERT INTO horse_search_fts(rowid,name_latin,name_native,identifiers,owners,breeders,father_name,mother_name,places,breed,all_text)
SELECT horse_id,name_latin,name_native,identifiers,owners,breeders,father_name,mother_name,places,breed,all_text
FROM horse_search_source WHERE horse_id IN (900000001,900000002,900000003,900000004,900000005,900000006,900000007,900000010,900000011);
INSERT INTO horse_search_trigram(rowid,all_text)
SELECT horse_id,all_text FROM horse_search_source WHERE horse_id IN (900000001,900000002,900000003,900000004,900000005,900000006,900000007,900000010,900000011);
