import copy
from datetime import datetime, timezone, timedelta
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('increment',ROOT/'tools/plan_source_increment.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
NOW=datetime(2026,12,1,12,tzinfo=timezone.utc)


class IncrementPreflightTests(unittest.TestCase):
    def fixture(self):
        row={'horse_id':1,'field':'country_as_published','reported_value':'Historical source country',
             'source_slug':'source-one','archive_date':'2026-10-19','checked_date':None,'basis':'chip_and_name'}
        state={'id':1,'is_active':1,'deleted_at':None}
        payload={'kind':'public-source-increment-input-v1',
          'primary':{'provider':'d1','capturedAt':NOW.isoformat(),'rows':[state]},
          'secondary':{'provider':'supabase','capturedAt':NOW.isoformat(),'rows':[copy.deepcopy(state)]},
          'target':{'provider':'d1','capturedAt':NOW.isoformat(),'scopeHorseIds':[1],'scopeComplete':True,'detailRows':[],'basisRows':[]},
          'source':{'capturedAt':NOW.isoformat(),'recheckMethod':'saved-source-payload','rows':[row]}}
        return payload

    def prepare(self,payload):
        payload['source']['payloadSha256']=m.hashlib.sha256(m.canonical(payload['source']['rows']).encode()).hexdigest()
        return m.prepare(payload,NOW)

    def install_existing(self,payload):
        row=payload['source']['rows'][0]
        payload['target']['detailRows']=[{k:v for k,v in row.items() if k!='basis'}]
        payload['target']['basisRows']=[{k:row[k] for k in ['horse_id','source_slug','basis']}]

    def test_new_annotation_is_only_a_private_proposal_not_a_write_or_freshness_claim(self):
        p=self.fixture();before=copy.deepcopy(p);r=self.prepare(p)
        self.assertEqual(r['summary']['proposed_annotation_rows'],1)
        self.assertEqual(r['summary']['new_observations_archived_before_execution_day'],1)
        for key in ['database_writes_performed','apply_commands_emitted','canonical_mutations_authorized']:
            self.assertEqual(r['summary'][key],0)
        self.assertFalse(r['summary']['latest_or_complete_dataset_certified'])
        self.assertNotIn('statements',r);self.assertEqual(p['source']['rows'],before['source']['rows'])

    def test_existing_exact_fact_and_basis_skip_even_in_nonempty_tables(self):
        p=self.fixture();self.install_existing(p);r=self.prepare(p)
        self.assertEqual(r['summary']['dispositions'],{'already_present_exact':1})
        self.assertEqual(r['proposedRows'],[]);self.assertEqual(r['proposedNewBasis'],[])

    def test_existing_different_value_or_dates_are_held_not_overwritten(self):
        for field,value in [('reported_value','Other'),('archive_date','2026-10-18'),('checked_date','2026-11-21')]:
            p=self.fixture();self.install_existing(p);p['target']['detailRows'][0][field]=value
            with self.subTest(field=field):
                r=self.prepare(p);self.assertEqual(r['summary']['dispositions'],{'existing_fact_conflict_or_orphan':1});self.assertEqual(r['proposedRows'],[])

    def test_missing_or_conflicting_existing_basis_does_not_repair_identity_automatically(self):
        p=self.fixture();self.install_existing(p);p['target']['basisRows']=[]
        self.assertEqual(self.prepare(p)['summary']['dispositions'],{'existing_fact_conflict_or_orphan':1})
        p=self.fixture();self.install_existing(p);p['target']['basisRows'][0]['source_slug']='different'
        self.assertEqual(self.prepare(p)['summary']['dispositions'],{'existing_source_basis_conflict':1})

    def test_orphan_history_blocks_additional_fields(self):
        p=self.fixture();self.install_existing(p);p['target']['basisRows']=[]
        p['source']['rows'][0]['field']='use_as_published'
        self.assertEqual(self.prepare(p)['summary']['dispositions'],{'orphan_target_history_requires_review':1})

    def test_visibility_and_name_only_basis_are_held(self):
        for provider in ['primary','secondary']:
            p=self.fixture();p[provider]['rows'][0]['is_active']=0
            self.assertEqual(self.prepare(p)['summary']['dispositions'],{'missing_or_not_public_in_both_receipts':1})
        p=self.fixture();p['source']['rows'][0]['basis']='corroborated_name'
        self.assertEqual(self.prepare(p)['summary']['dispositions'],{'unreviewed_or_name_only_linkage':1})

    def test_canonical_fields_are_never_proposed(self):
        for field in ['father_id','mother_id','birth_year','name_latin','is_active','career_total']:
            p=self.fixture();p['source']['rows'][0]['field']=field
            self.assertEqual(self.prepare(p)['summary']['dispositions'],{'canonical_or_nonallowlisted_field':1})

    def test_stale_future_naive_and_wrong_provider_receipts_refuse(self):
        for role in ['primary','secondary','target','source']:
            for stamp in [(NOW-timedelta(seconds=901)).isoformat(),(NOW+timedelta(seconds=1)).isoformat(),'2026-12-01T12:00:00']:
                p=self.fixture();p[role]['capturedAt']=stamp
                with self.subTest(role=role,stamp=stamp),self.assertRaises(ValueError):self.prepare(p)
        p=self.fixture();p['primary']['provider']='turso'
        with self.assertRaises(ValueError):self.prepare(p)

    def test_incomplete_scope_and_duplicate_states_refuse(self):
        for change in ['incomplete','wrong-scope','duplicate-state','duplicate-detail']:
            p=self.fixture()
            if change=='incomplete':p['target']['scopeComplete']=False
            if change=='wrong-scope':p['target']['scopeHorseIds']=[2]
            if change=='duplicate-state':p['primary']['rows']*=2
            if change=='duplicate-detail':self.install_existing(p);p['target']['detailRows']*=2
            with self.subTest(change=change),self.assertRaises(ValueError):self.prepare(p)

    def test_source_hash_mismatch_refused(self):
        p=self.fixture();p['source']['payloadSha256']='0'*64
        with self.assertRaisesRegex(ValueError,'hash mismatch'):m.prepare(p,NOW)

    def test_candidate_duplicates_collapse_and_conflicts_stop(self):
        p=self.fixture();p['source']['rows']*=2;r=self.prepare(p)
        self.assertEqual(r['summary']['proposed_annotation_rows'],1);self.assertEqual(r['summary']['dispositions'],{'identical_candidate_duplicate':1})
        p=self.fixture();p['source']['rows'].append({**p['source']['rows'][0],'reported_value':'conflict'})
        with self.assertRaisesRegex(ValueError,'Conflicting candidate'):self.prepare(p)

    def test_same_horse_conflicting_source_links_stop(self):
        p=self.fixture();p['source']['rows'].append({**p['source']['rows'][0],'field':'use_as_published','source_slug':'other'})
        with self.assertRaisesRegex(ValueError,'source link'):self.prepare(p)

    def test_future_impossible_dates_and_backdated_rechecks_stop(self):
        for archive,checked in [('2026-12-02',None),('2026-02-30',None),('2026-10-19','2026-10-18'),('2026-10-19','2026-12-02')]:
            p=self.fixture();p['source']['rows'][0].update(archive_date=archive,checked_date=checked)
            with self.subTest(archive=archive,checked=checked),self.assertRaises(ValueError):self.prepare(p)

    def test_row_cap_and_unsafe_ids_refuse(self):
        p=self.fixture();p['source']['rows']*=1001
        with self.assertRaises(ValueError):self.prepare(p)
        for ident in [True,1.0,'01',0,9007199254740992]:
            p=self.fixture();p['source']['rows'][0]['horse_id']=ident
            with self.subTest(ident=ident),self.assertRaises(ValueError):self.prepare(p)

    def test_cli_private_permissions_aggregate_stdout_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);source=root/'input.json';target=root/'private'/'plan.json'
            p=self.fixture();now=datetime.now(timezone.utc)
            for role in ['primary','secondary','target','source']:p[role]['capturedAt']=now.isoformat()
            p['source']['payloadSha256']=m.hashlib.sha256(m.canonical(p['source']['rows']).encode()).hexdigest()
            source.write_text(json.dumps(p))
            command=[sys.executable,str(ROOT/'tools/plan_source_increment.py'),'--input',str(source),'--out',str(target)]
            result=subprocess.run(command,capture_output=True,text=True,check=True)
            self.assertEqual(target.stat().st_mode & 0o777,0o600)
            self.assertNotIn('Historical source country',result.stdout)
            self.assertEqual(json.loads(result.stdout)['database_writes_performed'],0)
            original=target.read_bytes();again=subprocess.run(command,capture_output=True,text=True)
            self.assertNotEqual(again.returncode,0);self.assertEqual(target.read_bytes(),original)

    def test_cli_refuses_private_output_inside_public_repository(self):
        target=ROOT/'private-plan-must-not-exist.json'
        result=subprocess.run([sys.executable,str(ROOT/'tools/plan_source_increment.py'),'--input','unused','--out',str(target)],capture_output=True,text=True)
        self.assertNotEqual(result.returncode,0);self.assertFalse(target.exists())


if __name__=='__main__':unittest.main()
