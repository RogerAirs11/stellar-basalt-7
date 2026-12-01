#!/usr/bin/env python3
"""Offline, conservative plan for already-reviewed public source annotations.

Only low-sensitivity use/country/province observations; no identity/pedigree,
private identifiers, dates, career counters or accepted master-field edits.
Input identity states must be saved read-only query receipts. Plans contain raw
source rows and must remain private. No network or production writes here.
"""
import argparse
import hashlib
import json
import re
from collections import Counter
from datetime import date
from pathlib import Path

FIELDS = frozenset({'use_as_published','country_as_published','province_as_published'})
BASES = frozenset({'source_reference','chip_and_name','chip_and_uel','chip_and_registration','identifier_name_parent','identifier_name_offspring'})
COLUMNS = ('horse_id','field','reported_value','source_slug','archive_date','checked_date','basis')

def visible(row):
    return row is not None and str(row.get('is_active')) == '1' and row.get('deleted_at') is None

def identity_key(value):
    # Do not admit floats, bools, leading-zero/coerced IDs or JS-unsafe IDs.
    text=str(value)
    if not re.fullmatch(r'[1-9][0-9]*',text) or int(text)>9007199254740991:
        raise ValueError('Expected a canonical positive safe-integer ID')
    return int(text)

def quote(value):
    if value is None: return 'NULL'
    if isinstance(value,int) and not isinstance(value,bool): return str(value)
    if not isinstance(value,str) or '\x00' in value: raise ValueError('Invalid SQL value')
    return "'"+value.replace("'","''")+"'"

def day(value):
    return isinstance(value,str) and bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}',value)) and date.fromisoformat(value).isoformat()==value

def prepare(candidates, primary, secondary, max_writes=30000):
    d={identity_key(r['id']):r for r in primary}
    s={identity_key(r['id']):r for r in secondary}
    rejected=Counter();approved={};links={}
    for original in candidates:
        row={c:original.get(c) for c in COLUMNS}
        ident=identity_key(row['horse_id']);row['horse_id']=ident
        if not visible(d.get(ident)) or not visible(s.get(ident)):
            rejected['not_available_in_both_snapshots']+=1;continue
        if row['field'] not in FIELDS:
            rejected['field_not_allowlisted']+=1;continue
        if row['basis'] not in BASES:
            rejected['identity_basis_not_strong_enough_for_promotion']+=1;continue
        if not isinstance(row['source_slug'],str) or not re.fullmatch(r'[a-z0-9-]{1,100}',row['source_slug']):
            raise ValueError('Invalid attributed source slug')
        if not isinstance(row['reported_value'],str) or not row['reported_value'].strip() or len(row['reported_value'].encode())>2048 or '\x00' in row['reported_value']:
            raise ValueError('Invalid or oversized published value')
        if not day(row['archive_date']) or row['checked_date'] is not None and not day(row['checked_date']):
            raise ValueError('Invalid source observation date')
        link=(row['source_slug'],row['basis'])
        if ident in links and links[ident]!=link: raise ValueError('Ambiguous source identity for one horse')
        links[ident]=link
        key=(ident,row['field'])
        if key in approved and approved[key]!=row: raise ValueError('Conflicting source payload for one field; review instead of replacing')
        approved[key]=row
    rows=[approved[k] for k in sorted(approved)]
    basis=[(ident,*links[ident]) for ident in sorted(links)]
    budget=2*(len(rows)+len(basis))+30
    if not rows or budget>max_writes: raise ValueError('Empty or over-budget promotion; stage a smaller reviewed batch')
    statements=[]
    for start in range(0,len(basis),50):
        values=','.join('('+','.join(quote(v) for v in r)+')' for r in basis[start:start+50])
        statements.append('WITH incoming(horse_id,source_slug,basis) AS (VALUES '+values+
            ') INSERT INTO horse_public_source_basis(horse_id,source_slug,basis) SELECT i.horse_id,i.source_slug,i.basis FROM incoming i JOIN horses h ON h.id=i.horse_id WHERE h.deleted_at IS NULL AND h.is_active=1 ON CONFLICT DO NOTHING;')
    for start in range(0,len(rows),50):
        values=','.join('('+','.join(quote(r[c]) for c in COLUMNS)+')' for r in rows[start:start+50])
        statements.append('WITH incoming('+','.join(COLUMNS)+') AS (VALUES '+values+
            ') INSERT INTO horse_public_source_details(horse_id,field,reported_value,source_slug,archive_date,checked_date) SELECT i.horse_id,i.field,i.reported_value,i.source_slug,i.archive_date,i.checked_date FROM incoming i JOIN horses h ON h.id=i.horse_id JOIN horse_public_source_basis b ON b.horse_id=i.horse_id AND b.source_slug=i.source_slug AND b.basis=i.basis WHERE h.deleted_at IS NULL AND h.is_active=1 ON CONFLICT DO NOTHING;')
    if any(len(sql.encode())>90000 for sql in statements): raise ValueError('SQL statement exceeds safe D1 byte budget')
    encoded=json.dumps(rows,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
    return {'schema_version':1,'candidate_rows':len(candidates),'approved_rows':len(rows),'approved_horses':len(basis),
            'held_rows_by_reason':dict(rejected),'rows_written_upper_budget':budget,'payload_sha256':hashlib.sha256(encoded).hexdigest(),
            'rows':rows,'basis':basis,'statements':statements}

def verify_readback(plan, actual):
    expected={(r['horse_id'],r['field']):r for r in plan['rows']}
    got={}
    for raw in actual:
        row={c:raw.get(c) for c in COLUMNS};row['horse_id']=identity_key(row['horse_id'])
        key=(row['horse_id'],row['field'])
        if key in got:raise ValueError('Duplicate readback field')
        got[key]=row
    if got!=expected:raise ValueError('Exact source-field/basis readback mismatch')
    return {'verified_rows':len(got),'verified_horses':len(plan['basis']),'exact_payload_and_basis_parity':True}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for arg in ['candidates','primary','secondary','out']:parser.add_argument('--'+arg,type=Path,required=True)
    args=parser.parse_args()
    result=prepare(json.loads(args.candidates.read_text()),json.loads(args.primary.read_text()),json.loads(args.secondary.read_text()))
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k not in ('rows','basis','statements')}))

if __name__=='__main__':main()
