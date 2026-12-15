import type { D1Database, D1PreparedStatement, D1Result } from "@cloudflare/workers-types";
import { isSupabaseD1Database } from "./supabaseCompat";
import { HttpError } from '../api/http';

// Optional SQLite accelerator. COALESCE short-circuits: a valid one-row counter
// never evaluates the full COUNT. Missing/invalid rows still get a live exact
// total, in the SAME batch as the visible page. Never cache totals or records.
export const PUBLIC_BROWSE_COUNT_SQL = `SELECT COALESCE(
  (SELECT horses FROM registry_serving_counts
   WHERE id=1 AND typeof(horses)='integer' AND horses BETWEEN 0 AND 9007199254740991),
  (SELECT COUNT(*) FROM horses WHERE deleted_at IS NULL AND is_active=1)
) AS count`;

export const POSTGRES_BROWSE_COUNT_SQL = `SELECT COALESCE(
  (SELECT horses FROM registry_serving_counts WHERE id=1 AND horses >= 0),
  (SELECT COUNT(*) FROM horses WHERE deleted_at IS NULL AND is_active=1)
) AS count`;

const missingUntil = new WeakMap<D1Database, number>();

export interface BrowseFilterLookup {
  key: string;
  value: string;
  exactWhereSql: string;
  exactJoinsSql: string;
  exactBindings: Array<string | number>;
}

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

export async function publicBrowseBatchWithLookup(
  db: D1Database,
  prepareRows: () => D1PreparedStatement,
  exactCount: D1PreparedStatement,
  opts: {
    hasFilters: boolean;
    filterLookup?: BrowseFilterLookup | null;
  },
): Promise<D1Result[]> {
  // Old callers may still provide a candidate lookup. It is not a public
  // audience certificate; retain the compiler's binding bound for compatibility.
  if (opts.filterLookup && opts.filterLookup.exactBindings.length > 98) {
    throw new HttpError(400, 'query_too_complex', 'Use fewer search terms or filters.');
  }
  const postgres = isSupabaseD1Database(db);
  if (!opts.hasFilters && !postgres) {
    return publicBrowseBatch(db, prepareRows(), exactCount, true);
  }
  if (!opts.hasFilters && postgres && (missingUntil.get(db) ?? 0) <= Date.now()) {
    try {
      return await db.batch([prepareRows(), db.prepare(POSTGRES_BROWSE_COUNT_SQL)]);
    } catch (error) {
      if (!/(?:no such table:\s*(?:main\.)?registry_serving_counts\b|relation\s+"?registry_serving_counts"?\s+does not exist)/i.test(String(error))) throw error;
      missingUntil.set(db, Date.now() + 5 * 60 * 1000);
    }
  }
  // registry_filter_counts is derived from all non-deleted records, including
  // inactive horses. A matching global source revision and canonical_revision=0
  // do not establish the public cohort. Use exact visible predicates until a
  // separately published, audience-fenced counter for this shape is qualified.
  return db.batch([prepareRows(), exactCount]);
}
