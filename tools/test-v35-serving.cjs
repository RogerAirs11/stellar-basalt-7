// Locally executed synthetic SQLite and explicit unrelated import doubles.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
require('./lib/register-typescript.cjs');
const {openLocalSqlite}=require('../src/db/localSqlite.ts');
const {readPublicPeopleReady,readPublicPeoplePage,readCanonicalPublicPeoplePage}=require('../src/db/publicPeople.ts');
const {load}=require('./lib/r104-isolated-module.cjs');
const {duplicateCheck}=load('src/api/modules/registryExtras.ts',{'../../auth/guards':{},'../../trust/extracts':{}});
const {sqliteSqlToPostgres}=require('../src/db/sqliteSqlToPostgres.ts');
const {classifyApiRateLimit}=require('../src/security/classify.ts');
const {readPublicQuality}=require('../src/db/publicQuality.ts');
const {startMetadataBoot}=require('../src/frontend-kit/metadataBoot.ts');
const {PlatformClientError}=require('../src/frontend-kit/errors.ts');
test('O03: metadata boot stops on denials, honors Retry-After and never loops on outages',async()=>{
  for(const [status,retry,attempts] of [[429,7,1],[403,undefined,1],[503,10,1],[503,undefined,2],[0,undefined,2]]){
    let calls=0;const start=Date.now();let stop;
    const result=await new Promise(resolve=>{
      stop=startMetadataBoot(async()=>{calls++;throw new PlatformClientError(status,'test','private',{retry_after_seconds:retry})},()=>assert.fail('not ready'),s=>{if(s.phase==='failed')resolve(s)},200,1);
    });
    stop();assert.equal(calls,attempts);assert.ok(result.retryAt>=start+(retry??0)*1000);assert.doesNotMatch(JSON.stringify(result),/private/);
  }
});
test('O03: a stalled metadata transport cannot poison its retry or repaint after cleanup',async()=>{
  const calls=[],values=[];let late,stop;
  await new Promise(resolve=>{
    stop=startMetadataBoot(signal=>{calls.push(signal);return calls.length===1?new Promise(done=>late=done):Promise.resolve('fresh')},v=>{values.push(v);resolve()},()=>{},15,1);
  });
  stop();late('old');await new Promise(setImmediate);
  assert.equal(calls.length,2);assert.equal(calls[0].aborted,true);assert.deepEqual(values,['fresh']);
  const cancel=startMetadataBoot(async()=>{assert.fail('cancelled before request')},()=>assert.fail('stale paint'),()=>{});
  cancel();await new Promise(setImmediate);
});
test('D05: quality uses one public projection, counts beyond the top 12 and reflects withdrawal',async()=>{
  const db=await fixture();let statements=0;
  const measured={prepare(q){statements++;return db.prepare(q)}};
  await db.exec(`INSERT INTO horses(id,name_latin,is_active) VALUES(1,'Test',1),(2,'Withheld',0);
    INSERT INTO data_quality_issues(horse_id,severity,issue_code,message) VALUES (2,'error','PRIVATE','hidden');
    WITH RECURSIVE ids(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM ids WHERE n<15)
    INSERT INTO data_quality_issues(horse_id,severity,issue_code,message) SELECT 1,'warning',printf('C%02d',n),'hidden' FROM ids`);
  const page=await readPublicQuality(measured);assert.equal(statements,1);assert.equal(page.openIssues,15);
  assert.deepEqual(page.severities,[{value:'warning',count:15}]);assert.equal(page.topIssueCodes.length,12);
  assert.equal(page.topIssueCodes[11].value,'C12');assert.doesNotMatch(JSON.stringify(page),/PRIVATE|hidden/);
  await db.exec('UPDATE horses SET is_active=0 WHERE id=1');
  assert.equal((await readPublicQuality(measured)).openIssues,0);assert.equal(statements,2);
});
test('D05: incomplete or inconsistent quality reads never become a fabricated zero',async()=>{
  for(const results of [null,[{category:'severity',value:'warning',amount:'3'}],[{category:'code',value:'P',amount:1}],[{category:'severity',value:'error',amount:'-1'}]]){
    const db={prepare:()=>({all:async()=>({success:true,results})})};
    await assert.rejects(readPublicQuality(db),e=>e.status===503&&e.code==='quality_summary_unavailable');
  }
});
async function fixture(file=':memory:'){
  const db=openLocalSqlite(file);
  const migrations=path.join(__dirname,'../migrations');
  for(const name of fs.readdirSync(migrations).filter(x=>/^\d+.*\.sql$/.test(x)).sort())await db.exec(fs.readFileSync(path.join(migrations,name),'utf8'));
  return db;
}
async function publishPeople(db){
  await db.exec(fs.readFileSync(path.join(__dirname,'../ops/d1/public-people.sql'),'utf8'));
  await db.exec(`INSERT INTO registry_public_people_stats(person_id,has_name,name_latin,name_native,horse_count,breeder_count)
    VALUES(1,1,'Zebra','الف',2,1),(2,1,'alpha','ب',2,1),(3,1,'Alpha','پ',2,0),(4,0,NULL,NULL,0,0);
    UPDATE registry_public_people_state SET ready_revision=revision,audience_policy='public-active-v1' WHERE id=1;`);
}
test('D05: ready generation, empty page, deterministic rank, filters and public DTO use one statement',async()=>{
  const db=await fixture();await publishPeople(db);const queries=[];
  const wrap={...db,prepare(sql){queries.push(sql);return db.prepare(sql)}};
  const page=await readPublicPeoplePage(wrap,null,false,2,0);
  assert.deepEqual(page.map(r=>r.id),[2,3]);assert.equal(queries.length,1);
  assert.ok(page.every(r=>!('snapshot_ready' in r)&&!('has_name' in r)));
  const translated=sqliteSqlToPostgres(queries[0]);assert.match(translated,/WITH ready AS MATERIALIZED/);assert.equal((translated.match(/\$\d+/g)||[]).length,2);
  assert.deepEqual((await readPublicPeoplePage(db,null,false,2,2)).map(r=>r.id),[1,4]);
  assert.deepEqual((await readPublicPeoplePage(db,'%alpha%',true,10,0)).map(r=>r.id),[2]);
  assert.deepEqual(await readPublicPeoplePage(db,null,false,2,99),[]);
  assert.deepEqual(await readPublicPeoplePage(db,'%absent%',false,2,0),[]);
});
test('D05: real two-connection withdrawal after old readiness probe cannot return superseded page',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'v35-people-'));t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const file=path.join(temp,'p.sqlite');const a=await fixture(file);const b=openLocalSqlite(file);
  await a.exec("INSERT INTO people(id,name_latin) VALUES(1,'Zebra')");await publishPeople(a);
  assert.equal(await readPublicPeopleReady(a),true);
  // A real source edit triggers the shipped invalidation trigger. The old
  // second query can still see the superseded read model.
  await b.exec("UPDATE people SET name_latin='New name' WHERE id=1");
  const old=(await a.prepare('SELECT name_latin FROM registry_public_people_stats WHERE person_id=1').first()).name_latin;
  assert.equal(old,'Zebra');
  assert.equal(await readPublicPeoplePage(a,null,false,25,0),null);
  assert.equal(await readPublicPeopleReady(a),false);
});
test('D05: absent optional tables use the existing canonical fallback; other errors propagate',async()=>{
  const db=await fixture();assert.equal(await readPublicPeoplePage(db,null,false,10,0),null);
  await assert.rejects(readPublicPeoplePage({prepare(){throw Error('fixture driver outage')}},null,false,10,0),/fixture driver outage/);
});
function url(params){return new URL('https://registry.test/api/horses/duplicate-check?'+new URLSearchParams(params));}
test('PR05: shared name budget includes wildcards; exact number alone uses indexed lookup and retains case and leading zeros',async()=>{
  const {duplicateNameFits}=require('../src/registry/duplicateName.ts');
  assert.equal(duplicateNameFits('ا'.repeat(24)),true);
  assert.equal(duplicateNameFits('ا'.repeat(25)),false);
  assert.equal(duplicateNameFits('%'.repeat(25)),false);
  const db=await fixture();
  await db.exec(`INSERT INTO horses(id,name_latin,register_no) VALUES(1,'First','Ab001'),(2,'Second','ab001'),(3,'Third','Ab1')`);
  const statements=[];
  const body=await (await duplicateCheck({...db,prepare(sql){statements.push(sql);return db.prepare(sql)}},url({registerNo:'Ab001'}))).json();
  assert.deepEqual(body.candidates.map(x=>x.horse.id),[1]);assert.equal(body.blocked,true);
  assert.equal(statements.length,1);assert.doesNotMatch(statements[0],/\bLIKE\b/i);
  const plan=await db.prepare('EXPLAIN QUERY PLAN '+statements[0]).bind('Ab001','Ab001').all();
  assert.match(plan.results.map(r=>r.detail).join(' '),/SEARCH horses USING INDEX idx_horses_(reg_nocase|register_no)/i);
});
test('D02: duplicate-check rejects over-budget, truncated and unsafe inputs before any database statement',async()=>{
  const never={prepare(){throw Error('query should not execute')}};
  for(const q of [{name:'ا'.repeat(25),registerNo:'EXACT'},{name:'%'.repeat(25)},{name:'a'.repeat(49)}, {name:'a'.repeat(201)}, {registerNo:'R'.repeat(121)}, {name:'valid',fatherId:'9007199254740993'}, {name:'valid',birthYear:'abc'}]){
    await assert.rejects(duplicateCheck(never,url(q)),e=>e.status===400&&['filter_too_long','invalid_query_parameter'].includes(e.code));
  }
  await assert.rejects(duplicateCheck(never,url({microchip:'private'})),e=>e.status===403);
});
test('D02/PR05: duplicate-check preserves literal escaping and exact match priority without exposing inactive records',async()=>{
  const db=await fixture();
  await db.exec(`INSERT INTO horses(id,name_latin) VALUES(100,'Sire'),(101,'Dam');
    INSERT INTO horses(id,name_latin,register_no) VALUES(50,'Unique exact','R-EXACT');
    INSERT INTO horses(id,name_latin) VALUES(51,'literal\\%_name'),(52,'literalXname');
    INSERT INTO horses(id,name_latin,is_active) VALUES(53,'literal\\%_name',0);
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<15)
      INSERT INTO horses(id,name_latin,father_id,mother_id) SELECT i,'Shared candidate',100,101 FROM n;`);
  const result=await (await duplicateCheck(db,url({name:'Shared',fatherId:'100',motherId:'101',registerNo:'R-EXACT'}))).json();
  assert.equal(result.blocked,true);assert.equal(result.candidates.length,10);assert.equal(result.candidates[0].horse.id,50);
  assert.ok(result.candidates[0].reasons.includes('register_no_exact'));
  const literal=await (await duplicateCheck(db,url({name:'literal\\%_name'}))).json();
  assert.deepEqual(literal.candidates.map(x=>x.horse.id),[51]);
  const unicode=await duplicateCheck(db,url({name:'ا'.repeat(24)}));assert.equal(unicode.status,200);
});
test('S05: collection/duplicate/export reads use durable admission; OPTIONS remains cheap',()=>{
  for(const p of ['/api/people','/api/horses/duplicate-check','/api/registry/export']){
    assert.equal(classifyApiRateLimit(p,'GET'),'expensive');assert.equal(classifyApiRateLimit(p,'HEAD'),'expensive');assert.equal(classifyApiRateLimit(p,'OPTIONS'),'public');
  }
  assert.equal(classifyApiRateLimit('/api/registry/public-stats','GET'),'public');
});

// Patch05: the previous optional-public model fence does not qualify the legacy
// analytics table. Exercise the actual canonical fallback with stale old counts.
test('D05: canonical directory fallback ignores stale global analytics and withdrawn links',async()=>{
  const db=await fixture();
  await db.exec(`INSERT INTO people(id,name_latin) VALUES(1,'Named'),(2,'Hidden-link only');
    INSERT INTO horses(id,name_latin,is_active) VALUES(1,'Visible',1),(2,'Withdrawn',0);
    INSERT INTO horse_people(horse_id,person_id,role) VALUES(1,1,'breeder'),(2,2,'breeder');
    INSERT INTO person_registry_stats(person_id,breeder_count,horse_count,source_revision,generated_at)
      VALUES(1,99,99,'legacy','2000-01-01'),(2,99,99,'legacy','2000-01-01');`);
  const read=[];const wrapped={...db,prepare(sql){read.push(sql);return db.prepare(sql);}};
  const result=await readCanonicalPublicPeoplePage(wrapped,null,true,25,0);
  assert.equal(read.length,1);assert.doesNotMatch(read[0],/person_registry_stats|registry_state/);
  assert.deepEqual(result.map(r=>[r.id,r.breeder_count,r.horse_count]),[[1,1,1]]);
  await db.exec('UPDATE horses SET is_active=0 WHERE id=1');
  assert.deepEqual(await readCanonicalPublicPeoplePage(db,null,true,25,0),[]);
  assert.deepEqual((await readCanonicalPublicPeoplePage(db,null,false,25,0)).map(r=>r.horse_count),[0,0]);
  const source=fs.readFileSync(path.join(__dirname,'../src/api/routes.ts'),'utf8').split('async function listPeople')[1].split('async function browseHorses')[0];
  assert.match(source,/return page\(await readCanonicalPublicPeoplePage/);assert.doesNotMatch(source,/FROM person_registry_stats|db\.batch/);
});
test('D05: unsuccessful or overlong canonical directory replies are not an empty page',async()=>{
  for(const result of [{success:false,results:[]},{success:true,results:null},{success:true,results:[{},{}]}]){
    await assert.rejects(readCanonicalPublicPeoplePage({prepare(){return {bind(){return {all:async()=>result}}}}},null,false,1,0),e=>e.status===503&&e.code==='people_unavailable');
  }
});
test('PR05: exact checks reject contradictory results and never echo private identifiers',async()=>{
  const fake=result=>({prepare(){return {bind(){return {all:async()=>result}}}}});
  const row={id:1,register_no:'001',passport_no:'PRIVATE-PASSPORT',microchip_no:'PRIVATE-CHIP',raw_json:'PRIVATE-JSON'};
  const reply=await duplicateCheck(fake({success:true,results:[row]}),url({microchip:'PRIVATE-CHIP'}),true);
  const text=await reply.text();assert.doesNotMatch(text,/PRIVATE-|passport_no|microchip_no|raw_json/);
  assert.equal(JSON.parse(text).blocked,true);
  for(const result of [null,{success:1,results:[]},{success:true,results:[row,row]},
    {success:true,results:[{...row,register_no:'1'}]},{success:true,results:[{...row,name_native:{}}]}]) {
    await assert.rejects(duplicateCheck(fake(result),url({registerNo:'001'})),e=>e.status===503);
  }
});
test('PR05: failed, missing or malformed duplicate results cannot claim a negative lookup',async()=>{
  for(const result of [{success:false,results:[]},{success:true},{success:true,results:[{id:true}]},{success:true,results:[{id:'1e0'}]},{success:true,results:[{id:'9007199254740993'}]}]){
    const db={prepare(){return {bind(){return {all:async()=>result}}}}};
    await assert.rejects(duplicateCheck(db,url({registerNo:'001'})),e=>e.status===503&&e.code==='duplicate_check_unavailable');
  }
  const db={prepare(){return {bind(){return {all:async()=>({success:true,results:[{id:'12',register_no:'001'}]})}}}}};
  const body=await (await duplicateCheck(db,url({registerNo:'001'}))).json();
  assert.equal(body.blocked,true);assert.equal(body.candidates[0].horse.id,12);
});
test('PR05: a failed later criterion refuses the entire advisory result',async()=>{
  let n=0;
  const db={prepare(){return {bind(){return {all:async()=>++n===1?{success:true,results:[{id:1,register_no:'001'}]}:{success:false,results:[]}}}}}};
  await assert.rejects(duplicateCheck(db,url({registerNo:'001',name:'Valid'})),e=>e.status===503);
  assert.equal(n,2);
});
