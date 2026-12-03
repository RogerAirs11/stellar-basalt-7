import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { openLocalSqlite } from "../../src/db/localSqlite";
import { PUBLIC_RACING_COUNT_SQL, publicRacingBrowseBatch } from "../../src/db/publicRacing";

const PUBLIC_RACING_SQL = readFileSync("ops/d1/public-racing.sql", "utf8");

describe("public racing optional counter and trigger fencing", () => {
  it("falls back to exact count and negatively caches missing table per database", async () => {
    const a = openLocalSqlite(":memory:");
    const b = openLocalSqlite(":memory:");
    await a.exec("CREATE TABLE racing_races(race_id TEXT PRIMARY KEY); INSERT INTO racing_races VALUES('r1'),('r2');");
    await b.exec("CREATE TABLE racing_races(race_id TEXT PRIMARY KEY); INSERT INTO racing_races VALUES('r1');");

    const prepareA = vi.spyOn(a, "prepare");
    const prepareB = vi.spyOn(b, "prepare");

    const [c1] = await publicRacingBrowseBatch(
      a,
      a.prepare("SELECT COUNT(*) AS total FROM racing_races"),
      a.prepare("SELECT race_id FROM racing_races ORDER BY race_id"),
      true,
    );
    expect((c1.results[0] as { total: number }).total).toBe(2);

    const [c2] = await publicRacingBrowseBatch(
      a,
      a.prepare("SELECT COUNT(*) AS total FROM racing_races"),
      a.prepare("SELECT race_id FROM racing_races ORDER BY race_id"),
      true,
    );
    expect((c2.results[0] as { total: number }).total).toBe(2);
    expect(prepareA).toHaveBeenCalledWith(PUBLIC_RACING_COUNT_SQL);
    expect(prepareA.mock.calls.filter(([s]) => s === PUBLIC_RACING_COUNT_SQL)).toHaveLength(1);

    const [cb] = await publicRacingBrowseBatch(
      b,
      b.prepare("SELECT COUNT(*) AS total FROM racing_races"),
      b.prepare("SELECT race_id FROM racing_races ORDER BY race_id"),
      true,
    );
    expect((cb.results[0] as { total: number }).total).toBe(1);
    expect(prepareB.mock.calls.filter(([s]) => s === PUBLIC_RACING_COUNT_SQL)).toHaveLength(1);
  });

  it("maintains exact total_races across inserts and deletes via triggers", async () => {
    const db = openLocalSqlite(":memory:");
    await db.exec("CREATE TABLE racing_races(race_id TEXT PRIMARY KEY); INSERT INTO racing_races VALUES('r1'),('r2');");
    await db.exec(PUBLIC_RACING_SQL);

    const readCount = async () => {
      const [res] = await publicRacingBrowseBatch(
        db,
        db.prepare("SELECT COUNT(*) AS total FROM racing_races"),
        db.prepare("SELECT race_id FROM racing_races"),
        true,
      );
      return Number((res.results[0] as { total: number }).total);
    };

    expect(await readCount()).toBe(2);
    await db.exec("INSERT INTO racing_races VALUES('r3')");
    expect(await readCount()).toBe(3);
    await db.exec("DELETE FROM racing_races WHERE race_id='r1'");
    expect(await readCount()).toBe(2);
  });
});
