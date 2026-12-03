import type { D1Database, D1PreparedStatement, D1Result } from "@cloudflare/workers-types";
import { isSupabaseD1Database } from "./supabaseCompat";

// Optional SQLite accelerator. COALESCE short-circuits: a valid one-row counter
// never evaluates the full COUNT(*). Missing/invalid rows fall back to the exact
// live count in the SAME batch as the visible page.
export const PUBLIC_RACING_COUNT_SQL = `SELECT COALESCE(
  (SELECT total_races FROM registry_public_racing_state
   WHERE id=1 AND typeof(total_races)='integer' AND total_races BETWEEN 0 AND 9007199254740991),
  (SELECT COUNT(*) FROM racing_races)
) AS total`;

const missingUntil = new WeakMap<D1Database, number>();

export async function publicRacingBrowseBatch(
  db: D1Database,
  exactCount: D1PreparedStatement,
  rows: D1PreparedStatement,
  useCounter: boolean,
): Promise<D1Result[]> {
  if (useCounter && !isSupabaseD1Database(db) && (missingUntil.get(db) ?? 0) <= Date.now()) {
    try {
      return await db.batch([db.prepare(PUBLIC_RACING_COUNT_SQL), rows]);
    } catch (error) {
      if (!/no such table:\s*(?:main\.)?registry_public_racing_state\b/i.test(String(error))) throw error;
      missingUntil.set(db, Date.now() + 5 * 60 * 1000);
    }
  }
  return db.batch([exactCount, rows]);
}
