import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { HttpError, json, readJson, requestId } from "../http";
import { requireCsrf, requirePermission } from "../../auth/guards";
import {
  ReplaceCoOwnersSchema,
  summarizeCoOwnerShares,
  validateCoOwners,
  type NormalizedCoOwnerItem,
} from "../../registry/coOwners";

interface CoOwnerEnv {
  DB: D1Database;
  SESSION_COOKIE_NAME: string;
}

function mapCoOwnerRow(r: Record<string, unknown>, fallbackHorseId: number) {
  const personId = r.person_id == null ? null : Number(r.person_id);
  const legacyId = r.legacy_person_id == null ? null : Number(r.legacy_person_id);
  return {
    id: Number(r.id),
    horse_id: Number(r.horse_id ?? fallbackHorseId),
    person_id: personId ?? legacyId,
    legacy_person_id: legacyId,
    linked_person_name_latin: (r.linked_person_name_latin as string | null) ?? null,
    linked_person_name_native: (r.linked_person_name_native as string | null) ?? null,
    owner_name_native: (r.owner_name_native as string | null) ?? null,
    owner_name_latin: (r.owner_name_latin as string | null) ?? null,
    owner_order: Number(r.owner_order ?? 1),
    share_percent: r.share_percent == null ? null : Number(r.share_percent),
    share_status: ((r.share_status as string | null) ?? "unknown_unreported") as
      | "confirmed"
      | "estimated"
      | "unknown_unreported",
    observed_date: (r.observed_date as string | null) ?? null,
    source: (r.source as string | null) ?? null,
    raw_combined_text: (r.raw_combined_text as string | null) ?? null,
    is_current: r.is_current == null ? true : Boolean(Number(r.is_current)),
    created_at: (r.created_at as string | null) ?? null,
  };
}

/**
 * Verifies every linked person_id / legacy_person_id references a live row in `people`.
 */
export async function assertCoOwnerPeopleExist(
  db: D1Database,
  normalized: NormalizedCoOwnerItem[],
): Promise<void> {
  const personIds = [
    ...new Set(
      normalized
        .flatMap((r) => [r.person_id, r.legacy_person_id])
        .filter((v): v is number => typeof v === "number" && v > 0),
    ),
  ];
  if (personIds.length === 0) return;
  const placeholders = personIds.map(() => "?").join(",");
  const found = await db
    .prepare(`SELECT id FROM people WHERE deleted_at IS NULL AND id IN (${placeholders})`)
    .bind(...personIds)
    .all<{ id: number }>();
  const foundSet = new Set((found.results ?? []).map((r) => Number(r.id)));
  const missing = personIds.filter((pid) => !foundSet.has(pid));
  if (missing.length > 0) {
    throw new HttpError(422, "unknown_owner_person", `Linked person record(s) not found: ${missing.join(", ")}`);
  }
}

/**
 * Builds D1/Postgres statements to replace a horse's co-owners and keep
 * `horse_people (role='owner')` and `person_roles (role='owner')` synchronized.
 */
export function buildCoOwnerSyncStatements(
  db: D1Database,
  horseId: number,
  normalized: NormalizedCoOwnerItem[],
  defaultSource: string,
  previousLinkedPersonIds: number[] = [],
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [
    db.prepare("DELETE FROM horse_co_owners WHERE horse_id=?").bind(horseId),
  ];
  const currentLinkedIds: number[] = [];
  for (let idx = 0; idx < normalized.length; idx++) {
    const row = normalized[idx];
    const combined = [row.owner_name_native, row.owner_name_latin].filter(Boolean).join(" / ") || null;
    const isCurrent = row.is_current ?? true;
    const pid = row.person_id ?? row.legacy_person_id ?? null;
    if (pid != null && isCurrent) currentLinkedIds.push(pid);
    statements.push(
      db
        .prepare(
          `INSERT INTO horse_co_owners(
             horse_id, person_id, legacy_person_id, owner_name_native, owner_name_latin,
             owner_order, share_percent, share_status, observed_date, source,
             raw_combined_text, is_current, created_at, updated_at
           ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        )
        .bind(
          horseId,
          pid,
          row.legacy_person_id ?? pid,
          row.owner_name_native,
          row.owner_name_latin,
          idx + 1,
          row.share_percent,
          row.share_status,
          (row.observed_date ?? "").trim() || null,
          (row.source ?? "").trim() || defaultSource,
          combined,
          isCurrent ? 1 : 0,
        ),
    );
  }
  const uniqueIds = [...new Set(currentLinkedIds)];
  const currentSet = new Set(uniqueIds);
  for (const oldPid of new Set(previousLinkedPersonIds)) {
    if (!currentSet.has(oldPid)) {
      statements.push(
        db
          .prepare("UPDATE horse_people SET is_current = 0 WHERE horse_id = ? AND person_id = ? AND role = 'owner'")
          .bind(horseId, oldPid),
      );
    }
  }
  for (const pid of uniqueIds) {
    statements.push(
      db
        .prepare(
          `INSERT INTO person_roles(person_id, role, source, is_verified)
           VALUES(?, 'owner', ?, 0)
           ON CONFLICT (person_id, role) DO NOTHING`,
        )
        .bind(pid, defaultSource),
    );
    statements.push(
      db
        .prepare(
          `INSERT INTO horse_people(horse_id, person_id, role, is_current)
           VALUES(?, ?, 'owner', 1)
           ON CONFLICT (horse_id, person_id, role) DO UPDATE SET is_current = 1`,
        )
        .bind(horseId, pid),
    );
  }
  return statements;
}

export async function adminListHorseCoOwners(
  request: Request,
  env: CoOwnerEnv,
  horseId: number,
): Promise<Response> {
  await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.read");
  const horse = await env.DB
    .prepare("SELECT id, name_latin, name_native FROM horses WHERE id=? AND deleted_at IS NULL")
    .bind(horseId)
    .first<{ id: number; name_latin: string | null; name_native: string | null }>();
  if (!horse) throw new HttpError(404, "not_found", "Horse not found");

  const rowsRes = await env.DB
    .prepare(
      `SELECT c.id, c.horse_id, c.person_id, c.legacy_person_id, c.owner_name_native, c.owner_name_latin,
              c.owner_order, c.share_percent, c.share_status, c.observed_date, c.source,
              c.raw_combined_text, c.is_current, c.created_at,
              p.name_latin AS linked_person_name_latin, p.name_native AS linked_person_name_native
       FROM horse_co_owners c
       LEFT JOIN people p ON p.id = COALESCE(c.person_id, c.legacy_person_id) AND p.deleted_at IS NULL
       WHERE c.horse_id=?
       ORDER BY COALESCE(c.owner_order, 9999) ASC, c.id ASC`,
    )
    .bind(horseId)
    .all<Record<string, unknown>>();

  const coOwners = (rowsRes.results ?? []).map((r) => mapCoOwnerRow(r, horseId));
  return json({
    horse_id: horseId,
    co_owners: coOwners,
    summary: summarizeCoOwnerShares(coOwners),
  });
}

export async function adminReplaceHorseCoOwners(
  request: Request,
  env: CoOwnerEnv,
  horseId: number,
): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const horse = await env.DB
    .prepare("SELECT id FROM horses WHERE id=? AND deleted_at IS NULL")
    .bind(horseId)
    .first<{ id: number }>();
  if (!horse) throw new HttpError(404, "not_found", "Horse not found");
  const parsed = ReplaceCoOwnersSchema.safeParse(await readJson<unknown>(request, 32 * 1024));
  if (!parsed.success) {
    throw new HttpError(422, "invalid_co_owners", parsed.error.issues[0]?.message || "Invalid co-owners list");
  }
  const checked = validateCoOwners(parsed.data.co_owners);
  if (!checked.ok) {
    throw new HttpError(422, checked.code, checked.message);
  }
  await assertCoOwnerPeopleExist(env.DB, checked.normalized);

  const beforeRes = await env.DB
    .prepare(
      "SELECT id, person_id, legacy_person_id, owner_name_native, owner_name_latin, owner_order, share_percent, share_status, observed_date, source, is_current FROM horse_co_owners WHERE horse_id=? ORDER BY COALESCE(owner_order, 9999) ASC, id ASC",
    )
    .bind(horseId)
    .all();

  const previousLinkedPersonIds = (beforeRes.results ?? [])
    .map((r) => {
      const rec = r as Record<string, unknown>;
      const raw = rec.person_id ?? rec.legacy_person_id;
      return raw == null ? null : Number(raw);
    })
    .filter((v): v is number => v != null && Number.isFinite(v) && v > 0);
  const statements = buildCoOwnerSyncStatements(env.DB, horseId, checked.normalized, "admin_curation", previousLinkedPersonIds);
  await env.DB.batch(statements);

  const afterRes = await env.DB
    .prepare(
      `SELECT c.id, c.horse_id, c.person_id, c.legacy_person_id, c.owner_name_native, c.owner_name_latin,
              c.owner_order, c.share_percent, c.share_status, c.observed_date, c.source,
              c.raw_combined_text, c.is_current, c.created_at,
              p.name_latin AS linked_person_name_latin, p.name_native AS linked_person_name_native
       FROM horse_co_owners c
       LEFT JOIN people p ON p.id = COALESCE(c.person_id, c.legacy_person_id) AND p.deleted_at IS NULL
       WHERE c.horse_id=?
       ORDER BY COALESCE(c.owner_order, 9999) ASC, c.id ASC`,
    )
    .bind(horseId)
    .all<Record<string, unknown>>();

  const coOwners = (afterRes.results ?? []).map((r) => mapCoOwnerRow(r, horseId));

  await env.DB
    .prepare(
      "INSERT INTO audit_events(actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, request_id, created_at) VALUES(?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)",
    )
    .bind(
      auth.user.id,
      "horse.co_owners.replace",
      "horse",
      String(horseId),
      JSON.stringify(beforeRes.results ?? []),
      JSON.stringify(coOwners),
      `Updated ${coOwners.length} co-owner(s), total ${checked.summary.total_share_percent}%`,
      requestId(request),
    )
    .run()
    .catch(() => {});

  return json({
    horse_id: horseId,
    co_owners: coOwners,
    summary: summarizeCoOwnerShares(coOwners),
  });
}
