import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { openRealDatabase } from "../helpers/realDatabase";
import { routeApi } from "../../src/api/routes";
import { readPublicFacets, PUBLIC_FACET_READ_SQL } from "../../src/db/publicFacets";
import type { D1Database } from "@cloudflare/workers-types";
const install = readFileSync(new URL("../../ops/d1/public-facets.sql", import.meta.url), "utf8");
const publish = readFileSync(new URL("../../ops/d1/public-facets-publish.sql", import.meta.url), "utf8");
async function setup() {
  const db = await openRealDatabase();
  await db.exec(`INSERT INTO horses(id,name_latin,is_active,breed_desc,sex_desc,birth_year) VALUES
    (17901,'Public A',1,'Arabian','Female',2000),(17902,'Public B',1,'Caspian','Male',2010),
    (17903,'WITHHELD',0,'WITHHELD-BREED','WITHHELD-SEX',1900);
    INSERT INTO horses(id,name_latin,deleted_at,breed_desc) VALUES(17904,'DELETED','withdrawn','DELETED-BREED');`);
  await db.exec(install); return db;
}
async function facets(db: D1Database) {
  const response = await routeApi(new Request("https://registry.test/api/registry/facets"), { DB: db, APP_ENV: "production" } as Env);
  expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toContain("no-store");
  return await response.json() as Record<string, any>;
}
async function unavailable(db: D1Database) {
  const response = await routeApi(new Request("https://registry.test/api/registry/facets"), { DB: db, APP_ENV: "production" } as Env);
  expect(response.status).toBe(503); expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("retry-after")).toBe("120");
  const body=await response.json() as Record<string,any>;expect(body.error.code).toBe("public_facets_unavailable");expect(body.breeds).toBeUndefined();return body;
}
async function seed(db: D1Database) {
  const live = { breeds:[{value:"Arabian",count:1},{value:"Caspian",count:1}], sexes:[{value:"Female",count:1},{value:"Male",count:1}], places:[],colors:[],mainStrains:[],importedFrom:[],decades:[{value:2010,count:1},{value:2000,count:1}],lifecycle:[{value:"active",count:2}],flags:["imported","sport","stallion","sport_card"].map(value=>({value,count:0})) };
  const state = await db.prepare("SELECT epoch,revision FROM registry_public_facet_state WHERE id=1").first<{epoch:string; revision:number}>();
  const envelope = { kind:"registry-public-facets", audiencePolicy:"public-active-v1", schemaVersion:"1.0.0", algorithmVersion:"1.0.0",
    ...state, publicHorseCount:2, generatedAt:"2026-12-01T00:00:00Z", contentSha256:"784b912ba1f763af0748a9163b7ba77c92d19dc4bc4e3c15c8234b929c4085be", publicProjectionSha256:"b".repeat(64),
    facets:live };
  const triggerRows = await db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger'").all<{name:string;sql:string}>();
  const ddl=Object.fromEntries(triggerRows.results.map(r=>[r.name,r.sql]));
  const result = await db.prepare(publish).bind(JSON.stringify(envelope), state!.revision,"public-active-v1",state!.epoch,state!.revision,
    ddl.public_facets_insert,ddl.public_facets_delete,ddl.public_facets_update).run();
  expect(result.meta.changes).toBe(1); return envelope;
}

describe("separately fenced public-only facets",()=>{
  it("serves a current public envelope with one PK read and no grouping scans",async()=>{
    const db=await setup(); const envelope=await seed(db); const prepare=vi.spyOn(db,"prepare");
    const body=await facets(db);
    expect(body).toMatchObject({...envelope.facets,snapshotStale:false,snapshotSource:"public-facets",audiencePolicy:"public-active-v1",facetRevision:0});
    expect(JSON.stringify(body)).not.toMatch(/WITHHELD|DELETED/);
    expect(prepare.mock.calls.map(([sql])=>sql)).toEqual([PUBLIC_FACET_READ_SQL]);
  });
  it("revokes labels immediately on withdrawal without expensive visitor scans",async()=>{
    const db=await setup();await seed(db);await db.exec("UPDATE horses SET is_active=0 WHERE id=17901");
    expect(await readPublicFacets(db)).toBeNull();const body=await unavailable(db);
    expect(body.snapshotSource).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/Arabian|WITHHELD|DELETED/);
  });
  it("detects same-count facet edits without relying on the old canonical revision",async()=>{
    const db=await setup();await seed(db);await db.exec("UPDATE horses SET color_desc='New color' WHERE id=17901");
    expect(await readPublicFacets(db)).toBeNull();await unavailable(db);
    expect(await db.prepare("SELECT canonical_revision FROM registry_state WHERE id=1").first("canonical_revision")).toBe(0);
  });
  it("does not trust a legacy broad runtime summary even if its stale bit is zero",async()=>{
    const db=await setup();
    await db.prepare(`INSERT INTO analytics_snapshots(key,schema_version,algorithm_version,source_revision,source_horse_count,generated_at,payload_json)
      VALUES('registry-runtime','old','old','old',2,CURRENT_TIMESTAMP,?)`).bind(JSON.stringify({runtimeSummary:{facets:{breeds:[{value:"WITHHELD-BREED",count:99}]}}})).run();
    await db.exec("UPDATE registry_state SET analytics_stale=0,analytics_source_revision='old'");
    const body=await unavailable(db);expect(JSON.stringify(body)).not.toContain("WITHHELD");
  });
  it.each(["policy","revision","kind","json","shape","total","unknown-key","label","digest"])("rejects invalid envelope %s",async mutation=>{
    const db=await setup(),p=await seed(db) as Record<string,any>;
    if(mutation==="policy")p.audiencePolicy="all-horses";
    if(mutation==="revision")p.revision=99;
    if(mutation==="label")p.facets.breeds[0].value="WITHHELD-BREED";
    if(mutation==="digest")p.contentSha256="0".repeat(64);
    if(mutation==="kind")p.kind="registry-public-facets-candidate";
    if(mutation==="shape")p.facets.breeds=[{value:"Impossible",count:-1}];
    if(mutation==="total")p.publicHorseCount=1;
    if(mutation==="unknown-key")p.facets.privateRows=[{value:"SECRET",count:1}];
    await db.prepare("UPDATE registry_public_facet_state SET payload_json=? WHERE id=1").bind(mutation==="json"?"{invalid":JSON.stringify(p)).run();
    expect(await readPublicFacets(db)).toBeNull();await unavailable(db);
  });
  it("projects only allowed fields, not arbitrary envelope or facet-row properties",async()=>{
    const db=await setup(),p=await seed(db) as Record<string,any>;p.privateRecord="SECRET";p.facets.breeds[0].privateRecord="SECRET";
    await db.prepare("UPDATE registry_public_facet_state SET payload_json=? WHERE id=1").bind(JSON.stringify(p)).run();
    expect(JSON.stringify(await facets(db))).not.toContain("SECRET");
  });
  it("skips the SQLite-only installation on the PostgreSQL adapter path",async()=>{
    const db=await setup();Object.assign(db,{__horseDbProvider:"supabase"});const prepare=vi.spyOn(db,"prepare");
    expect(await readPublicFacets(db)).toBeNull();expect(prepare).not.toHaveBeenCalled();
  });
  it("does not mask unrelated database failures as successful cache misses",async()=>{
    const db=await setup();vi.spyOn(db,"prepare").mockImplementationOnce(()=>{throw Error("D1 overloaded");});
    await expect(readPublicFacets(db)).rejects.toThrow("D1 overloaded");
  });
});
