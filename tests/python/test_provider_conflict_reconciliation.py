import copy
import importlib.util
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('triage',ROOT/'tools/reconcile-provider-conflicts.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class ConflictTriageTests(unittest.TestCase):
 def setUp(self):
  row={'id':1,'is_active':1,'deleted_at':None,'name_latin':'Synthetic Alpha','name_native':None,'birth_year':2000,'sex_desc':'mare','father_id':None,'mother_id':None,'microchip_no':'985154000123456','uel_no':'364001000123456','register_no':None}
  self.primary={1:row,2:{**row,'id':2,'father_id':3}}
  self.secondary=copy.deepcopy(self.primary);self.secondary[1]['deleted_at']='2026-10-23'
  self.logs={'reviewed-history.csv':[{'loser':'1','keeper':'2'}]}
 def result(self):return m.reconcile([1],self.logs,self.primary,self.secondary)
 def test_strong_evidence_produces_review_only_not_a_canonical_merge(self):
  result=self.result();self.assertEqual(result['proposals'][0]['classification'],'dual_identifier_review')
  self.assertFalse(result['proposals'][0]['canonical_change_authorized']);self.assertEqual(result['summary']['canonical_merges_performed'],0)
 def test_name_only_is_never_promoted(self):
  for rows in [self.primary,self.secondary]:
   for r in rows.values():r['microchip_no']=None;r['uel_no']=None
  self.assertEqual(self.result()['proposals'][0]['classification'],'historical_merge_review')
 def test_placeholder_identifiers_fail(self):
  for value in ['000000000000000','111111111111111','12345','98515400012345a',None]:self.assertFalse(m.physical_id(value))
 def test_conflicting_parent_or_identifier_holds_even_if_names_match(self):
  self.primary[1]['father_id']=4;self.secondary[1]['father_id']=4
  self.assertEqual(self.result()['proposals'][0]['classification'],'historical_merge_review')
  self.primary[1]['father_id']=None;self.secondary[1]['father_id']=None;self.secondary[2]['uel_no']='364001000999999'
  self.assertEqual(self.result()['proposals'][0]['classification'],'historical_merge_review')
 def test_hidden_or_chained_target_is_not_a_strong_candidate(self):
  self.primary[2]['deleted_at']='hidden';self.assertEqual(self.result()['proposals'][0]['classification'],'visibility_or_chain_review')
 def test_missing_history_is_explicit_and_conflicting_history_is_refused(self):
  self.logs={};self.assertEqual(self.result()['proposals'][0]['classification'],'unexplained_visibility_review')
  self.logs={'one':[{'loser':'1','keeper':'2'}],'two':[{'loser':'1','keeper':'3'}]}
  with self.assertRaises(ValueError):self.result()
if __name__=='__main__':unittest.main()
