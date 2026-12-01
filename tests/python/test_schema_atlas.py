import importlib.util
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('atlas',ROOT/'tools/build-schema-atlas.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class AtlasTests(unittest.TestCase):
 def test_derives_structure_without_records_sql_bodies_or_arbitrary_defaults(self):
  objects=[{'name':'horses','type':'table','sql':"CREATE TABLE horses(id INTEGER PRIMARY KEY,name TEXT NOT NULL,secret_default TEXT DEFAULT 'PRIVATE_FIXTURE',father_id INTEGER REFERENCES horses(id))"},{'name':'idx_name','type':'index','tbl_name':'horses','sql':'CREATE INDEX idx_name ON horses(name)'},{'name':'_cf_KV','type':'table','sql':'CREATE TABLE _cf_KV(key TEXT)'},{'name':'horse_search_fts_data','type':'table','sql':'CREATE TABLE horse_search_fts_data(id INTEGER)'}]
  result=m.build(objects,'2026-12-01T00:00:00Z');self.assertEqual(len(result['tables']),1)
  horse=result['tables'][0];self.assertEqual(horse['foreignKeys'][0]['table'],'horses');self.assertEqual(horse['indexes'][0]['columns'],['name'])
  self.assertEqual(horse['columns'][2]['default'],'[literal/expression omitted]')
  self.assertFalse(horse['columns'][0]['notNull']);self.assertEqual(horse['columns'][0]['primaryKeyOrder'],1)
  self.assertNotIn('PRIVATE_FIXTURE',str(result));self.assertNotIn('CREATE TABLE',str(result));self.assertEqual(len(result['excludedObjects']),2)
 def test_fingerprint_is_structural_and_stable_not_a_count_or_timestamp_hash(self):
  objects=[{'name':'horses','type':'table','sql':'CREATE TABLE horses(id INTEGER PRIMARY KEY)'}]
  self.assertEqual(m.build(objects,'first')['sha256'],m.build(objects,'second')['sha256'])
  changed=[{'name':'horses','type':'table','sql':'CREATE TABLE horses(id INTEGER PRIMARY KEY,name TEXT)'}]
  self.assertNotEqual(m.build(objects,'first')['sha256'],m.build(changed,'first')['sha256'])
if __name__=='__main__':unittest.main()
