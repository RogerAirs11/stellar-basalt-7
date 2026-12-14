import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest

from tools.deployment_policy import ROOT, TARGET, derive, load, verify


class DeploymentPolicyTests(unittest.TestCase):
    def setUp(self):
        self.source = load(ROOT / 'wrangler.jsonc')

    def test_checked_in_config_and_round_trip(self):
        self.assertEqual(load(ROOT / TARGET), derive(self.source))
        with tempfile.TemporaryDirectory() as temp, contextlib.redirect_stdout(io.StringIO()):
            root = Path(temp)
            (root / 'wrangler.jsonc').write_text(json.dumps(self.source))
            verify(root, write=True)
            verify(root)
            changed = load(root / TARGET)
            changed['assets']['directory'] = 'dist'
            (root / TARGET).write_text(json.dumps(changed))
            with self.assertRaisesRegex(ValueError, 'drift'):
                verify(root)

    def test_reject_matching_but_unsafe_configs(self):
        for path, value in [
            (('assets','directory'), 'dist'), (('assets','binding'), 'FILES'),
            (('vars','ENABLE_DEMO_ADMIN_LOGIN'), '1'), (('vars','DB_PROVIDER_MODE'), 'supabase_full'),
            (('d1_databases',0,'binding'), 'PREVIEW'), (('hyperdrive',0,'binding'), 'CACHE'),
            (('ratelimits',0,'name'), 'OTHER'), (('assets','run_worker_first'), []),
        ]:
            with self.subTest(path=path):
                config = load(ROOT / 'wrangler.jsonc')
                target = config
                for field in path[:-1]:
                    target = target[field]
                target[path[-1]] = value
                with self.assertRaises(ValueError):
                    derive(config)

    def test_matching_but_unreviewed_pairs_are_rejected(self):
        for mutate in [
            lambda c: c['d1_databases'][0].update(database_id='0'*32),
            lambda c: c['hyperdrive'][0].update(id='0'*32),
            lambda c: c['ratelimits'][2]['simple'].update(limit=1000000),
            lambda c: c.update(env={'other': {}}),
            lambda c: c['durable_objects']['bindings'][0].update(class_name='Different'),
        ]:
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                config = load(ROOT/'wrangler.jsonc')
                mutate(config)
                (root/'wrangler.jsonc').write_text(json.dumps(config))
                (root/TARGET).write_text(json.dumps(derive(config)))
                for write in (False, True):
                    with self.assertRaisesRegex(ValueError, 'independent topology'):
                        verify(root, write=write)

    def test_duplicate_fields_are_not_last_wins(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'config.jsonc'
            path.write_text('{"assets":{},"assets":{}}')
            with self.assertRaisesRegex(ValueError, 'Duplicate'):
                load(path)
