#!/usr/bin/env python3
"""OFFLINE ONLY: prepare bounded, content-addressed rating evidence writes.

No HTTP, credentials, provider selection, canonical writes, deletes or REPLACE.
The generated plan contains private source rows: keep it OUT of public Git.
An operator must back up/preflight, apply the additive migration separately,
check the conservative write budget, verify exact readback with verify_readback,
and only then mark that import complete. Resume by replaying identical batches.
"""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path

FIELDS = ('asbdavani_horse_id', 'distance', 'jalali_date', 'week_date', 'rating', 'note')
COLUMNS = ('source_horse_id', 'distance_raw', 'jalali_date_raw', 'week_date_raw', 'rating_raw', 'note_raw')
VERSION = 'asb-rating-evidence-v1'


def digest_values(values):
    if len(values) != len(FIELDS) or any(not isinstance(v, str) for v in values):
        raise ValueError('Six exact source strings are required')
    encoded = json.dumps([VERSION, *values], ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    return hashlib.sha256(encoded).hexdigest()


def quoted(value):
    if isinstance(value, int):
        return str(value)
    if not isinstance(value, str) or '\x00' in value:
        raise ValueError('Only NUL-free strings or integers may appear in prepared SQL')
    return "'" + value.replace("'", "''") + "'"


def insert(table, columns, rows):
    # All table/column identifiers come from constants in this module.
    return 'INSERT INTO ' + table + '(' + ','.join(columns) + ') VALUES ' + ','.join(
        '(' + ','.join(quoted(v) for v in row) + ')' for row in rows) + ' ON CONFLICT DO NOTHING;'


def prepare(path, source_uri, batch_size=60):
    if not 1 <= batch_size <= 100:
        raise ValueError('Batch size must be 1..100')
    if not source_uri.startswith('github://RogerAirs11/basalt-data-vault/'):
        raise ValueError('An attributed archive URI in the reviewed data repository is required')
    raw = Path(path).read_bytes().removeprefix(b'\xef\xbb\xbf')
    # Only remove BOM: do not rewrite source dates, whitespace, codes or notes.
    reader = csv.DictReader(io.StringIO(raw.decode('utf-8'), newline=''))
    if reader.fieldnames != list(FIELDS):
        raise ValueError('Unexpected CSV header/order')
    rows = []
    events = {}
    occurrences = []
    for ordinal, row in enumerate(reader, 1):
        if set(row) != set(FIELDS) or any(not isinstance(row.get(k), str) for k in FIELDS):
            raise ValueError('Malformed or missing CSV cell')
        values = tuple(row[k] for k in FIELDS)
        if not values[0] or any('\x00' in v or len(v.encode('utf-8')) > 16000 for v in values):
            raise ValueError('Invalid source identifier or over-budget evidence cell')
        digest = digest_values(values)
        if digest in events and events[digest] != values:
            raise ValueError('Content digest collision')
        rows.append(values)
        events[digest] = values
        occurrences.append((ordinal, digest))
    if not rows or len(rows) > 10000:
        raise ValueError('Expected a bounded, nonempty rating export (<=10,000 rows)')
    sha = hashlib.sha256(raw).hexdigest()
    import_id = VERSION + ':' + sha
    statements = [insert('source_evidence_imports', ('import_id','source_name','source_uri','source_sha256','expected_rows','expected_events'),
                         [(import_id, VERSION, source_uri, sha, len(rows), len(events))])]
    unique = [(digest, *values) for digest, values in sorted(events.items())]
    for start in range(0, len(unique), batch_size):
        statements.append(insert('asb_rating_event_evidence', ('content_sha256', *COLUMNS), unique[start:start+batch_size]))
    for start in range(0, len(occurrences), batch_size):
        statements.append(insert('asb_rating_event_occurrences', ('import_id','row_number','content_sha256'),
                                 [(import_id, *row) for row in occurrences[start:start+batch_size]]))
    if any(len(s.encode()) > 90000 for s in statements):
        raise ValueError('SQL statement exceeds safe D1 size; use smaller batches')
    # Event row + primary and retrieval indexes = <=3; occurrence row + PK = <=2.
    # Intentionally round higher for metadata/index bookkeeping. Actual API
    # rows_written must still be summed and compared by the executor.
    budget = len(events)*4 + len(rows)*3 + 20
    return {'version': VERSION, 'import_id': import_id, 'source_uri': source_uri, 'source_sha256': sha,
            'rows': len(rows), 'unique_events': len(events), 'exact_duplicate_lines': len(rows)-len(events),
            'conservative_rows_written_budget': budget, 'statements': statements,
            'events': unique, 'occurrences': occurrences}


def verify_readback(plan, events, occurrences):
    expected_events = {r[0]: tuple(r[1:]) for r in plan['events']}
    actual_events = {}
    for row in events:
        values = tuple(row[c] for c in COLUMNS)
        digest = digest_values(values)
        if digest != row['content_sha256'] or digest in actual_events:
            raise ValueError('Corrupt or duplicate stored content digest')
        actual_events[digest] = values
    actual_occurrences = sorted((int(r['row_number']), r['content_sha256']) for r in occurrences)
    if actual_events != expected_events or actual_occurrences != sorted(map(tuple, plan['occurrences'])):
        raise ValueError('Readback differs from source evidence/occurrence plan')
    return {'verified_events': len(actual_events), 'verified_occurrences': len(actual_occurrences), 'payload_sha256_verified': True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--csv', type=Path, required=True)
    parser.add_argument('--source-uri', required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--batch-size', type=int, default=60)
    args = parser.parse_args()
    plan = prepare(args.csv, args.source_uri, args.batch_size)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({k:v for k,v in plan.items() if k not in ('statements','events','occurrences')}))

if __name__ == '__main__':
    main()
