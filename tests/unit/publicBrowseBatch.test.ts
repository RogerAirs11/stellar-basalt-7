import { describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import { publicBrowseBatch, PUBLIC_BROWSE_COUNT_SQL } from "../../src/db/publicBrowseBatch";
import { openLocalSqlite } from "../../src/db/localSqlite";
import { compileRegistryQuery } from "../../src/registry/query";

async function fixture() {
  const db = openLocalSqlite(":memory:");
  await db.exec(`CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active INTEGER,deleted_at TEXT);
    INSERT INTO horses VALUES(1,1,NULL),(2,0,NULL),(3,1,'withdrawn');`);
  return db;
}
async function page(db: D1Database, useCounter = true) {
  const result = await publicBrowseBatch(db,
    db.prepare("SELECT id FROM horses WHERE deleted_at IS NULL AND is_active=1 ORDER BY id"),
    db.prepare("SELECT COUNT(*) AS count FROM horses WHERE deleted_at IS NULL AND is_active=1"), useCounter);
  return { ids: result[0].results.map(r => (r as { id: number }).id), total: (result[1].results[0] as { count: number }).count };
}

describe("public browse count accelerator", () => {
  it("uses one batched counter read, including zero, and does not memoize totals", async () => {
    const db = await fixture();
    await db.exec("CREATE TABLE registry_serving_counts(id INTEGER PRIMARY KEY,horses); INSERT INTO registry_serving_counts VALUES(1,1)");
    const batch = vi.spyOn(db, "batch");
    expect(await page(db)).toEqual({ ids: [1], total: 1 });
    expect(batch).toHaveBeenCalledTimes(1); expect(batch.mock.calls[0][0]).toHaveLength(2);
    await db.exec("UPDATE horses SET is_active=0; UPDATE registry_serving_counts SET horses=0");
    expect(await page(db)).toEqual({ ids: [], total: 0 });
    await db.exec("INSERT INTO horses VALUES(4,1,NULL); UPDATE registry_serving_counts SET horses=1");
    expect(await page(db)).toEqual({ ids: [4], total: 1 });
  });

  it.each([null, -1, 1.5, "invalid", 9007199254740992])("falls back exactly for invalid counter %s", async value => {
    const db = await fixture();
    await db.exec("CREATE TABLE registry_serving_counts(id INTEGER PRIMARY KEY,horses)");
    await db.prepare("INSERT INTO registry_serving_counts VALUES(1,?)").bind(value).run();
    expect(await page(db)).toEqual({ ids: [1], total: 1 });
    await db.exec("UPDATE horses SET is_active=1 WHERE id=2");
    expect(await page(db)).toEqual({ ids: [1, 2], total: 2 });
  });

  it("uses a live exact count for an absent counter row", async () => {
    const db = await fixture(); await db.exec("CREATE TABLE registry_serving_counts(id INTEGER PRIMARY KEY,horses)");
    expect(await page(db)).toEqual({ ids: [1], total: 1 });
  });

  it("caches only table absence, isolates DBs, retries installation and never caches a fallback total", async () => {
    const db = await fixture(), batch = vi.spyOn(db, "batch");
    expect(await page(db)).toEqual({ ids: [1], total: 1 }); expect(batch).toHaveBeenCalledTimes(2);
    await db.exec("UPDATE horses SET is_active=1 WHERE id=2");
    expect(await page(db)).toEqual({ ids: [1, 2], total: 2 }); expect(batch).toHaveBeenCalledTimes(3);
    await db.exec("CREATE TABLE registry_serving_counts(id INTEGER PRIMARY KEY,horses); INSERT INTO registry_serving_counts VALUES(1,2)");
    const other = await fixture(); const otherBatch = vi.spyOn(other, "batch");
    await page(other); expect(otherBatch).toHaveBeenCalledTimes(2);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 300001);
    try { await page(db); expect(batch).toHaveBeenCalledTimes(4); }
    finally { clock.mockRestore(); }
  });

  it("does not probe optional SQLite tables when disabled (filtered or PostgreSQL path)", async () => {
    const db = await fixture(), prepare = vi.spyOn(db, "prepare");
    expect(await page(db, false)).toEqual({ ids: [1], total: 1 });
    expect(prepare.mock.calls.some(([sql]) => sql === PUBLIC_BROWSE_COUNT_SQL)).toBe(false);
  });

  it("propagates unrelated failures without retry or masking them", async () => {
    const db = await fixture(), batch = vi.spyOn(db, "batch").mockRejectedValueOnce(Error("D1 overloaded"));
    await expect(page(db)).rejects.toThrow("D1 overloaded"); expect(batch).toHaveBeenCalledTimes(1);
    batch.mockRejectedValueOnce(Error("no such table: unrelated_projection"));
    await expect(page(db)).rejects.toThrow("unrelated_projection"); expect(batch).toHaveBeenCalledTimes(2);
  });

  it.each(["", "?limit=1&offset=10000", "?sort=name&dir=desc&lang=fa", "?sex=", "?filter=%20"])("recognizes unrestricted query %s", query => {
    expect(compileRegistryQuery(new URL(`https://registry.test/api/horses${query}`)).hasFilters).toBe(false);
  });
  it.each(["sex=Female", "filter=id:1", "hasSire=1", "hasDam=0", "parentageKnown=1", "hasVerifiedDoc=1", "sire=Alpha", "dam=Alpha"])("does not substitute a global count for %s", query => {
    expect(compileRegistryQuery(new URL(`https://registry.test/api/horses?${query}`)).hasFilters).toBe(true);
  });
});
