import importlib.util
import sqlite3
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('projection',ROOT/'tools/plan-source-projection.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class SourceProjectionTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:');self.db.row_factory=sqlite3.Row
        self.db.executescript("CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active INTEGER,deleted_at TEXT); INSERT INTO horses VALUES(1,1,NULL),(2,0,NULL);")
        for name in ['0124_public_source_details.sql','0125_source_link_basis.sql']:
            self.db.executescript((ROOT/'migrations'/name).read_text())
        self.state=[{'id':1,'is_active':1,'deleted_at':None},{'id':2,'is_active':0,'deleted_at':None}]
        self.row={'horse_id':1,'field':'country_as_published','reported_value':"Test 'quoted' کشور",'source_slug':'test-slug','archive_date':'2026-10-19','checked_date':None,'basis':'chip_and_name'}
    def tearDown(self):self.db.close()
    def prepare(self,rows=None,secondary=None):return m.prepare(rows or [self.row],self.state,secondary or self.state)
    def apply(self,plan):
        for sql in plan['statements']:self.db.execute(sql)
    def read(self):return [dict(x) for x in self.db.execute('SELECT d.*,b.basis FROM horse_public_source_details d JOIN horse_public_source_basis b ON b.horse_id=d.horse_id AND b.source_slug=d.source_slug')]
    def test_exact_readback_quote_and_zero_change_replay(self):
        plan=self.prepare();self.apply(plan)
        self.assertEqual(m.verify_readback(plan,self.read())['verified_rows'],1)
        changes=self.db.total_changes;self.apply(plan);self.assertEqual(changes,self.db.total_changes)
    def test_omits_disputed_visibility_and_unreviewed_fields_or_basis(self):
        rows=[self.row,{**self.row,'horse_id':2},{**self.row,'field':'microchip_no'},{**self.row,'basis':'corroborated_name'}]
        plan=self.prepare(rows)
        self.assertEqual(plan['approved_rows'],1);self.assertEqual(sum(plan['held_rows_by_reason'].values()),3)
        with self.assertRaises(ValueError):self.prepare(secondary=[{'id':1,'is_active':1,'deleted_at':'withdrawn'}])
    def test_conflicting_payload_or_slug_and_budget_are_refused(self):
        with self.assertRaises(ValueError):self.prepare([self.row,{**self.row,'reported_value':'different'}])
        with self.assertRaises(ValueError):self.prepare([{**self.row,'source_slug':'../unsafe'}])
        with self.assertRaises(ValueError):m.prepare([self.row],self.state,self.state,max_writes=1)
    def test_live_primary_withdrawal_between_plan_and_write_is_respected(self):
        plan=self.prepare();self.db.execute('UPDATE horses SET is_active=0 WHERE id=1');self.apply(plan)
        self.assertEqual(self.read(),[])
        with self.assertRaises(ValueError):m.verify_readback(plan,self.read())
    def test_existing_different_payload_is_never_replaced_or_reported_verified(self):
        self.db.execute("INSERT INTO horse_public_source_basis VALUES(1,'test-slug','chip_and_name')")
        self.db.execute("INSERT INTO horse_public_source_details VALUES(1,'country_as_published','existing','test-slug','2026-10-19',NULL)")
        plan=self.prepare();self.apply(plan)
        self.assertEqual(self.read()[0]['reported_value'],'existing')
        with self.assertRaises(ValueError):m.verify_readback(plan,self.read())
    def test_existing_conflicting_identity_basis_cannot_admit_an_observation(self):
        self.db.execute("INSERT INTO horse_public_source_basis VALUES(1,'other-slug','chip_and_name')")
        self.apply(self.prepare());self.assertEqual(self.read(),[])

if __name__=='__main__':unittest.main()
