/* Patch06: real migrated SQLite; result doubles only for explicit adapter
 * failure cases. No hosted or browser qualification. */
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
require('./lib/register-typescript.cjs');
const {load}=require('./lib/r104-isolated-module.cjs');
const {openLocalSqlite}=require('../src/db/localSqlite.ts');
const {registryHorseProjectionSql,registryHorseDeepPageSelectSql,registryBrowseResponse}=require('../src/registry/publicHorseProjection.ts');
const {compileRegistryQuery}=require('../src/registry/query.ts');
const {publicBrowseBatchWithLookup}=load('src/db/publicBrowseBatch.ts',{'./supabaseCompat':{isSupabaseD1Database:()=>false}});
const {readPublicPeoplePage,readCanonicalPublicPeoplePage}=require('../src/db/publicPeople.ts');
const {servingCounts}=require('../src/db/servingCounts.ts');
const {readPublicMeta,PUBLIC_META_READ_SQL}=require('../src/db/publicMeta.ts');
const {publicRegistryStats}=require('../src/api/modules/publicRegistryStats.ts');
const {publicRegistryAnalytics,PUBLIC_ANALYTICS_READ_SQL}=require('../src/db/publicAnalytics.ts');
const {cursorBrowse}=require('../src/registry/cursorBrowse.ts');
const {checkedReadCount,checkedReadBatch}=require('../src/db/readResults.ts');
const {sqliteSqlToPostgres}=require('../src/db/sqliteSqlToPostgres.ts');
const {classifyApiRateLimit}=require('../src/security/classify.ts');
async function fixture(file=':memory:') {const db=openLocalSqlite(file);for(const f of fs.readdirSync(path.join(__dirname,'../migrations')).filter(x=>/^\d+.*\.sql$/.test(x)).sort())await db.exec(fs.readFileSync(path.join(__dirname,'../migrations',f),'utf8'));return db;}
const good=results=>({success:true,results});
const failure=(code)=>e=>e.status===503&&e.code===code;
function fakeAll(result){return {prepare(){return {bind(){return this},all:async()=>result}}};}
const plan=(params='')=>{const p=compileRegistryQuery(new URL('https://fixture.invalid/api/horses?'+params));p.where+=' AND h.is_active=1';return p;};
const page=async(db,p)=>db.prepare(registryHorseDeepPageSelectSql(p)).bind(...p.bindings,p.limit,p.offset).all();

test('D05: old filtered analytics counts include restricted horses even at revision zero; exact public count wins',async()=>{
 const db=await fixture();await db.exec(`INSERT INTO horses(id,name_latin,breed_desc,is_active) VALUES(1,'A','Arabian',1),(2,'Hidden','Arabian',0),(3,'Other','Other',1);
 UPDATE registry_state SET analytics_stale=0,canonical_revision=0,analytics_source_revision='fixture';
 INSERT INTO registry_filter_counts VALUES('breed','Arabian',2,'fixture','2026-01-01');`);
 const p=plan('breed=Arabian&limit=1');
 const old=await db.prepare(`SELECT fc.count_value FROM registry_filter_counts fc JOIN registry_state rs ON rs.id=1 WHERE rs.analytics_stale=0 AND rs.canonical_revision=0 AND fc.source_revision=rs.analytics_source_revision AND fc.filter_key=? AND lower(fc.filter_value)=lower(?)`).bind('breed','Arabian').first();assert.equal(old.count_value,2);
 const queries=[];const wrapped={...db,prepare(sql){queries.push(sql);return db.prepare(sql)}};
 const [rows,total]=await publicBrowseBatchWithLookup(wrapped,()=>wrapped.prepare(registryHorseDeepPageSelectSql(p)).bind(...p.bindings,p.limit,p.offset),wrapped.prepare(`SELECT COUNT(*) AS count FROM horses h${p.countJoinsSql} WHERE ${p.where}`).bind(...p.bindings),{hasFilters:true,filterLookup:{key:'breed',value:'Arabian',exactWhereSql:p.where,exactJoinsSql:p.countJoinsSql,exactBindings:p.bindings}});
 assert.equal(total.results[0].count,1);assert.deepEqual(rows.results.map(r=>r.id),[1]);assert.ok(queries.every(q=>!q.includes('registry_filter_counts')));
 assert.equal((await registryBrowseResponse(rows,1,p).json()).nextOffset,null);
});
test('D05/S01: page projections ignore stale materialized person names and resolve both names from one current row',async()=>{
 const db=await fixture();await db.exec(`INSERT INTO horses(id,name_latin,is_active) VALUES(1,'A',1),(2,'B',1),(3,'Hidden',0);
 INSERT INTO people(id,name_latin,name_native) VALUES(1,'Zebra','Z'),(2,'Alpha','A'),(3,'Private','P');
 INSERT INTO horse_people(horse_id,person_id,role,is_current) VALUES(1,1,'owner',1),(1,2,'owner',1),(1,3,'breeder',1);
 UPDATE people SET deleted_at='withdrawn' WHERE id=3;
 UPDATE registry_state SET analytics_stale=0,analytics_source_revision='fixture';
 INSERT INTO horse_registry_people_summary(horse_id,owner_name,owner_name_native,breeder_name,source_revision,generated_at) VALUES(1,'STALE','STALE','PRIVATE','fixture','2026-01-01');`);
 const p=plan('sort=importance&limit=1');const a=await page(db,p);assert.equal(a.results[0].id,1);assert.equal(a.results[0].owner_name,'Alpha');assert.equal(a.results[0].owner_name_native,'A');assert.equal(a.results[0].breeder_name,null);
 assert.doesNotMatch(JSON.stringify(a.results),/STALE|PRIVATE/);
 await db.exec("UPDATE horse_people SET is_current=0 WHERE horse_id=1 AND person_id=2 AND role='owner'");
 assert.equal((await page(db,p)).results[0].owner_name,'Zebra');
 await db.exec("UPDATE people SET deleted_at='withdrawn' WHERE id=1");assert.equal((await page(db,p)).results[0].owner_name,null);
 const sql=registryHorseDeepPageSelectSql(p);assert.match(sql,/WITH page_ids AS MATERIALIZED/);assert.equal((sql.match(/SELECT p.id FROM horse_people/g)||[]).length,4);assert.doesNotMatch(sql,/horse_registry_people_summary/);
 const explain=await db.prepare('EXPLAIN QUERY PLAN '+sql).bind(p.limit,p.offset).all();assert.match(explain.results.map(r=>r.detail).join('\n'),/MATERIALIZE page_ids/);assert.match(explain.results.map(r=>r.detail).join('\n'),/idx_horse_people_horse_role_current/);
 assert.doesNotMatch(sqliteSqlToPostgres(sql),/COLLATE NOCASE/);
});
test('D06: legacy page IDs preserve visible rows, ordering, filters, offset and true empty response',async()=>{
 const db=await fixture();await db.exec(`INSERT INTO horses(id,name_latin,birth_year,breed_desc,is_active) VALUES(1,'Zebra',2000,'Arabian',1),(2,'Alpha',2002,'Arabian',1),(3,'Beta',2001,'Arabian',1),(4,'Hidden',2003,'Arabian',0)`);
 for(const [query,ids] of [['sort=id&limit=2',[1,2]],['sort=id&dir=desc&limit=2',[3,2]],['sort=name&limit=2',[2,3]],['sort=year&dir=desc&limit=2',[2,3]],['breed=Arabian&sort=id&offset=2&limit=2',[3]],['offset=20&limit=2',[]]]){
  const p=plan(query),r=await page(db,p);assert.deepEqual(r.results.map(r=>r.id),ids);assert.deepEqual((await registryBrowseResponse(r,3,p).json()).rows.map(r=>r.id),ids);
 }
});
test('D06: failed, partial, duplicated or contradictory counted pages are not returned as valid empty results',()=>{
 const p=plan('limit=2');for(const [r,total] of [[{success:false,results:[]},0],[good([null]),1],[good([{id:1},{id:1}]),2],[good([{id:0}]),1],[good([]),2],[good([{id:1}]),0],[good([{id:1},{id:2},{id:3}]),3]])assert.throws(()=>registryBrowseResponse(r,total,p),failure('registry_browse_unavailable'));
 for(const r of [good([]),good([{count:null}]),good([{count:true}]),good([{count:' '}]),good([{count:'1e0'}]),{success:false,results:[{count:0}]}])assert.throws(()=>checkedReadCount(r),failure('registry_read_unavailable'));
 assert.equal(checkedReadCount(good([{count:'0'}])),0);assert.throws(()=>checkedReadBatch([good([])],2),failure('registry_read_unavailable'));
});
test('D05: both directory paths validate result shape and construct an explicit allowlisted DTO',async()=>{
 const row={id:'1',name_latin:'Synthetic',name_native:null,owner_count:'0',breeder_count:1,importer_count:0,passport_receiver_count:0,horse_count:1,internal_canary:'PRIVATE'};
 const a=await readCanonicalPublicPeoplePage(fakeAll(good([row])),null,false,1,0);assert.equal(a[0].id,1);assert.equal(a[0].owner_count,0);assert.doesNotMatch(JSON.stringify(a),/PRIVATE|internal_canary/);
 const current={...row,snapshot_ready:1,has_name:1};const b=await readPublicPeoplePage(fakeAll(good([current])),null,false,1,0);assert.deepEqual(b,a);
 for(const rows of [[{...current,id:null}], [{...current,id:0}], [{...current,horse_count:true}], [{...current,snapshot_ready:0}], [current,current]]) await assert.rejects(readPublicPeoplePage(fakeAll(good(rows)),null,false,2,0),failure('people_unavailable'));
 await assert.rejects(readPublicPeoplePage(fakeAll(good([current,current])),null,false,1,0),failure('people_unavailable'));
 await assert.rejects(readCanonicalPublicPeoplePage(fakeAll(good([{...row,id:0}])),null,false,1,0),failure('people_unavailable'));
});
test('D05: maintained count overload never triggers a scan; malformed count batch fails rather than claiming zero',async()=>{
 let scanned=0;const busy={prepare(){return {first:async()=>{throw Error('overloaded')}}},batch:async()=>{scanned++;return []}};
 await assert.rejects(servingCounts(busy),/overloaded/);assert.equal(scanned,0);
 for(const batch of [[good([{count:1}])],[good([{count:1}]),{success:false,results:[{count:0}]}],[good([{count:1}]),good([{count:2}])],[good([{count:false}]),good([{count:0}])]]){
  const db={prepare(){return {first:async()=>null}},batch:async()=>batch};await assert.rejects(servingCounts(db),failure('serving_counts_unavailable'));
 }
 const db=await fixture();await db.exec("INSERT INTO horses(id,name_latin) VALUES(1,'A'); INSERT INTO horse_search_source(horse_id) VALUES(1)");assert.deepEqual(await servingCounts(db),{horses:1,searchRows:1,source:'measured'});
});
test('D05: analytics eligibility and data are one statement, reject changed cohort and stale/malformed payload',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v37-analytics-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const a=await fixture(path.join(dir,'a.db')),b=openLocalSqlite(path.join(dir,'a.db'));
 await a.exec("INSERT INTO horses(id,name_latin) VALUES(1,'A'); UPDATE registry_state SET analytics_stale=0,analytics_source_revision='fixture'");
 const body={horseCount:1,sourceRevision:'fixture',test:'synthetic'};await a.prepare("INSERT INTO analytics_snapshots VALUES('registry-overview','v','v','fixture',1,'2026-01-01',?)").bind(JSON.stringify(body)).run();
 let calls=0;const wrapped={prepare(sql){calls++;return a.prepare(sql)}};let r=await publicRegistryAnalytics(wrapped);assert.equal(r.status,200);assert.deepEqual(await r.json(),body);assert.equal(calls,1);
 // Old separate probe passes, then another connection withdraws the horse.
 assert.equal(await a.prepare('SELECT 1 FROM horses WHERE deleted_at IS NULL AND is_active<>1 LIMIT 1').first(),null);
 await b.exec('UPDATE horses SET is_active=0 WHERE id=1');r=await publicRegistryAnalytics(wrapped);assert.equal(r.status,409);assert.equal((await r.json()).error.code,'public_snapshot_rebuild_required');assert.equal(calls,2);
 await b.exec("UPDATE horses SET is_active=1 WHERE id=1; UPDATE registry_state SET analytics_source_revision='different'");assert.equal((await publicRegistryAnalytics(a)).status,409);
 await b.exec("UPDATE registry_state SET analytics_source_revision='fixture'; UPDATE analytics_snapshots SET payload_json='{}'");assert.equal((await publicRegistryAnalytics(a)).status,503);
 await a.prepare('UPDATE analytics_snapshots SET payload_json=?').bind(JSON.stringify({...body,padding:'x'.repeat(1000000)})).run();const gate=await a.prepare(PUBLIC_ANALYTICS_READ_SQL).first();assert.equal(gate.payload_json,null);assert.equal((await publicRegistryAnalytics(a)).status,503);
 assert.match(sqliteSqlToPostgres(PUBLIC_ANALYTICS_READ_SQL),/WITH gate AS MATERIALIZED/);
});
test('D05: oversized UTF-8 and inconsistent public-meta stats are refused; stats errors receive explicit cooldown',async()=>{
 const db=await fixture();await db.exec(fs.readFileSync(path.join(__dirname,'../ops/d1/public-meta.sql'),'utf8'));const state=await db.prepare('SELECT epoch,revision FROM registry_public_meta_state').first();
 const body={...state,kind:'registry-public-meta',audiencePolicy:'public-active-v1',schemaVersion:'1.0.0',algorithmVersion:'1.0.0',generatedAt:'2026-12-15T12:00:00Z',stats:{horses:1,people:1,ownerLinks:0,breederLinks:0,importerLinks:0,passportReceiverLinks:0,horsesWithBothParents:0,horsesWithDnaData:0,openQualityIssues:0},source:null};
 const publish=()=>db.prepare("UPDATE registry_public_meta_state SET audience_policy='public-active-v1',payload_revision=revision,payload_json=?").bind(JSON.stringify(body)).run();await publish();assert.equal((await readPublicMeta(db)).stats.horses,1);
 body.stats.horsesWithDnaData=2;await publish();assert.equal(await readPublicMeta(db),null);body.stats.horsesWithDnaData=0;body.padding='ا'.repeat(60000);await publish();assert.equal(await readPublicMeta(db),null);
 body.padding='x'.repeat(100000);await publish();assert.equal(await db.prepare(PUBLIC_META_READ_SQL).first(),null);
 const r=await publicRegistryStats({DB:{prepare(){throw Error('PRIVATE_CANARY')}}});assert.equal(r.status,503);assert.equal(r.headers.get('retry-after'),'120');assert.doesNotMatch(await r.text(),/PRIVATE_CANARY/);
});
test('D06: cursor validates lookahead, batch cardinality, ordering and anchor before issuing another token',async()=>{
 const project=()=>'',env={APP_ENV:'test'},url=new URL('https://fixture.invalid/api/horses?pageMode=cursor-v1&limit=1');const read=batch=>cursorBrowse({...env,DB:{prepare(){return {bind(){return this}}},batch:async()=>batch}},url,project,r=>r);
 const state=good([{canonical_revision:0}]);for(const rows of [[{id:1},{id:1}],[{id:2},{id:1}],[{id:1},{id:0}],[{id:1},null]])await assert.rejects(read([state,good(rows)]),failure('browse_cursor_unavailable'));
 await assert.rejects(read([state,good([{id:1}]),good([])]),failure('browse_cursor_unavailable'));
 await assert.rejects(read([good([{canonical_revision:0},{canonical_revision:0}]),good([])]),failure('browse_cursor_unavailable'));
 assert.ok((await read([state,good([{id:1},{id:2}])])).nextCursor);
});
test('S05: health and legacy analytics can aggregate and use expensive admission, while stats-only and facets stay cheap',()=>{
 for(const p of ['/api/health','/api/analytics/registry']){assert.equal(classifyApiRateLimit(p,'GET'),'expensive');assert.equal(classifyApiRateLimit(p,'HEAD'),'expensive');assert.equal(classifyApiRateLimit(p,'OPTIONS'),'public');}
 for(const p of ['/api/registry/public-stats','/api/registry/facets'])assert.equal(classifyApiRateLimit(p,'GET'),'public');
});
