#!/usr/bin/env python3
"""Build a row-free, reviewed schema snapshot from a private sqlite_master receipt.

Offline only. Reconstructs application DDL in in-memory SQLite for structural
introspection. Excludes provider/test internals and FTS shadow tables. Does not
publish raw SQL, trigger bodies, table rows, credentials or arbitrary defaults.
"""
import argparse
import hashlib
import json
import re
import sqlite3
from pathlib import Path

DOMAINS = {
 'Registry & pedigree': ('horses','horse_alias','horse_identifier','horse_lifecycle','horse_merge','horse_redirect','horse_ownership','horse_people','horse_registry','horse_reference','breeding_record','registry_metadata','registry_certificate','registry_extract','people','person_registry'),
 'Racing & competition': ('asb_','racing_','horse_racing','competition'),
 'Evidence & quality': ('source_','import_','identifier_conflict','data_quality','reconciliation','field_claim','change_request','canonical_','audit_','merge_'),
 'Search & analytics': ('horse_search','horse_role_search','analytics_','registry_filter','registry_runtime','registry_serving','registry_public_facet','registry_state'),
 'Care & genetics': ('equine_','genetic_'),
 'Trust & access': ('attestation','issuer','horse_access','horse_claim','professional_access','person_credential','credential_','organization','directory_','publication_','registry_policy','registry_rule'),
 'Media & publishing': ('content_','horse_media','media_','dossier_','request_evidence'),
 'Commerce & services': ('billing_','buyer_','entitlement','listing_','marketplace_','order','payment_','refund_','sales_','service_','provider_block'),
 'Accounts & operations': (),
}
DESCRIPTIONS = {
 'horses':'Canonical identity and pedigree nodes. father_id and mother_id reference the same table; a parent edge is not itself proof of parentage.',
 'horse_public_source_details':'Narrow attributed source observations, kept separate from accepted canonical fields.',
 'horse_public_source_basis':'Reviewed linkage category for a source profile; private identifier values are not served with source notes.',
 'horse_identifiers':'Namespaced identity evidence. Identifier values are not part of this atlas.',
 'horse_merges':'Reversible merge provenance. Older bulk jobs may not have populated this ledger.',
 'horse_lifecycle_events':'Lifecycle event model; schema presence does not certify historical population.',
 'source_imports':'Source batch provenance, hash and completion ledger. A complete batch does not mean every source is complete.',
 'asb_rating_event_evidence':'Lossless attributed rating-event evidence; distinct from accepted career history.',
 'asb_rating_event_occurrences':'Source-row occurrence mapping, preserving duplicate occurrences without collapsing evidence.',
 'horse_search_source':'Derived search documents. Row-count parity cannot certify document freshness.',
 'registry_serving_counts':'Transactional serving-count accelerator, not a content or source-freshness certificate.',
 'registry_public_facet_state':'Public-only facet cache with transactionally maintained invalidation revision and installation epoch; not general analytics/search freshness.',
 'registry_state':'Generation stamps. Older stale flags must be corroborated with current audience/content checks.',
 'users':'Account model. This page includes structure only, never account or credential records.',
}

def excluded(name):
 return name.startswith(('sqlite_','_cf_')) or name in {'_ping','d1_migrations','d1_test_multi'} or bool(re.search(r'_(?:fts|trigram)_(?:config|content|data|docsize|idx)$',name))

def domain(name):
 if name.startswith('horse_public_source_'):return 'Evidence & quality'
 for category,prefixes in DOMAINS.items():
  if name.startswith(prefixes):return category
 return 'Accounts & operations'

def build(objects, captured_at):
 con=sqlite3.connect(':memory:');con.row_factory=sqlite3.Row
 selected=[r for r in objects if r['type']=='table' and not excluded(r['name'])]
 for r in selected:con.execute(r['sql'])
 names={r['name'] for r in selected}
 for r in objects:
  if r['type']=='index' and r.get('sql') and r['tbl_name'] in names:con.execute(r['sql'])
 tables=[]
 for r in sorted(selected,key=lambda r:r['name']):
  name=r['name'];q='"'+name.replace('"','""')+'"'
  columns=[]
  for c in con.execute('PRAGMA table_info('+q+')'):
   default=c['dflt_value'];safe=default if default is None or re.fullmatch(r"(?:NULL|[-+]?\d+(?:\.\d+)?|CURRENT_TIMESTAMP|CURRENT_DATE|CURRENT_TIME|'\{\}'|'\[\]'|'')",default,re.I) else '[literal/expression omitted]'
   columns.append({'name':c['name'],'type':c['type'],'notNull':bool(c['notnull']),'primaryKeyOrder':c['pk'],'default':safe})
  fks=[{'id':f['id'],'sequence':f['seq'],'from':f['from'],'table':f['table'],'to':f['to'],'onUpdate':f['on_update'],'onDelete':f['on_delete']} for f in con.execute('PRAGMA foreign_key_list('+q+')')]
  indexes=[]
  for i in list(con.execute('PRAGMA index_list('+q+')')):
   iq='"'+i['name'].replace('"','""')+'"'
   indexes.append({'name':i['name'],'unique':bool(i['unique']),'origin':i['origin'],'partial':bool(i['partial']),'columns':[x['name'] or '[expression]' for x in con.execute('PRAGMA index_info('+iq+')')]})
  tables.append({'name':name,'domain':domain(name),'description':DESCRIPTIONS.get(name,'Application '+domain(name).lower()+' model. Structure does not imply that records are present or publicly accessible.'),'virtual':r['sql'].upper().startswith('CREATE VIRTUAL'),'columns':columns,'foreignKeys':fks,'indexes':indexes})
 con.close()
 structure=json.dumps(tables,sort_keys=True,separators=(',',':')).encode()
 return {'formatVersion':1,'capturedAt':captured_at,'engine':'Cloudflare D1 / SQLite','snapshotKind':'Offline structural snapshot, not a live database browser','sha256':hashlib.sha256(structure).hexdigest(),'scope':'All application tables and virtual-table definitions in the captured D1 schema; excludes provider internals, migration/test artifacts, FTS shadow tables, views and trigger bodies. No row data or arbitrary SQL execution. Defaults other than structural constants are omitted.','excludedObjects':sorted(r['name'] for r in objects if r['type']=='table' and excluded(r['name'])),'domains':list(DOMAINS),'tables':tables}

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--inventory',type=Path,required=True);p.add_argument('--captured-at',required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
 raw=json.loads(a.inventory.read_text());objects=raw['result'][0]['results'] if isinstance(raw,dict) else raw
 result=build(objects,a.captured_at);a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n');print(json.dumps({'tables':len(result['tables']),'columns':sum(len(t['columns']) for t in result['tables']),'foreignKeys':sum(len(t['foreignKeys']) for t in result['tables']),'sha256':result['sha256']}))
if __name__=='__main__':main()
