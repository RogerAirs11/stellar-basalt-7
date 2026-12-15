// Called only inside the existing loopback-only disposable PG parity gate.
// All sample tables are session temporary and dropped on transaction commit.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);

export async function checkPublicReads(sql, translate) {
  require('../../tools/lib/register-typescript.cjs');
  const {readPublicQuality}=require('../../src/db/publicQuality.ts');
  const {readPublicPeoplePage}=require('../../src/db/publicPeople.ts');
  const schema=readFileSync(new URL('../../ops/postgres/public-read-models.sql',import.meta.url),'utf8');
  await sql.begin(async tx=>{
    // Match the optional tables, without installing extensions or touching public.
    for(const table of ['registry_public_people_state','registry_public_people_stats']) {
      const spec=schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} (\\([\\s\\S]*?\\n\\));`));
      assert.ok(spec, `Missing ${table} definition`);
      await tx.unsafe(`CREATE TEMP TABLE ${table} ${spec[1]} ON COMMIT DROP`);
    }
    await tx.unsafe('CREATE TEMP TABLE horses (id integer PRIMARY KEY, is_active integer, deleted_at text) ON COMMIT DROP');
    await tx.unsafe('CREATE TEMP TABLE data_quality_issues (horse_id integer, severity text, issue_code text, resolved_at text) ON COMMIT DROP');
    await tx.unsafe(`INSERT INTO pg_temp.horses VALUES (1,1,NULL),(2,0,NULL),(3,1,'removed')`);
    await tx.unsafe(`INSERT INTO pg_temp.data_quality_issues VALUES (1,'warning','PUBLIC',NULL),(2,'warning','PRIVATE',NULL),
      (3,'error','REMOVED',NULL),(NULL,'info','GLOBAL',NULL),(1,'info','RESOLVED','done')`);
    let statements=0;
    const db={prepare(text){
      const stmt={args:[],bind(...args){stmt.args=args;return stmt;},async all(){
        statements++;
        return {success:true,results:await tx.unsafe(translate(text),stmt.args)};
      }};
      return stmt;
    }};
    const before=await readPublicQuality(db);
    assert.equal(before.openIssues,2);
    assert.deepEqual(before.topIssueCodes.map(x=>x.value),['GLOBAL','PUBLIC']);
    await tx.unsafe('UPDATE pg_temp.horses SET is_active=0 WHERE id=1');
    const after=await readPublicQuality(db);
    assert.equal(after.openIssues,1);
    assert.deepEqual(after.topIssueCodes,[{value:'GLOBAL',count:1}]);
    await tx.unsafe(`INSERT INTO pg_temp.registry_public_people_state(id,epoch,revision,ready_revision,audience_policy) VALUES(1,repeat('a',32),1,1,'public-active-v1')`);
    await tx.unsafe(`INSERT INTO pg_temp.registry_public_people_stats(person_id,has_name,name_latin,breeder_count) VALUES (1,1,'Fixture',1)`);
    const matches=await readPublicPeoplePage(db,'%fixture%',true,25,0);
    assert.equal(matches?.length,1);assert.equal(Number(matches[0].id),1);
    const empty=await readPublicPeoplePage(db,null,false,25,20);
    assert.equal(empty?.length,0);
    await tx.unsafe('UPDATE pg_temp.registry_public_people_state SET revision=2');
    assert.equal(await readPublicPeoplePage(db,null,false,25,0),null);
    assert.equal(statements,5);
  });
  console.log('Public reads: quality visibility, people page, ready-empty and withdrawal passed on disposable PostgreSQL.');
}
