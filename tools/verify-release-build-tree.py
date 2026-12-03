#!/usr/bin/env python3
"""After a clean approved prebuild, permit only the known generated donor output.
Source, manifests, workflows and atlas assets must remain byte-for-byte unchanged.
"""
import os
import re
import subprocess


def validate(head, release_sha, approval, paths):
    if not re.fullmatch('[a-f0-9]{40}', head) or head != release_sha or head != approval:
        raise ValueError('Exact approved source identity required')
    if any(not path.startswith('public/f/modern-horse/') or '..' in path.split('/') for path in paths):
        raise ValueError('Unexpected source or untracked changes after build')
    return head


def main():
    head = subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    # --no-renames ensures a move OUT of source cannot hide behind its new path.
    changed = subprocess.check_output(['git','diff','--no-renames','--name-only','-z','HEAD']).decode().split('\0')
    untracked = subprocess.check_output(['git','ls-files','--others','--exclude-standard','-z']).decode().split('\0')
    try:
        validate(head, os.environ.get('RELEASE_SHA',''), os.environ.get('R95_PRODUCTION_RELEASE_APPROVED_SHA',''), [p for p in changed+untracked if p])
    except ValueError:
        raise SystemExit('Release refused: source changed outside the approved generated build-output directory') from None
    print('Approved source unchanged; only designated generated donor output may differ.')


if __name__ == '__main__':main()
