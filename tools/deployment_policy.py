"""Generate and verify the explicit production config without touching Cloudflare."""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = 'wrangler.deploy.jsonc'
# Review baseline, not proof of live identity. Never update this via --write.
# Production independently checks a protected environment approval as well.
REVIEWED_CONFIG = '67600abbdb362a02d324dedc0dca0f950d5f7c519abefa7537ab328c174e0376'


def config_hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, 'Duplicate config field')
        result[key] = value
    return result


def load(path):
    # The production subset permits whole-line comments only. Reject other
    # extensions rather than guessing how Wrangler would parse them.
    data = '\n'.join(line for line in path.read_text(encoding='utf8').splitlines()
                     if not line.lstrip().startswith('//'))
    return json.loads(data, object_pairs_hook=unique)


def derive(source):
    require(source['name'] == 'equine-registry-live' and source['main'] == './src/worker.ts', 'Worker identity')
    variables = source['vars']
    require(variables['APP_ENV'] == 'production' and variables['DB_PROVIDER_MODE'] == 'd1_primary_with_read_failover', 'Production authority')
    require(all(variables[key] == '0' for key in ('ENABLE_DEMO_ADMIN_LOGIN','DEMO_PAYMENTS_ENABLED','DEMO_NOTIFICATIONS_ENABLED')), 'Demo enabled')
    assets = source['assets']
    require('directory' not in assets and assets['binding'] == 'ASSETS' and assets['not_found_handling'] == 'single-page-application', 'Asset binding')
    require(assets['run_worker_first'] == ['/api/*', '/research/database-atlas', '/research/database-atlas/*'], 'Worker routing')
    require([item['binding'] for item in source['d1_databases']] == ['DB'], 'D1 binding')
    db = source['d1_databases'][0]
    require(db['database_name'] == 'horse-registry' and db['database_id'] and db['database_id'] != db['preview_database_id'], 'D1 target')
    require([item['binding'] for item in source['hyperdrive']] == ['SUPABASE_HYPERDRIVE'], 'Hyperdrive binding')
    require([item['name'] for item in source['durable_objects']['bindings']] == ['GEMINI_RELAY'], 'Relay binding')
    require(sorted(item['name'] for item in source['ratelimits']) == [name+'_RATE_LIMITER' for name in ('ACCOUNT','AUTH','EXPENSIVE','PUBLIC','WRITE')], 'Rate limit bindings')
    return {**source, 'assets': {**assets, 'directory': 'dist/client'}}


def verify(root=ROOT, write=False):
    expected = derive(load(root / 'wrangler.jsonc'))
    target = root / TARGET
    digest = config_hash(expected)
    require(digest == REVIEWED_CONFIG, 'Configuration has not passed independent topology review')
    if write:
        text = '// Generated from wrangler.jsonc: python tools/deployment_policy.py --write\n'
        target.write_text(text + json.dumps(expected, indent=2, ensure_ascii=False) + '\n', encoding='utf8')
    require(config_hash(load(target)) == digest, 'Production configuration drift; review and regenerate')
    print('Production config SHA-256:', digest)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--write', action='store_true', help='regenerate tracked config locally, not a deployment')
    verify(write=parser.parse_args().write)
