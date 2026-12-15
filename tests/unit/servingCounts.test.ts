import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { servingCounts, databaseReadMemo } from "../../src/db/servingCounts";
import { openLocalSqlite } from "../../src/db/localSqlite";
import { openRealDatabase } from "../helpers/realDatabase";
import { routeApi } from "../../src/api/routes";
import type { D1Database } from "@cloudflare/workers-types";

const install = readFileSync(new URL("../../ops/d1/serving-counts.sql", import.meta.url), "utf8");
async function minimal() {
  const db = openLocalSqlite(":memory:");
  await db.exec(`CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active INTEGER,deleted_at TEXT);
    CREATE TABLE horse_search_source(horse_id INTEGER PRIMARY KEY REFERENCES horses(id) ON DELETE CASCADE);
    INSERT INTO horses VALUES(1,1,NULL),(2,0,NULL),(3,1,'withdrawn');
    INSERT INTO horse_search_source VALUES(1),(2),(3);`);
  return db;
}

describe("serving counters and DB-scoped request coalescing", () => {
  it("reads a single maintained row and reflects withdrawal immediately", async () => {
    const db = await minimal(); await db.exec(install);
    expect(await servingCounts(db)).toEqual({ horses: 1, searchRows: 1, source: "maintained" });
    await db.exec("UPDATE horses SET is_active=0 WHERE id=1");
    expect(await servingCounts(db)).toEqual({ horses: 0, searchRows: 0, source: "maintained" });
    const plan = await db.prepare("EXPLAIN QUERY PLAN SELECT horses,search_rows FROM registry_serving_counts WHERE id=1").all<{ detail: string }>();
    expect(plan.results.map(r => r.detail).join()).toContain("INTEGER PRIMARY KEY");
  });

  it("uses exact fallback counts without an optional installation", async () => {
    expect(await servingCounts(await minimal())).toEqual({ horses: 1, searchRows: 1, source: "measured" });
  });

  it("rejects invalid or null counter state instead of inventing zero", async () => {
    const db = await minimal();
    await db.exec("CREATE TABLE registry_serving_counts(id INTEGER PRIMARY KEY,horses,search_rows); INSERT INTO registry_serving_counts VALUES(1,NULL,'NaN')");
    expect(await servingCounts(db)).toEqual({ horses: 1, searchRows: 1, source: "measured" });
  });

  it("coalesces a burst, isolates DBs, expires from success time, and evicts rejection", async () => {
    const memo = databaseReadMemo<number>(50);
    const a = {} as D1Database, b = {} as D1Database;
    let resolve!: (value: number) => void;
    const load = vi.fn(() => new Promise<number>(r => { resolve = r; }));
    const burst = Array.from({ length: 40 }, () => memo(a, load));
    await Promise.resolve(); expect(load).toHaveBeenCalledTimes(1);
    resolve(17); expect(await Promise.all(burst)).toEqual(Array(40).fill(17));
    expect(await memo(b, async () => 21)).toBe(21);
    expect(await memo(a, async () => 99)).toBe(17);
    const now = Date.now(); const clock = vi.spyOn(Date, "now").mockReturnValue(now + 100);
    try {
      await expect(memo(a, async () => { throw Error("transient"); })).rejects.toThrow("transient");
      expect(await memo(a, async () => 22)).toBe(22);
    } finally { clock.mockRestore(); }
  });

  it("health reports current maintained counts and marks a mismatched analytics summary stale", async () => {
    const db = await openRealDatabase();
    await db.exec("INSERT INTO horses(id,name_latin) VALUES(1,'synthetic'); INSERT INTO horse_search_source(horse_id) VALUES(1)");
    await db.exec(install);
    // Give the decoder every required counter so this exercises a genuine
    // parity mismatch, not the separate malformed-summary path below.
    const payload = JSON.stringify({ runtimeSummary: { stats: { horses: 999, searchRows: 999, people: 0, openQualityIssues: 0 } } });
    await db.prepare(`INSERT INTO analytics_snapshots(key,schema_version,algorithm_version,source_revision,source_horse_count,generated_at,payload_json)
      VALUES('registry-runtime','test','test','fixture',999,CURRENT_TIMESTAMP,?)`).bind(payload).run();
    await db.exec("UPDATE registry_state SET analytics_stale=0,analytics_source_revision='fixture'");
    const response = await routeApi(new Request("https://registry.test/api/health"), { DB: db, APP_ENV: "production" } as Env);
    const body = await response.json() as Record<string, unknown>;
    expect(body.horses).toBe(1); expect(body.searchRows).toBe(1);
    expect(body.snapshotStale).toBe(true); expect(body.analyticsReady).toBe(false);
    expect(body.analyticsCountParity).toBe(false); expect(body.countsSource).toBe("maintained");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const metaResponse = await routeApi(new Request("https://registry.test/api/platform/meta"), { DB: db, APP_ENV: "production" } as Env);
    const meta = await metaResponse.json() as { stats: { horses: number }; snapshotStale: boolean; health: { horses: number; snapshotStale: boolean } };
    expect(meta.stats.horses).toBe(1); expect(meta.health.horses).toBe(1);
    expect(meta.snapshotStale).toBe(true); expect(meta.health.snapshotStale).toBe(true);
    expect(metaResponse.headers.get("x-registry-snapshot-stale")).toBe("1");

    await db.prepare("UPDATE analytics_snapshots SET payload_json=? WHERE key='registry-runtime'")
      .bind(JSON.stringify({runtimeSummary:{stats:{horses:1,searchRows:1}}})).run();
    const malformed = await routeApi(new Request('https://registry.test/api/health'), {DB:db, APP_ENV:'production'} as Env);
    expect(await malformed.json()).toMatchObject({horses:1,searchRows:1,analyticsCountParity:null,analyticsReady:false,snapshotStale:true});
  });
});
