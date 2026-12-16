/** D09. No historical dataset constants, no provider promotion or writes.
 * A manifest establishes a comparison target, not public disclosure authority. */
import {createHash} from 'node:crypto';

export const providers = ['d1','supabase','turso'];
const sha = /^[0-9a-f]{64}$/;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const integer = n => Number.isSafeInteger(n) && n >= 0;
const generationFields = ['horses','sourceSha256','importStatus','filterCounts','canonicalRevision','analyticsStale','analyticsSourceRevision'];
const iso = text => typeof text==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(text) && Number.isFinite(Date.parse(text));
const digest = value => typeof value==='string' && sha.test(value) && !/^0+$/.test(value);
function complete(r) {
  return r && integer(r.horses) && r.horses>0 && digest(r.sourceSha256) && r.importStatus==='complete' &&
    integer(r.filterCounts) && r.filterCounts>0 && integer(r.canonicalRevision) && r.analyticsStale===0 &&
    typeof r.analyticsSourceRevision==='string' && r.analyticsSourceRevision.startsWith('sha256:') && digest(r.analyticsSourceRevision.slice(7));
}
export function checkedManifest(bytes,approval,now=Date.now()) {
  if (!digest(approval) || bytes.length>32768 || hash(bytes)!==approval) throw Error('unapproved_manifest');
  const m=JSON.parse(bytes.toString('utf8'));
  if(m?.version!=='registry-generation-v1'||m.audience!=='public-active-v1'||m.authority!=='d1'||
     m.status!=='published'||!complete(m.generation)||!iso(m.publishedAt)||!iso(m.expiresAt)||
     Date.parse(m.publishedAt)>now||Date.parse(m.expiresAt)<=now||Date.parse(m.expiresAt)-Date.parse(m.publishedAt)>86400000||
     !digest(m.projectionSha256)||!digest(m.tombstoneSha256)||!digest(m.algorithmSha256)||
     typeof m.epoch!=='string'||!/^[a-f0-9]{32}$/.test(m.epoch)||/^0+$/.test(m.epoch)||
     !integer(m.publicRevision)||!integer(m.watermark)||!m.providers||Object.keys(m.providers).length!==3)throw Error('invalid_manifest');
  for (const name of providers){
    const binding=m.providers[name];
    if(!binding||!digest(binding.identitySha256)||!digest(binding.schemaSha256)||!digest(binding.opsSha256))throw Error('invalid_provider');
  }
  return m;
}
export function checkedProofs(bytes,approval,manifestHash,manifest,now=Date.now()) {
  if (!manifest || !digest(approval) || bytes.length>32768 || hash(bytes)!==approval) throw Error('unapproved_observations');
  const report=JSON.parse(bytes.toString('utf8'));
  if(report?.version!=='registry-observations-v1'||report.manifestSha256!==manifestHash||!digest(manifestHash)||
    !iso(report.observedAt)||Date.parse(report.observedAt)<Date.parse(manifest.publishedAt)||
    Date.parse(report.observedAt)>now||now-Date.parse(report.observedAt)>300000||
    !report.providers||Object.keys(report.providers).length!==providers.length)throw Error('invalid_observations');
  for(const name of providers) {
    const observation=report.providers[name];
    if(!observation || observation.identitySha256!==manifest.providers[name].identitySha256 || observation.provider!==name ||
       !integer(observation.activePublicCount) || !digest(observation.activePublicIdsSha256) ||
       !digest(observation.evidenceSha256))throw Error('unbound_observation');
  }
  return report.providers;
}
export function identityHash(provider,identifier){return hash(`${provider}:${identifier}`);}
export function stampRow(row) {
  const numeric=value=>typeof value==='number'?value:typeof value==='string'&&/^\d+$/.test(value)?Number(value):null;
  const source = typeof row?.source_sha256==='string' ? row.source_sha256.replace(/^sha256:/i,'').toLowerCase() : null;
  return {horses:numeric(row?.horse_count),sourceSha256:source,importStatus:row?.import_status,
    filterCounts:numeric(row?.filter_counts),canonicalRevision:numeric(row?.canonical_revision),
    analyticsStale:numeric(row?.analytics_stale),analyticsSourceRevision:row?.analytics_source_revision};
}
export function compareGenerations(observed, manifest, now=Date.now()) {
  const anchor=observed.d1?.stamp;
  const results=providers.map(name=>{
    const r=observed[name]; const status=state=>({name,state});
    if (!r)return status('unconfigured');
    if (r.unreachable)return status('unreachable');
    if (r.incompatible)return status('incompatible');
    if (r.stamp?.analyticsStale===1)return status('stale');
    if (!complete(r.stamp)||!complete(anchor))return status('unknown');
    const drift=generationFields.filter(k=>r.stamp[k]!==anchor[k]);
    if(drift.length)return {name,state:'drift',fields:drift};
    if(!manifest)return status('observed_only');
    if(Date.parse(manifest.expiresAt)<=now)return status('expired');
    const target=manifest.providers[name];
    if (target.identitySha256!==r.identitySha256)return status('incompatible');
    if(generationFields.some(k=>r.stamp[k]!==manifest.generation[k]))return status('generation_mismatch');
    // Never copy expected hashes into observations. Independent, protected
    // projection verification must supply these; ordinary probes do not.
    if(!r.proof)return status('proof_missing');
    if(r.proof.provider!==name || r.proof.identitySha256!==r.identitySha256 || !digest(r.proof.evidenceSha256))return status('proof_mismatch');
    // A legacy active_horse_count can include inactive records. Matching
    // stamped totals are not proof that the same public IDs were selected.
    if(!integer(r.proof.activePublicCount) || r.proof.activePublicCount!==manifest.generation.horses ||
       !digest(r.proof.activePublicIdsSha256) || r.proof.activePublicIdsSha256!==observed.d1?.proof?.activePublicIdsSha256)
      return status('public_cohort_mismatch');
    for(const k of ['schemaSha256','opsSha256'])if(r.proof[k]!==target[k])return status('incompatible');
    for(const k of ['audience','epoch','publicRevision','watermark','projectionSha256','tombstoneSha256','algorithmSha256']){
      if(r.proof[k]!==manifest[k])return status('proof_mismatch');
    }
    return status('generation_verified');
  });
  return {providers:results,generationVerified:results.every(r=>r.state==='generation_verified'),
    promotionAllowed:false,visibilityAuthority:'independent_current_check_required'};
}
