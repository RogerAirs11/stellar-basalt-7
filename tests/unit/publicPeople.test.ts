import { describe, expect, it, vi } from "vitest";
import { openLocalSqlite } from "../../src/db/localSqlite";
import { readPublicPeopleReady } from "../../src/db/publicPeople";

describe("public people optional capability caching and fencing", () => {
  it("remembers missing table per database and retries after expiry", async () => {
    const a = openLocalSqlite(":memory:");
    const b = openLocalSqlite(":memory:");
    const prepare = vi.spyOn(a, "prepare");
    const other = vi.spyOn(b, "prepare");
    expect(await readPublicPeopleReady(a)).toBe(false);
    expect(await readPublicPeopleReady(a)).toBe(false);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(await readPublicPeopleReady(b)).toBe(false);
    expect(other).toHaveBeenCalledTimes(1);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 300_001);
    try {
      expect(await readPublicPeopleReady(a)).toBe(false);
      expect(prepare).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it("returns true only when ready_revision matches revision under public-active-v1", async () => {
    const db = openLocalSqlite(":memory:");
    await db.exec(
      "CREATE TABLE registry_public_people_state(id INTEGER PRIMARY KEY,epoch TEXT,revision INTEGER,ready_revision INTEGER,audience_policy TEXT,updated_at TEXT)",
    );
    await db.exec(
      "INSERT INTO registry_public_people_state VALUES(1,'0123456789abcdef0123456789abcdef',2,2,'public-active-v1','2026-12-03T12:00:00Z')",
    );
    expect(await readPublicPeopleReady(db)).toBe(true);

    // Revision bump immediately invalidates readiness
    await db.exec("UPDATE registry_public_people_state SET revision=3 WHERE id=1");
    expect(await readPublicPeopleReady(db)).toBe(false);

    // Schema error propagates instead of silently returning false
    await db.exec("DROP TABLE registry_public_people_state; CREATE TABLE registry_public_people_state(id INTEGER PRIMARY KEY)");
    await expect(readPublicPeopleReady(db)).rejects.toThrow();
  });
});
