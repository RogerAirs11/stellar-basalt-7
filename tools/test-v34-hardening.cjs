// Offline, real migrated SQLite tests. No hosted database or network.
require('./lib/register-typescript.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path');
const {openLocalSqlite}=require('../src/db/localSqlite.ts');
const {issueStoredAttestation,activeAttestationCount}=require('../src/trust/attestationStore.ts');
const {verifyAttestationHandler}=require('../src/trust/publicVerification.ts');
const {readTextBody}=require('../src/api/http.ts');
const {enforceRateLimit,ingressActor}=require('../src/security/rateLimit.ts');
const {classifyApiRateLimit}=require('../src/security/classify.ts');
const {buildAttestationSnapshot,verifiedSnapshotMarkers,SNAPSHOT_KIND_SPECS}=require('../src/trust/snapshotSerializer.ts');
const {createHash}=require('node:crypto');

test('S05: ingress normalizes IPv6, mapped IPv4 and rejects invalid or ambiguous literals',()=>{
  assert.equal(ingressActor('2001:0DB8:0:0:0:0:0:1'),'2001:db8::1');
  assert.equal(ingressActor('::ffff:192.0.2.9'),'192.0.2.9');
  assert.equal(ingressActor('::ffff:c000:209'),'192.0.2.9');
  assert.equal(ingressActor('192.0.2.9'),'192.0.2.9');
  for(const address of [null,'','1.1','1.2.3.999','00.0.0.1','dead.beef',':','1::2::3','abc:def','[::1]','192.0.2.4, 192.0.2.5'])assert.equal(ingressActor(address),'anonymous');
  const path='/api/attestations/00000000-0000-4000-8000-000000000000/verify';
  assert.equal(classifyApiRateLimit(path,'GET'),'expensive');
  assert.equal(classifyApiRateLimit(path,'OPTIONS'),'public');
  assert.equal(classifyApiRateLimit(path,'POST'),'write');
});

test('S01: issuance and verification share the 128 KiB UTF-8 boundary and canonical encoding',async()=>{
  const target=Object.fromEntries(SNAPSHOT_KIND_SPECS.horse_identity.columns.map(k=>[k,null]));
  target.id=1;target.name_latin='';
  const build=()=>buildAttestationSnapshot({recordKind:'horse_identity',recordId:'1',horseId:1,targetRow:target,evidenceRow:null,now:new Date('2026-01-01T00:00:00Z')});
  const check=canonical_json=>verifiedSnapshotMarkers({schema_version:1,canonical_json,content_digest:createHash('sha256').update(canonical_json).digest('hex')},{record_kind:'horse_identity',record_id:'1',horse_id:1,evidence_media_id:null});
  const empty=(await build()).canonicalJson;
  assert.equal(await check(' '+empty),null);
  const remaining=131072-Buffer.byteLength(empty);
  target.name_latin='ا'.repeat(Math.floor(remaining/2))+'x'.repeat(remaining%2);
  const boundary=await build();assert.equal(Buffer.byteLength(boundary.canonicalJson),131072);
  assert.ok(await check(boundary.canonicalJson));
  target.name_latin+='x';
  await assert.rejects(build(),{status:413,code:'attestation_snapshot_too_large'});
  assert.equal(await check(boundary.canonicalJson.replace('ا','اx')),null);
});
const {asCursorQuery}=require('../src/frontend-kit/registryCursorQuery.ts');
const {cursorBrowse}=require('../src/registry/cursorBrowse.ts');
async function fixture(){
  const db=openLocalSqlite(':memory:');
  const dir=path.join(__dirname,'../migrations');
  for(const name of fs.readdirSync(dir).filter(n=>/^\d+.*\.sql$/.test(n)).sort()) await db.exec(fs.readFileSync(path.join(dir,name),'utf8'));
  await db.exec(`INSERT INTO users(id,email,display_name,password_hash,role) VALUES('admin','admin@example.test','admin','not-a-hash','admin'),('attester','a@example.test','a','not-a-hash','user'),('uploader','u@example.test','u','not-a-hash','user');
  INSERT INTO horses(id,name_latin) VALUES(1,'Fixture');
  INSERT INTO issuers(id,slug,name,status) VALUES('i','fixture','Fixture issuer','active');
  INSERT INTO issuer_memberships(id,issuer_id,user_id,role,valid_from) VALUES('PRIVATE-membership','i','attester','attester','2020-01-01 00:00:00');
  INSERT INTO issuer_scopes(id,issuer_id,record_kind,status,scope_version,valid_from,evidence_note,approved_by_user_id) VALUES('PRIVATE-scope-h','i','horse_identity','approved',1,'2020-01-01 00:00:00','PRIVATE scope note','admin'),('PRIVATE-scope-m','i','media','approved',1,'2020-01-01 00:00:00','PRIVATE scope note','admin');
  INSERT INTO issuer_scope_actions(scope_id,action) VALUES('PRIVATE-scope-h','attest'),('PRIVATE-scope-m','attest');
  INSERT INTO horse_media(id,horse_id,media_type,role,file_name,mime_type,size_bytes,uploaded_by_user_id,consent_state,verification) VALUES('photo',1,'photo','gallery','fixture.jpg','image/jpeg',8,'uploader','shared_public','owner_submitted'),('evidence',1,'document','certificate','PRIVATE-evidence.pdf','application/pdf',9,'uploader','private','owner_submitted');`);
  return db;
}
const issue=async(db,overrides={})=>{const id=await issueStoredAttestation(db,'attester','i',{record_kind:'horse_identity',record_id:'1',statement:'PRIVATE-statement',...overrides});assert.ok(id);return id;};
const verify=async(db,id)=>{const r=await verifyAttestationHandler(db,id);assert.match(r.headers.get('cache-control'),/no-store/);return r.json();};
test('D05: stats-only path performs one PK read, no aggregate on withdrawal, missing or invalid envelope',async()=>{
  const {publicRegistryStats}=require('../src/api/modules/publicRegistryStats.ts');
  const {PUBLIC_META_READ_SQL}=require('../src/db/publicMeta.ts');
  const db=await fixture();const sql=[];
  const env={DB:{prepare(q){sql.push(q);return db.prepare(q)}}};
  async function read(status){
    sql.length=0;const res=await publicRegistryStats(env);
    assert.equal(res.status,status);assert.deepEqual(sql,[PUBLIC_META_READ_SQL]);
    assert.match(res.headers.get('cache-control'),/no-store/);
    if(status===503)assert.equal(res.headers.get('retry-after'),'120');
    return res.json();
  }
  const missing=await publicRegistryStats({DB:db});assert.equal(missing.status,503);
  await db.exec(fs.readFileSync(path.join(__dirname,'../ops/d1/public-meta.sql'),'utf8'));
  const state=await db.prepare('SELECT epoch,revision FROM registry_public_meta_state WHERE id=1').first();
  const body={...state,kind:'registry-public-meta',audiencePolicy:'public-active-v1',schemaVersion:'1.0.0',algorithmVersion:'1.0.0',generatedAt:'2026-12-15T12:00:00Z',stats:{horses:1,people:2,ownerLinks:0,breederLinks:0,importerLinks:0,passportReceiverLinks:0,horsesWithBothParents:0,horsesWithDnaData:0,openQualityIssues:8},source:{filename:'PRIVATE',sha256:'hash',sheet:'sheet',rowCount:1,status:'complete',completedAt:null}};
  const publish=()=>db.prepare("UPDATE registry_public_meta_state SET audience_policy='public-active-v1',payload_revision=revision,payload_json=? WHERE id=1").bind(JSON.stringify(body)).run();
  await publish();const current=await read(200);assert.equal(current.stats.horses,1);
  assert.doesNotMatch(JSON.stringify(current),/PRIVATE|openQualityIssues|filename/);
  body.stats.horsesWithDnaData=2;await publish();assert.equal((await read(503)).stats,undefined);
  body.stats.horsesWithDnaData=0;await publish();await db.exec('UPDATE horses SET is_active=0 WHERE id=1');
  assert.equal((await read(503)).stats,undefined);
  sql.length=0;assert.equal((await publicRegistryStats({...env,DB_RUNTIME:{active:'supabase',failoverUsed:true}})).status,503);assert.equal(sql.length,0);
});
test('PR03: public verification allowlist suppresses private membership, stored marker and legacy metadata',async()=>{
  const db=await fixture();const id=await issue(db,{evidence_media_id:'evidence'});
  const original=await db.prepare('SELECT canonical_json,content_digest FROM attestation_snapshots WHERE attestation_id=?').bind(id).first();
  await db.prepare('UPDATE attestation_snapshots SET source_row_versions=?,issuer_scope_snapshot=? WHERE attestation_id=?').bind('{"horses":"PRIVATE-marker"}','{"membership":{"id":"PRIVATE-hidden"}}',id).run();
  await db.prepare('UPDATE attestations SET source_version=? WHERE id=?').bind('PRIVATE-legacy-marker',id).run();
  let body=await verify(db,id);assert.equal(body.verification_state,'current');assert.deepEqual(body.snapshot.scope_authority,{redacted:true});assert.ok(!JSON.stringify(body).includes('PRIVATE'));
  assert.match(body.snapshot.source_row_versions.horses,/^[0-9a-f]{64}$/);
  await db.exec("UPDATE horses SET name_latin='Changed'");
  body=await verify(db,id);assert.equal(body.verification_state,'source_changed');assert.deepEqual(body.source_detail.changed_tables,['horses']);
  assert.deepEqual(await db.prepare('SELECT canonical_json,content_digest FROM attestation_snapshots WHERE attestation_id=?').bind(id).first(),original);
  await db.exec("DELETE FROM horse_media WHERE id='evidence'");body=await verify(db,id);assert.ok(body.source_detail.removed_tables.includes('horse_media'));
  await db.prepare('UPDATE attestation_snapshots SET canonical_json=? WHERE attestation_id=?').bind('{"PRIVATE":"tampered"}',id).run();body=await verify(db,id);assert.equal(body.verification_state,'snapshot_tampered');assert.equal(body.snapshot,null);assert.ok(!JSON.stringify(body).includes('PRIVATE'));
});
test('PR03: media target only and media with evidence have distinct frozen digest slots',async()=>{
  const db=await fixture();const only=await issue(db,{record_kind:'media',record_id:'photo'});assert.equal((await verify(db,only)).verification_state,'current');
  const both=await issue(db,{record_kind:'media',record_id:'photo',evidence_media_id:'evidence'});
  const snapshot=await db.prepare('SELECT canonical_json,content_digest,source_row_versions FROM attestation_snapshots WHERE attestation_id=?').bind(both).first();
  const markers=JSON.parse(snapshot.source_row_versions);assert.notEqual(markers.horse_media,markers.evidence_media);
  // A historical v1 marker collision: canonical bytes still record both facts.
  await db.prepare('UPDATE attestation_snapshots SET source_row_versions=? WHERE attestation_id=?').bind(JSON.stringify({horse_media:markers.evidence_media}),both).run();
  assert.equal((await verify(db,both)).verification_state,'current');
  await db.exec("UPDATE horse_media SET size_bytes=15 WHERE id='evidence'");assert.deepEqual((await verify(db,both)).source_detail.changed_tables,['evidence_media']);assert.equal((await verify(db,only)).verification_state,'current');
  await db.exec("UPDATE horse_media SET size_bytes=16 WHERE id='photo'");assert.deepEqual((await verify(db,both)).source_detail.changed_tables,['horse_media','evidence_media']);
});
test('PR03: withdrawn target disappears from verification and aggregate counts; mid-request withdrawal is denied',async()=>{
  const db=await fixture();const id=await issue(db,{record_kind:'media',record_id:'photo'});assert.equal(await activeAttestationCount(db,'media','photo'),1);
  let withdrew=false;const wrap={...db,prepare(sql){if(sql.includes('SELECT 1 AS visible')&&!withdrew){withdrew=true;return {bind(...args){return {async first(){await db.exec("UPDATE horse_media SET consent_state='private' WHERE id='photo'");return db.prepare(sql).bind(...args).first();}}}}}return db.prepare(sql);}};
  await assert.rejects(verifyAttestationHandler(wrap,id),{status:404});assert.equal(withdrew,true);assert.equal(await activeAttestationCount(db,'media','photo'),0);await assert.rejects(verifyAttestationHandler(db,id),{status:404});
  const identity=await issue(db);await db.exec('UPDATE horses SET is_active=0 WHERE id=1');assert.equal(await activeAttestationCount(db,'horse_identity','1'),0);await assert.rejects(verifyAttestationHandler(db,identity),{status:404});
});
test('S05: missing trusted client address cannot rotate admission buckets by CF-Ray',async()=>{
  const db=await fixture();const keys=new Set();let writes=0;const wrap={...db,prepare(sql){if(sql.includes('INSERT INTO rate_limit_counters'))writes++;return db.prepare(sql)}};
  const env={APP_ENV:'production',DB:wrap,EXPENSIVE_RATE_LIMITER:{limit:async({key})=>{keys.add(key);return {success:true}}}};
  const old=Date.now;Date.now=()=>Date.parse('2026-12-15T00:01:00Z');let passed=0,denied=0;
  try{for(let i=0;i<100;i++){try{await enforceRateLimit(new Request('https://fixture.test/api/horses',{headers:{'cf-ray':`ray-${i}`,'x-forwarded-for':`192.0.2.${i}`}}),env,'expensive');passed++}catch(e){assert.equal(e.status,429);denied++}}}finally{Date.now=old;}
  assert.deepEqual([passed,denied,writes,keys.size],[12,88,12,1]);assert.equal((await db.prepare('SELECT count FROM rate_limit_counters').first()).count,12);
  console.log(`Missing-address test: ${passed} admitted, ${denied} denied, ${writes} upserts, ${keys.size} actor bucket`);
});
function request(stream,headers={}){return new Request('https://fixture.test/api/x',{method:'POST',headers,body:stream,duplex:'half'});}
test('S12: both pre-aborted and stalled reads cancel without leaking abort reasons',async()=>{
  for(const alreadyAborted of [true,false]){
    const abort=new AbortController();let cancelled=false;
    const stream=new ReadableStream({pull(){return new Promise(()=>{})},cancel(){cancelled=true}},{highWaterMark:0});
    const req=new Request('https://fixture.test/api/x',{method:'POST',body:stream,duplex:'half',signal:abort.signal});
    if(alreadyAborted)abort.abort('PRIVATE-CANARY');
    const pending=readTextBody(req,32,1000);
    if(!alreadyAborted)abort.abort('PRIVATE-CANARY');
    await assert.rejects(pending,e=>e.status===408&&e.code==='body_aborted'&&!e.message.includes('PRIVATE'));
    assert.equal(cancelled,true);
  }
});
test('S12: declared oversized body is cancelled without pulling',async()=>{
  let cancelled=false,pulls=0;const s=new ReadableStream({pull(){pulls++},cancel(){cancelled=true}},{highWaterMark:0});await assert.rejects(readTextBody(request(s,{'content-length':'99'}),4),{status:413});assert.equal(cancelled,true);assert.equal(pulls,0);
});
test('S12: streamed oversized body, invalid UTF8 and exact byte boundary',async()=>{
  let cancelled=false;const s=new ReadableStream({pull(c){c.enqueue(Uint8Array.of(1,2,3))},cancel(){cancelled=true}},{highWaterMark:0});await assert.rejects(readTextBody(request(s),4),{status:413});assert.equal(cancelled,true);
  assert.equal(await readTextBody(request('abcd'),4),'abcd');await assert.rejects(readTextBody(request(Uint8Array.of(255)),4),{status:400});
});
test('S12: stalled or excessively fragmented input terminates with cancellation',async()=>{
  let cancelled=false;const stall=new ReadableStream({pull(){return new Promise(()=>{})},cancel(){cancelled=true}},{highWaterMark:0});await assert.rejects(readTextBody(request(stall),4,15),{status:408,code:'body_timeout'});assert.equal(cancelled,true);
  let chunks=0,cancelled2=false;const tiny=new ReadableStream({pull(c){chunks++;c.enqueue(Uint8Array.of(1))},cancel(){cancelled2=true}},{highWaterMark:0});await assert.rejects(readTextBody(request(tiny),8192),{status:413,code:'body_too_complex'});assert.equal(chunks,4097);assert.equal(cancelled2,true);
});
test('D06/F04: cursor negotiation preserves default legacy scope and exact multibyte filter limits',async()=>{
  assert.equal(asCursorQuery({}),null);assert.deepEqual(asCursorQuery({limit:24,breed:'  اسب  '}),{limit:24,dir:'asc',breed:'اسب'});
  assert.equal(asCursorQuery({limit:24,sex:'ا'.repeat(41)}),null);assert.equal(asCursorQuery({limit:24,breed:'ب'.repeat(61)}),null);assert.equal(asCursorQuery({limit:24,sex:'M\nF'}),null);assert.equal(asCursorQuery({limit:24,dir:'bad'}),null);
  const env={APP_ENV:'test',DB:{prepare(){throw Error('must reject before query')}}};
  await assert.rejects(cursorBrowse(env,new URL('https://fixture.test/api/horses?pageMode=cursor-v1&sex='+encodeURIComponent('ا'.repeat(41))),()=>'',x=>x),e=>e.status===400);
});
test('PR03: issuance refuses concurrent NULL-to-empty change without orphan snapshot',async()=>{
  const db=await fixture();await db.exec("UPDATE horses SET name_native=NULL; CREATE TEMP TRIGGER fixture_null_change AFTER UPDATE ON issuers BEGIN UPDATE horses SET name_native='' WHERE id=1; END");
  const id=await issueStoredAttestation(db,'attester','i',{record_kind:'horse_identity',record_id:'1'});assert.equal(id,null);
  for(const table of ['attestations','attestation_snapshots','attestation_events'])assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).n,0);
  await db.exec('DROP TRIGGER fixture_null_change');assert.equal((await verify(db,await issue(db))).verification_state,'current');
  const {sqliteSqlToPostgres}=require('../src/db/sqliteSqlToPostgres.ts');const {columnGuardSql}=require('../src/trust/snapshotSerializer.ts');
  assert.match(sqliteSqlToPostgres('SELECT 1 FROM horses h WHERE 1 '+columnGuardSql('h',['name_native'])),/IS NOT DISTINCT FROM CAST\(\$1 AS TEXT\)/i);
});
test('PR03: issuance refuses replacing the observed issuer scope with a new approved scope mid-command',async()=>{
  const db=await fixture();await db.exec(`CREATE TEMP TRIGGER fixture_scope_change AFTER UPDATE ON issuers BEGIN
    UPDATE issuer_scopes SET status='revoked',revoked_at=CURRENT_TIMESTAMP,revoked_reason='fixture' WHERE id='PRIVATE-scope-h';
    INSERT INTO issuer_scopes(id,issuer_id,record_kind,status,scope_version,valid_from,evidence_note,approved_by_user_id) VALUES('new-scope','i','horse_identity','approved',2,'2020-01-01 00:00:00','fixture','admin');
    INSERT INTO issuer_scope_actions(scope_id,action) VALUES('new-scope','attest'); END`);
  assert.equal(await issueStoredAttestation(db,'attester','i',{record_kind:'horse_identity',record_id:'1'}),null);
  for(const table of ['attestations','attestation_snapshots','attestation_events'])assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).n,0);
  await db.exec('DROP TRIGGER fixture_scope_change');assert.equal((await verify(db,await issue(db))).verification_state,'current');
});
