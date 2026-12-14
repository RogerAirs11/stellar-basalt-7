import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { openRealDatabase } from "../helpers/realDatabase";
import { routeApi } from "../../src/api/routes";
import { PUBLIC_BROWSE_COUNT_SQL } from "../../src/db/publicBrowseBatch";
import type { D1Database } from "@cloudflare/workers-types";

const install = readFileSync(new URL("../../ops/d1/serving-counts.sql", import.meta.url), "utf8");
async function setup(accelerator = true) {
  const db = await openRealDatabase();
  await db.exec(`INSERT INTO horses(id,name_latin,is_active,deleted_at,sex_desc) VALUES
    (16701,'Visible A',1,NULL,'Female'),(16702,'Visible B',1,NULL,'Male'),
    (16703,'WITHHELD',0,NULL,'Female'),(16704,'DELETED',1,'withdrawn','Female');`);
  if (accelerator) await db.exec(install);
  return db;
}
async function browse(db: D1Database, query = "") {
  const response = await routeApi(new Request(`https://registry.test/api/horses${query}`), { DB: db, APP_ENV: "production" } as Env);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const body = await response.json() as { rows: { id: number }[]; total: number; nextOffset: number | null; previousOffset: number | null };
  expect(JSON.stringify(body)).not.toMatch(/WITHHELD|DELETED/);
  return body;
}

describe('public browse cursor contract', () => {
  it('uses the actual public projection, avoids counts and excludes withdrawn parents on both pages', async () => {
    const db = await setup(false);
    await db.exec("UPDATE horses SET father_id=16703, microchip_no='900000000016701' WHERE id=16701");
    const prepare = vi.spyOn(db, 'prepare');
    const env = { DB: db, APP_ENV: 'test', REGISTRY_CURSOR_SECRET: 'synthetic-fixture-only-'.repeat(3) } as Env;
    const request = (suffix: string) => routeApi(new Request('https://registry.test/api/horses?pageMode=cursor-v1&limit=1'+suffix),env);
    const first = await request('');
    expect(first.headers.get('cache-control')).toContain('no-store');
    const body = await first.json() as {nextCursor:string};
    expect(body).toMatchObject({rows:[{id:16701,father_id:null}],total:null,totalKind:'unknown',hasMore:true});
    expect(JSON.stringify(body)).not.toMatch(/WITHHELD|microchip_no|900000000016701/);
    const last = await (await request('&cursor='+body.nextCursor)).json();
    expect(last).toMatchObject({rows:[{id:16702}],hasMore:false,nextCursor:null});
    expect(prepare.mock.calls).toHaveLength(4);
    for(const [sql] of prepare.mock.calls) expect(sql).not.toMatch(/\bOFFSET\b|COUNT\s*\(/i);
    const filtered = await (await request('&sex=male')).json();
    expect(filtered).toMatchObject({rows:[{id:16702}],hasMore:false});
  });
});

describe("public browse live transactional totals", () => {
  it("keeps paging, ordering and deep-page totals correct without old analytics", async () => {
    const db = await setup(), prepare = vi.spyOn(db, "prepare");
    expect(await browse(db, "?limit=1")).toMatchObject({ rows: [{ id: 16701 }], total: 2, nextOffset: 1, previousOffset: null });
    expect(await browse(db, "?limit=1&offset=1&sort=id&dir=asc")).toMatchObject({ rows: [{ id: 16702 }], total: 2, nextOffset: null, previousOffset: 0 });
    expect(await browse(db, "?sort=id&dir=desc&limit=1")).toMatchObject({ rows: [{ id: 16702 }], total: 2 });
    expect(await browse(db, "?offset=10000")).toMatchObject({ rows: [], total: 2, nextOffset: null });
    expect(prepare.mock.calls.filter(([sql]) => sql === PUBLIC_BROWSE_COUNT_SQL)).toHaveLength(4);
  });

  it("reflects withdrawal, activation, deletion, restoration and insert on the next request", async () => {
    const db = await setup();
    expect((await browse(db)).total).toBe(2);
    for (const [sql, total] of [
      ["UPDATE horses SET is_active=0 WHERE id=16701", 1],
      ["UPDATE horses SET is_active=1 WHERE id=16703", 2],
      ["UPDATE horses SET name_latin='Activated' WHERE id=16703", 2],
      ["UPDATE horses SET deleted_at='withdrawn' WHERE id=16702", 1],
      ["UPDATE horses SET deleted_at=NULL WHERE id=16702", 2],
      ["INSERT INTO horses(id,name_latin) VALUES(16705,'New visible')", 3],
      ["DELETE FROM horses WHERE id=16705", 2],
    ] as const) {
      // Rename the formerly private fixture BEFORE it becomes visible.
      if (sql.includes("is_active=1 WHERE id=16703")) await db.exec("UPDATE horses SET name_latin='Activated' WHERE id=16703");
      await db.exec(sql); const body = await browse(db); expect(body.total).toBe(total); expect(body.rows).toHaveLength(total);
    }
  });

  it("retains exact filtered totals rather than substituting the whole-book count", async () => {
    const db = await setup(), prepare = vi.spyOn(db, "prepare");
    expect(await browse(db, "?sex=Female")).toMatchObject({ rows: [{ id: 16701 }], total: 1, nextOffset: null });
    expect(await browse(db, "?id=16703")).toMatchObject({ rows: [], total: 0 });
    expect(await browse(db, "?lifecycle=inactive")).toMatchObject({ rows: [], total: 0 });
    expect(await browse(db, "?hasSire=1")).toMatchObject({ rows: [], total: 0 });
    expect(await browse(db, "?filter=id:16702")).toMatchObject({ rows: [{ id: 16702 }], total: 1 });
    expect(prepare.mock.calls.some(([sql]) => sql === PUBLIC_BROWSE_COUNT_SQL)).toBe(false);
  });

  it("preserves exact next-request totals on installations without the optional table", async () => {
    const db = await setup(false);
    expect((await browse(db)).total).toBe(2);
    await db.exec("UPDATE horses SET is_active=0 WHERE id=16701");
    expect(await browse(db)).toMatchObject({ rows: [{ id: 16702 }], total: 1, nextOffset: null });
  });
});
