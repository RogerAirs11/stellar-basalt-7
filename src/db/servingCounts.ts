import type { D1Database } from "@cloudflare/workers-types";
import { nonnegativeInteger, checkedReadCount, checkedReadBatch, readUnavailable } from './readResults';

export type ServingCounts = { horses: number; searchRows: number; source: "maintained" | "measured" };
type Entry<T> = { expiresAt: number; value?: T; pending?: Promise<T> };

/** Isolate-local, DB-object-scoped, single-flight fallback. Never holds records,
 * credentials, sessions or permission decisions. A rejected read is evicted. */
export function databaseReadMemo<T>(ttlMs: number) {
  const entries = new WeakMap<D1Database, Entry<T>>();
  return async (db: D1Database, load: () => Promise<T>): Promise<T> => {
    const existing = entries.get(db);
    if (existing?.pending) return existing.pending;
    if (existing && existing.expiresAt > Date.now()) return existing.value as T;
    const entry: Entry<T> = { expiresAt: 0 };
    const pending = Promise.resolve().then(load).then(value => {
      entry.value = value;
      entry.expiresAt = Date.now() + ttlMs;
      entry.pending = undefined;
      return value;
    }, error => {
      if (entries.get(db) === entry) entries.delete(db);
      throw error;
    });
    entry.pending = pending;
    entries.set(db, entry);
    return pending;
  };
}

const fallbackMemo = databaseReadMemo<ServingCounts>(5 * 60 * 1000);
const missingAcceleratorUntil = new WeakMap<D1Database, number>();
/** The optional D1 accelerator costs one PK read, is transactionally maintained,
 * and is never TTL-cached. Other providers/missing installations use exact
 * queries with a per-database five-minute, coalesced fallback (not old analytics).
 * Count parity alone does not prove full analytics-content freshness. */
export async function maintainedCounts(db: D1Database): Promise<ServingCounts | null> {
  if ((missingAcceleratorUntil.get(db) ?? 0) <= Date.now()) {
    try {
      const row = await db.prepare("SELECT horses,search_rows FROM registry_serving_counts WHERE id=1").first<{ horses: unknown; search_rows: unknown }>();
      const horses = nonnegativeInteger(row?.horses), searchRows = nonnegativeInteger(row?.search_rows);
      if (horses !== undefined && searchRows !== undefined && searchRows <= horses) return { horses, searchRows, source: "maintained" };
      // Missing/invalid row: fall back without publishing an invented zero.
    } catch (error) {
      // Only absence means compatibility fallback; overloads must not induce scans.
      if (!/(?:no such table:\s*(?:main\.)?registry_serving_counts\b|relation\s+"?registry_serving_counts"?\s+does not exist)/i.test(String(error))) throw error;
    }
    missingAcceleratorUntil.set(db, Date.now() + 5 * 60 * 1000);
  }
  return null;
}

/** Health alone may coalesce measured counters. Metadata without a published
 * snapshot needs fresh totals in its own batch, never a second pair of scans. */
export async function servingCounts(db: D1Database): Promise<ServingCounts> {
  return (await maintainedCounts(db)) ?? measuredCounts(db);
}

export function measuredCounts(db: D1Database): Promise<ServingCounts> {
  return fallbackMemo(db, async () => {
    const [horsesResult, searchResult] = checkedReadBatch(await db.batch([
      db.prepare("SELECT COUNT(*) AS count FROM horses WHERE deleted_at IS NULL AND is_active=1"),
      db.prepare("SELECT COUNT(*) AS count FROM horse_search_source s JOIN horses h ON h.id=s.horse_id WHERE h.deleted_at IS NULL AND h.is_active=1"),
    ]), 2, "serving_counts_unavailable");
    const horses = checkedReadCount(horsesResult, "count", "serving_counts_unavailable");
    const searchRows = checkedReadCount(searchResult, "count", "serving_counts_unavailable");
    if (searchRows > horses) readUnavailable("serving_counts_unavailable");
    return { horses, searchRows, source: "measured" };
  });
}
