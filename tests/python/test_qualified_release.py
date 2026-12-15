import copy
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import zipfile

from tools.qualified_release import POLICY as P, ROOT, artifact, bundle, validate


class ReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.commit = 'a'*40
        self.candidate = 'b'*64
        self.hashes = {'proof.txt': hashlib.sha256(b'synthetic fixture').hexdigest()}
        def proof(result='PASSED'):
            return dict(candidate_artifact_sha256=self.candidate, reviewed_by='independent',
                        path='proof.txt', sha256=self.hashes['proof.txt'], result=result)
        self.receipt = dict(revision='3.0', source_commit=self.commit, candidate_artifact_sha256=self.candidate,
            scope_owner='owner', scope_approval=proof('APPROVED'), release_scope='FULL_AUTHORIZED_REGISTRY_DEMO',
            capabilities={k: dict(decision='ENABLED', reason='fixture', evidence=proof('APPROVED')) for k in P['capabilities']},
            packets={k:proof() for k in P['depends']}, cases={k:proof() for k in P['cases']},
            proofs={k:proof() for k in P['mandatory_proofs'] + P['full_registry_additional_proofs']})

        p = P['proposal']
        self.receipt['proposal'] = dict(revision='3.3', proposal_sha256=p['proposal_sha256'],
            gate='O06', gates={'O06':proof()}, demo_scope=proof('APPROVED'),
            packets={k:proof() for k in p['national_live_mandatory_packets']},
            dispositions={k:dict(decision='ENABLED',reason='fixture',approval=proof('APPROVED'))
                          for k in p['bounded_demo_conditional_packets']},
            cases={k:proof() for k in p['cases']}, proofs={k:proof() for k in p['proofs']})

    def test_proposal_requires_all_cases_and_real_off_state_proofs(self):
        r=self.receipt['proposal']
        def run():
            validate(self.receipt,self.commit,self.candidate,self.hashes)
        case=next(k for k,v in P['proposal']['cases'].items() if v=='PR07')
        removed=r['cases'].pop(case)
        with self.assertRaises(ValueError): run()
        r['cases'][case]=removed
        r['dispositions']['PR07']['decision']='DISABLED'
        with self.assertRaises(ValueError): run()
        r['packets']['PR07']['result']='PASSED_DISABLED'
        with self.assertRaises(ValueError): run()
        for key, packet in P['proposal']['cases'].items():
            if packet=='PR07':r['cases'][key]['result']='PASSED_DISABLED'
        with self.assertRaises(ValueError): run()
        r['proofs']['scientific_validation']['result']='PASSED_DISABLED'
        run()
        r['dispositions']['PR07']['approval']['reviewed_by']=''
        with self.assertRaises(ValueError): run()

    def test_national_is_not_a_demo_or_synthetic_scope(self):
        r=self.receipt['proposal']
        r['gate']='O09'
        def run():
            validate(self.receipt,self.commit,self.candidate,self.hashes)
        with self.assertRaises(ValueError): run()
        r['gates']['O09']=copy.deepcopy(r['gates']['O06'])
        r['phases']={str(i):copy.deepcopy(r['gates']['O06']) for i in range(5)}
        r['governance']={k:copy.deepcopy(r['demo_scope']) for k in P['proposal']['governance']}
        with self.assertRaises((ValueError,KeyError)): run()
        r['national_proofs']={k:copy.deepcopy(r['gates']['O06']) for k in P['proposal']['national_proofs']}
        run()
        missing=r['national_proofs'].pop('national_provider_continuity')
        with self.assertRaises(ValueError): run()
        r['national_proofs']['national_provider_continuity']=missing
        self.receipt['release_scope']='BOUNDED_SYNTHETIC_DEMO'
        with self.assertRaises(ValueError): run()
        self.receipt['release_scope']='FULL_AUTHORIZED_REGISTRY_DEMO'
        r['governance'].popitem()
        with self.assertRaises(ValueError): run()

    def test_named_proposal_proofs_required(self):
        for key in P['proposal']['proofs']:
            r=copy.deepcopy(self.receipt);r['proposal']['proofs'].pop(key)
            with self.assertRaises(ValueError): validate(r,self.commit,self.candidate,self.hashes)

    def test_exact_records_and_denials(self):
        validate(self.receipt, self.commit, self.candidate, self.hashes)
        for change in [lambda r:r.update(source_commit='c'*40),lambda r:r.update(candidate_artifact_sha256='d'*64),
                       lambda r:r.update(revision='2.0'),lambda r:r['cases'].popitem(),lambda r:r['packets'].popitem(),
                       lambda r:r['capabilities']['ai_assistant'].update(decision='DISABLED'),
                       lambda r:r['proofs']['exact_candidate'].update(reviewed_by='owner'),
                       lambda r:r['scope_approval'].update(reviewed_by=' '),
                       lambda r:r['scope_approval'].update(sha256='e'*64),
                       lambda r:r.update(alternative_primary_modes_claimed=['unknown']),
                       lambda r:r['proofs'].pop(P['full_registry_additional_proofs'][0])]:
            broken=copy.deepcopy(self.receipt)
            change(broken)
            with self.assertRaises((ValueError, KeyError)):
                validate(broken, self.commit, self.candidate, self.hashes)

    def test_private_zip_digest_scope_and_paths(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp)/'review.zip'
            def run(data=b'synthetic fixture', name='proof.txt', approved=None):
                with zipfile.ZipFile(path,'w') as archive:
                    archive.writestr('receipt.json',json.dumps(self.receipt))
                    archive.writestr(name,data)
                bundle(path,approved or hashlib.sha256(path.read_bytes()).hexdigest(),self.commit,self.candidate)
            run()
            for changes in [dict(data=b'changed'),dict(name='../proof.txt'),dict(approved='0'*64)]:
                with self.assertRaises(ValueError):
                    run(**changes)
            self.receipt['release_scope']='BOUNDED_SYNTHETIC_DEMO'
            with self.assertRaises(ValueError):
                run()

    def test_worker_and_assets_cannot_change(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            paths=['worker.js','dist/client/index.html','wrangler.jsonc','wrangler.deploy.jsonc','package-lock.json',
                   'src/donor-apps/modern-horse/package-lock.json','tools/release-requirements.json','migrations/0001.sql','ops/file.sql']
            for name in paths:
                (root/name).parent.mkdir(parents=True,exist_ok=True)
                (root/name).write_text('fixture')
            def current():
                return artifact(root,root/'worker.js',self.commit)
            original=current()
            for name in paths:
                (root/name).write_text('changed')
                self.assertNotEqual(original,current())
                (root/name).write_text('fixture')

    def test_no_direct_publish_or_migration(self):
        scripts=json.loads((ROOT/'package.json').read_bytes())['scripts']
        for k in ['deploy','db:migrate:remote']:
            self.assertIn('throw Error', scripts[k])
            self.assertNotIn('wrangler', scripts[k])
        workflow=(ROOT/'.github/workflows/deploy.yml').read_text()
        self.assertLess(workflow.index('python tools/qualified_release.py'),workflow.index('--no-bundle'))
        self.assertNotIn('migrations apply',workflow)
