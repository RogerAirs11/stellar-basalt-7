/* Native offline tests for patch 02. Real migrated SQLite; mocked external
 * drivers only when explicitly described. No live services. */
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');const path=require('node:path');
require('./lib/register-typescript.cjs');
const {load}=require('./lib/r104-isolated-module.cjs');
const {openLocalSqlite}=require('../src/db/localSqlite.ts');
const {refreshHorseSearch,processSearchReindexQueue}=load('src/search/refresh.ts',{'../db/supabaseCompat':{isSupabaseD1Database:()=>false}});
const root=path.resolve(__dirname,'..');
async function fixture(){const db=openLocalSqlite(':memory:');for(const f of fs.readdirSync(path.join(root,'migrations')).filter(f=>/^\d+.*\.sql$/.test(f)).sort()) await db.exec(fs.readFileSync(path.join(root,'migrations',f),'utf8')); return db;}
const one=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const many=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
async function seed(db){await db.exec("INSERT INTO horses(id,name_latin) VALUES(1,'Oldname'); INSERT INTO canonical_mutation_log(id,action,entity_type,entity_id,status) VALUES('edit-a','update','horse','1','committed'); INSERT INTO horse_search_reindex_queue(horse_id,reason) VALUES(1,'edit-a');");}
function afterSource(db,fn){let hooked=false;return {...db,prepare(sql){const stmt=db.prepare(sql);if(!sql.trimStart().startsWith('SELECT h.id,h.name_latin'))return stmt;return {bind(...args){const bound=stmt.bind(...args);return {...bound,async first(){const row=await bound.first();if(!hooked){hooked=true;await fn();}return row;}};}};}};}
const journal=db=>many(db,'SELECT id,search_status FROM canonical_mutation_log ORDER BY id');
test('search reindex includes both generated importer and passport receiver roles',async()=>{
  const db=await fixture();await seed(db);
  await db.exec(`INSERT INTO people(id,name_latin) VALUES(91,'Harbor Partner'),(92,'Trace Clerk');
    INSERT INTO horse_people(horse_id,person_id,role) VALUES(1,91,'importer'),(1,92,'passport_receiver')`);
  await refreshHorseSearch(db,1);
  const text=(await one(db,'SELECT all_text FROM horse_search_source WHERE horse_id=1')).all_text;
  assert.match(text,/harbor partner/i);assert.match(text,/trace clerk/i);
});

test('S12: mutation diagnostics allow only trusted stage codes even for legacy exceptions',async()=>{
  const {recordMutationPendingError}=require('../src/audit/mutationJournal.ts');
  const db=await fixture();await seed(db);
  for(const input of [Error('PRIVATE_CANARY'), 'PRIVATE_CANARY', {toString(){throw Error('never stringify')}}, 'audit','finalize','search']){
    await recordMutationPendingError(db,'edit-a',input);
    const row=await one(db,"SELECT status,last_error FROM canonical_mutation_log WHERE id='edit-a'");
    assert.equal(row.status,'committed');
    const stage=['audit','finalize','search'].includes(input)?input:'side_effect';
    assert.equal(row.last_error,`mutation_${stage}_pending`);
  }
  await recordMutationPendingError({prepare(){throw Error('diagnostic unavailable')}},'edit-a',Error('PRIVATE_CANARY'));
});

test('D09-11: revision changes, absent analytics and outages never authorize stale mutable reads',async()=>{
  let replicas=0, probes=0;
  const provider=load('src/db/provider.ts',{
    './supabaseCompat':{createSupabaseD1Database(){replicas++;throw Error('unexpected replica')},closeSupabaseD1Database:async()=>{}},
    './tursoCompat':{createTursoD1Database(){replicas++;throw Error('unexpected replica')},closeTursoD1Database:async()=>{}},
  });
  const req=new Request('https://registry.test/api/horses');
  for(const configured of [false,true]){
    let revision=1;
    const db={batch:async()=>[],prepare(sql){probes++;assert.match(sql,/^SELECT canonical_revision FROM registry_state WHERE id=1$/);return {first:async()=>({canonical_revision:revision})}}};
    const env={DB:db,DB_PROVIDER_MODE:'d1_primary_with_read_failover',APP_ENV:'production',DB_HEALTH_CACHE_MS:'15000',...(configured?{SUPABASE_DATABASE_URL:'mock',TURSO_DATABASE_URL:'mock',TURSO_AUTH_TOKEN:'fixture'}:{})};
    const before=probes;
    for(const next of [1,2]){
      revision=next;
      const selected=await provider.resolveDatabaseForRequest(req,env);
      assert.equal(selected.DB,db);assert.equal(selected.DB_RUNTIME.failoverEligible,false);
      assert.equal(await provider.resolveReadFallbackAfterFailure(req,env,selected),null);
    }
    assert.equal(probes-before,1);
    env.DB={batch:async()=>[],prepare(){throw Error('offline')}};
    await assert.rejects(provider.resolveDatabaseForRequest(req,env),e=>e.status===503);
  }
  assert.equal(replicas,0);
});
const index=db=>one(db,'SELECT name_latin,all_text FROM horse_search_source WHERE horse_id=1');
test('D04: exception diagnostics never persist raw errors; failed job yields to older waiting work',async()=>{
  const db=await fixture();await seed(db);
  await db.exec(`UPDATE horse_search_reindex_queue SET queued_at='2001-01-01 00:00:00';
    INSERT INTO horses(id,name_latin) VALUES(2,'Second');
    INSERT INTO horse_search_reindex_queue(horse_id,reason,queued_at) VALUES(2,'second','2001-01-02 00:00:00')`);
  const failing=afterSource(db,async()=>{throw new Error('synthetic private document contents')});
  assert.deepEqual(await processSearchReindexQueue(failing,1),{processed:0,failed:1,remaining:2});
  const failed=await one(db,'SELECT attempts,last_error FROM horse_search_reindex_queue WHERE horse_id=1');
  assert.equal(failed.attempts,1);
  assert.equal(failed.last_error,'search_refresh_failed');
  assert.notEqual((await journal(db))[0].search_status,'complete');
  assert.equal((await processSearchReindexQueue(db,1)).processed,1);
  assert.equal((await one(db,'SELECT horse_id FROM horse_search_reindex_queue')).horse_id,1);
  assert.equal((await processSearchReindexQueue(db,1)).remaining,0);
});
test('D04: late diagnostics do not overwrite a replaced queue item',async()=>{
  const db=await fixture();await seed(db);
  const failing=afterSource(db,async()=>{
    await db.exec("DELETE FROM horse_search_reindex_queue WHERE horse_id=1; INSERT INTO horse_search_reindex_queue(horse_id,reason) VALUES(1,'newer')");
    throw new Error('unknown publication outcome');
  });
  assert.equal((await processSearchReindexQueue(failing,1)).failed,1);
  const row=await one(db,'SELECT reason,attempts,last_error FROM horse_search_reindex_queue');
  assert.equal(row.reason,'newer');assert.equal(row.attempts,0);assert.equal(row.last_error,null);
});
test('D04: newer canonical edit cannot publish old document or acknowledge new work',async()=>{const db=await fixture();await seed(db);await refreshHorseSearch(db,1);await db.exec("UPDATE canonical_mutation_log SET search_status='pending'; INSERT INTO horse_search_reindex_queue(horse_id,reason) VALUES(1,'edit-a');");const wrapped=afterSource(db,()=>db.exec("UPDATE horses SET name_latin='Newname',row_version=row_version+1,last_mutation_id='edit-b' WHERE id=1; INSERT INTO canonical_mutation_log(id,action,entity_type,entity_id,status) VALUES('edit-b','update','horse','1','committed'); INSERT OR IGNORE INTO horse_search_reindex_queue(horse_id,reason) VALUES(1,'edit-b');"));const r=await processSearchReindexQueue(wrapped);assert.equal(r.processed,0);assert.equal(r.failed,1);assert.equal(r.remaining,1);assert.equal((await index(db)).name_latin,'oldname');assert.deepEqual((await journal(db)).map(r=>r.search_status),['pending','pending']);const next=await processSearchReindexQueue(db);assert.equal(next.processed,1);assert.equal(next.remaining,0);assert.equal((await index(db)).name_latin,'newname');assert.deepEqual((await journal(db)).map(r=>r.search_status),['complete','complete']);assert.equal((await many(db,"SELECT rowid FROM horse_search_fts WHERE horse_search_fts MATCH 'newname'")).length,1);assert.equal((await many(db,"SELECT rowid FROM horse_search_fts WHERE horse_search_fts MATCH 'oldname'")).length,0);});
test('D04: alias/parent/people edits are guarded even without a horse row_version change',async()=>{const db=await fixture();await seed(db);await db.exec("INSERT INTO horses(id,name_latin) VALUES(2,'Parent'); UPDATE horses SET father_id=2 WHERE id=1; INSERT INTO people(id,name_latin) VALUES(1,'Owner One'),(2,'Owner Two'); INSERT INTO horse_people(horse_id,person_id,role) VALUES(1,2,'owner'),(1,1,'owner'); INSERT INTO horse_aliases(horse_id,alias,alias_normalized) VALUES(1,'Alias A','alias a');");const wrapped=afterSource(db,()=>db.exec("UPDATE people SET name_latin='Updated Owner' WHERE id=1; UPDATE horses SET name_latin='Updated Parent' WHERE id=2; UPDATE horse_aliases SET alias='Updated Alias' WHERE horse_id=1;"));assert.equal(await refreshHorseSearch(wrapped,1),false);assert.equal(await index(db),null);assert.equal((await journal(db))[0].search_status,'pending');assert.equal(await refreshHorseSearch(db,1),true);const text=(await index(db)).all_text;assert.match(text,/updated owner/);assert.match(text,/updated parent/);assert.match(text,/updated alias/);});
test('D04: insertion failure rolls back previous source, FTS and acknowledgement',async()=>{const db=await fixture();await seed(db);await refreshHorseSearch(db,1);await db.exec("UPDATE horses SET name_latin='Newname',row_version=row_version+1 WHERE id=1; UPDATE canonical_mutation_log SET search_status='pending'; INSERT INTO horse_search_reindex_queue(horse_id,reason) VALUES(1,'edit-a'); CREATE TRIGGER test_fail_index BEFORE INSERT ON horse_search_source BEGIN SELECT RAISE(ABORT,'test insertion failure'); END;");await assert.rejects(refreshHorseSearch(db,1),/test insertion failure/);assert.equal((await index(db)).name_latin,'oldname');assert.equal((await many(db,"SELECT rowid FROM horse_search_fts WHERE horse_search_fts MATCH 'oldname'")).length,1);assert.equal((await journal(db))[0].search_status,'pending');assert.ok(await one(db,'SELECT horse_id FROM horse_search_reindex_queue WHERE horse_id=1'));});
test('D04: archived record removes index rows atomically and bounded journal batches do not lose work',async()=>{const db=await fixture();await seed(db);await refreshHorseSearch(db,1);await db.exec("UPDATE horses SET is_active=0,row_version=row_version+1 WHERE id=1; UPDATE canonical_mutation_log SET search_status='pending'; INSERT INTO horse_search_reindex_queue(horse_id,reason) VALUES(1,'edit-a'); WITH RECURSIVE x(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM x WHERE i<25) INSERT INTO canonical_mutation_log(id,action,entity_type,entity_id,status) SELECT 'extra-'||i,'update','horse','1','committed' FROM x;");assert.equal(await refreshHorseSearch(db,1),true);assert.equal(await index(db),null);assert.equal((await many(db,"SELECT rowid FROM horse_search_fts WHERE horse_search_fts MATCH 'oldname'")).length,0);assert.equal((await one(db,"SELECT COUNT(*) AS n FROM canonical_mutation_log WHERE search_status='pending'")).n,6);assert.ok(await one(db,'SELECT horse_id FROM horse_search_reindex_queue WHERE horse_id=1'));assert.equal(await refreshHorseSearch(db,1),true);assert.equal((await one(db,"SELECT COUNT(*) AS n FROM canonical_mutation_log WHERE search_status='pending'")).n,0);assert.equal(await one(db,'SELECT horse_id FROM horse_search_reindex_queue WHERE horse_id=1'),null);});

test('D04: external-content FTS variants replace and remove terms without old-content loss',async()=>{
  const db=await fixture();await seed(db);
  await db.exec(`DROP TABLE horse_search_fts;DROP TABLE horse_search_trigram;
    CREATE VIRTUAL TABLE horse_search_fts USING fts5(name_latin,name_native,identifiers,owners,breeders,father_name,mother_name,places,breed,all_text,content='horse_search_source',content_rowid='horse_id',tokenize='unicode61 remove_diacritics 2');
    CREATE VIRTUAL TABLE horse_search_trigram USING fts5(all_text,content='horse_search_source',content_rowid='horse_id',tokenize='trigram');`);
  assert.equal(await refreshHorseSearch(db,1),true);
  assert.equal((await many(db,"SELECT rowid FROM horse_search_fts WHERE horse_search_fts MATCH 'oldname'")).length,1);
  await db.exec("UPDATE horses SET name_latin='Newname',row_version=row_version+1 WHERE id=1");
  assert.equal(await refreshHorseSearch(db,1),true);
  for(const table of ['horse_search_fts','horse_search_trigram']){
    assert.equal((await many(db,`SELECT rowid FROM ${table} WHERE ${table} MATCH 'oldname'`)).length,0);
    assert.equal((await many(db,`SELECT rowid FROM ${table} WHERE ${table} MATCH 'newname'`)).length,1);
  }
});

// Actual facet handler and parser, with provider identification mocked only.
const sqliteProvider={'./supabaseCompat':{isSupabaseD1Database:()=>false}};
const facetsReader=load('src/db/publicFacets.ts',sqliteProvider);
const {registryFacets}=load('src/api/modules/publicFacets.ts',{
  '../../db/publicFacets':facetsReader,'../../db/supabaseCompat':{isSupabaseD1Database:()=>false}
});
test('D05: published facets use a single read; withdrawal and missing snapshots never aggregate on request',async()=>{
  const db=await fixture(); const missing=await registryFacets(db);assert.equal(missing.status,503);assert.equal(missing.headers.get('retry-after'),'120');
  await db.exec("INSERT INTO horses(id,name_latin,breed_desc,is_active) VALUES(1,'Public','Arabian',1),(2,'Private','PRIVATE-BREED',0)");
  await db.exec(fs.readFileSync(path.join(root,'ops/d1/public-facets.sql'),'utf8'));
  const state=await one(db,'SELECT epoch,revision FROM registry_public_facet_state WHERE id=1');
  const facets={breeds:[{value:'Arabian',count:1}],sexes:[],places:[],colors:[],mainStrains:[],importedFrom:[],decades:[],lifecycle:[{value:'active',count:1}],flags:['imported','sport','stallion','sport_card'].map(value=>({value,count:0}))};
  const envelope={kind:'registry-public-facets',audiencePolicy:'public-active-v1',schemaVersion:'1.0.0',algorithmVersion:'1.0.0',...state,publicHorseCount:1,generatedAt:'2026-12-13T00:00:00Z',contentSha256:'9a263de95285ef0bba6dbe42958830f72516b6b417d0fd01415cd5b1ceac21ab',publicProjectionSha256:'b'.repeat(64),facets};
  const ddl=Object.fromEntries((await many(db,"SELECT name,sql FROM sqlite_master WHERE type='trigger'")).map(r=>[r.name,r.sql]));
  // Fixed digest generated by Python canonical_json, independent of the reader.
  const changed=structuredClone(envelope);
  changed.facets.breeds[0].value='Substituted label';
  assert.equal(await facetsReader.parsePublicFacetsRow({...state,payload_json:JSON.stringify(changed)}),null);
  const publish=fs.readFileSync(path.join(root,'ops/d1/public-facets-publish.sql'),'utf8');
  assert.equal((await db.prepare(publish).bind(JSON.stringify(envelope),state.revision,'public-active-v1',state.epoch,state.revision,ddl.public_facets_insert,ddl.public_facets_delete,ddl.public_facets_update).run()).meta.changes,1);
  const reads=[];const counted={...db,prepare(sql){reads.push(sql);return db.prepare(sql);},batch(){throw Error('visitor batch forbidden');}};
  const ready=await registryFacets(counted);assert.equal(ready.status,200);assert.equal(ready.headers.get('x-registry-facet-source'),'published');assert.deepEqual((await ready.json()).breeds,facets.breeds);assert.deepEqual(reads,[facetsReader.PUBLIC_FACET_READ_SQL]);
  await db.exec('UPDATE horses SET is_active=0 WHERE id=1');reads.length=0;
  const stale=await registryFacets(counted);assert.equal(stale.status,503);assert.match(stale.headers.get('cache-control'),/no-store/);assert.ok(!JSON.stringify(await stale.json()).includes('Arabian'));assert.deepEqual(reads,[facetsReader.PUBLIC_FACET_READ_SQL]);
});

// Real Modern hydration control flow, no browser or React renderer.
const makeLive=(hooks={})=>{
  const horses=[],byId=new Map(),totals=[];
  const live=load('src/donor-apps/modern-horse/src/live.ts',{
    react:{useEffect(){},useRef(){},useState(){},useSyncExternalStore(){},...hooks},
    './data':{HORSES:horses,ALL_BY_ID:byId,registerHorse(h){byId.set(h.id,h)},setRegistryTotal(n){totals.push(n)}},
    '../../../frontend-kit/registryEncoding':{breedEncoding(){},coatColorEncoding(){}}
  });return {live,horses,totals};
};
test('V3.3 PR02/04: live identifiers remain separate and missing evidence never inherits old values',()=>{
  const {live}=makeLive();
  const mapped=live.mapRow({id:12,register_no:'0012',microchip_no:'00012',uel_no:'IR-0012',life_number:'012',passport_no:'PRIVATE',dna_status:'present'});
  assert.equal(mapped.regId,'0012');
  assert.deepEqual(mapped.registryFacts.identifiers,{microchip:'00012',uel:'IR-0012',lifeNumber:'012'});
  assert.equal(mapped.verified.passport,false);assert.equal(mapped.dna,false);
  assert.ok(!JSON.stringify(mapped).includes('PRIVATE'));
  const fresh=live.mapRow({id:12,register_no:'---',microchip_no:null,life_number:'-' });
  assert.equal(fresh.regId,'');
  assert.deepEqual(fresh.registryFacts.identifiers,{microchip:null,uel:null,lifeNumber:null});
});
test('V3.3 PR04: only scoped public evidence survives; revocation and inactive issuers override active display',()=>{
  const {publicEvidenceModel}=require('../src/donor-apps/modern-horse/src/publicEvidenceModel.ts');
  const row={id:'reference',horse_id:7,issuer:{name:'Public',name_native:'نمونه',status:'active'},record_kind:'horse_identity',issued_at:'2026-01-01',scope_redacted:true,statement:'PRIVATE',status:'revoked',effective_status:'active'};
  const render=()=>publicEvidenceModel({horse_id:7,attestations:[row]},'7','attestations',true);
  assert.equal(render().items[0].title,'نمونه');assert.equal(render().items[0].status,'revoked');
  assert.ok(!JSON.stringify(render()).includes('PRIVATE'));
  row.issuer.status='suspended';row.status='active';assert.equal(render().items[0].status,'issuer_inactive');
  row.horse_id=8;assert.throws(render);row.horse_id=7;row.scope_redacted=false;assert.throws(render);
  const assay={public_disclosed:1,verified:1,test_type:'STR',test_category:'parentage',result:'recorded',lab_accession:'PRIVATE',interpretation_scope:'recorded_genotype_only'};
  const genetics=()=>publicEvidenceModel({horse:{id:7},tests:[assay]},'7','genetics',false);
  assert.ok(!JSON.stringify(genetics()).includes('PRIVATE'));assert.equal(genetics().items[0].status,'');
  assay.public_disclosed=0;assert.throws(genetics);assay.public_disclosed=1;assay.verified=0;assert.throws(genetics);
});
test('V3.3 PR03: role preview ignores persisted privilege and never writes session authority',()=>{
  const ts=require('./lib/register-typescript.cjs');
  const text=fs.readFileSync(path.join(root,'src/donor-apps/modern-horse/src/role.tsx'),'utf8');
  const js=ts.transpileModule(text,{fileName:'role.tsx',compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  let state;const api={};const modules={react:{createContext:()=>({Provider:'preview'}),useState:initial=>[state??=typeof initial==='function'?initial():initial,v=>state=v],useMemo:fn=>fn()},'react/jsx-runtime':{jsx:(_,props)=>props.value},'./i18n':{L:(en,fa)=>({en,fa})}};
  new Function('exports','require','localStorage',js)(api,k=>modules[k],{getItem:()=> 'admin',setItem(){throw Error('should not persist')}});
  const role=()=>api.RoleProvider({children:null});assert.equal(role().role,'public');assert.equal(role().can('admin'),false);
  role().setRole('ministry');assert.equal(role().role,'ministry');
  role().setRole('unknown');assert.equal(role().role,'public');assert.equal(role().can('admin'),false);
});
test('V3.3 PR03: profile changes do not reuse stale identities after withdrawal or mismatched replies',async()=>{
  const original=global.fetch;let state,cleanup,update;
  const {live}=makeLive({useState:init=>[state??=init(),value=>{state=value;update?.()}],useEffect:f=>{cleanup?.();cleanup=f()}});
  const request=async(id,status,payload)=>{
    global.fetch=async()=>new Response(JSON.stringify(payload),{status});
    const completed=new Promise(resolve=>update=()=>{if (!state.loading)resolve()});
    const now=live.useLiveHorseState(id);if(state.recordId!==now.horse?.id)assert.equal(now.horse,undefined);
    await completed;return state;
  };
  try{
    assert.equal((await request('8',200,{horse:{id:8,name_latin:'Fixture'}})).horse.id,'8');
    const denied=await request('9',404,{});assert.equal(denied.horse,undefined);assert.equal(denied.failed,false);
    const wrong=await request('10',200,{horse:{id:8}});assert.equal(wrong.horse,undefined);assert.equal(wrong.failed,true);
    const limited=await request('11',429,{});assert.equal(limited.horse,undefined);assert.equal(limited.failed,true);
  }finally{cleanup?.();global.fetch=original;}
});
test('F04: distinguish rejected input, malformed data and rate limits; no fetch during cooldown',async()=>{
  const original=global.fetch, timer=global.setTimeout;
  const ref={current:0};let state,cleanup,run,calls=0;
  const {live}=makeLive({useRef:()=>ref,useState:initial=>[state||initial,x=>{state=x}],useEffect:f=>{cleanup?.();cleanup=f()}});
  try {
    global.setTimeout=(f,ms,...args)=>{if(ms===300){run=f;return undefined}return timer(f,ms,...args)};
    global.fetch=async()=>{calls++;return new Response('{}',{status:[400,200,429][calls-1]})};
    live.useLiveSearch('x'.repeat(301));assert.equal(state.reason,'input');assert.equal(calls,0);
    for(const [query,reason] of [['alpha','input'],['bravo','unavailable'],['charlie','quota'],['delta','quota']]){
      const view=live.useLiveSearch(query);assert.equal(view.rows,null);await run();
      assert.equal(state.loading,false);assert.equal(state.failed,true);assert.equal(state.reason,reason);
    }
    assert.equal(calls,3);
  } finally { cleanup?.();global.fetch=original;global.setTimeout=timer; }
});
test('D05: Modern coalesces public stats and does not retry with costly platform meta on stale data',async()=>{
  const original=global.fetch,clock=Date.now;let now=clock(),value=null;const calls=[],cleanups=[];
  const {live}=makeLive({useState:init=>[init,v=>value=v],useEffect:f=>cleanups.push(f())});
  try{
    Date.now=()=>now;
    global.fetch=async(url,opts)=>{calls.push(url);assert.equal(opts.credentials,'omit');assert.equal(opts.cache,'no-store');
      return calls.length===1?Response.json({kind:'registry-stats-v1',revision:3,generatedAt:'2026-12-15T12:00:00Z',stats:{horses:42,people:10,ownerLinks:1,breederLinks:2,horsesWithBothParents:10,horsesWithDnaData:3}}):new Response('',{status:503,headers:{'retry-after':'120'}});
    };
    live.usePlatformMeta();live.usePlatformMeta();await new Promise(setImmediate);assert.equal(value.horses,42);assert.equal(calls.length,1);
    assert.equal(value.generatedAt,'2026-12-15T12:00:00Z');assert.equal(value.revision,3);
    now+=61000;live.usePlatformMeta();await new Promise(setImmediate);assert.equal(value,null);
    assert.equal(live.statsRetrySeconds(),120);
    now+=61000;live.usePlatformMeta();assert.deepEqual(calls,['/api/registry/public-stats','/api/registry/public-stats']);
  }finally{cleanups.forEach(f=>f());global.fetch=original;Date.now=clock;}
});
test('D05: aged Modern numbers disappear on an open page without automatic traffic',async()=>{
  const original=global.fetch,clock=Date.now,timer=global.setTimeout;let now=clock(),value=null,expires,cleanup,calls=0;
  const {live}=makeLive({useState:init=>[init,v=>value=v],useEffect:f=>cleanup=f()});
  try{
    Date.now=()=>now;
    global.setTimeout=(fn,ms,...args)=>{if(ms===60000){expires=fn;return undefined;}return timer(fn,ms,...args);};
    global.fetch=async()=>{calls++;return Response.json({kind:'registry-stats-v1',revision:2,generatedAt:'2026-12-01T00:00:00Z',stats:{horses:7,people:2,ownerLinks:0,breederLinks:0,horsesWithBothParents:1,horsesWithDnaData:1}})};
    live.usePlatformMeta();await new Promise(setImmediate);assert.equal(value.horses,7);
    now+=60000;expires();assert.equal(value,null);assert.equal(calls,1);
  } finally{cleanup?.();global.fetch=original;Date.now=clock;global.setTimeout=timer;}
});
test('F04: explicit count-free preview is coalesced; quota failure requires explicit retry',async()=>{
  const original=global.fetch;const calls=[];const {live,horses,totals}=makeLive();
  try{
    global.fetch=async url=>{calls.push(url);return new Response(JSON.stringify({pageMode:'preview-v1',rows:[{id:7,name_latin:'Horse',birth_year:2015,is_active:1}],total:null,totalKind:'unknown'}));};
    await Promise.all([live.hydrateRegistry(),live.hydrateRegistry()]);await live.hydrateRegistry();
    assert.deepEqual(calls,['/api/horses?pageMode=preview-v1&limit=24']);assert.equal(horses.length,1);assert.deepEqual(totals,[]);
    const failed=makeLive();calls.length=0;global.fetch=async url=>{calls.push(url);return new Response('',{status:429,headers:{'retry-after':'60'}})};
    await failed.live.hydrateRegistry();assert.equal(calls.length,1);assert.equal(failed.live.isHydrated(),false);
    global.fetch=async url=>{calls.push(url);return new Response(JSON.stringify({pageMode:'preview-v1',rows:[],total:null,totalKind:'unknown'}));};await failed.live.hydrateRegistry();assert.equal(calls.length,2);assert.equal(failed.live.isHydrated(),true);assert.deepEqual(failed.totals,[]);
  } finally{global.fetch=original;}
});

const workerDouble=(route=async()=>new Response('current',{headers:{'cache-control':'private, no-store'}}),admit=async()=>{})=>{
  const events=[];const env={DB:{}};
  const worker=load('src/worker.ts',{
    './research/atlas':{databaseAtlasResponse:()=>null},'./security/responseHeaders':{withSecurityHeaders:r=>r},
    './api/routes':{routeApi:async(...args)=>{events.push('route');return route(...args);}},
    './security/rateLimit':{enforceRateLimit:async(...args)=>{events.push('admit');await admit(...args)},enforceAccountLoginLimit:async()=>{}},
    './security/classify':require('../src/security/classify.ts'),
    './db/provider':{resolveDatabaseForRequest:async()=>{events.push('resolve');return env;},resolveReadFallbackAfterFailure:async()=>null,releaseDatabaseForRequest:async e=>{if(e)events.push('release')}},
    './notifications/worker':{scheduledNotificationDrain:async()=>{events.push('drain');return {sent:0}}},
    './workspaces/reminders':{enqueueDueTaskReminders:async()=>{events.push('reminders');return {enqueued:0}}},
    './services/privacy':{serviceRetentionSweep:async()=>{events.push('retention');return {minimized_requests:0}}},
    './ai/providers/gemini/relay':{GeminiRelay:class{}}
  }).default;return {worker,env,events};
};
test('AUD-06: real Worker classifier denies costly collection reads before provider selection',async()=>{
  const {enforceRateLimit}=require('../src/security/rateLimit.ts');
  for(const path of ['/api/search?q=fixture','/api/horses?offset=80000','/api/platform/meta','/api/quality/summary','/api/people','/api/horses/duplicate-check?name=fixture','/api/registry/export']){
    const {worker,env,events}=workerDouble(undefined,enforceRateLimit);
    let checks=0;
    Object.assign(env,{APP_ENV:'production',EXPENSIVE_RATE_LIMITER:{limit:async()=>{checks++;return {success:false}}}});
    const response=await worker.fetch(new Request('https://registry.test'+path),env);
    assert.equal(response.status,429);assert.equal(checks,1);assert.deepEqual(events,['admit']);
  }
});
test('O02: current requests are admitted, never served from legacy shared cache and never spawn background refresh',async()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'caches');let reads=0,background=0;
  Object.defineProperty(globalThis,'caches',{configurable:true,get(){reads++;throw Error('legacy cache must not be read')}});
  try{const {worker,env,events}=workerDouble();const res=await worker.fetch(new Request('https://registry.test/api/content/posts'),env,{waitUntil(){background++}});assert.equal(await res.text(),'current');assert.deepEqual(events,['admit','resolve','route','release']);assert.equal(reads,0);assert.equal(background,0);}
  finally{if(descriptor)Object.defineProperty(globalThis,'caches',descriptor);else delete globalThis.caches;}
});
test('S12: unexpected driver message and attacker request ID absent from logs and response',async()=>{
  const old=console.error,logs=[];console.error=(...args)=>logs.push(args);
  try{const {worker,env}=workerDouble(async()=>{throw Error('SECRET-DRIVER-SQL')});const res=await worker.fetch(new Request('https://registry.test/api/horses',{headers:{'x-request-id':'SECRET-REQUEST'}}),env);assert.equal(res.status,500);const body=await res.json();assert.match(body.error.details.traceId,/^[0-9a-f-]{36}$/);assert.ok(!JSON.stringify([body,logs]).includes('SECRET-'));assert.equal(logs[0][1].traceId,body.error.details.traceId);}
  finally{console.error=old;}
});
test('O01/O02: scheduled tick drains canonical queue; hourly retention/discovery; no HTTP warm',async()=>{
  const old=global.fetch;let http=0;global.fetch=async()=>{http++;throw Error('HTTP warm forbidden')};
  try{const {worker,env,events}=workerDouble();await worker.scheduled({scheduledTime:Date.parse('2026-12-13T00:05:00Z')},env);assert.deepEqual(events,['resolve','drain','release']);events.length=0;await worker.scheduled({scheduledTime:Date.parse('2026-12-13T01:00:00Z')},env);assert.deepEqual(events,['resolve','retention','reminders','drain','release']);assert.equal(http,0);}
  finally{global.fetch=old;}
});

test('O03/F04: Modern statistics honors HTTP-date Retry-After without weakening the local cooldown',async()=>{
  const original=global.fetch,clock=Date.now;let now=Date.parse('2026-12-15T12:00:00Z');
  try {
    Date.now=()=>now;
    for(const [header,expected] of [['1',60],[new Date(now+180000).toUTCString(),180],['7200',7200],['invalid',60]]) {
      const {live}=makeLive();let calls=0;
      global.fetch=async()=>{calls++;return new Response('',{status:429,headers:{'retry-after':header}})};
      await live.hydrateMeta();assert.equal(live.statsRetrySeconds(),expected);
      await live.hydrateMeta();assert.equal(calls,1);
    }
  }finally{global.fetch=original;Date.now=clock;}
});
