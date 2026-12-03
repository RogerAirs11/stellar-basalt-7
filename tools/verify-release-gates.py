#!/usr/bin/env python3
"""Read-only exact-revision release gate. No artifact execution, deploy, or DDL."""
import json
import os
import re
import urllib.parse
import urllib.request

REQUIRED_JOBS = {'Typecheck + Tests + Build', 'SQLite-to-PostgreSQL migration parity gate', 'Atlas browser checks / browser'}


def verify(sha, repository, get):
    if not re.fullmatch(r'[a-f0-9]{40}', sha):
        raise ValueError('An exact lowercase 40-character source SHA is required')
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repository):
        raise ValueError('Invalid repository')
    base = '/repos/' + repository
    if get(base + '/commits/main')['sha'] != sha:
        raise ValueError('Source revision is not current main; refuse stale release')
    runs = get(base + '/actions/runs?' + urllib.parse.urlencode({'head_sha': sha, 'branch': 'main', 'per_page': 100}))['workflow_runs']
    # Check run identity, repository and event, not an unrelated green branch.
    runs = [r for r in runs if r['name'] == 'CI' and r.get('path') == '.github/workflows/ci.yml' and r['head_sha'] == sha and r['head_branch'] == 'main'
            and r.get('head_repository', {}).get('full_name') == repository and r['event'] in ('push', 'workflow_dispatch')]
    if not runs:
        raise ValueError('No exact-main CI run')
    run = max(runs, key=lambda r: (r['run_number'], r['run_attempt'], r['id']))
    if run['status'] != 'completed' or run['conclusion'] != 'success':
        raise ValueError('Newest exact-main CI attempt has not succeeded')
    jobs = get(base + '/actions/runs/' + str(run['id']) + '/attempts/' + str(run['run_attempt']) + '/jobs?per_page=100')['jobs']
    successful = {j['name'] for j in jobs if j['status'] == 'completed' and j['conclusion'] == 'success'}
    if not REQUIRED_JOBS <= successful:
        raise ValueError('A required quality/PostgreSQL/browser job is absent or not successful')
    return {'source_sha': sha, 'ci_run': run['id'], 'ci_attempt': run['run_attempt'], 'required_jobs': sorted(REQUIRED_JOBS)}


def main():
    token = os.environ.get('GITHUB_TOKEN')
    if not token:
        raise SystemExit('Release gate requires managed GITHUB_TOKEN; no credential fallback')

    def get(path):
        request = urllib.request.Request('https://api.github.com' + path, headers={
            'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json',
            'User-Agent': 'equine-registry-release-gate', 'X-GitHub-Api-Version': '2022-11-28'})
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    try:
        print(json.dumps(verify(os.environ.get('RELEASE_SHA', ''), os.environ.get('GITHUB_REPOSITORY', ''), get), indent=2))
    except Exception:
        # Do not log headers, response bodies, tokens or arbitrary API messages.
        raise SystemExit('Release refused: exact-main revision / required CI jobs could not be verified') from None


if __name__ == '__main__':
    main()
