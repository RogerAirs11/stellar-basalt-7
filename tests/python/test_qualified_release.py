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
