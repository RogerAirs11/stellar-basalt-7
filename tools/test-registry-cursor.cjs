const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
require('./lib/register-typescript.cjs');
const {openLocalSqlite}=require('../src/db/localSqlite.ts');
const {cursorBrowse,registryCursorConfigured}=require('../src/registry/cursorBrowse.ts');
test('F04: 4000 signed pages retain 64 tokens, keep absolute position and restart without invented offsets',()=>{
  const {firstPage,nextPage,previousPage}=require('../src/frontend-kit/cursorTrail.ts');
  let trail=firstPage();
  for(let i=2;i<=4000;i++)trail=nextPage(trail,'signed-'+i);
  assert.equal(trail.page,4000);assert.equal(trail.tokens.length,64);
  assert.equal(nextPage(trail,'signed-3999'),trail);
  for(let i=0;i<63;i++)trail=previousPage(trail);
  assert.deepEqual(trail,{page:3937,tokens:['signed-3937']});
  assert.equal(previousPage(trail),trail);assert.deepEqual(firstPage(),{page:1,tokens:['']});
});
test('cursor availability is explicit: unconfigured production, replicas and short keys are not eligible',()=>{
  const env={APP_ENV:'production'};
  assert.equal(registryCursorConfigured(env),false);
  env.REGISTRY_CURSOR_SECRET='short';assert.equal(registryCursorConfigured(env),false);
  env.REGISTRY_CURSOR_SECRET='synthetic-key-only-'.repeat(3);assert.equal(registryCursorConfigured(env),true);
  for(const active of ['turso','supabase']) assert.equal(registryCursorConfigured({...env,DB_RUNTIME:{active}}),false);
  assert.equal(registryCursorConfigured({...env,DB_RUNTIME:{active:'d1',failoverUsed:true}}),false);
});
test('shared pager chooses cursors only for fully supported query shapes',()=>{
  const {asCursorQuery}=require('../src/frontend-kit/registryCursorQuery.ts');
  assert.deepEqual(asCursorQuery({limit:25,dir:'desc',offset:0,breed:'اسب',q:undefined}),{limit:25,dir:'desc',breed:'اسب'});
  for(const params of [{sort:'name'},{offset:24},{limit:50},{hasDam:false},{sex:'M',breed:'Arabian'},{q:'search'},{place:'Test'},{yearFrom:2016}])assert.equal(asCursorQuery(params),null);
});
const project=(from,where)=>`SELECT h.id,h.name_latin ${from} WHERE ${where}`;
test('Classic: native registry pages use shared transport, preserve legacy filters and never downgrade on expiry',async()=>{
  const source=path.join(__dirname,'../public/classic-registry/ui');
  const shared=await import('data:text/javascript;base64,'+fs.readFileSync(path.join(source,'service-domain.js')).toString('base64'));
  const state={route:{query:new URLSearchParams('limit=2')},auth:{permissions:[]},platform:{registryCursorV1:true},facets:{}};
  const calls=[];const legacy=[];let expired=false;
  const stub={state,api:async url=>{legacy.push(url);return {rows:[]}},errorBox:e=>'error:'+e.status};
  for(const key of ['t','fa','esc','attr','domainValue','num','pageHead','panel','badge','loading','horseLink','lifecycleBadge','horseFlags','toQuery','toast','L3'])stub[key]=(s)=>String(s??'');
  const view=load('public/classic-registry/ui/views/registry.js',{'../core.js':stub,'../service-domain.js':{
    ...shared,createFetchPlatformTransport:()=>shared.createFetchPlatformTransport(async url=>{
      calls.push(new URL(url,'https://registry.test'));
      if(expired)return Response.json({error:{code:'browse_cursor_reset'}},{status:409});
      return Response.json(sdkPage());
    })
  }});
  const buttons={};const root={innerHTML:'',querySelector(key){return buttons[key]??=(key==='[data-cursor-nav]'?this:{focus(){}})},append(){}};
  const previous=global.document;global.document={createElement:()=>({})};
  try{
    state.facets={snapshotStale:true};
    await view.renderRegistry(root);
    assert.match(root.innerHTML,/Filter options may be out of date/);
    assert.doesNotMatch(root.innerHTML,/exact live fallback/);
    assert.match(root.innerHTML,/on this page/);assert.doesNotMatch(root.innerHTML,/NaN|of null/);
    assert.equal(buttons['[data-prev]'].disabled,true);assert.equal(buttons['[data-next]'].disabled,false);
    expired=true;buttons['[data-next]'].onclick();await new Promise(setImmediate);
    assert.equal(calls[1].searchParams.get('cursor'),'next');assert.equal(root.innerHTML,'error:409');assert.equal(legacy.length,0);
    for(const query of ['sort=year','offset=50','limit=50','breed=A&color=B','breed=A&breed=B']){
      state.route.query=new URLSearchParams(query);await view.renderRegistry(root);
    }
    assert.equal(legacy.length,5);assert.equal(calls.length,2);
  }finally{view.cancelRegistry();if(previous===undefined)delete global.document;else global.document=previous;}
});
const {createFetchPlatformTransport,createPlatformClient}=require('../src/frontend-kit/platformClient.ts');
const {createRegistryCursorPage}=require('../src/frontend-kit/registryCursorClient.ts');
const sdkPage=()=>({pageMode:'cursor-v1',sort:'id',dir:'asc',limit:2,totalKind:'unknown',total:null,dataRevision:3,
  rows:[{id:1,is_active:1,name_latin:'Alpha'},{id:3,is_active:1,name_latin:'Beta'}],hasMore:true,nextCursor:'next'});
test('F04: shared client preserves typed cursor errors and uses only public uncached transport',async()=>{
  const calls=[];
  const transport=createFetchPlatformTransport(async(url,init)=>{
    calls.push({url,init});
    return calls.length===1?Response.json(sdkPage()):Response.json({error:{code:'browse_cursor_reset',message:'Restart'}},{status:409});
  });
  const {registry}=createPlatformClient({transport});
  const first=await registry.cursorPage({limit:2,breed:'اسب & pony'});
  assert.equal(first.nextCursor,'next');
  assert.equal(calls[0].init.credentials,'omit');assert.equal(calls[0].init.cache,'no-store');
  const url=new URL(calls[0].url,'https://example.invalid');
  assert.equal(url.pathname,'/api/horses');assert.equal(url.searchParams.get('breed'),'اسب & pony');
  assert.equal(url.searchParams.get('pageMode'),'cursor-v1');assert.equal(url.searchParams.has('offset'),false);
  await assert.rejects(registry.cursorPage({limit:2,cursor:first.nextCursor}),e=>e.status===409&&e.code==='browse_cursor_reset');
  assert.equal(calls.length,2);
});
test('F04: invalid, private, repeated and out-of-order rows fail closed in all cursor consumers',async()=>{
  for(const mutate of [p=>p.rows.reverse(),p=>p.rows[1].id=1,p=>p.rows[0].is_active=0,p=>p.rows[0].microchip_no='fixture',
    p=>p.nextCursor='previous',p=>p.hasMore=false,p=>p.total=0,p=>p.dataRevision=-1,p=>p.rows.pop(),p=>p.dir='desc']){
    const data=sdkPage();mutate(data);
    await assert.rejects(createRegistryCursorPage(async()=>data)({limit:2,cursor:'previous'}),e=>e.code==='invalid_registry_page');
  }
});
test('F04: abort before and after transport; no automatic retries during server cooldown',async()=>{
  const before=new AbortController();before.abort();let requests=0;
  const during=new AbortController();
  const cancelled=createRegistryCursorPage(async()=>{requests++;during.abort();return sdkPage()});
  for(const signal of [before.signal,during.signal])await assert.rejects(cancelled({limit:2},{signal}),{name:'AbortError'});
  assert.equal(requests,1);
  const now=Date.now;let time=Date.parse('2026-12-14T14:00:00Z');let calls=0;
  const page=createRegistryCursorPage(createFetchPlatformTransport(async()=>++calls===1
    ?Response.json({error:{code:'rate_limited',message:'Wait'}},{status:429,headers:{'Retry-After':new Date(time+7000).toUTCString()}})
    :Response.json(sdkPage())));
  try{
    Date.now=()=>time;
    await assert.rejects(page({limit:2}),e=>e.status===429&&e.details.retry_after_seconds===7);
    time+=6000;
    await assert.rejects(page({limit:2}),e=>e.status===429&&e.details.retry_after_seconds===1);
    assert.equal(calls,1);time+=1000;
    assert.equal((await page({limit:2})).rows.length,2);assert.equal(calls,2);
  }finally{Date.now=now;}
});
const {load}=require('./lib/r104-isolated-module.cjs');
const {compileRegistryQuery}=require('../src/registry/query.ts');
for(const postgres of [false,true]){
  const adapters={'../db/supabaseCompat':{isSupabaseD1Database:()=>postgres}};
  const {searchHorses}=load('src/search/service.ts',adapters);
  test(`D02: reject unsupported search work before discovery, postgres=${postgres}`,async()=>{
    const calls=[];
    const db={prepare(sql){return {bind(...args){calls.push({sql,args});return {all:async()=>({results:[]})}}}}};
    for(const [query,code] of [['ا'.repeat(25),'filter_too_long'],['x'.repeat(301),'filter_too_long'],['word '.repeat(21),'query_too_complex'],['year:2020 year:2021 year:2022 year:2023 year:2024','query_too_complex']]){
      await assert.rejects(searchHorses(db,query),e=>e.status===400&&e.code===code);
    }
    assert.equal(calls.length,0);
    await searchHorses(db,'ا'.repeat(24)+' year:2020 born:۲۰۲۰ year:2021 year:2022 year:2023');
    assert.equal(calls.filter(c=>c.sql.includes('birth_year=?')).length,4);
    assert.ok(calls.length<=14);
    assert.ok(calls.some(c=>c.sql.includes('LIKE ?')&&Buffer.byteLength(c.args[0])===49));
    const unavailable={prepare(){return {bind(){return {all:async()=>{throw Error('PRIVATE_QUERY_DETAIL')}}}}}};
    await assert.rejects(searchHorses(unavailable,'alpha'),e=>e.status===503&&e.code==='search_unavailable'&&!e.message.includes('PRIVATE'));
  });
}
test('D02: filter lookup includes both extra binds at 99, 100, 101; oversized semantic filters are not shortened',async()=>{
  const {publicBrowseBatchWithLookup}=load('src/db/publicBrowseBatch.ts',{'./supabaseCompat':{isSupabaseD1Database:()=>false}});
  const sizes=[];
  const db={prepare(){return {bind(...args){sizes.push(args.length);return {}}}},batch:async()=>[]};
  const run=n=>publicBrowseBatchWithLookup(db,()=>({}),{},{hasFilters:true,filterLookup:{key:'breed',value:'Fixture',exactWhereSql:'1',exactJoinsSql:'',exactBindings:Array(n).fill(1)}});
  await run(97);await run(98);await assert.rejects(run(99),e=>e.code==='query_too_complex');
  assert.deepEqual(sizes,[99,100]);
  assert.throws(()=>compileRegistryQuery(new URL('https://registry.test/api/horses?breed='+'ب'.repeat(61))),e=>e.code==='filter_too_long');
});
const url=q=>new URL('https://example.invalid/api/horses?pageMode=cursor-v1&'+q);
const read=(env,q)=>cursorBrowse(env,url(q),project,x=>x);
async function fixture(){
  const db=openLocalSqlite(':memory:');
  const dir=path.join(__dirname,'../migrations');
  for(const name of fs.readdirSync(dir).filter(f=>/^\d+.*\.sql$/.test(f)).sort()) await db.exec(fs.readFileSync(path.join(dir,name),'utf8'));
  await db.exec(`WITH RECURSIVE ids(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM ids WHERE n<907)
    INSERT INTO horses(id,name_latin,breed_desc,sex_desc,color_desc,is_active) SELECT n,'Fixture '||n,
      CASE WHEN n>900 THEN 'Late' ELSE 'Early' END, 'Mare','Chestnut', n<>904 FROM ids;
    UPDATE horses SET deleted_at='removed' WHERE id=905`);
  const sql=[];
  const env={APP_ENV:'test',DB:{...db,prepare(text){sql.push(text);return db.prepare(text)}}};
  return {db,env,sql};
}
test('D06: reach past 800 without offsets, counts, hidden or repeated rows',async()=>{
  const {env,sql}=await fixture();let cursor='',ids=[];
  do {
    const page=await read(env,'limit=48'+(cursor?'&cursor='+cursor:''));
    assert.equal(page.total,null);assert.equal(page.totalKind,'unknown');assert.equal(page.hasMore,!!page.nextCursor);
    ids.push(...page.rows.map(x=>x.id));cursor=page.nextCursor;
  }while(cursor && ids.length<1000);
  assert.deepEqual(ids,Array.from({length:907},(_,i)=>i+1).filter(n=>n!==904&&n!==905));
  assert.equal(sql.length,38);assert.ok(sql.every(s=>!/(?:\boffset\b|count\s*\()/i.test(s)));
});
test('D06: exact filters run before lookahead, in either direction, using active composite indexes',async()=>{
  const {db,env,sql}=await fixture();
  for(const [field,value] of [['breed','late'],['sex','Mare'],['color','Chestnut']]){
    const query=`limit=2&${field}=${value}&dir=desc`;
    const a=await read(env,query);const b=await read(env,query+'&cursor='+a.nextCursor);
    assert.deepEqual(a.rows.map(x=>x.id),[907,906]);assert.deepEqual(b.rows.map(x=>x.id),[903,902]);
    const plan=await db.prepare('EXPLAIN QUERY PLAN '+sql.at(-1)).bind(value,906,3).all();
    const details=plan.results.map(x=>x.detail).join('\n');
    assert.match(details,new RegExp('SEARCH h USING (?:COVERING )?INDEX idx_horses_active_'+field+'_nocase','i'));
    assert.doesNotMatch(details,/SCAN h\b/);
  }
});
test('V3.3: sparse production pages require the existing active index in both directions and reset on rotation',async()=>{
  const {db,env,sql}=await fixture();
  env.APP_ENV='production';env.REGISTRY_CURSOR_SECRET='test-only-rotation-key-'.repeat(2);
  await db.exec('UPDATE horses SET is_active=0 WHERE id BETWEEN 3 AND 900');
  await assert.rejects(read(env,'limit=2'),e=>e.status===503 && e.code==='browse_cursor_unavailable');
  await db.exec(fs.readFileSync(path.join(__dirname,'../ops/d1/efficiency-indexes.sql'),'utf8'));
  for(const dir of ['asc','desc']){
    const q=`limit=2&dir=${dir}`;
    const first=await read(env,q);
    const next=await read(env,q+'&cursor='+first.nextCursor);
    assert.deepEqual(next.rows.map(x=>x.id),dir==='asc'?[901,902]:[903,902]);
    const plan=await db.prepare('EXPLAIN QUERY PLAN '+sql.at(-1)).bind(first.rows[1].id,3).all();
    assert.match(plan.results.map(x=>x.detail).join(' '), /SEARCH h USING (?:COVERING )?INDEX idx_horses_active_id/i);
    const before=sql.length;
    await assert.rejects(read({...env,REGISTRY_CURSOR_SECRET:'new-test-only-key-'.repeat(2)},q+'&cursor='+first.nextCursor),e=>e.status===409);
    assert.equal(sql.length,before);
  }
});
test('D06: no DB access for invalid, mismatched, expired or unsigned cursors',async()=>{
  const {env,sql,db}=await fixture();const c=(await read(env,'limit=2')).nextCursor;
  sql.length=0;
  for(const q of ['cursor=','cursor=xx','limit=2&cursor='+c+'1','limit=3&cursor='+c,'limit=2&dir=desc&cursor='+c,'limit=2&breed=Early&cursor='+c,'sort=name','limit=100','offset=0','breed=x&sex=y','breed=x&breed=x','unknown=q']){
    await assert.rejects(read(env,q),e=>[400,409].includes(e.status));
  }
  const clock=Date.now;try{Date.now=()=>clock()+901000;await assert.rejects(read(env,'limit=2&cursor='+c),e=>e.status===409)}finally{Date.now=clock}
  await assert.rejects(read({...env,APP_ENV:'production'},'limit=2'),e=>e.status===503);
  await assert.rejects(read({...env,DB_RUNTIME:{active:'d1',failoverUsed:true}},'limit=2'),e=>e.status===503);
  assert.equal(sql.length,0);
  await db.exec('UPDATE registry_state SET canonical_revision=canonical_revision+1 WHERE id=1');
  await assert.rejects(read(env,'limit=2&cursor='+c),e=>e.code==='browse_cursor_reset');
});
