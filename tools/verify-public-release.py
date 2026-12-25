#!/usr/bin/env python3
"""Bounded public-only postflight. Never calls production mutation endpoints."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://equine-registry-live.rogerfires10.workers.dev'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    if not re.fullmatch('[a-f0-9]{40}', args.sha):raise SystemExit('Exact source SHA required')
    checks = []

    def read(path):
        request = urllib.request.Request(BASE+path, headers={'User-Agent':'Registry-Bounded-Release-Postflight'})
        try:response = urllib.request.urlopen(request, timeout=45)
        except urllib.error.HTTPError as error:response = error
        with response:
            body = response.read(1_500_001)
            if len(body) > 1_500_000:raise ValueError('Unexpected response size')
            checks.append({'path':path,'status':response.status,'bytes':len(body)})
            return response.status, response.headers, body

    import time
    for _attempt in range(5):
        status, headers, body = read('/api/health');health = json.loads(body)
        if status == 200 and health.get('ok') and health.get('sourceFingerprint') == args.sha:
            break
        if _attempt < 4:
            time.sleep(5)
    assert status == 200 and health['ok'] and health.get('sourceFingerprint') == args.sha
    assert health['database']['active'] in ('d1', 'supabase', 'turso')
    assert health['analyticsReady'] is False and health['snapshotStale'] is True
    assert 'no-store' in headers.get('Cache-Control','')
    status, headers, body = read('/api/quality/summary');quality = json.loads(body)
    assert status == 200 and quality.get('summarySource') == 'live-public-sql' and quality.get('snapshotStale') is not False
    assert 'no-store' in headers.get('Cache-Control','')
    status, headers, body = read('/api/registry/facets')
    assert status == 200 and 'no-store' in headers.get('Cache-Control','')
    assert headers.get('x-registry-facet-source') in ('published','published-pg','live-public-sql')
    status, headers, body = read('/api/analytics/registry')
    assert status == 200 and 'no-store' in headers.get('Cache-Control','')
    snapshot = json.loads(body)
    assert snapshot['audiencePolicy'] == 'public-active-v1'
    assert type(snapshot['canonicalRevision']) is int and snapshot['canonicalRevision'] >= 0
    assert re.fullmatch('sha256:[a-f0-9]{64}', snapshot['sourceRevision'])
    assert snapshot['horseCount'] > 0 and 'runtimeSummary' not in snapshot
    assert snapshot['activity']['active']['count'] == snapshot['horseCount']
    assert sum(snapshot['parentage'][key] for key in ('bothParents','oneParent','noParents')) == snapshot['horseCount']
    assert snapshot['birthYears'] and snapshot['premium']['referencePopulations']
    assert snapshot['premium']['influenceTrajectories']
    status, _, _ = read('/api/admin/horses/13611/merge-preview');assert status in (401,403)
    root = '/research/database-atlas'
    for suffix, file in [('', 'atlas.html'),('/atlas.css','atlas.css'),('/atlas.js','atlas-client.js')]:
        status, headers, body = read(root+suffix)
        assert status == 200 and body == (ROOT/'src/research'/file).read_bytes()
        assert 'noindex' in headers.get('X-Robots-Tag','') and headers.get('Referrer-Policy') == 'no-referrer'
        assert "script-src 'self'" in headers.get('Content-Security-Policy','')
    status, _, body = read(root+'/schema.json');schema=json.loads(body)
    assert status == 200 and schema == json.loads((ROOT/'src/research/schema-snapshot.json').read_text())
    assert hashlib.sha256(json.dumps(schema['tables'],sort_keys=True,separators=(',',':')).encode()).hexdigest() == schema['sha256']
    print(json.dumps({'source_sha':args.sha,'passed':True,'checks':checks,'scope':'Bounded unauthenticated reads; no canonical mutation, load test or independent Cloudflare deployment-management attestation.'},indent=2))


if __name__ == '__main__':main()
