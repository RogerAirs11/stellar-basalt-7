import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('release_gate', ROOT/'tools/verify-release-gates.py')
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


class ReleaseGateTests(unittest.TestCase):
    def fixture(self):
        sha = 'a'*40
        run = {'id': 12, 'name': 'CI', 'path': '.github/workflows/ci.yml', 'head_sha': sha, 'head_branch': 'main', 'event': 'push',
               'head_repository': {'full_name': 'owner/repo'}, 'status': 'completed', 'conclusion': 'success',
               'run_number': 4, 'run_attempt': 1}
        jobs = [{'name': name, 'status': 'completed', 'conclusion': 'success'} for name in gate.REQUIRED_JOBS]
        state = {'tip': sha, 'runs': [run], 'jobs': jobs}

        def get(path):
            if '/commits/main' in path: return {'sha': state['tip']}
            if '/jobs?' in path: return {'jobs': state['jobs']}
            return {'workflow_runs': state['runs']}
        return sha, state, get

    def test_exact_revision_all_gates(self):
        sha, state, get = self.fixture()
        self.assertEqual(gate.verify(sha, 'owner/repo', get)['ci_run'], 12)

    def test_branch_names_and_malformed_sha_refused(self):
        _, _, get = self.fixture()
        for sha in ['main', 'a'*39, 'A'*40, 'a'*40+';echo x']:
            with self.subTest(sha=sha), self.assertRaises(ValueError):gate.verify(sha, 'owner/repo', get)

    def test_stale_main_refused(self):
        sha, state, get = self.fixture();state['tip'] = 'b'*40
        with self.assertRaisesRegex(ValueError, 'current main'):gate.verify(sha, 'owner/repo', get)

    def test_missing_failed_cancelled_and_skipped_jobs_refused(self):
        for change in ['missing', 'failure', 'cancelled', 'skipped']:
            sha, state, get = self.fixture()
            if change == 'missing':state['jobs'].pop()
            else:state['jobs'][0]['conclusion'] = change
            with self.subTest(change=change), self.assertRaises(ValueError):gate.verify(sha, 'owner/repo', get)

    def test_wrong_branch_repository_and_event_refused(self):
        for key, value in [('head_branch','work/candidate'),('head_repository',{'full_name':'other/repo'}),('event','pull_request'),('path','.github/workflows/unrelated.yml')]:
            sha, state, get = self.fixture();state['runs'][0][key] = value
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'No exact-main'):gate.verify(sha, 'owner/repo', get)

    def test_latest_retry_must_be_successful(self):
        sha, state, get = self.fixture()
        state['runs'].append({**state['runs'][0], 'run_attempt': 2, 'conclusion': 'failure'})
        with self.assertRaisesRegex(ValueError, 'Newest'):gate.verify(sha, 'owner/repo', get)

    def test_postbuild_only_designated_generated_output_may_differ(self):
        spec = importlib.util.spec_from_file_location('build_tree_gate', ROOT/'tools/verify-release-build-tree.py')
        module = importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        sha = 'a'*40
        self.assertEqual(module.validate(sha,sha,sha,['public/f/modern-horse/index.html']),sha)
        for paths in [['src/worker.ts'],['package-lock.json'],['public/f/modern-horse/../escape'],['public/f/modern-horse-impostor/a.js']]:
            with self.subTest(paths=paths), self.assertRaises(ValueError):module.validate(sha,sha,sha,paths)
        with self.assertRaises(ValueError):module.validate(sha,sha,'b'*40,[])

    def test_source_workflows_have_one_shipper_and_required_browser_job(self):
        auto = (ROOT/'.github/workflows/deploy.yml').read_text()
        retired = (ROOT/'.github/workflows/deploy-production.yml').read_text()
        ci = (ROOT/'.github/workflows/ci.yml').read_text()
        self.assertIn('workflow_run:',auto);self.assertIn('python tools/verify-release-gates.py',auto)
        self.assertIn('environment: production',auto);self.assertIn('require-r95-release-approval.mjs',auto)
        self.assertIn('group: equine-registry-production',auto)
        self.assertIn('group: equine-registry-production',retired)
        self.assertNotIn('npx wrangler',retired);self.assertIn('exit 1',retired)
        self.assertIn('uses: ./.github/workflows/database-atlas-browser.yml',ci)


if __name__ == '__main__':unittest.main()
