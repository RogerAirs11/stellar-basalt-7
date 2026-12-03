import { describe, expect, it, vi } from "vitest";
import { openLocalSqlite } from "../../src/db/localSqlite";
import { readPublicMeta } from "../../src/db/publicMeta";

describe("public meta optional capability caching and validation", () => {
  it("remembers missing table per database and retries after expiry", async () => {
    const a = openLocalSqlite(":memory:");
    const b = openLocalSqlite(":memory:");
    const prepare = vi.spyOn(a, "prepare");
    const other = vi.spyOn(b, "prepare");
    expect(await readPublicMeta(a)).toBeNull();
    expect(await readPublicMeta(a)).toBeNull();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(await readPublicMeta(b)).toBeNull();
    expect(other).toHaveBeenCalledTimes(1);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 300_001);
    try {
      expect(await readPublicMeta(a)).toBeNull();
      expect(prepare).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it("validates fresh fenced payload and rejects stale revisions or malformed fields", async () => {
    const db = openLocalSqlite(":memory:");
    await db.exec(
      "CREATE TABLE registry_public_meta_state(id INTEGER PRIMARY KEY,epoch TEXT,revision INTEGER,payload_revision INTEGER,audience_policy TEXT,payload_json TEXT)",
    );
    const epoch = "0123456789abcdef0123456789abcdef";
    const payload = {
      kind: "registry-public-meta",
      schemaVersion: "1.0.0",
      algorithmVersion: "1.0.0",
      audiencePolicy: "public-active-v1",
      epoch,
      revision: 3,
      generatedAt: "2026-12-03T12:00:00Z",
      stats: {
        horses: 90995,
        people: 24000,
        ownerLinks: 50000,
        breederLinks: 45000,
        importerLinks: 1200,
        passportReceiverLinks: 300,
        horsesWithBothParents: 80000,
        horsesWithDnaData: 15000,
        openQualityIssues: 120,
      },
      source: null,
    };
    await db
      .prepare("INSERT INTO registry_public_meta_state VALUES(1,?,3,3,'public-active-v1',?)")
      .bind(epoch, JSON.stringify(payload))
      .run();

    const snap = await readPublicMeta(db);
    expect(snap).not.toBeNull();
    expect(snap?.revision).toBe(3);
    expect(snap?.stats.horses).toBe(90995);

    // Trigger-style revision bump immediately invalidates cached payload
    await db.exec("UPDATE registry_public_meta_state SET revision=4 WHERE id=1");
    expect(await readPublicMeta(db)).toBeNull();

    // Schema errors are surfaced, not swallowed
    await db.exec("DROP TABLE registry_public_meta_state; CREATE TABLE registry_public_meta_state(id INTEGER PRIMARY KEY)");
    await expect(readPublicMeta(db)).rejects.toThrow();
  });
});
