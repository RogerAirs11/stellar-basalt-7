/* Patch07: real migrated SQLite, statement-boundary withdrawal and Worker
 * control-flow with explicit dependency doubles. No hosted claims. */
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
require('./lib/register-typescript.cjs');
const {load}=require('./lib/r104-isolated-module.cjs');
test('O03: local browser start polls Worker liveness, rejects shell HTML and does not claim data readiness',async()=>{
  const {demoResponding}=await import('../scripts/lib/demo-liveness.mjs');
  const base='http://127.0.0.1:3000';let calls=0;
  const transport=response=>async(url,init)=>{calls++;assert.equal(url.pathname,'/api/liveness');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');return response;};
  assert.equal(await demoResponding(base,transport(Response.json({alive:true,databaseChecked:false}))),true);
  for(const response of [new Response('<html></html>'),Response.json({ok:true}),Response.json({alive:true,databaseChecked:true}),Response.json({}, {status:429})]){
    assert.equal(await demoResponding(base,transport(response)),false);
  }
  await assert.rejects(demoResponding('https://example.invalid',transport(null)));assert.equal(calls,5);
});
const {openLocalSqlite}=require('../src/db/localSqlite.ts');
const {readPublicPersonProfile,PUBLIC_PERSON_PROFILE_SQL}=require('../src/db/publicPersonProfile.ts');
const {sqliteSqlToPostgres}=require('../src/db/sqliteSqlToPostgres.ts');
const {classifyApiRateLimit}=require('../src/security/classify.ts');
const {enforceRateLimit}=require('../src/security/rateLimit.ts');
async function fixture(file=':memory:'){const db=openLocalSqlite(file);for(const f of fs.readdirSync(path.join(__dirname,'../migrations')).filter(x=>/^\d+.*\.sql$/.test(x)).sort())await db.exec(fs.readFileSync(path.join(__dirname,'../migrations',f),'utf8'));return db;}
const good=results=>({success:true,results});
const fake=result=>({prepare(){return {bind(){return this},all:async()=>result}}});
const unavailable=e=>e.status===503&&e.code==='person_profile_unavailable';
test('D05/S01: current person profile has exact historical visible role counts, deterministic links and no stale or private parent IDs',async()=>{
 const db=await fixture();await db.exec(`INSERT INTO people(id,name_latin,name_native) VALUES(1,'Person','Native'),(2,'Empty',NULL),(3,'Deleted',NULL);
 INSERT INTO horses(id,name_latin,birth_year,is_active) VALUES(1,'A',2000,1),(2,'B',NULL,1),(3,'Hidden',1990,0),(4,'Archived',2005,1);
 UPDATE horses SET deleted_at='archived' WHERE id=4;UPDATE people SET deleted_at='withdrawn' WHERE id=3;UPDATE horses SET father_id=3,mother_id=4 WHERE id=1;
 INSERT INTO horse_people(horse_id,person_id,role,is_current) VALUES(1,1,'owner',0),(1,1,'breeder',1),(2,1,'owner',1),(3,1,'owner',1),(4,1,'owner',1),(1,3,'owner',1);
 UPDATE registry_state SET analytics_stale=0,analytics_source_revision='old';
 INSERT INTO person_registry_stats(person_id,profile_owner_count,profile_horse_count,source_revision,generated_at) VALUES(1,99,99,'old','2026-01-01');`);
 const queries=[];const wrap={prepare(sql){queries.push(sql);return db.prepare(sql)}};
 const r=await readPublicPersonProfile(wrap,1);assert.equal(queries.length,1);assert.deepEqual(r.person,{id:1,name_latin:'Person',name_native:'Native',owner_count:2,breeder_count:1,importer_count:0,passport_receiver_count:0,horse_count:2});assert.deepEqual(r.horses.map(h=>[h.id,h.role]),[[1,'breeder'],[2,'owner'],[1,'owner']]);assert.equal(r.horses[0].father_id,null);assert.equal(r.horses[0].mother_id,null);assert.equal(r.truncated,false);assert.ok(!JSON.stringify(r).includes('Hidden'));
 assert.deepEqual(await readPublicPersonProfile(db,2),{person:{id:2,name_latin:'Empty',name_native:null,owner_count:0,breeder_count:0,importer_count:0,passport_receiver_count:0,horse_count:0},horses:[],truncated:false});assert.equal(await readPublicPersonProfile(db,3),null);assert.equal(await readPublicPersonProfile(db,999),null);
 const plan=await db.prepare('EXPLAIN QUERY PLAN '+PUBLIC_PERSON_PROFILE_SQL).bind(1).all();assert.match(plan.results.map(x=>x.detail).join('\n'),/idx_horse_people_person_role/);assert.doesNotMatch(sqliteSqlToPostgres(PUBLIC_PERSON_PROFILE_SQL),/COLLATE NOCASE/);
});
test('S01: withdrawal committed before the single profile statement returns neither stale identity nor links',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'profile-v38-'));const file=path.join(dir,'fixture.sqlite');try{const a=await fixture(file);await a.exec("INSERT INTO people(id,name_latin) VALUES(1,'WithdrawMe'); INSERT INTO horses(id,name_latin) VALUES(1,'A');INSERT INTO horse_people(horse_id,person_id,role) VALUES(1,1,'owner')");const b=openLocalSqlite(file);let n=0;const wrap={prepare(sql){return {bind(id){return {all:async()=>{n++;await b.exec("UPDATE people SET deleted_at='withdrawn' WHERE id=1");return a.prepare(sql).bind(id).all()}}}}}};assert.equal(await readPublicPersonProfile(wrap,1),null);assert.equal(n,1);}finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('D06: profile caps output at 100 links and checks lookahead without losing exact distinct horse counts',async()=>{
 const db=await fixture();await db.exec(`INSERT INTO people(id,name_latin) VALUES(1,'P');WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<110) INSERT INTO horses(id,name_latin,birth_year) SELECT i,'A',2000 FROM n;INSERT INTO horse_people(horse_id,person_id,role) SELECT id,1,'owner' FROM horses;INSERT INTO horse_people(horse_id,person_id,role) VALUES(1,1,'breeder');`);const r=await readPublicPersonProfile(db,1);assert.equal(r.person.horse_count,110);assert.equal(r.person.owner_count,110);assert.equal(r.person.breeder_count,1);assert.equal(r.horses.length,100);assert.equal(r.truncated,true);assert.deepEqual(r.horses.slice(0,3).map(h=>[h.id,h.role]),[[1,'breeder'],[1,'owner'],[2,'owner']]);
});
test('D02: malformed profile rows, failed reads and inconsistent counts fail closed; explicit DTO strips extra columns',async()=>{
 const db=await fixture();await db.exec("INSERT INTO people(id,name_latin) VALUES(1,'P'); INSERT INTO horses(id,name_latin) VALUES(1,'A');INSERT INTO horse_people(horse_id,person_id,role) VALUES(1,1,'owner')");const row=(await db.prepare(PUBLIC_PERSON_PROFILE_SQL).bind(1).all()).results[0];const res=await readPublicPersonProfile(fake(good([{...row,canary:'PRIVATE'}])),1);assert.doesNotMatch(JSON.stringify(res),/PRIVATE|canary/);
 for(const result of [{success:false,results:[]},good([null]),good([{...row,person_id:2}]),good([{...row,horse_count:0}]),good([{...row,owner_count:2,horse_count:2}]),good([{...row,role:'private'}]),good([{...row,is_active:0}]),good([row,row]),good([{...row,id:null}])])await assert.rejects(readPublicPersonProfile(fake(result),1),unavailable);
});
const workerDouble=()=>{const calls=[];const worker=load('src/worker.ts',{'./research/atlas':{databaseAtlasResponse:()=>null},'./api/routes':{routeApi:async()=>{calls.push('route');return new Response('route')}},'./db/provider':{resolveDatabaseForRequest:async()=>{calls.push('resolve');throw Error('db offline')},resolveReadFallbackAfterFailure:async()=>null,releaseDatabaseForRequest:async()=>{}},'./notifications/worker':{scheduledNotificationDrain:async()=>{}},'./workspaces/reminders':{enqueueDueTaskReminders:async()=>{}},'./services/privacy':{serviceRetentionSweep:async()=>{}},'./ai/providers/gemini/relay':{GeminiRelay:class{}}}).default;const env={APP_ENV:'production',get DB(){throw Error('D1 must not be touched')},PUBLIC_RATE_LIMITER:{limit:async()=>{calls.push('edge');return {success:true}}}};return {worker,calls,env};};
test('O03: liveness GET and HEAD use normal edge admission, no DB/provider probe, no cache, truthful payload and security headers',async()=>{const {worker,calls,env}=workerDouble();for(const method of ['GET','HEAD']){const r=await worker.fetch(new Request('https://fixture.invalid/api/liveness',{method}),env);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow, noarchive');if(method==='GET')assert.deepEqual(await r.json(),{alive:true,databaseChecked:false});else assert.equal(await r.text(),'');}assert.deepEqual(calls,['edge','edge']);});
test('S05: liveness honors denied or missing production limiter; existing costly health and person profile remain expensive',async()=>{const {worker,calls,env}=workerDouble();env.PUBLIC_RATE_LIMITER.limit=async()=>({success:false});assert.equal((await worker.fetch(new Request('https://fixture.invalid/api/liveness'),env)).status,429);delete env.PUBLIC_RATE_LIMITER;assert.equal((await worker.fetch(new Request('https://fixture.invalid/api/liveness'),env)).status,503);assert.deepEqual(calls,[]);for(const p of ['/api/health','/api/people/1','/api/people'])for(const m of ['GET','HEAD'])assert.equal(classifyApiRateLimit(p,m),'expensive');assert.equal(classifyApiRateLimit('/api/liveness','GET'),'public');assert.equal(classifyApiRateLimit('/api/liveness','POST'),'write');});
