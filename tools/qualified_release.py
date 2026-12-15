"""Fail closed before publishing a prebundled Worker. No evidence extraction or execution."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import zipfile

if __package__:
    from .deployment_policy import ROOT, REVIEWED_CONFIG, unique, verify
    from .peak_storage import verify_capacity
else:
    from deployment_policy import ROOT, REVIEWED_CONFIG, unique, verify
    from peak_storage import verify_capacity

POLICY = json.loads((ROOT / 'tools/release-requirements.json').read_bytes(), object_pairs_hook=unique)


def check(condition):
    if not condition:
        raise ValueError('Unqualified release')


def digest(stream):
    result = hashlib.sha256()
    for block in iter(lambda: stream.read(65536), b''):
        result.update(block)
    return result.hexdigest()


def artifact(root, worker, commit):
    check(re.fullmatch('[0-9a-f]{40}', commit))
    check(worker.name == 'worker.js' and worker.is_file() and worker.stat().st_size)
    assets = root / 'dist/client'
    check((assets / 'index.html').is_file() and not assets.is_symlink())
    files = [root / n for n in ('package-lock.json', 'src/donor-apps/modern-horse/package-lock.json',
                                'wrangler.deploy.jsonc', 'wrangler.jsonc', 'tools/release-requirements.json')]
    for directory in (assets, root/'migrations', root/'ops'):
        check(directory.is_dir() and not directory.is_symlink())
        for item in directory.rglob('*'):
            check(not item.is_symlink())
            if item.is_file():
                files.append(item)
    check(any(p.suffix == '.sql' and p.parent == root/'migrations' for p in files))
    parts = {'commit': commit, 'topology': REVIEWED_CONFIG}
    for file in files + [worker]:
        check(not file.is_symlink())
        with file.open('rb') as stream:
            parts['worker.js' if file == worker else file.relative_to(root).as_posix()] = digest(stream)
    return hashlib.sha256(json.dumps(parts, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def validate(receipt, commit, candidate, hashes):
    p = POLICY
    check(len(p['cases']) == 276 and len(p['mandatory_packets']) == 44 and len(p['conditional_packets']) == 7)
    check(re.fullmatch('[0-9a-f]{40}', commit) and re.fullmatch('[0-9a-f]{64}', candidate))
    check(receipt['revision'] == p['revision'] and receipt['source_commit'] == commit)
    check(receipt['candidate_artifact_sha256'] == candidate and receipt['release_scope'] in p['allowed_scope'])
    check(receipt['scope_owner'].strip())

    def proof(entry, result='PASSED'):
        check(entry['result'] == result and entry['candidate_artifact_sha256'] == candidate)
        check(entry['reviewed_by'].strip() and entry['path'] in hashes and entry['sha256'] == hashes[entry['path']])

    proof(receipt['scope_approval'], 'APPROVED')
    check(set(receipt['capabilities']) == set(p['capabilities']))
    enabled = {'core'}
    for key, item in receipt['capabilities'].items():
        off = 'DEFERRED_MISSING_INPUT' if key == 'coworker_proposal' else 'DISABLED'
        check(item['reason'].strip() and item['decision'] in ('ENABLED', off))
        proof(item['evidence'], 'APPROVED')
        if item['decision'] == 'ENABLED':
            enabled.add(key)
    for key, deps in p['required_capability_dependencies'].items():
        check(key not in enabled or set(deps) <= enabled)
    # The proposal is now supplied. Its review remains distinct from proof of implementation.
    check('coworker_proposal' in enabled)
    required = set(p['mandatory_packets']) | {k for k,v in p['conditional_packets'].items() if v in enabled}
    check(set(receipt['packets']) == set(p['depends']))
    for key, item in receipt['packets'].items():
        if key in required:
            check(set(p['depends'][key]) <= required)
            proof(item)
        else:
            proof(item, 'DEFERRED_MISSING_INPUT' if p['conditional_packets'][key] == 'coworker_proposal' else 'PASSED_DISABLED')
    check(set(receipt['cases']) == set(p['cases']))
    for key, capability in p['cases'].items():
        proof(receipt['cases'][key], 'PASSED' if capability in enabled else 'PASSED_DISABLED')
    required_proofs = set(p['mandatory_proofs'])
    extra = set(p['full_registry_additional_proofs'])
    check(set(receipt['proofs']) <= required_proofs | extra)
    if receipt['release_scope'] == 'FULL_AUTHORIZED_REGISTRY_DEMO':
        required_proofs |= extra
    for key in required_proofs:
        proof(receipt['proofs'][key])
    modes = receipt.get('alternative_primary_modes_claimed', [])
    check(isinstance(modes, list) and len(modes) == len(set(modes)) and set(modes) <= {'supabase','turso'})
    for mode in modes:
        proof(receipt['alternative_primary_proofs'][mode])
    check(receipt['proofs']['exact_candidate']['reviewed_by'].strip().casefold() != receipt['scope_owner'].strip().casefold())

    overlay = p['proposal']
    review = receipt['proposal']
    check(review['revision'] == overlay['revision'] == '3.3')
    check(review['proposal_sha256'] == overlay['proposal_sha256'])
    demo = overlay['bounded_demo_final_packet']
    national = overlay['national_live_final_packet']
    gate = review['gate']
    check(gate in (demo, national))
    packets = set(overlay['national_live_mandatory_packets'])
    optional = set(overlay['bounded_demo_conditional_packets'])
    check(len(packets) == 13 and len(optional) == 4 and len(overlay['cases']) == 88)
    check(set(review['packets']) == packets and set(review['dispositions']) == optional)
    check(set(review['cases']) == set(overlay['cases']))
    required_proposal = set(overlay['bounded_demo_mandatory_packets'])
    for key, decision in review['dispositions'].items():
        check(decision['decision'] in ('ENABLED','DISABLED') and decision['reason'].strip())
        proof(decision['approval'], 'APPROVED')
        if decision['decision'] == 'ENABLED':
            required_proposal.add(key)
    for key, record in review['packets'].items():
        if key in required_proposal:
            check(set(overlay['depends'][key]) <= required | required_proposal)
        proof(record, 'PASSED' if key in required_proposal else 'PASSED_DISABLED')
    for case, key in overlay['cases'].items():
        proof(review['cases'][case], 'PASSED' if key in required_proposal else 'PASSED_DISABLED')
    check(set(review['proofs']) == set(overlay['proofs']))
    for key, packet in overlay['proofs'].items():
        proof(review['proofs'][key], 'PASSED' if packet in required_proposal else 'PASSED_DISABLED')
    proof(review['demo_scope'], 'APPROVED')
    proof(review['gates'][demo], 'PASSED')
    if gate == national:
        check(receipt['release_scope'] == 'FULL_AUTHORIZED_REGISTRY_DEMO')
        check(required_proposal == packets and set(review['gates']) == {demo, national})
        check(set(review['governance']) == set(overlay['governance']) and len(review['governance']) == 15)
        for decision in review['governance'].values():
            proof(decision, 'APPROVED')
        check(set(review['phases']) == {'0','1','2','3','4'})
        for phase in review['phases'].values():
            proof(phase, 'PASSED')
        check(set(review['national_proofs']) == set(overlay['national_proofs']))
        for record in review['national_proofs'].values():
            proof(record)
        proof(review['gates'][national], 'PASSED')
    else:
        check(set(review['gates']) == {demo})


def bundle(path, approved, commit, candidate):
    with path.open('rb') as stream:
        check(digest(stream) == approved)
        stream.seek(0)
        with zipfile.ZipFile(stream) as archive:
            records = archive.infolist()
            check(len(records) <= 4096 and sum(i.file_size for i in records) <= 256*1024**2)
            hashes = {}
            seen = set()
            for info in records:
                name = info.filename
                safe = PurePosixPath(name)
                check(not safe.is_absolute() and '..' not in safe.parts and '\\' not in name)
                check(not stat.S_ISLNK(info.external_attr >> 16) and name not in seen)
                seen.add(name)
                if info.is_dir():
                    continue
                check(name == safe.as_posix() and info.file_size > 0)
                if name == 'receipt.json':
                    check(info.file_size <= 4*1024**2)
                else:
                    with archive.open(info) as file:
                        hashes[name] = digest(file)
            receipt = json.loads(archive.read('receipt.json'), object_pairs_hook=unique)
            # The production topology is not an isolated synthetic cohort.
            check(receipt['release_scope'] == 'FULL_AUTHORIZED_REGISTRY_DEMO')
            validate(receipt, commit, candidate, hashes)
            # Require measured capacity, not only a correctly hashed PASSED label.
            capacity_path=receipt['proofs']['peak_storage']['path']
            check(archive.getinfo(capacity_path).file_size <= 65536)
            verify_capacity(json.loads(archive.read(capacity_path), object_pairs_hook=unique), candidate)
            # This workflow remains demo-only. National launch requires its
            # own protected environment and independent authorization.
            check(receipt['proposal']['gate'] == 'O06')


if __name__ == '__main__':
    try:
        env = os.environ
        verify()
        commit = subprocess.check_output(['git','rev-parse','HEAD'], cwd=ROOT, text=True).strip()
        check(commit == env['RELEASE_SHA'])
        worker = Path(sys.argv[1])
        check(all(p.name in {'worker.js','worker.js.map','README.md','README.txt'} and p.is_file() and not p.is_symlink()
                  for p in worker.parent.iterdir()))
        candidate = artifact(ROOT, worker, commit)
        print('Reviewed artifact input SHA-256:', candidate)
        if len(sys.argv) != 3:
            raise ValueError('Evidence required')
        check(env['APPROVED_CONFIGURATION_SHA256'] == REVIEWED_CONFIG)
        bundle(Path(sys.argv[2]), env['APPROVED_EVIDENCE_SHA256'], commit, candidate)
    except Exception:
        sys.exit('Release blocked: candidate, approved topology or private evidence missing or invalid.')
    print('Evidence structure and file hashes verified; human semantic approval remains mandatory.')
