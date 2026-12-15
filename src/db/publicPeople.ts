import type { D1Database } from "@cloudflare/workers-types";
import { checkedReadRows, nonnegativeInteger, readUnavailable } from './readResults';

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

/** Explicit public DTO, not arbitrary adapter fields. Accept decimal count
 * strings from PostgreSQL/libSQL, but reject malformed, missing or repeated IDs. */
function publicPeopleRows(rows: Record<string,unknown>[]): PublicPeopleRow[] {
  const seen = new Set<number>();
  const count = (value: unknown) => nonnegativeInteger(value) ?? readUnavailable('people_unavailable');
  const name = (value: unknown): string | null => {
    if (value === null || typeof value === 'string') return value;
    return readUnavailable('people_unavailable');
  };
  return rows.map(row => {
    const id = count(row.id);
    if (!id || seen.has(id)) readUnavailable('people_unavailable');
    seen.add(id);
    return { id, name_latin:name(row.name_latin), name_native:name(row.name_native),
      owner_count:count(row.owner_count), breeder_count:count(row.breeder_count),
      importer_count:count(row.importer_count), passport_receiver_count:count(row.passport_receiver_count),
      horse_count:count(row.horse_count) };
  });
}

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
    const rows = checkedReadRows(result, limit, 'people_unavailable');
    if (!rows.length) return null;
    if (rows.some(row => nonnegativeInteger(row.snapshot_ready) !== 1)) readUnavailable('people_unavailable');
    if (rows.some(row => row.id === null)) {
      // Only a solitary LEFT JOIN sentinel denotes a ready empty page.
      if (rows.length !== 1 || Object.keys(rows[0]).some(key => key !== 'snapshot_ready' && rows[0][key] !== null)) readUnavailable('people_unavailable');
      return [];
    }
    return publicPeopleRows(rows);
  } catch (error) {
    if (/(?:no such table:\s*(?:main\.)?registry_public_people_(?:state|stats)\b|relation\s+"?registry_public_people_(?:state|stats)"?\s+does not exist)/i.test(String(error))) {
      missingUntil.set(db, Date.now() + 300_000);
      return null;
    }
    throw error;
  }
}


/** Canonical compatibility read when the fenced public serving model is
 * unavailable. Do not fall through to an older analytics snapshot: a global
 * analytics stamp is not an audience-specific publication fence. This query
 * still aggregates live links, so keep expensive-route admission until the
 * maintained publisher is qualified. */
export async function readCanonicalPublicPeoplePage(db: D1Database, like: string | null,
  breederOnly: boolean, limit: number, offset: number): Promise<PublicPeopleRow[]> {
  const where = like ? "p.deleted_at IS NULL AND (p.name_latin LIKE ? COLLATE NOCASE OR p.name_native LIKE ?)" : "p.deleted_at IS NULL";
  const result = await db.prepare(`
    SELECT p.id,p.name_latin,p.name_native,
      SUM(CASE WHEN hp.role='owner' THEN 1 ELSE 0 END) AS owner_count,
      SUM(CASE WHEN hp.role='breeder' THEN 1 ELSE 0 END) AS breeder_count,
      SUM(CASE WHEN hp.role='importer' THEN 1 ELSE 0 END) AS importer_count,
      SUM(CASE WHEN hp.role='passport_receiver' THEN 1 ELSE 0 END) AS passport_receiver_count,
      COUNT(DISTINCT hp.horse_id) AS horse_count
    FROM people p LEFT JOIN horse_people hp ON hp.person_id=p.id AND EXISTS(SELECT 1 FROM horses visible_h WHERE visible_h.id=hp.horse_id AND visible_h.deleted_at IS NULL AND visible_h.is_active=1)
    WHERE ${where}
    GROUP BY p.id,p.name_latin,p.name_native
    ${breederOnly ? "HAVING SUM(CASE WHEN hp.role='breeder' THEN 1 ELSE 0 END)>0" : ""}
    ORDER BY (CASE WHEN COALESCE(TRIM(p.name_latin),'')<>'' OR COALESCE(TRIM(p.name_native),'')<>'' THEN 0 ELSE 1 END),horse_count DESC,p.name_latin COLLATE NOCASE,p.id
    LIMIT ? OFFSET ?
  `).bind(...(like ? [like,like] : []), limit, offset).all<PublicPeopleRow>();
  return publicPeopleRows(checkedReadRows(result, limit, 'people_unavailable')); 
}
