/* Patch08: actual migrated SQLite, no live changes. */
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
require('./lib/register-typescript.cjs');
const {openLocalSqlite}=require('../src/db/localSqlite.ts');const {registryPreview}=require('../src/registry/previewBrowse.ts');const {registryHorseProjectionSql}=require('../src/registry/publicHorseProjection.ts');
const url=(q='pageMode=preview-v1&limit=2')=>new URL('https://fixture.invalid/api/horses?'+q);
const unavailable=e=>e.status===503&&e.code==='registry_preview_unavailable';
const mock=results=>({prepare(){return {bind(){return this},all:async()=>results}}});
async function fixture(){const db=openLocalSqlite(':memory:');for(const f of fs.readdirSync(path.join(__dirname,'../migrations')).filter(x=>/^\d+.*\.sql$/.test(x)).sort())await db.exec(fs.readFileSync(path.join(__dirname,'../migrations',f),'utf8'));await db.exec('CREATE INDEX IF NOT EXISTS idx_horses_active_id ON horses(id) WHERE deleted_at IS NULL AND is_active=1');return db;}
test('D06/F04: preview uses one indexed page read, active cohort and only two current role lookups; never exact total',async()=>{
 const db=await fixture();await db.exec(`INSERT INTO horses(id,name_latin,is_active) VALUES(1,'inactive',0),(2,'archived',1),(3,'Visible',1),(4,'Second',1),(5,'Third',1);UPDATE horses SET deleted_at='archived' WHERE id=2;UPDATE horses SET father_id=1,mother_id=2,microchip_no='PRIVATE-CHIP' WHERE id=3;INSERT INTO people(id,name_latin) VALUES(1,'Owner'),(2,'HiddenOwner');INSERT INTO horse_people(horse_id,person_id,role) VALUES(3,1,'owner'),(3,2,'breeder');UPDATE people SET deleted_at='withdrawn' WHERE id=2;`);
 const queries=[];const env={APP_ENV:'production',DB:{prepare(s){queries.push(s);return db.prepare(s)}}};const out=await (await registryPreview(env,url())).json();assert.equal(queries.length,1);assert.deepEqual(out.rows.map(r=>r.id),[3,4]);assert.equal(out.total,null);assert.equal(out.totalKind,'unknown');assert.equal(out.rows[0].father_id,null);assert.equal(out.rows[0].mother_id,null);assert.equal(out.rows[0].owner_name,'Owner');assert.equal(out.rows[0].breeder_name,null);assert.doesNotMatch(JSON.stringify(out),/PRIVATE-CHIP|microchip_no|HiddenOwner|importer_name/);assert.doesNotMatch(queries[0],/COUNT\(|OFFSET|microchip_no|passport_receiver/);assert.match(queries[0],/INDEXED BY idx_horses_active_id/);const plan=(await db.prepare('EXPLAIN QUERY PLAN '+queries[0]).bind(2).all()).results.map(r=>r.detail).join('\n');console.log(plan);assert.match(plan,/idx_horses_active_id/);assert.match(plan,/idx_horse_people/);
});
test('D02/S01: malformed, duplicate, inactive, unordered or oversized provider results fail closed; public DTO allowlist',async()=>{
 const row={id:1,is_active:1,name_latin:'Fixture',microchip_no:'CANARY',private_column:'CANARY'};
 const good=results=>({success:true,results});
 const r=await (await registryPreview({APP_ENV:'test',DB:mock(good([row]))},url())).json();assert.doesNotMatch(JSON.stringify(r),/CANARY|private_column/);
 for(const payload of [{success:false,results:[]},good([null]),good([{...row,is_active:0}]),good([{...row,id:0}]),good([row,row]),good([{...row,id:2},row]),good([row,{...row,id:2},{...row,id:3}])])await assert.rejects(registryPreview({APP_ENV:'test',DB:mock(payload)},url()),unavailable);
 const empty=await (await registryPreview({APP_ENV:'test',DB:mock(good([]))},url())).json();assert.deepEqual(empty.rows,[]);assert.equal(empty.total,null);
});
test('D10: preview does not add replica authority and invalid parameters never reach SQL',async()=>{
 const env={APP_ENV:'production',get DB(){throw Error('DB must not be accessed')}};
 for(const q of ['pageMode=preview-v1&limit=49','pageMode=preview-v1&limit=0','pageMode=preview-v1&limit=01','pageMode=preview-v1&limit=2&limit=3','pageMode=preview-v1&sort=name','pageMode=preview-v1&offset=1','pageMode=preview-v1&pageMode=preview-v1'])await assert.rejects(registryPreview(env,url(q)),e=>e.status===400);
 for(const provider of ['supabase','turso'])await assert.rejects(registryPreview({APP_ENV:'production',DB:undefined,DB_RUNTIME:{active:provider}},url()),unavailable);
});
test('D06: existing full browse projection still includes all four roles and identifiers',()=>{const s=registryHorseProjectionSql('FROM horses h');for(const k of ['h.microchip_no','passport_receiver_name','importer_name','owner_name','breeder_name'])assert.ok(s.includes(k));});
test('F04: startup no longer waits on preview; query-driven preview and explicit search remain reachable',()=>{const root=path.join(__dirname,'../src/donor-apps/modern-horse/src');const main=fs.readFileSync(path.join(root,'main.tsx'),'utf8');const home=fs.readFileSync(path.join(root,'pages/Welcome.tsx'),'utf8');const registry=fs.readFileSync(path.join(root,'pages/Registry.tsx'),'utf8');assert.doesNotMatch(main,/hydrateRegistry|setTimeout/);assert.match(home,/stats&&<RegistryNumbers/);assert.match(registry,/if\(preview\).*hydrateRegistry\(true\)/);assert.match(registry,/<RegistrySearch/);assert.match(registry,/<RegistryPages/);});
test('F04: coalesce simultaneous anonymous horse-subresource reads, not completed responses or authenticated paths',async()=>{
 const {readJSON}=require('../src/donor-apps/modern-horse/src/utils/publicReadFlight.ts');const original=global.fetch;let resolve,calls=[];try{
 global.fetch=(url,init)=>{calls.push([url,init]);return new Promise(r=>{resolve=r})};const a=readJSON('/api/horses/7/racing'),b=readJSON('/api/horses/7/racing');assert.equal(calls.length,1);assert.equal(calls[0][1].credentials,'omit');assert.equal(calls[0][1].cache,'no-store');resolve(Response.json({source:'fixture'}));assert.deepEqual(await Promise.all([a,b]),[{source:'fixture'},{source:'fixture'}]);
 global.fetch=async(url,init)=>{calls.push([url,init]);return new Response('',{status:503})};assert.equal(await readJSON('/api/horses/7/racing'),null);assert.equal(await readJSON('/api/horses/7/racing'),null);assert.equal(calls.length,3);
 await Promise.all([readJSON('/api/directory/persons/7'),readJSON('/api/directory/persons/7')]);assert.equal(calls.length,5);assert.equal(calls[3][1].credentials,undefined);
 }finally{global.fetch=original}
});
test('F04: coalescing map has a hard cap on outstanding anonymous requests',async()=>{
 const {readJSON}=require('../src/donor-apps/modern-horse/src/utils/publicReadFlight.ts');const original=global.fetch;const resolvers=[];try{
 global.fetch=()=>new Promise(r=>resolvers.push(r));const first=Array.from({length:16},(_,i)=>readJSON(`/api/horses/${i+1}/competitions`));assert.equal(await readJSON('/api/horses/99/competitions'),null);assert.equal(resolvers.length,16);resolvers.forEach(r=>r(Response.json({ok:true})));await Promise.all(first);global.fetch=async()=>Response.json({ok:true});assert.deepEqual(await readJSON('/api/horses/99/competitions'),{ok:true});
 }finally{global.fetch=original}
});

test("D10: preview is never eligible for multi-provider snapshot failover",()=>{const {publicMultiFailoverReadEligible}=require("../src/db/publicSnapshotPolicy.ts");assert.equal(publicMultiFailoverReadEligible(new Request(url()),"canonical_read"),false);assert.equal(publicMultiFailoverReadEligible(new Request("https://fixture.invalid/api/horses?limit=24"),"canonical_read"),true);});
