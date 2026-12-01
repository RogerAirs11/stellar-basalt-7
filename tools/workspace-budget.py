#!/usr/bin/env python3
"""Measure ALL local workspace files, including .git, caches and dependencies.

Default warning ceiling 110,000,000 bytes leaves headroom below the user's
strict 120,000,000-byte maximum. This is a check, not a filesystem quota: run
before/after bounded batches and never install dependencies or clone data here.
Builds/tests belong on GitHub Actions. No files are deleted by this tool.
"""
import argparse
import json
import os
from pathlib import Path

HARD_LIMIT = 120_000_000

def measure(root):
    root = Path(root)
    apparent = allocated = files = 0
    by_directory = {}
    for parent, dirs, names in os.walk(root, followlinks=False):
        dirs[:] = [d for d in dirs if not (Path(parent)/d).is_symlink()]
        for name in names:
            path = Path(parent)/name
            try:
                stat = path.lstat()
            except FileNotFoundError:
                continue
            apparent += stat.st_size
            allocated += getattr(stat, 'st_blocks', 0)*512
            files += 1
            relative = path.relative_to(root)
            top = relative.parts[0]
            by_directory[top] = by_directory.get(top, 0)+stat.st_size
    return {'root': str(root), 'apparent_bytes': apparent, 'allocated_bytes': allocated,
            'files': files, 'top_level_apparent_bytes': by_directory}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', default='/home/user')
    parser.add_argument('--max-bytes', type=int, default=110_000_000)
    parser.add_argument('--max-files', type=int, default=9000)
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    if not 0 < args.max_bytes <= HARD_LIMIT:
        parser.error('Budget must stay at or below the user maximum of 120,000,000 bytes')
    report = measure(args.root)
    report.update({'budget_bytes': args.max_bytes, 'user_hard_limit_bytes': HARD_LIMIT,
                   'within_budget': max(report['apparent_bytes'],report['allocated_bytes']) < args.max_bytes and report['files'] < args.max_files})
    text=json.dumps(report,indent=2)
    if args.out:
        args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(text+'\n')
    print(text)
    return 0 if report['within_budget'] else 1

if __name__ == '__main__': raise SystemExit(main())
