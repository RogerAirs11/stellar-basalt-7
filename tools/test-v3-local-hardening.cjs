/* Offline regression suite for the V3 local hardening patch.
 * Run: node --test tools/test-v3-local-hardening.cjs (Node 22+ with node:sqlite;
 * repository TypeScript or globally installed TypeScript). No network or live data.
 * Local SQLite row metadata counts returned rows, not Cloudflare billed scans. */
const assert = require('node:assert/strict');
const { test, before } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
require('./lib/register-typescript.cjs');
const { load } = require('./lib/r104-isolated-module.cjs');
const { openLocalSqlite } = require('../src/db/localSqlite.ts');
const { credentialBadge } = require('../src/directory/credentialWorkflows.ts');
const { consumeEmailToken } = require('../src/auth/emailVerification.ts');
const { compileRegistryQuery } = require('../src/registry/query.ts');
const { mediaProxyHandler } = require('../src/api/mediaProxy.ts');
const { enforceRateLimit } = require('../src/security/rateLimit.ts');
const { sqliteSqlToPostgres } = require('../src/db/sqliteSqlToPostgres.ts');
const { loadAncestorGraph, ANCESTOR_FRONTIER_MAX_STATEMENTS, sliceAncestorGraph } = require('../src/pedigree/engine.ts');
const root = path.resolve(__dirname, '..');
let db;
const hash = text => createHash('sha256').update(text).digest('hex');
const first = (sql, ...params) => db.prepare(sql).bind(...params).first();
const run = (sql, ...params) => db.prepare(sql).bind(...params).run();
const apiUrl = 'https://registry.example';
before(async () => {
  db = openLocalSqlite(':memory:');
  const files = fs.readdirSync(path.join(root, 'migrations')).filter(f => /^\d+.*\.sql$/.test(f)).sort();
  for (const file of files) await db.exec(fs.readFileSync(path.join(root, 'migrations', file), 'utf8'));
  assert.equal(files.length, 127, 'reviewed archive migration lineage; update fixture deliberately when porting to a new candidate');
  console.log(`Applied ${files.length} baseline migrations`);
  assert.equal((await first('PRAGMA integrity_check')).integrity_check, 'ok');
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length, 0);
});

test('S01: credential public allowlist, consent and lifecycle for both subject types', async () => {
  await db.exec(`INSERT INTO people(id,name_latin) VALUES(1,'Test person');
    INSERT INTO directory_profiles(person_id,publication_consent,published_at) VALUES(1,0,NULL);
    INSERT INTO organizations(id,slug,name_latin,status) VALUES(1,'test-org','Test organization','suspended');
    INSERT INTO organization_profiles(organization_id,publication_consent,published_at) VALUES(1,0,NULL);`);
  for (const subject of ['person','organization']) {
    await run(`INSERT INTO ${subject}_credentials(id,${subject}_id,role,issuer_name,identifier,issued_at,expires_at,verification_state,verified_by_user_id,verified_at,evidence_media_id,revoked_at,revoke_reason)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`, 7,1,'veterinarian','Synthetic issuer','PRIVATE-IDENTIFIER','2020-01-01','2099-01-01','platform_reviewed','PRIVATE-REVIEWER','2025-01-01','PRIVATE-MEDIA','2025-06-01','PRIVATE-NOTE');
    assert.equal(await credentialBadge(db,subject,7),null);
  }
  await db.exec(`UPDATE directory_profiles SET publication_consent=1,published_at=CURRENT_TIMESTAMP;
    UPDATE organizations SET status='active'; UPDATE organization_profiles SET publication_consent=1,published_at=CURRENT_TIMESTAMP;`);
  for (const subject of ['person','organization']) {
    const result = await credentialBadge(db,subject,7);
    assert.ok(result); assert.equal(result.badge.recorded_period,'revoked');
    assert.deepEqual(result.badge.checked_by,{kind:'platform_reviewed',platform_reviewer:'platform'});
    assert.deepEqual(result.badge.evidence,{present:true});
    assert.equal(result.badge.revoked.at,'2025-06-01');
    assert.ok(!JSON.stringify(result).includes('PRIVATE-'));
    assert.equal(await credentialBadge(db,subject,0),null);
    assert.equal(await credentialBadge(db,subject,9999),null);
  }
  await db.exec(`UPDATE person_credentials SET verification_state='issuer_attested';`);
  assert.equal((await credentialBadge(db,'person',7)).badge.checked_by,null);
  await db.exec(`UPDATE directory_profiles SET publication_consent=0;`);
  assert.equal(await credentialBadge(db,'person',7),null);
  await db.exec(`UPDATE directory_profiles SET publication_consent=1; UPDATE people SET deleted_at=CURRENT_TIMESTAMP;`);
  assert.equal(await credentialBadge(db,'person',7),null);
  await db.exec(`UPDATE organization_profiles SET published_at=NULL;`);
  assert.equal(await credentialBadge(db,'organization',7),null);
  await db.exec(`UPDATE organization_profiles SET published_at=CURRENT_TIMESTAMP; UPDATE organizations SET status='suspended';`);
  assert.equal(await credentialBadge(db,'organization',7),null);
});

test('S03: actual migrated SQLite batch rolls back a failed user verification and permits retry', async () => {
  await run("INSERT INTO users(id,email,display_name,password_hash,role) VALUES(?,?,?,?,?)",'u1','synthetic@example.test','Synthetic','no-hash','user');
  const token = 'synthetic-verification-token';
  await run("INSERT INTO email_verifications(id,user_id,token_hash,purpose,expires_at) VALUES(?,?,?,?,?)",'v1','u1',hash(token),'signup','2099-01-01');
  await db.exec("CREATE TRIGGER test_abort_verify BEFORE UPDATE OF email_verified_at ON users BEGIN SELECT RAISE(ABORT,'synthetic verification failure'); END;");
  await assert.rejects(consumeEmailToken(db,token),/synthetic verification failure/);
  assert.equal((await first('SELECT consumed_at,consumed_operation_id FROM email_verifications WHERE id=?','v1')).consumed_at,null);
  assert.equal((await first('SELECT consumed_operation_id FROM email_verifications WHERE id=?','v1')).consumed_operation_id,null);
  assert.equal((await first('SELECT email_verified_at FROM users WHERE id=?','u1')).email_verified_at,null);
  await db.exec('DROP TRIGGER test_abort_verify');
  const winners = await Promise.all([consumeEmailToken(db,token),consumeEmailToken(db,token)]);
  assert.deepEqual(winners.sort(),[false,true]);
  assert.ok((await first('SELECT consumed_operation_id FROM email_verifications WHERE id=?','v1')).consumed_operation_id);
  assert.ok((await first('SELECT email_verified_at FROM users WHERE id=?','u1')).email_verified_at);
  assert.equal(await consumeEmailToken(db,token),false);
});

test('S03: expired, reset-purpose, unknown and disabled-account tokens cannot be consumed', async () => {
  await run("INSERT INTO users(id,email,display_name,password_hash,role,is_active) VALUES(?,?,?,?,?,0)",'u2','disabled@example.test','Disabled','no-hash','user');
  for(const [id,user,purpose,expires] of [['v2','u1','signup','2000-01-01'],['v3','u1','password_reset','2099-01-01'],['v4','u2','signup','2099-01-01']]) {
    await run('INSERT INTO email_verifications(id,user_id,token_hash,purpose,expires_at) VALUES(?,?,?,?,?)',id,user,hash(id),purpose,expires);
    assert.equal(await consumeEmailToken(db,id),false);
    assert.equal((await first('SELECT consumed_at FROM email_verifications WHERE id=?',id)).consumed_at,null);
  }
  assert.equal(await consumeEmailToken(db,'unknown'),false);
});

function plan(filter, dialect='sqlite') { const url=new URL(apiUrl+'/api/horses'); url.searchParams.set('filter',filter); return compileRegistryQuery(url,{},dialect); }
test('D02: compiler rejects original 143-binding and 62-byte LIKE regressions', () => {
  assert.throws(()=>plan(Array(20).fill('a').join(' ')),{status:400,code:'query_too_complex'});
  assert.throws(()=>plan('name:'+'a'.repeat(60)),{status:400,code:'filter_too_long'});
  assert.throws(()=>plan('name:'+'\u0627'.repeat(25)),{status:400,code:'filter_too_long'});
  for(const dialect of ['sqlite','postgres']) {
    const p=plan('name:'+'a'.repeat(48),dialect);
    assert.ok(p.bindings.length+2<=100);
    assert.ok(p.bindings.filter(v=>typeof v==='string'&&v.startsWith('%')).every(v=>Buffer.byteLength(v)<=50));
  }
  const p=plan(Array(13).fill('a').join(' '));
  assert.ok(p.bindings.length+2<=100);
});

const proxyUrl = new URL(apiUrl+'/api/media/proxy?u='+encodeURIComponent('https://upload.wikimedia.org/test.jpg'));
async function withFetch(mock, fn) { const old=global.fetch; global.fetch=mock; try { return await fn(); } finally {global.fetch=old;} }
test('S06: oversized body is cancelled before the original full 16 MiB is read', async () => {
  let consumed=0,cancelled=false;
  const response=await withFetch(async()=>new Response(new ReadableStream({
    pull(c){ if(consumed>=16*1024*1024){c.close();return;}const chunk=new Uint8Array(1024*1024);consumed+=chunk.length;c.enqueue(chunk); },
    cancel(){cancelled=true;},
  },{highWaterMark:0}),{headers:{'content-type':'image/jpeg'}}),()=>mediaProxyHandler(proxyUrl));
  assert.equal(response.status,413); assert.equal(consumed,13*1024*1024); assert.equal(cancelled,true);
  assert.match(response.headers.get('cache-control'),/no-store/);
  console.log(`Proxy fixture read ${consumed/1024/1024} MiB including the crossing chunk; cancelled instead of draining 16 MiB`);
});
test('S06: rejects oversized declared length, active SVG and off-allowlist redirects', async () => {
  for(const [expected, headers, status] of [[413,{'content-type':'image/png','content-length':'12582913'},200],[415,{'content-type':'image/svg+xml'},200],[400,{location:'https://example.invalid/private'},302]]) {
    let reads=0, cancel=false;
    const r=await withFetch(async()=>new Response(new ReadableStream({pull(){reads++;},cancel(){cancel=true;}},{highWaterMark:0}),{status,headers}),()=>mediaProxyHandler(proxyUrl));
    assert.equal(r.status,expected); assert.equal(reads,0); assert.equal(cancel,true);
  }
});
test('S06: valid raster response stays cacheable and a redirect remains allowlisted', async () => {
  let calls=0;
  const png=Uint8Array.from([137,80,78,71,13,10,26,10]);
  const r=await withFetch(async(url,options)=>{assert.ok(options.signal);calls++;return calls===1?new Response(null,{status:302,headers:{location:'https://upload.wikimedia.org/next.png'}}):new Response(png,{headers:{'content-type':'image/png'}});},()=>mediaProxyHandler(proxyUrl));
  assert.equal(r.status,200); assert.equal(calls,2); assert.deepEqual(new Uint8Array(await r.arrayBuffer()),png);
  assert.match(r.headers.get('cache-control'),/public/); assert.equal(r.headers.get('x-content-type-options'),'nosniff');
});
test('S06: tiny chunks cannot allocate an unbounded number of buffers', async()=>{
  let chunks=0,cancelled=false;
  const r=await withFetch(async()=>new Response(new ReadableStream({pull(c){chunks++;c.enqueue(Uint8Array.of(1));},cancel(){cancelled=true;}},{highWaterMark:0}),{headers:{'content-type':'image/png'}}),()=>mediaProxyHandler(proxyUrl));
  assert.equal(r.status,413); assert.equal(chunks,4097); assert.equal(cancelled,true);
});

test('S05: costly classes fail closed in all seven provider modes; public remains binding-only',async()=>{
  const allow={limit:async()=>({success:true})};
  const broken={prepare(){throw Error('synthetic D1 outage');}};
  const request=new Request(apiUrl+'/api/horses');
  for(const mode of [undefined,'d1_only','d1_full','d1_mirror','d1_primary_with_read_failover','supabase_full','turso_full']) {
    const env={APP_ENV:'production',DB_PROVIDER_MODE:mode,DB:broken,PUBLIC_RATE_LIMITER:allow,AUTH_RATE_LIMITER:allow,EXPENSIVE_RATE_LIMITER:allow,WRITE_RATE_LIMITER:allow};
    for(const kind of ['auth','expensive','write']) await assert.rejects(enforceRateLimit(request,env,kind),{status:503,code:'rate_limiter_unavailable'});
    await enforceRateLimit(request,env,'public');
  }
});
test('V3.3: warm saturation skips writes, cold denial and rollover stay authoritative',async()=>{
  const clock=Date.now;let now=Date.parse('2026-12-14T05:00:00Z'), calls=0;
  const wrap=()=>({...db,prepare(sql){calls++;return db.prepare(sql)}});
  const env={APP_ENV:'production',DB:wrap(),EXPENSIVE_RATE_LIMITER:{limit:async()=>({success:true})}};
  const req=new Request(apiUrl+'/api/horses',{headers:{'cf-connecting-ip':'192.0.2.212'}});
  try{
    Date.now=()=>now;
    for(let i=0;i<12;i++)await enforceRateLimit(req,env,'expensive');
    for(let i=0;i<88;i++)await assert.rejects(enforceRateLimit(req,env,'expensive'),{status:429});
    assert.equal(calls,12);
    env.DB=wrap();await assert.rejects(enforceRateLimit(req,env,'expensive'),{status:429});
    assert.equal(calls,14); // conditional no-op plus a single denial-confirmation read
    await assert.rejects(enforceRateLimit(req,env,'expensive'),{status:429});assert.equal(calls,14);
    now+=60000;await enforceRateLimit(req,env,'expensive');assert.equal(calls,15);
  }finally{Date.now=clock;}
});
test('S05: real fixed-window counter still enforces limit and healthy calls proceed',async()=>{
  const limiter={limit:async()=>({success:true})};
  const env={APP_ENV:'production',DB:db,EXPENSIVE_RATE_LIMITER:limiter};
  const req=new Request(apiUrl+'/api/pedigree',{headers:{'cf-connecting-ip':'192.0.2.1'}});
  for(let i=0;i<12;i++) await enforceRateLimit(req,env,'expensive');
  await assert.rejects(enforceRateLimit(req,env,'expensive'),{status:429,code:'rate_limited'});
});

test('D08: null-safe SQL translation respects literals and existing IS NULL',()=>{
  const sql=sqliteSqlToPostgres("SELECT id FROM t WHERE a IS ? AND b IS NOT ? AND c IS NULL AND d='IS ?' -- IS ?\n");
  assert.match(sql,/a IS NOT DISTINCT FROM \$1 AND b IS DISTINCT FROM \$2 AND c IS NULL/);
  assert.ok(sql.includes("d='IS ?' -- IS ?"));
});
function adapterWith(make) {const mod=load('src/db/supabaseCompat.ts',{postgres:make});return {db:mod.createSupabaseD1Database('synthetic-connection',{mode:'full'}),close:mod.closeSupabaseD1Database};}
test('D08: deterministic errors do not retry; transient read retries once, writes never retry',async()=>{
  for(const [kind,code,expected] of [['read','42601',1],['read','08006',2],['write','08006',1]]) {
    let attempts=0,clients=0;
    const {db:adapter,close}=adapterWith(()=>{clients++;return {unsafe:async()=>{attempts++;throw Object.assign(Error('synthetic failure'),{code});},end:async()=>{}};});
    try{await assert.rejects(adapter.prepare(kind==='read'?'SELECT 1':'UPDATE users SET role=role').all(),{code});assert.equal(attempts,expected);assert.equal(clients,expected);}finally{await close(adapter);}
  }
});
test('D08: a transient read can succeed on one replacement transport',async()=>{
  let clients=0;
  const {db:adapter,close}=adapterWith(()=>{const i=++clients;return {unsafe:async()=>{if(i===1)throw Object.assign(Error('synthetic socket closed'),{code:'ECONNRESET'});return [{ok:1}];},end:async()=>{}};});
  try{assert.deepEqual((await adapter.prepare('SELECT 1 AS ok').all()).results,[{ok:1}]);assert.equal(clients,2);}finally{await close(adapter);}
});

test('D09: approved generation comparison requires complete current evidence from all three providers',async()=>{
  const {checkedManifest,checkedProofs,compareGenerations,stampRow,providers}=await import('../scripts/lib/registry-generation.mjs');
  const now=Date.parse('2026-12-15T01:00:00Z');
  const generation={horses:20,sourceSha256:hash('fixture'),importStatus:'complete',filterCounts:3,canonicalRevision:8,analyticsStale:0,analyticsSourceRevision:'sha256:'+hash('analytic')};
  const proof={projectionSha256:hash('public'),tombstoneSha256:hash('removed'),algorithmSha256:hash('algorithm'),audience:'public-active-v1',publicRevision:19,epoch:'a'.repeat(32),watermark:12};
  const targets=Object.fromEntries(providers.map(k=>[k,{identitySha256:hash(k),schemaSha256:hash(k+'schema'),opsSha256:hash(k+'ops')}]));
  const candidate={...proof,version:'registry-generation-v1',status:'published',authority:'d1',generation,providers:targets,publishedAt:'2026-12-15T00:30:00Z',expiresAt:'2026-12-15T02:00:00Z'};
  const bytes=Buffer.from(JSON.stringify(candidate));const m=checkedManifest(bytes,hash(bytes),now);
  assert.throws(()=>checkedManifest(bytes,hash('wrong'),now));assert.throws(()=>checkedManifest(bytes,hash(bytes),now+3600000));
  const valid=Object.fromEntries(providers.map(k=>[k,{identitySha256:targets[k].identitySha256,stamp:generation,proof:{...proof,...targets[k],provider:k,evidenceSha256:hash('evidence'+k),activePublicCount:20,activePublicIdsSha256:hash('fixture membership')}}]));
  const report={version:'registry-observations-v1',observedAt:new Date(now).toISOString(),manifestSha256:hash(bytes),providers:Object.fromEntries(providers.map(k=>[k,valid[k].proof]))};
  const raw=Buffer.from(JSON.stringify(report));
  assert.deepEqual(checkedProofs(raw,hash(raw),hash(bytes),m,now),report.providers);
  assert.throws(()=>checkedProofs(raw,hash(raw),hash(bytes),m,now+301000));
  assert.throws(()=>checkedProofs(raw,hash(raw),hash('other'),m,now));
  const swapped=Buffer.from(JSON.stringify({...report,providers:{...report.providers,turso:report.providers.d1}}));
  assert.throws(()=>checkedProofs(swapped,hash(swapped),hash(bytes),m,now));
  assert.equal(stampRow({source_sha256:'sha256:'+hash('fixture')}).sourceSha256,hash('fixture'));
  assert.equal(compareGenerations(valid,m,now).generationVerified,true);
  assert.equal(compareGenerations(valid,m,now).promotionAllowed,false);
  for (const change of [{activePublicCount:19},{activePublicCount:undefined},{activePublicIdsSha256:hash('other IDs, same count')},{activePublicIdsSha256:null}]) {
    const drift={...valid,turso:{...valid.turso,proof:{...valid.turso.proof,...change}}};
    assert.equal(compareGenerations(drift,m,now).generationVerified,false);
    assert.equal(compareGenerations(drift,m,now).providers.find(p=>p.name==='turso').state,'public_cohort_mismatch');
  }
  assert.equal(compareGenerations(valid,undefined,now).generationVerified,false);
  assert.equal(compareGenerations({},m,now).generationVerified,false);
  for(const name of providers)for(const bad of [null,{unreachable:true},{stamp:stampRow({})},{...valid[name],proof:null},
    {...valid[name],stamp:{...generation,horses:0}},{...valid[name],stamp:{...generation,canonicalRevision:7}},
    {...valid[name],stamp:{...generation,analyticsStale:1}},{...valid[name],identitySha256:hash('other')},
    ...Object.keys(proof).map(field=>({...valid[name],proof:{...valid[name].proof,[field]:null}}))]){
    assert.equal(compareGenerations({...valid,[name]:bad},m,now).generationVerified,false);
  }
});
test('D09: status refuses missing providers and retired dump/apply shortcuts without leaking credentials',()=>{
  const {spawnSync}=require('node:child_process');
  for(const cmd of ['status','apply','d1-dump']){
    const run=spawnSync(process.execPath,['scripts/db-sync.mjs',cmd,'--json'],{cwd:root,encoding:'utf8',env:{TOK:'PRIVATE_SENTINEL',TURSO_DB_URL:'https://example.invalid'}});
    assert.equal(run.status,cmd==='status'?1:2);assert.doesNotMatch(run.stdout+run.stderr,/PRIVATE_SENTINEL|example.invalid/);
    if(cmd==='status')assert.deepEqual(JSON.parse(run.stdout).providers.map(x=>x.state),['unconfigured','unconfigured','incompatible']);
  }
});

test('D03: actual 8191-node ancestry bounded before materialization, shallow closure preserved',async()=>{
  // The full migrated schema is exercised; IDs form a synthetic complete binary tree.
  await db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<8191) INSERT INTO horses(id,name_latin) SELECT i,'Synthetic '||i FROM n;
    UPDATE horses SET father_id=id*2,mother_id=id*2+1 WHERE id<4096;`);
  let calls=0,returned=0,maxBindings=0,requested=0;
  const counted={prepare(sql){const stmt=db.prepare(sql);return {bind(...args){calls++;maxBindings=Math.max(maxBindings,args.length);requested+=args.length;const bound=stmt.bind(...args);return {async first(){const v=await bound.first();returned+=v?1:0;return v;},async all(){const v=await bound.all();returned+=v.results.length;return v;}};}};}};
  const deep=await loadAncestorGraph(counted,1,12,512);
  assert.equal(deep.horses.size,512); assert.equal(deep.truncated,true);assert.ok(deep.unloadedParentIds.size>0); assert.equal(deep.missingParentIds.size,0);
  assert.equal(returned,512); assert.ok(requested<=512);assert.ok(calls<=ANCESTOR_FRONTIER_MAX_STATEMENTS);assert.ok(maxBindings<=80);
  console.log(`Deep fixture: ${returned} rows, ${calls} statements, max ${maxBindings} bindings; partial graph`);
  const slice=sliceAncestorGraph(deep,4); assert.equal(slice.horses.size,31);assert.equal(slice.truncated,false);
  calls=0;returned=0;
  const shallow=await loadAncestorGraph(counted,1,4,512); assert.equal(shallow.horses.size,31);assert.equal(shallow.truncated,false);assert.equal(calls,1);assert.equal(returned,31);
  await db.exec('UPDATE horses SET is_active=0 WHERE id=2;');
  const visible=await loadAncestorGraph(counted,1,12,512);assert.equal(visible.horses.get(1).father_id,null);assert.equal(visible.horses.has(2),false);
});

const {passwordResetPage, readPasswordResetForm, requirePasswordResetOrigin}=require('../src/auth/passwordResetPage.ts');
const {withSecurityHeaders}=require('../src/security/responseHeaders.ts');
const token='a'.repeat(64), resetUrl=apiUrl+'/api/auth/recover/confirm';
const formRequest=(params,headers={})=>new Request(resetUrl,{method:'POST',body:new URLSearchParams(params),headers});
test('S02: reset page has no script/external assets, no cache and no referrer; invalid token cannot inject markup',async()=>{
 const req=new Request(resetUrl+'?token='+token);
 const r=withSecurityHeaders(passwordResetPage(token),req,{APP_ENV:'production'});
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('referrer-policy'),'no-referrer');assert.match(r.headers.get('content-security-policy'),/form-action 'self'/);
 const html=await r.text();assert.match(html,/method="post" action="\/api\/auth\/recover\/confirm"/);assert.ok(!/<script|https?:\/\//i.test(html));
 const invalid=passwordResetPage('<script>fake</script>');assert.equal(invalid.status,400);assert.ok(!(await invalid.text()).includes('<script>'));
});
test('S02: bounded form parser accepts matching input, rejects duplicates/mismatch without echoing passwords',async()=>{
 const password='Synthetic-Passphrase-123'; const valid={token,new_password:password,confirm_password:password};
 assert.deepEqual(await readPasswordResetForm(formRequest(valid)),{token,new_password:password});
 for(const params of [{...valid,confirm_password:'wrong'},[...Object.entries(valid),['new_password',password]],{...valid,new_password:'x'.repeat(513)}]){
  const r=await readPasswordResetForm(formRequest(params));assert.equal(r.status,400);assert.ok(!(await r.text()).includes(password));
 }
 await assert.rejects(readPasswordResetForm(formRequest({...valid,new_password:'x'.repeat(17000)})),{status:413});
});
test('S02: null origin allowed only for same-origin form navigation; foreign origins rejected',()=>{
 const data={token,new_password:'synthetic123',confirm_password:'synthetic123'};
 for(const headers of [{origin:apiUrl,'sec-fetch-site':'same-origin'},{origin:'null','sec-fetch-site':'same-origin','sec-fetch-mode':'navigate'}]) assert.doesNotThrow(()=>requirePasswordResetOrigin(formRequest(data,headers)));
 for(const headers of [{origin:'null','sec-fetch-site':'cross-site','sec-fetch-mode':'navigate'},{origin:'null','sec-fetch-site':'same-origin','sec-fetch-mode':'cors'},{origin:'null'},{origin:'https://foreign.example','sec-fetch-site':'same-origin'}]) assert.throws(()=>requirePasswordResetOrigin(formRequest(data,headers)),{status:403});
});
test('S06: proxy MIME spoof rejected and wrapper preserves locked-down CSP',async()=>{
 const r=await withFetch(async()=>new Response('<html>not an image</html>',{headers:{'content-type':'image/png'}}),()=>mediaProxyHandler(proxyUrl));assert.ok(r.status>=400);
 const wrapped=withSecurityHeaders(new Response('x'),new Request(apiUrl+'/api/media/proxy'),{APP_ENV:'production'});assert.match(wrapped.headers.get('content-security-policy'),/default-src 'none'; sandbox/);
});
