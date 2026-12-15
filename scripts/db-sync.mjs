#!/usr/bin/env node
/** Read-only direct provider comparison. No /api/health approximation, dump,
 * restore, billing activation or promotion. See docs/operations/generations.md. */
import { readFileSync,statSync } from 'node:fs';
import {checkedManifest,checkedProofs,compareGenerations,identityHash,providers,stampRow} from './lib/registry-generation.mjs';

const SQL=`SELECT r.active_horse_count AS horse_count,
  (SELECT source_sha256 FROM source_imports ORDER BY id DESC LIMIT 1) AS source_sha256,
  (SELECT status FROM source_imports ORDER BY id DESC LIMIT 1) AS import_status,
  (SELECT COUNT(*) FROM (SELECT 1 FROM registry_filter_counts LIMIT 10001) bounded_counts) AS filter_counts,
  rs.canonical_revision,rs.analytics_stale,rs.analytics_source_revision
  FROM registry_runtime_counters r JOIN registry_state rs ON rs.id=1 WHERE r.id=1`;
const env=process.env;
function config(name){
  if(name==='d1'){
    const account=env.CLOUDFLARE_ACCOUNT_ID,id=env.D1_DATABASE_ID,token=env.CLOUDFLARE_API_TOKEN;
    if(!account||!id||!token)return null;
    if(!/^[a-f0-9]{32}$/.test(account)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))throw Error('invalid_binding');
    return {id:`${account}/${id}`,url:`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}/query`,token,body:{sql:SQL}};
  }
  if(name==='supabase'){
    const id=env.SUPABASE_PROJECT_REF,token=env.SUPABASE_ACCESS_TOKEN;
    if(!id||!token)return null;
    if(!/^[a-z0-9]{20}$/.test(id))throw Error('invalid_binding');
    return {id,url:`https://api.supabase.com/v1/projects/${id}/database/query`,token,body:{query:SQL,read_only:true}};
  }
  const token=env.TURSO_AUTH_TOKEN||env.TOK,raw=env.TURSO_DB_URL||env.TURSO_DATABASE_URL;
  if(!token||!raw)return null;
  const match=/^(?:libsql|https):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)*\.turso\.io)\/?$/.exec(raw);
  if(!match)throw Error('invalid_binding');
  return {id:match[1],url:`https://${match[1]}/v2/pipeline`,token,body:{requests:[{type:'execute',stmt:{sql:SQL}},{type:'close'}]}};
}
async function probe(name,manifest,signal){
  let cfg;
  try { cfg=config(name); } catch {return {incompatible:true};}
  if(!cfg)return null;
  const identitySha256=identityHash(name,cfg.id);
  if(manifest && identitySha256!==manifest.providers[name].identitySha256)return {incompatible:true};
  try {
    const response=await fetch(cfg.url,{method:'POST',redirect:'error',signal,
      headers:{authorization:`Bearer ${cfg.token}`,'content-type':'application/json'},body:JSON.stringify(cfg.body)});
    if(!response.ok)return response.status===404?{incompatible:true}:{unreachable:true};
    const payload=await response.json();let rows;
    if(name==='supabase')rows=payload;
    else if(name==='d1')rows=payload.success===true&&payload.result?.[0]?.success===true?payload.result[0].results:null;
    else {
      const result=payload.results?.[0]?.response?.result;
      rows=result?.rows?.map(values=>Object.fromEntries(result.cols.map((c,i)=>[c.name,values[i]?.value])));
    }
    if(!Array.isArray(rows)||rows.length>1)return {incompatible:true};
    const stamp=stampRow(rows[0]);
    if(stamp.filterCounts>10000)return {incompatible:true};
    return {identitySha256,stamp};
  } catch {return {unreachable:true};}
}
async function main(){
  const [command='status',...args]=process.argv.slice(2);
  if(command!=='status')throw Error('read_only');
  const json=args.includes('--json');const opts=args.filter(x=>x!=='--json');
  function file(path){
    const stat=statSync(path);
    if(!stat.isFile()||stat.size>32768)throw Error('invalid_input');
    return readFileSync(path);
  }
  let manifest,proofBytes;
  if(opts.length){
    if(![2,4].includes(opts.length)||opts[0]!=='--manifest')throw Error('invalid_args');
    manifest=checkedManifest(file(opts[1]),env.APPROVED_GENERATION_SHA256);
    if(opts.length===4){
      if(opts[2]!=='--observations')throw Error('invalid_args');
      proofBytes=file(opts[3]);
      checkedProofs(proofBytes,env.APPROVED_OBSERVATIONS_SHA256,env.APPROVED_GENERATION_SHA256,manifest);
    }
  }
  const signal=AbortSignal.timeout(12000);
  const observations=Object.fromEntries(await Promise.all(providers.map(async name=>[name,await probe(name,manifest,signal)])));
  if(proofBytes){
    const proofs=checkedProofs(proofBytes,env.APPROVED_OBSERVATIONS_SHA256,env.APPROVED_GENERATION_SHA256,manifest);
    for(const name of providers)if(observations[name]?.stamp)observations[name].proof=proofs[name];
  }
  const report=compareGenerations(observations,manifest);
  if(json)console.log(JSON.stringify(report,null,2));
  else {
    for(const result of report.providers)console.log(`${result.name}: ${result.state}${result.fields?' ('+result.fields.join(', ')+')':''}`);
    console.log('Informational comparison only. Replica promotion and public visibility not authorized.');
  }
  // 0 is reserved for a qualified comparison. Missing proofs never pass.
  process.exitCode=report.generationVerified?0:1;
}
main().catch(()=>{console.error('Refused: status [--json] [--manifest PATH [--observations PATH]] only. Verify configuration and independently approved manifest digest.');process.exitCode=2;});
