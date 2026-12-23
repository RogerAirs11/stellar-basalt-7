import type { D1Database } from "@cloudflare/workers-types";
import { HttpError, json, readJson, requestId } from "../http";
import { requireCsrf, requirePermission } from "../../auth/guards";
import {
  ReplaceCoOwnersSchema,
  summarizeCoOwnerShares,
  validateCoOwners,
} from "../../registry/coOwners";

interface CoOwnerEnv {
  DB: D1Database;
  SESSION_COOKIE_NAME: string;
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
      `SELECT c.id, c.horse_id, c.legacy_person_id, c.owner_name_native, c.owner_name_latin,
              c.owner_order, c.share_percent, c.share_status, c.observed_date, c.source,
              c.raw_combined_text, c.created_at
       FROM horse_co_owners c
       WHERE c.horse_id=?
       ORDER BY COALESCE(c.owner_order, 9999) ASC, c.id ASC`,
    )
    .bind(horseId)
    .all<Record<string, unknown>>();

  const coOwners = (rowsRes.results ?? []).map((r) => ({
    id: Number(r.id),
    horse_id: Number(r.horse_id ?? horseId),
    legacy_person_id: r.legacy_person_id == null ? null : Number(r.legacy_person_id),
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
    created_at: (r.created_at as string | null) ?? null,
  }));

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

  const personIds = [
    ...new Set(
      checked.normalized
        .map((r) => r.legacy_person_id)
        .filter((v): v is number => typeof v === "number" && v > 0),
    ),
  ];
  if (personIds.length > 0) {
    const placeholders = personIds.map(() => "?").join(",");
    const found = await env.DB
      .prepare(`SELECT id FROM people WHERE deleted_at IS NULL AND id IN (${placeholders})`)
      .bind(...personIds)
      .all<{ id: number }>();
    const foundSet = new Set((found.results ?? []).map((r) => Number(r.id)));
    const missing = personIds.filter((pid) => !foundSet.has(pid));
    if (missing.length > 0) {
      throw new HttpError(422, "unknown_owner_person", `Linked person record(s) not found: ${missing.join(", ")}`);
    }
  }

  const beforeRes = await env.DB
    .prepare(
      "SELECT id, legacy_person_id, owner_name_native, owner_name_latin, owner_order, share_percent, share_status, observed_date, source FROM horse_co_owners WHERE horse_id=? ORDER BY COALESCE(owner_order, 9999) ASC, id ASC",
    )
    .bind(horseId)
    .all();

  const statements = [
    env.DB.prepare("DELETE FROM horse_co_owners WHERE horse_id=?").bind(horseId),
    ...checked.normalized.map((row, idx) => {
      const combined = [row.owner_name_native, row.owner_name_latin].filter(Boolean).join(" / ") || null;
      return env.DB
        .prepare(
          `INSERT INTO horse_co_owners(
             horse_id, legacy_person_id, owner_name_native, owner_name_latin,
             owner_order, share_percent, share_status, observed_date, source,
             raw_combined_text, created_at
           ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        )
        .bind(
          horseId,
          row.legacy_person_id ?? null,
          row.owner_name_native,
          row.owner_name_latin,
          idx + 1,
          row.share_percent,
          row.share_status,
          (row.observed_date ?? "").trim() || null,
          (row.source ?? "").trim() || "admin_curation",
          combined,
        );
    }),
  ];

  await env.DB.batch(statements);

  const afterRes = await env.DB
    .prepare(
      `SELECT id, horse_id, legacy_person_id, owner_name_native, owner_name_latin,
              owner_order, share_percent, share_status, observed_date, source,
              raw_combined_text, created_at
       FROM horse_co_owners
       WHERE horse_id=?
       ORDER BY COALESCE(owner_order, 9999) ASC, id ASC`,
    )
    .bind(horseId)
    .all<Record<string, unknown>>();

  const coOwners = (afterRes.results ?? []).map((r) => ({
    id: Number(r.id),
    horse_id: Number(r.horse_id ?? horseId),
    legacy_person_id: r.legacy_person_id == null ? null : Number(r.legacy_person_id),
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
    created_at: (r.created_at as string | null) ?? null,
  }));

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
