"""Offline Git-index media inventory, including missing sparse-checkout assets."""
import argparse
import csv
import fnmatch
import hashlib
import json
from collections import Counter
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
EXTENSIONS = set('avif webp jpg jpeg png svg gif glb gltf woff woff2 ttf otf wav'.split())


def inventory():
    exact = json.loads((ROOT/'docs/TURN32_IMAGE_CREDITS.json').read_text())
    groups = json.loads((ROOT/'docs/TURN33_IMAGE_CREDITS.json').read_text())['sources']
    patterns = [(pattern, name) for name, entry in groups.items()
                for pattern in entry['files'].split(' + ')]
    tracked = subprocess.check_output(['git','ls-files','--stage','-z'], cwd=ROOT)
    for row in tracked.decode().split('\0'):
        if not row:
            continue
        meta, path = row.split('\t', 1)
        suffix = Path(path).suffix[1:].lower()
        if suffix not in EXTENSIONS:
            continue
        mode, oid, stage = meta.split()
        local = ROOT/path
        state = 'missing'
        if stage != '0' or mode not in ('100644','100755') or local.is_symlink():
            state = 'invalid'
        elif local.is_file():
            size = local.stat().st_size
            digest = hashlib.sha1(f'blob {size}\0'.encode(), usedforsecurity=False)
            with local.open('rb') as stream:
                for block in iter(lambda: stream.read(65536), b''):
                    digest.update(block)
            state = 'original' if size and digest.hexdigest() == oid else 'modified'
        credit = 'unverified'
        if path.startswith('public/') and path[6:] in exact:
            credit = 'TURN32_IMAGE_CREDITS.json:' + path[6:]
        else:
            for pattern, name in patterns:
                if fnmatch.fnmatchcase(path, pattern):
                    credit = 'TURN33_IMAGE_CREDITS.json:' + name
                    break
        yield path, suffix, oid, state, credit


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--require-originals',action='store_true')
    args = parser.parse_args()
    writer = csv.writer(sys.stdout)
    writer.writerow(['path','media_type','git_blob','checkout','credit_reference_not_license'])
    states = Counter()
    for row in inventory():
        writer.writerow(row)
        states[row[3]] += 1
    print(dict(states), file=sys.stderr)
    if args.require_originals and set(states) != {'original'}:
        raise SystemExit('Production requires a complete, unmodified tracked media tree')
