#!/usr/bin/env python3
"""OFFLINE incremental annotation preflight; no network, SQL, apply or master edits.

Inputs/outputs contain private source rows. Keep them outside the public repo.
An input receipt is a consistency assertion, NOT live/provider authentication.
This tool does not replace write-boundary rereads, backups, approval or readback.
"""
import argparse
from collections import Counter
from datetime import date, datetime, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location('source_projection_base', ROOT/'tools/plan-source-projection.py')
base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(base)
MAX_INPUT_BYTES = 5_000_000
MAX_ROWS = 1000
MAX_RECEIPT_AGE_SECONDS = 900


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def timestamp(value):
    if not isinstance(value, str):raise ValueError('Missing timestamp')
    parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if parsed.tzinfo is None or parsed.utcoffset().total_seconds() != 0:
        raise ValueError('Explicit UTC receipt timestamp required')
    return parsed


def fresh(receipt, now):
    age = (now-timestamp(receipt['capturedAt'])).total_seconds()
    if not 0 <= age <= MAX_RECEIPT_AGE_SECONDS:
        raise ValueError('Stale or future-dated input receipt; refresh, never relabel')


def index(rows, key):
    result = {}
    for original in rows:
        row = dict(original);row['id' if key == 'id' else 'horse_id'] = ident = base.identity_key(row[key])
        if ident in result:raise ValueError('Duplicate identity state or basis rows')
        result[ident] = row
    return result


def valid_date(value):
    return isinstance(value, str) and date.fromisoformat(value).isoformat() == value


def normalized_fact(original, today):
    row = {key: original.get(key) for key in base.COLUMNS}
    row['horse_id'] = base.identity_key(row['horse_id'])
    # Validate the data we might propose, never interpolate input into a query.
    if not isinstance(row['reported_value'], str) or not row['reported_value'].strip() or '\0' in row['reported_value'] or len(row['reported_value'].encode()) > 2048:
        raise ValueError('Invalid source observation value')
    import re
    if not isinstance(row['source_slug'], str) or not re.fullmatch('[a-z0-9-]{1,100}', row['source_slug']):
        raise ValueError('Invalid source reference')
    if not valid_date(row['archive_date']) or row['archive_date'] > today:
        raise ValueError('Invalid/future archive date')
    checked = row['checked_date']
    if checked is not None and (not valid_date(checked) or not row['archive_date'] <= checked <= today):
        raise ValueError('Invalid recheck chronology')
    return row


def prepare(payload, now):
    if now.tzinfo is None or now.utcoffset().total_seconds() != 0:
        raise ValueError('UTC execution time required')
    if payload.get('kind') != 'public-source-increment-input-v1':
        raise ValueError('Unrecognized private input kind')
    for name, provider in [('primary', 'd1'), ('secondary', 'supabase'), ('target', 'd1')]:
        receipt = payload[name]
        if receipt.get('provider') != provider:raise ValueError('Provider role changed; re-audit authority first')
        fresh(receipt, now)
    source = payload['source'];fresh(source, now)
    if source.get('recheckMethod') not in ('saved-source-payload', 'permitted-public-origin'):
        raise ValueError('Explicit source-payload recheck method required')
    originals = source['rows']
    if not isinstance(originals, list) or not 0 < len(originals) <= MAX_ROWS:
        raise ValueError('Stage one to one thousand observations per preflight')
    if hashlib.sha256(canonical(originals).encode()).hexdigest() != source.get('payloadSha256'):
        raise ValueError('Source receipt payload hash mismatch')
    scope = {base.identity_key(row['horse_id']) for row in originals}
    declared_scope = [base.identity_key(value) for value in payload['target']['scopeHorseIds']]
    if len(declared_scope) != len(set(declared_scope)) or set(declared_scope) != scope or payload['target'].get('scopeComplete') is not True:
        raise ValueError('Target baseline must explicitly cover exactly the candidate horse scope')
    primary = index(payload['primary']['rows'], 'id');secondary = index(payload['secondary']['rows'], 'id')
    basis = index(payload['target']['basisRows'], 'horse_id')
    if not set(basis) <= scope or not set(primary) <= scope or not set(secondary) <= scope:
        raise ValueError('Unexpected out-of-scope input rows')
    existing = {}
    for original in payload['target']['detailRows']:
        ident = base.identity_key(original['horse_id'])
        if ident not in scope:raise ValueError('Out-of-scope target observation')
        key = (ident, original['field'])
        if key in existing:raise ValueError('Duplicate target fact; baseline is not trustworthy')
        existing[key] = dict(original)
    unique = {};counts = Counter()
    for original in originals:
        row = normalized_fact(original, now.date().isoformat());key = (row['horse_id'], row['field'])
        if key in unique:
            if unique[key] != row:raise ValueError('Conflicting candidate observations; do not choose by guessed recency')
            counts['identical_candidate_duplicate'] += 1
        else:unique[key] = row
    # One source-link category per horse is the actual installed schema contract.
    candidate_links = {}
    for row in unique.values():
        if row['field'] not in base.FIELDS or row['basis'] not in base.BASES:continue
        link = (row['source_slug'], row['basis']);ident = row['horse_id']
        if ident in candidate_links and candidate_links[ident] != link:
            raise ValueError('Conflicting source link for one horse; review identity first')
        candidate_links[ident] = link
    proposed = [];new_basis = {}
    for key, row in sorted(unique.items()):
        ident = row['horse_id'];link = basis.get(ident)
        if row['field'] not in base.FIELDS:
            counts['canonical_or_nonallowlisted_field'] += 1;continue
        if row['basis'] not in base.BASES:
            counts['unreviewed_or_name_only_linkage'] += 1;continue
        if not base.visible(primary.get(ident)) or not base.visible(secondary.get(ident)):
            counts['missing_or_not_public_in_both_receipts'] += 1;continue
        if link and (link.get('source_slug'), link.get('basis')) != (row['source_slug'], row['basis']):
            counts['existing_source_basis_conflict'] += 1;continue
        current = existing.get(key)
        if current:
            same = all(current.get(k) == row[k] for k in base.COLUMNS if k != 'basis')
            counts['already_present_exact'] += int(same and bool(link))
            counts['existing_fact_conflict_or_orphan'] += int(not (same and bool(link)))
            continue  # Never replace or refresh dates on an existing target key.
        if not link and any(i == ident for i, _ in existing):
            counts['orphan_target_history_requires_review'] += 1;continue
        proposed.append(row)
        if not link:new_basis[ident] = {'horse_id': ident, 'source_slug': row['source_slug'], 'basis': row['basis']}
    counts = {k: v for k, v in sorted(counts.items()) if v}
    summary = {
        'input_observations': len(originals), 'unique_observations': len(unique),
        'proposed_annotation_rows': len(proposed), 'proposed_basis_rows': len(new_basis),
        'dispositions': counts, 'new_observations_archived_before_execution_day': sum(r['archive_date'] < now.date().isoformat() for r in proposed),
        'latest_or_complete_dataset_certified': False, 'canonical_mutations_authorized': 0,
        'database_writes_performed': 0, 'apply_commands_emitted': 0, 'all_provider_sync_authorized': False,
    }
    assert len(proposed) + sum(counts.values()) == len(originals)
    return {'kind': 'public-source-increment-review-plan-v1', 'generatedAt': now.isoformat(),
            'sourcePayloadSha256': source['payloadSha256'], 'sourceRecheckMethod': source['recheckMethod'],
            'inputReceiptTrust': 'caller-supplied consistency receipts; not live provider authentication',
            'summary': summary, 'proposedRows': proposed, 'proposedNewBasis': list(new_basis.values()),
            'mandatoryBeforeAnyApply': ['authenticated provider/authority recheck', 'fresh exact source/basis/visibility/target reread',
                'private immutable prewrite backup and conditional rollback', 'actual schema/index/trigger quota budget',
                'approved guarded insert-only operator with SQL rehearsal', 'exact content/basis readback and durable receipt']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', type=Path, required=True);parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    output = args.out.resolve()
    if output == ROOT or ROOT in output.parents:
        raise SystemExit('Private row plans must be saved outside the public repository')
    if args.out.exists():raise SystemExit('Refusing to overwrite an existing private plan')
    if args.input.stat().st_size > MAX_INPUT_BYTES:
        raise SystemExit('Private input exceeds the five-megabyte cap; stage a smaller projection')
    try:plan = prepare(json.loads(args.input.read_text()), datetime.now(timezone.utc))
    except (ValueError, KeyError, TypeError, OverflowError):
        raise SystemExit('Preflight refused: invalid/stale/conflicting private inputs; inspect securely, do not relabel') from None
    encoded = json.dumps(plan, ensure_ascii=False, indent=2)+'\n'
    workspace = Path('/home/user')
    if workspace in output.parents and workspace.exists():
        budget_spec = importlib.util.spec_from_file_location('workspace_budget', ROOT/'tools/workspace-budget.py')
        budget = importlib.util.module_from_spec(budget_spec);budget_spec.loader.exec_module(budget)
        usage = budget.measure(workspace)
        reserve = ((len(encoded.encode())+4095)//4096)*4096 + 65536
        if max(usage['allocated_bytes'], usage['apparent_bytes']) + reserve >= 110_000_000 or usage['files'] >= 8900:
            raise SystemExit('Insufficient workspace headroom for a private plan; stage smaller or preserve/prune safely first')
    args.out.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    # Exclusive creation and private permissions; stdout is aggregate-only.
    fd = os.open(args.out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w') as handle:handle.write(encoded)
    print(json.dumps(plan['summary'], indent=2))


if __name__ == '__main__':main()
