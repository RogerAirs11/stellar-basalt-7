import type { D1Database, D1PreparedStatement, D1Result } from "@cloudflare/workers-types";

// Optional SQLite accelerator. COALESCE short-circuits: a valid one-row counter
// never evaluates the full COUNT. Missing/invalid rows still get a live exact
// total, in the SAME batch as the visible page. Never cache totals or records.
export const PUBLIC_BROWSE_COUNT_SQL = `SELECT COALESCE(
  (SELECT horses FROM registry_serving_counts
   WHERE id=1 AND typeof(horses)='integer' AND horses BETWEEN 0 AND 9007199254740991),
  (SELECT COUNT(*) FROM horses WHERE deleted_at IS NULL AND is_active=1)
) AS count`;

const missingUntil = new WeakMap<D1Database, number>();

/** Only unfiltered SQLite pages opt in. Filtered and PostgreSQL requests retain
 * their original exact count. A missing optional table is negatively cached,
 * not a result; installation is retried after five minutes. Other errors must
 * propagate, not be disguised as a missing accelerator. */
export async function publicBrowseBatch(
  db: D1Database,
  rows: D1PreparedStatement,
  exactCount: D1PreparedStatement,
  useCounter: boolean,
): Promise<D1Result[]> {
  if (useCounter && (missingUntil.get(db) ?? 0) <= Date.now()) {
    try {
      return await db.batch([rows, db.prepare(PUBLIC_BROWSE_COUNT_SQL)]);
    } catch (error) {
      if (!/no such table:\s*(?:main\.)?registry_serving_counts\b/i.test(String(error))) throw error;
      missingUntil.set(db, Date.now() + 5 * 60 * 1000);
    }
  }
  return db.batch([rows, exactCount]);
}
