import type { D1Database } from "@cloudflare/workers-types";

export const PUBLIC_PEOPLE_READY_SQL = `SELECT 1 AS ready FROM registry_public_people_state
WHERE id=1 AND audience_policy='public-active-v1' AND ready_revision=revision`;

const missingUntil = new WeakMap<D1Database, number>();

/** One PK row check, never TTL-cached when present. Trigger invalidation
 * immediately revokes ready_revision inside the mutating SQL transaction,
 * causing /api/people to fall back cleanly to live public SQL. */
export async function readPublicPeopleReady(db: D1Database): Promise<boolean> {
  if ((missingUntil.get(db) ?? 0) > Date.now()) return false;
  try {
    const row = await db.prepare(PUBLIC_PEOPLE_READY_SQL).first<{ ready?: number }>();
    return Number(row?.ready ?? 0) === 1;
  } catch (error) {
    if (/(?:no such table:\s*(?:main\.)?registry_public_people_state\b|relation\s+"?registry_public_people_state"?\s+does not exist)/i.test(String(error))) {
      missingUntil.set(db, Date.now() + 300_000);
      return false;
    }
    throw error;
  }
}


export type PublicPeopleRow = {
  id: number; name_latin: string | null; name_native: string | null;
  owner_count: number; breeder_count: number; importer_count: number;
  passport_receiver_count: number; horse_count: number;
};

/** Read the ready generation and its page in a single SQL statement. A
 * separate readiness probe can be invalidated before the data query starts.
 * The LEFT JOIN sentinel distinguishes a ready empty page from a withdrawn
 * or absent generation. It also works with PostgreSQL statement snapshots.
 * Missing optional tables remain eligible for the existing canonical path;
 * no stale materialized rows are returned on that path. */
export async function readPublicPeoplePage(db: D1Database, like: string | null,
  breederOnly: boolean, limit: number, offset: number): Promise<PublicPeopleRow[] | null> {
  if ((missingUntil.get(db) ?? 0) > Date.now()) return null;
  const where = like ? "(ps.name_latin LIKE ? COLLATE NOCASE OR ps.name_native LIKE ?)" : "1=1";
  try {
    const result = await db.prepare(`WITH ready AS MATERIALIZED (${PUBLIC_PEOPLE_READY_SQL}),
      page AS MATERIALIZED (
        SELECT ps.person_id AS id,ps.has_name,ps.name_latin,ps.name_native,
          ps.owner_count,ps.breeder_count,ps.importer_count,ps.passport_receiver_count,ps.horse_count
        FROM registry_public_people_stats ps
        WHERE EXISTS(SELECT 1 FROM ready) AND ${where} ${breederOnly ? "AND ps.breeder_count > 0" : ""}
        ORDER BY ps.has_name DESC,ps.horse_count DESC,ps.name_latin COLLATE NOCASE,ps.person_id
        LIMIT ? OFFSET ?
      ) SELECT ready.ready AS snapshot_ready,page.* FROM ready LEFT JOIN page ON 1=1
      ORDER BY page.has_name DESC,page.horse_count DESC,page.name_latin COLLATE NOCASE,page.id`)
      .bind(...(like ? [like,like] : []),limit,offset).all<PublicPeopleRow & {snapshot_ready:number;has_name:number}>();
    if (!result.success || !Array.isArray(result.results)) throw new Error('Invalid public people result');
    if (!result.results.length) return null;
    return result.results.filter(row=>row.id!==null).map(({snapshot_ready: _ready,has_name: _hasName,...row})=>row);
  } catch (error) {
    if (/(?:no such table:\s*(?:main\.)?registry_public_people_(?:state|stats)\b|relation\s+"?registry_public_people_(?:state|stats)"?\s+does not exist)/i.test(String(error))) {
      missingUntil.set(db, Date.now() + 300_000);
      return null;
    }
    throw error;
  }
}
