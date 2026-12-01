import { describe, expect, it } from "vitest";
import { openLocalSqlite } from "../../src/db/localSqlite";
import { RACING_VISIBLE_RESULT_SQL } from "../../src/api/modules/racingVisibility";
import { sqliteSqlToPostgres } from "../../src/db/sqliteSqlToPostgres";

const oldPredicate = `(rr.registry_horse_id IS NULL OR rr.registry_horse_id='' OR EXISTS(
  SELECT 1 FROM horses visible_horse WHERE CAST(visible_horse.id AS TEXT)=rr.registry_horse_id
  AND visible_horse.deleted_at IS NULL AND visible_horse.is_active=1))`;

async function fixture() {
  const db = openLocalSqlite(":memory:");
  await db.exec(`
    CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active INTEGER NOT NULL,deleted_at TEXT);
    CREATE TABLE racing_results(racehorse_id TEXT PRIMARY KEY,race_id TEXT,registry_horse_id TEXT);
    CREATE INDEX fixture_race ON racing_results(race_id);
    INSERT INTO horses VALUES(1,1,NULL),(2,0,NULL),(3,1,'2026-01-01'),(0,1,NULL),(-1,1,NULL),
      (9223372036854775807,1,NULL),(-9223372036854775808,1,NULL);
  `);
  return db;
}

describe("racing visibility: exact identity without full-book scans", () => {
  it("uses the horse primary key inside the correlated visibility check", async () => {
    const db = await fixture();
    const plan = await db.prepare(`EXPLAIN QUERY PLAN SELECT racehorse_id FROM racing_results rr
      WHERE rr.race_id=? AND ${RACING_VISIBLE_RESULT_SQL}`).bind("fixture-race").all<{ detail: string }>();
    const details = plan.results!.map(x => x.detail);
    expect(details.some(x => /SEARCH visible_horse USING INTEGER PRIMARY KEY/.test(x))).toBe(true);
    expect(details.some(x => /SCAN visible_horse/.test(x))).toBe(false);
  });

  it("matches the old visibility result for canonical, absent, hidden and malformed links", async () => {
    const db = await fixture();
    const ids: Array<string | null> = [null, "", "1", "0", "-1", "2", "3", "9999", "01", "+1", " 1", "1 ", "1.0", "1e0",
      "1abc", "-", "--1", "1-", "abc", "9223372036854775807", "-9223372036854775808",
      "9223372036854775808", "-9223372036854775809", "999999999999999999999999999999", "۰۱", "1\n"];
    await db.batch(ids.map((id, i) => db.prepare("INSERT INTO racing_results VALUES(?,?,?)").bind(String(i), "fixture-race", id)));
    const old = await db.prepare(`SELECT racehorse_id FROM racing_results rr WHERE ${oldPredicate} ORDER BY racehorse_id`).all();
    const fixed = await db.prepare(`SELECT racehorse_id FROM racing_results rr WHERE ${RACING_VISIBLE_RESULT_SQL} ORDER BY racehorse_id`).all();
    expect(fixed.results).toEqual(old.results);
    expect(fixed.results).toHaveLength(7); // NULL, empty, 1, 0, -1, signed int64 endpoints.
  });

  it("rechecks withdrawal immediately rather than caching a visible identity", async () => {
    const db = await fixture();
    await db.prepare("INSERT INTO racing_results VALUES('withdrawal','fixture-race','1')").run();
    const query = () => db.prepare(`SELECT racehorse_id FROM racing_results rr WHERE ${RACING_VISIBLE_RESULT_SQL}`).all();
    expect((await query()).results).toHaveLength(1);
    await db.prepare("UPDATE horses SET is_active=0 WHERE id=1").run();
    expect((await query()).results).toHaveLength(0);
  });

  it("translates without regex-only syntax or dialect-specific numeric coercion", () => {
    const translated = sqliteSqlToPostgres(`SELECT racehorse_id FROM racing_results rr WHERE ${RACING_VISIBLE_RESULT_SQL}`);
    expect(translated).toContain("AS BIGINT");
    expect(translated).toContain("visible_horse.id=");
    expect(translated).not.toMatch(/GLOB|TRY_CAST|REGEXP/);
  });
});
