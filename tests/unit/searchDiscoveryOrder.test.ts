import { describe, expect, it } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import { searchHorses } from "../../src/search/service";

/** Controlled network completion order; production discovery/admission/scoring
 * remain real. The existing real-SQLite recall corpus is the semantic gate. */
async function run(exactLast: boolean) {
  const hydration: number[] = [];
  let discoveryStarted = 0;
  const source = (sql: string) =>
    sql.includes("UNION") ? "exact"
      : sql.includes("horse_search_fts") ? (sql.includes("LIMIT 120") ? "phonetic" : "fts")
      : "trigram";
  const pending: Array<{ kind: string; finish: () => void }> = [];
  const db = {
    prepare(sql: string) {
      let binds: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) { binds = values; return statement; },
        async all() {
          if (sql.includes("WHERE h.id IN")) {
            const ids = binds.map(Number); hydration.push(...ids);
            // Same public name and score: ID is the final deterministic tie-break.
            return { results: [...ids].reverse().map(id => ({ id, name_latin: "alpha", name_native: null, register_no: null })) };
          }
          discoveryStarted++;
          const kind = source(sql);
          return new Promise(resolve => {
            pending.push({
              kind,
              finish: () => resolve({
                results: kind === "exact"
                  ? [{ id: 999 }]
                  : kind === "fts"
                    ? Array.from({ length: 160 }, (_, i) => ({ id: 1 + i }))
                    : kind === "phonetic"
                      ? Array.from({ length: 120 }, (_, i) => ({ id: 301 + i }))
                      : Array.from({ length: 160 }, (_, i) => ({ id: 161 + i })),
              }),
            });
            if (pending.length === 4) {
              const order = exactLast
                ? ["trigram", "phonetic", "fts", "exact"]
                : ["exact", "fts", "phonetic", "trigram"];
              for (const name of order) pending.find(p => p.kind === name)!.finish();
            }
          });
        },
      };
      return statement;
    },
  } as unknown as D1Database;
  const result = await searchHorses(db, "alpha", 50);
  return { hydration, result, discoveryStarted };
}

describe("parallel search discovery has deterministic bounded admission", () => {
  it("keeps exact candidates first even if all weaker sources finish earlier", async () => {
    const slow = await run(true), fast = await run(false);
    expect(slow.discoveryStarted).toBe(4); // exact + fts + phonetic + trigram all start before any resolves
    expect(slow.hydration).toEqual(fast.hydration);
    expect(slow.hydration).toHaveLength(260);
    expect(slow.hydration[0]).toBe(999);
    expect(slow.hydration.slice(1, 161)).toEqual(Array.from({ length: 160 }, (_, i) => i + 1));
    expect(slow.result).toEqual(fast.result);
    expect(slow.result.slice(0, 3).map(r => r.id)).toEqual([1, 2, 3]);
  });
});
