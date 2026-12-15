// Interleave real SQL on independent WAL connections. No live writes.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
require('./lib/register-typescript.cjs');
const {openLocalSqlite}=require('../src/db/localSqlite.ts');
const {load}=require('./lib/r104-isolated-module.cjs');
const {processSearchReindexQueue,refreshHorseSearch}=load('src/search/refresh.ts',{'../db/supabaseCompat':{isSupabaseD1Database:()=>false}});
const enqueue=`INSERT INTO horse_search_reindex_queue(horse_id,reason,queued_at) VALUES(1,'same','2020-01-01 00:00:00')`;
async function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'d04-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'search.sqlite');const a=openLocalSqlite(file);
  const migrations=path.join(__dirname,'../migrations');
  for(const name of fs.readdirSync(migrations).filter(x=>/^\d+.*\.sql$/.test(x)).sort())await a.exec(fs.readFileSync(path.join(migrations,name),'utf8'));
  await a.exec(`INSERT INTO horses(id,name_latin) VALUES(1,'Testname');
    INSERT INTO canonical_mutation_log(id,action,entity_type,entity_id,status) VALUES('op1','update','horse','1','committed');${enqueue}`);
  return [a,openLocalSqlite(file)];
}
function pause(db,step){
  return {...db,prepare(sql){const stmt=db.prepare(sql);
    if(!sql.trimStart().startsWith('SELECT h.id,h.name_latin'))return stmt;
    return {bind(...args){return {async first(){const row=await stmt.bind(...args).first();await step();return row;}}}};
  }};
}
const job=db=>db.prepare('SELECT reason,queued_at,attempts,last_error FROM horse_search_reindex_queue WHERE horse_id=1').first();
const pending=db=>db.prepare("SELECT search_status FROM canonical_mutation_log WHERE id='op1'").first('search_status');
for(const fails of [true,false])test(`D04: identical replacement survives stale ${fails?'diagnostic':'publication'}`,async t=>{
  const [a,b]=await fixture(t);const original=await job(b);
  const worker=pause(a,async()=>{await b.exec(`DELETE FROM horse_search_reindex_queue;${enqueue}`);if(fails)throw Error('private fixture');});
  const result=await processSearchReindexQueue(worker,1);
  assert.deepEqual(await job(b),original);assert.equal(result.processed,0);assert.equal(await pending(b),'pending');
  assert.equal(await b.prepare('SELECT horse_id FROM horse_search_source').first(),null);
  assert.equal((await processSearchReindexQueue(b,1)).processed,1);assert.equal(await job(b),null);assert.equal(await pending(b),'complete');
});
test('D04: concurrent consumer cannot steal a live claim, including the immediate refresh path',async t=>{
  const [a,b]=await fixture(t);let second,direct;
  const first=await processSearchReindexQueue(pause(a,async()=>{second=await processSearchReindexQueue(b,1);direct=await refreshHorseSearch(b,1);}),1);
  assert.equal(second.processed,0);assert.equal(direct,false);assert.equal(first.processed,1);assert.equal(await job(b),null);
});
test('D04: a crashed claim can be reclaimed only after expiry; late owner cannot touch the replacement',async t=>{
  const [a,b]=await fixture(t);let reclaimed;
  const result=await processSearchReindexQueue(pause(a,async()=>{
    const held=await job(b);assert.match(held.last_error,/^search-lease:/);
    // Move the stored deadline into the past, leaving the unique token intact.
    await b.exec(`UPDATE horse_search_reindex_queue SET last_error='search-lease:2000-01-01 00:00:00'||substr(last_error,33)`);
    reclaimed=await processSearchReindexQueue(b,1);
    await b.exec(enqueue);
  }),1);
  assert.equal(reclaimed.processed,1);assert.equal(result.processed,0);
  const after=await job(b);assert.equal(after.last_error,null);assert.equal(after.attempts,0);
  assert.equal(await pending(b),'complete');
});
test('D04: unqueued maintenance does not acknowledge a job arriving during its source read',async t=>{
  const [a,b]=await fixture(t);await b.exec('DELETE FROM horse_search_reindex_queue');
  assert.equal(await refreshHorseSearch(pause(a,()=>b.exec(enqueue)),1),false);
  assert.equal(await pending(b),'pending');assert.equal((await job(b)).last_error,null);
});
test('D04: actual claim and batch SQL translate without unbound parameters for PostgreSQL',async t=>{
  const [a]=await fixture(t);const {sqliteSqlToPostgres}=require('../src/db/sqliteSqlToPostgres.ts');
  const queries=[];
  const checked={...a,prepare(sql){
    const statement=a.prepare(sql);
    return {bind(...args){queries.push([sql,args.length]);return statement.bind(...args)}};
  }};
  assert.equal(await refreshHorseSearch(checked,1),true);
  for(const [sql,n] of queries.filter(([sql])=>sql.includes('last_error'))){
    const translated=sqliteSqlToPostgres(sql);
    assert.doesNotMatch(translated,/datetime\('now'/i);
    assert.equal((translated.match(/\$\d+/g)||[]).length,n);
  }
  assert.ok(queries.some(([sql])=>sql.includes('RETURNING last_error')));
});
test('D04: lost response after commit does not recreate, retry or fail a completed job',async t=>{
  const [a,b]=await fixture(t);let committed=0;
  const uncertain={...a,async batch(statements){await a.batch(statements);committed++;throw Error('response lost')}};
  await processSearchReindexQueue(uncertain,1);
  assert.equal(committed,1);assert.equal(await pending(b),'complete');assert.equal(await job(b),null);
  assert.equal((await processSearchReindexQueue(b,1)).processed,0);
});
