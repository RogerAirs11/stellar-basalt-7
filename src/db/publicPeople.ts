import type { D1Database } from "@cloudflare/workers-types";
import { isSupabaseD1Database } from "./supabaseCompat";

export const PUBLIC_PEOPLE_READY_SQL = `SELECT 1 AS ready FROM registry_public_people_state
WHERE id=1 AND audience_policy='public-active-v1' AND ready_revision=revision`;

const missingUntil = new WeakMap<D1Database, number>();

/** One PK row check, never TTL-cached when present. Trigger invalidation
 * immediately revokes ready_revision inside the mutating SQL transaction,
 * causing /api/people to fall back cleanly to live public SQL. */
export async function readPublicPeopleReady(db: D1Database): Promise<boolean> {
  if (isSupabaseD1Database(db) || (missingUntil.get(db) ?? 0) > Date.now()) return false;
  try {
    const row = await db.prepare(PUBLIC_PEOPLE_READY_SQL).first<{ ready?: number }>();
    return Number(row?.ready ?? 0) === 1;
  } catch (error) {
    if (/no such table:\s*(?:main\.)?registry_public_people_state\b/i.test(String(error))) {
      missingUntil.set(db, Date.now() + 300_000);
      return false;
    }
    throw error;
  }
}
