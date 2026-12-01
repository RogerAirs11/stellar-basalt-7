#!/usr/bin/env python3
"""Offline cross-provider conflict triage; NEVER merges or changes horse rows.

Historical merge logs explain drift, but are not identity authority. Even the
strictest output is a REVIEW proposal: current protected-reference manifests,
permissions and fresh versioned merge previews remain mandatory.
Private inputs and detailed outputs must not enter the public repository.
"""
import argparse
import csv
import hashlib
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

RULE_VERSION='2026-12-01.1'

def norm(value):
 text=unicodedata.normalize('NFKC',str(value or '')).casefold().replace('ي','ی').replace('ك','ک')
 return ''.join(c for c in text if c.isalnum())

def physical_id(value):
 text=str(value or '')
 return bool(re.fullmatch(r'[0-9]{15}',text)) and len(set(text))>2

def same_nonempty(rows,key):
 values=[str(r.get(key) or '').strip() for r in rows]
 return bool(values[0]) and len(set(values))==1

def classify(loser_id, keeper_id, primary, secondary):
 a,b=primary.get(loser_id),primary.get(keeper_id);x,y=secondary.get(loser_id),secondary.get(keeper_id)
 if not all((a,b,x,y)):return 'incomplete_pair_snapshot',{}
 rows=[a,b,x,y]
 if any(r['deleted_at'] is not None or str(r['is_active'])!='1' for r in [a,b,y]) or x['deleted_at'] is None:
  return 'visibility_or_chain_review',{}
 flags={key:same_nonempty(rows,key) and physical_id(a[key]) for key in ['microchip_no','uel_no']}
 names_a=set(filter(None,[norm(a.get('name_latin')),norm(a.get('name_native'))]));names_b=set(filter(None,[norm(b.get('name_latin')),norm(b.get('name_native'))]))
 flags['name_overlap']=bool(names_a & names_b)
 flags['stable_across_providers']=all(a.get(k)==x.get(k) and b.get(k)==y.get(k) for k in ['name_latin','name_native','birth_year','sex_desc','father_id','mother_id','microchip_no','uel_no','register_no'])
 flags['same_known_year']=same_nonempty(rows,'birth_year') and isinstance(a['birth_year'],int) and 1700<=a['birth_year']<=2026
 flags['same_known_sex']=same_nonempty(rows,'sex_desc')
 flags['no_known_parent_conflict']=all(len({r[k] for r in rows if r.get(k) is not None})<=1 for k in ['father_id','mother_id'])
 flags['no_registration_conflict']=len({norm(r['register_no']) for r in rows if norm(r.get('register_no'))})<=1
 return ('dual_identifier_review' if all(flags.values()) else 'historical_merge_review'),flags

def reconcile(conflicts,logs,primary,secondary):
 edges={};provenance={}
 for source,rows in logs.items():
  for r in rows:
   loser=int(r.get('loser',r.get('loser_id')));keeper=int(r.get('keeper',r.get('winner_id')))
   if loser==keeper or loser<=0 or keeper<=0:raise ValueError('Invalid historical merge edge')
   if loser in edges and edges[loser]!=keeper:raise ValueError('Conflicting historical merge target')
   edges[loser]=keeper;provenance[loser]=source
 proposals=[]
 for ident in sorted(set(conflicts)):
  if ident not in edges:
   proposals.append({'horse_id':ident,'classification':'unexplained_visibility_review','canonical_change_authorized':False});continue
  keeper=edges[ident];kind,flags=classify(ident,keeper,primary,secondary)
  proposals.append({'horse_id':ident,'historical_target_id':keeper,'historical_source':provenance[ident],'classification':kind,'comparison_flags':flags,'canonical_change_authorized':False})
 summary={'rule_version':RULE_VERSION,'conflicts':len(proposals),'historically_traced':sum('historical_target_id' in r for r in proposals),'by_classification':dict(Counter(r['classification'] for r in proposals)),'canonical_merges_performed':0,'automatic_name_only_merges':0,'proposals_not_decisions':True}
 return {'summary':summary,'proposals':proposals}

def main():
 p=argparse.ArgumentParser(description=__doc__)
 for arg in ['conflicts','primary','secondary','out']:p.add_argument('--'+arg,type=Path,required=True)
 p.add_argument('--merge-log',type=Path,action='append',required=True);a=p.parse_args()
 primary={int(r['id']):r for r in json.loads(a.primary.read_text())};secondary={int(r['id']):r for r in json.loads(a.secondary.read_text())}
 conflicts=json.loads(a.conflicts.read_text());ids=[int(r['id']) if isinstance(r,dict) else int(r) for r in conflicts]
 logs={f.name:list(csv.DictReader(f.open(encoding='utf-8-sig'))) for f in a.merge_log}
 result=reconcile(ids,logs,primary,secondary);a.out.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result['summary'],indent=2))
if __name__=='__main__':main()
