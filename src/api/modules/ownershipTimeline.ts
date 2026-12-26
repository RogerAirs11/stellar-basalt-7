import type { D1Database } from "@cloudflare/workers-types";
import { HttpError, json, readJson, requestId } from "../http";
import { requireAuth, requireCsrf, requirePermission } from "../../auth/guards";
import { abortCanonicalMutation, canonicalMutationIntentStatement } from "../../audit/mutationJournal";
import { settleWorkflowMutation } from "./registryShared";
import {
  OWNERSHIP_PERIOD_PATCH_SCHEMA,
  enrichOwnershipTimeline,
  evaluateOwnershipPeriodConflicts,
  ownershipPeriodInsertStatement,
  validateOwnershipPeriodInput,
  type OwnershipPeriodRow,
  type OwnershipTransitionType,
} from "../../registry/relations";
import { parseRegistryDate, type CalendarSystem, type DatePrecision } from "../../registry/dates";
import type { HorseOwnershipCoOwnerSnapshot, HorseOwnershipPeriodRecord } from "../../contracts/platform";

export interface OwnershipTimelineEnv {
  DB: D1Database;
  SESSION_COOKIE_NAME: string;
}

const PUBLIC_PERIOD_SELECT = `
  SELECT o.id, o.owner_person_id, p.name_latin AS owner_name_latin, p.name_native AS owner_name_native,
         o.start_value, o.start_precision, o.start_calendar,
         o.end_value, o.end_precision, o.end_calendar,
         o.share_percent, o.transition_type, o.superseded_by_period_id,
         o.created_at, o.updated_at
  FROM horse_ownership_periods o
  JOIN people p ON p.id = o.owner_person_id
  WHERE o.horse_id = ? AND p.deleted_at IS NULL
  ORDER BY o.start_value DESC, o.id DESC
`;

const ADMIN_PERIOD_SELECT = `
  SELECT o.id, o.owner_person_id, p.name_latin AS owner_name_latin, p.name_native AS owner_name_native,
         o.start_value, o.start_precision, o.start_calendar,
         o.end_value, o.end_precision, o.end_calendar,
         o.share_percent, o.transition_type, o.superseded_by_period_id,
         o.evidence_note, o.source, o.created_at, o.updated_at
  FROM horse_ownership_periods o
  JOIN people p ON p.id = o.owner_person_id
  WHERE o.horse_id = ? AND p.deleted_at IS NULL
  ORDER BY o.start_value DESC, o.id DESC
`;

function asPeriodRow(r: Record<string, unknown>): OwnershipPeriodRow & HorseOwnershipPeriodRecord {
  return {
    id: Number(r.id),
    owner_person_id: Number(r.owner_person_id),
    owner_name_latin: (r.owner_name_latin as string | null) ?? null,
    owner_name_native: (r.owner_name_native as string | null) ?? null,
    start_value: String(r.start_value),
    start_precision: String(r.start_precision) as DatePrecision,
    start_calendar: String(r.start_calendar) as CalendarSystem,
    end_value: r.end_value == null ? null : String(r.end_value),
    end_precision: r.end_precision == null ? null : (String(r.end_precision) as DatePrecision),
    end_calendar: r.end_calendar == null ? null : (String(r.end_calendar) as CalendarSystem),
    share_percent: r.share_percent == null ? null : Number(r.share_percent),
    transition_type: (r.transition_type as string | null) ?? null,
    superseded_by_period_id: r.superseded_by_period_id == null ? null : Number(r.superseded_by_period_id),
    ...("evidence_note" in r ? { evidence_note: (r.evidence_note as string | null) ?? null } : {}),
    ...("source" in r ? { source: (r.source as string | null) ?? null } : {}),
    created_at: (r.created_at as string | null) ?? null,
    updated_at: (r.updated_at as string | null) ?? null,
  };
}

function asCoOwnerSnapshot(r: Record<string, unknown>): HorseOwnershipCoOwnerSnapshot {
  const personId = r.person_id == null ? (r.legacy_person_id == null ? null : Number(r.legacy_person_id)) : Number(r.person_id);
  return {
    id: Number(r.id),
    person_id: personId,
    owner_name_latin: (r.owner_name_latin as string | null) ?? null,
    owner_name_native: (r.owner_name_native as string | null) ?? null,
    share_percent: r.share_percent == null ? null : Number(r.share_percent),
    share_status: (r.share_status as string | null) ?? null,
    is_current: r.is_current == null ? true : Boolean(Number(r.is_current)),
  };
}

async function fetchAdminPeriodById(db: D1Database, horseId: number, periodId: number): Promise<Record<string, unknown> | null> {
  return db
    .prepare(`
      SELECT o.id, o.owner_person_id, p.name_latin AS owner_name_latin, p.name_native AS owner_name_native,
             o.start_value, o.start_precision, o.start_calendar,
             o.end_value, o.end_precision, o.end_calendar,
             o.share_percent, o.transition_type, o.superseded_by_period_id,
             o.evidence_note, o.source, o.created_at, o.updated_at
      FROM horse_ownership_periods o
      JOIN people p ON p.id = o.owner_person_id
      WHERE o.horse_id = ? AND o.id = ? AND p.deleted_at IS NULL
    `)
    .bind(horseId, periodId)
    .first<Record<string, unknown>>();
}

async function syncOwnerProjectionFromTimeline(db: D1Database, horseId: number, ownerPersonId: number): Promise<void> {
  const openPeriods = await db
    .prepare(`SELECT id, start_value, share_percent, source FROM horse_ownership_periods WHERE horse_id = ? AND owner_person_id = ? AND end_value IS NULL ORDER BY start_value DESC, id DESC`)
    .bind(horseId, ownerPersonId)
    .all<{ id: number; start_value: string; share_percent: number | null; source: string | null }>();
  const active = openPeriods.results?.[0] ?? null;
  const existingCoOwner = await db
    .prepare(`SELECT id, owner_order, is_current FROM horse_co_owners WHERE horse_id = ? AND person_id = ? ORDER BY is_current DESC, COALESCE(owner_order, 9999) ASC, id ASC LIMIT 1`)
    .bind(horseId, ownerPersonId)
    .first<{ id: number; owner_order: number | null; is_current: number }>();

  if (active) {
    const person = await db.prepare("SELECT name_native, name_latin FROM people WHERE id = ? AND deleted_at IS NULL").bind(ownerPersonId).first<{ name_native: string | null; name_latin: string | null }>();
    if (!person) return;
    const shareStatus = active.share_percent == null ? "unknown_unreported" : "confirmed";
    const src = (active.source ?? "").trim() || "ownership_timeline";
    const stmts = [
      db.prepare(`INSERT INTO person_roles(person_id, role, source, is_verified) VALUES(?, 'owner', ?, 0) ON CONFLICT (person_id, role) DO NOTHING`).bind(ownerPersonId, src),
      db.prepare(`INSERT INTO horse_people(horse_id, person_id, role, is_current) VALUES(?, ?, 'owner', 1) ON CONFLICT (horse_id, person_id, role) DO UPDATE SET is_current = 1`).bind(horseId, ownerPersonId),
    ];
    if (existingCoOwner) {
      stmts.push(db.prepare(`UPDATE horse_co_owners SET is_current = 1, share_percent = ?, share_status = ?, observed_date = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(active.share_percent, shareStatus, active.start_value, existingCoOwner.id));
    } else {
      const nextOrderRow = await db.prepare("SELECT COALESCE(MAX(owner_order), 0) + 1 AS next_order FROM horse_co_owners WHERE horse_id = ?").bind(horseId).first<{ next_order: number }>();
      stmts.push(db.prepare(`INSERT INTO horse_co_owners(horse_id, person_id, legacy_person_id, owner_name_native, owner_name_latin, owner_order, share_percent, share_status, observed_date, source, raw_combined_text, is_current, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`).bind(horseId, ownerPersonId, ownerPersonId, person.name_native, person.name_latin, Number(nextOrderRow?.next_order ?? 1), active.share_percent, shareStatus, active.start_value, src));
    }
    await db.batch(stmts);
  } else {
    const stmts = [db.prepare("UPDATE horse_people SET is_current = 0 WHERE horse_id = ? AND person_id = ? AND role = 'owner'").bind(horseId, ownerPersonId)];
    if (existingCoOwner && Number(existingCoOwner.is_current) === 1) {
      stmts.push(db.prepare("UPDATE horse_co_owners SET is_current = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(existingCoOwner.id));
    }
    await db.batch(stmts);
  }
}

export async function publicHorseOwnership(db: D1Database, horseId: number): Promise<Response> {
  const [exists, periodsRes, coOwnersRes] = await db.batch([
    db.prepare("SELECT id FROM horses WHERE id = ? AND deleted_at IS NULL AND is_active = 1").bind(horseId),
    db.prepare(PUBLIC_PERIOD_SELECT).bind(horseId),
    db.prepare(`SELECT id, person_id, legacy_person_id, owner_name_latin, owner_name_native, share_percent, share_status, is_current FROM horse_co_owners WHERE horse_id = ? ORDER BY is_current DESC, COALESCE(owner_order, 9999) ASC, id ASC`).bind(horseId),
  ]);
  if (!exists.results?.length) throw new HttpError(404, "not_found", "Horse not found");
  const { periods, summary } = enrichOwnershipTimeline(((periodsRes.results ?? []) as Record<string, unknown>[]).map(asPeriodRow));
  return json({ horse_id: horseId, periods, summary, current_co_owners: ((coOwnersRes.results ?? []) as Record<string, unknown>[]).map(asCoOwnerSnapshot) });
}

export async function adminListOwnershipPeriods(request: Request, env: OwnershipTimelineEnv, horseId: number): Promise<Response> {
  await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.read");
  const [exists, periodsRes, coOwnersRes] = await env.DB.batch([
    env.DB.prepare("SELECT id FROM horses WHERE id = ? AND deleted_at IS NULL").bind(horseId),
    env.DB.prepare(ADMIN_PERIOD_SELECT).bind(horseId),
    env.DB.prepare(`SELECT id, person_id, legacy_person_id, owner_name_latin, owner_name_native, share_percent, share_status, is_current FROM horse_co_owners WHERE horse_id = ? ORDER BY is_current DESC, COALESCE(owner_order, 9999) ASC, id ASC`).bind(horseId),
  ]);
  if (!exists.results?.length) throw new HttpError(404, "not_found", "Horse not found");
  const { periods, summary } = enrichOwnershipTimeline(((periodsRes.results ?? []) as Record<string, unknown>[]).map(asPeriodRow));
  return json({ horse_id: horseId, periods, summary, current_co_owners: ((coOwnersRes.results ?? []) as Record<string, unknown>[]).map(asCoOwnerSnapshot) });
}

export async function adminCreateOwnershipPeriodHandler(request: Request, env: OwnershipTimelineEnv, horseId: number): Promise<Response> {
  const auth = await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "editor");
  requireCsrf(request, auth);
  const raw = await readJson<unknown>(request, 16 * 1024);
  const validated = validateOwnershipPeriodInput(raw);
  if (!validated.ok) throw new HttpError(422, "invalid_ownership_period", "The ownership period failed validation", { issues: validated.issues.map((i) => i.message) });
  const payload = (typeof raw === "object" && raw !== null ? raw : {}) as { owner_person_id?: unknown; share_percent?: unknown; transition_type?: unknown; evidence_note?: unknown; source?: unknown };
  const ownerPersonId = Number(payload.owner_person_id);
  const sharePercent = payload.share_percent == null ? null : Number(payload.share_percent);
  const transitionType = (typeof payload.transition_type === "string" ? payload.transition_type : null) as OwnershipTransitionType | null;
  const horse = await env.DB.prepare("SELECT id, row_version FROM horses WHERE id = ? AND deleted_at IS NULL").bind(horseId).first<{ id: number; row_version: number }>();
  if (!horse) throw new HttpError(404, "not_found", "Horse not found");
  const person = await env.DB.prepare("SELECT id FROM people WHERE id = ? AND deleted_at IS NULL").bind(ownerPersonId).first<{ id: number }>();
  if (!person) throw new HttpError(422, "unknown_owner_person", "The owner person record does not exist");
  const existing = (await env.DB.prepare(`SELECT id, owner_person_id, start_value, start_precision, start_calendar, end_value, end_precision, end_calendar, share_percent, transition_type, superseded_by_period_id, updated_at FROM horse_ownership_periods WHERE horse_id = ?`).bind(horseId).all<OwnershipPeriodRow>()).results ?? [];
  const candidate: OwnershipPeriodRow = {
    id: -1, owner_person_id: ownerPersonId,
    start_value: validated.period.start.value, start_precision: validated.period.start.precision, start_calendar: validated.period.start.calendar,
    end_value: validated.period.end ? validated.period.end.value : null, end_precision: validated.period.end ? validated.period.end.precision : null, end_calendar: validated.period.end ? validated.period.end.calendar : null,
    share_percent: sharePercent, transition_type: transitionType,
  };
  const evalResult = evaluateOwnershipPeriodConflicts(existing, candidate);
  if (!evalResult.ok) throw new HttpError(409, evalResult.code ?? "ownership_overlap", evalResult.message ?? "This period conflicts with an existing ownership period", { overlapping_period_ids: evalResult.conflictingPeriodIds, ...(evalResult.peakSharePercent != null ? { peak_share_percent: evalResult.peakSharePercent } : {}) });
  const evidenceNote = typeof payload.evidence_note === "string" ? payload.evidence_note.trim().slice(0, 2000) || null : null;
  const source = typeof payload.source === "string" ? payload.source.trim().slice(0, 500) || null : null;
  const mutationId = crypto.randomUUID();
  const reqId = requestId(request);
  const batchResults = await env.DB.batch([
    canonicalMutationIntentStatement(env.DB, { id: mutationId, actorUserId: auth.user.id, action: "ownership_period.create", entityType: "horse", entityId: String(horseId), requested: raw, requestId: reqId, searchStatus: "not_applicable" }),
    env.DB.prepare(`UPDATE horses SET row_version = row_version + 1, last_mutation_id = ? WHERE id = ? AND deleted_at IS NULL AND row_version = ? AND EXISTS(SELECT 1 FROM users WHERE id = ? AND is_active = 1 AND role IN ('editor','admin','super_admin')) AND EXISTS(SELECT 1 FROM people WHERE id = ? AND deleted_at IS NULL)`).bind(mutationId, horseId, horse.row_version, auth.user.id, ownerPersonId),
    ownershipPeriodInsertStatement(env.DB, { horseId, ownerPersonId, period: validated.period, sharePercent, transitionType: transitionType ?? (existing.length === 0 ? "initial" : "acquisition"), evidenceNote, source, createdByUserId: auth.user.id, mutationId }),
  ]);
  if (Number(batchResults[1]?.meta.changes ?? 0) !== 1 || Number(batchResults[2]?.meta.changes ?? 0) !== 1) {
    try { await abortCanonicalMutation(env.DB, mutationId, "ownership acceptance precondition changed"); } catch {}
    throw new HttpError(409, "ownership_conflict", "The horse or ownership history changed; reload and review the periods");
  }
  const insertedPeriodId = Number(batchResults[2]?.meta.last_row_id ?? 0);
  if (!insertedPeriodId) throw new HttpError(503, "ownership_receipt_unavailable", "The period may have been committed; read the ownership history before retrying");
  await syncOwnerProjectionFromTimeline(env.DB, horseId, ownerPersonId).catch(() => {});
  const { periods, summary } = enrichOwnershipTimeline(((await env.DB.prepare(ADMIN_PERIOD_SELECT).bind(horseId).all<Record<string, unknown>>()).results ?? []).map(asPeriodRow));
  const period = periods.find((p) => p.id === insertedPeriodId) ?? null;
  await settleWorkflowMutation(env.DB, mutationId, String(horseId), auth.user.id, "ownership_period.create", "horse", null, period, reqId);
  return json({ period, possible_overlap_period_ids: evalResult.possibleOverlapPeriodIds, summary }, { status: 201 });
}

export async function adminUpdateOwnershipPeriodHandler(request: Request, env: OwnershipTimelineEnv, horseId: number, periodId: number): Promise<Response> {
  const auth = await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "editor");
  requireCsrf(request, auth);
  const raw = await readJson<unknown>(request, 16 * 1024);
  const parsed = OWNERSHIP_PERIOD_PATCH_SCHEMA.safeParse(raw);
  if (!parsed.success) throw new HttpError(422, "invalid_ownership_period", "The ownership period update failed validation", { issues: parsed.error.issues.map((i) => i.message) });
  const payload = parsed.data;
  const horse = await env.DB.prepare("SELECT id, row_version FROM horses WHERE id = ? AND deleted_at IS NULL").bind(horseId).first<{ id: number; row_version: number }>();
  if (!horse) throw new HttpError(404, "not_found", "Horse not found");
  const target = await fetchAdminPeriodById(env.DB, horseId, periodId);
  if (!target) throw new HttpError(404, "not_found", "Ownership period not found");
  const targetRow = asPeriodRow(target);
  const others = ((await env.DB.prepare(`SELECT id, owner_person_id, start_value, start_precision, start_calendar, end_value, end_precision, end_calendar, share_percent, transition_type, superseded_by_period_id, updated_at FROM horse_ownership_periods WHERE horse_id = ?`).bind(horseId).all<OwnershipPeriodRow>()).results ?? []).filter((r) => Number(r.id) !== periodId);
  const maxYear = new Date().getUTCFullYear() + 1;
  const reqId = requestId(request);

  if (payload.mode === "close") {
    const endParsed = parseRegistryDate(payload.end, maxYear);
    if (!endParsed.ok) throw new HttpError(422, "invalid_ownership_period", `End date: ${endParsed.message}`);
    const validation = validateOwnershipPeriodInput({ owner_person_id: targetRow.owner_person_id, start: { value: targetRow.start_value, precision: targetRow.start_precision, calendar: targetRow.start_calendar }, end: payload.end, share_percent: targetRow.share_percent });
    if (!validation.ok) throw new HttpError(422, "invalid_ownership_period", validation.issues[0]?.message ?? "End date precedes start date");
    const evalResult = evaluateOwnershipPeriodConflicts(others, { ...targetRow, end_value: endParsed.date.value, end_precision: endParsed.date.precision, end_calendar: endParsed.date.calendar });
    if (!evalResult.ok) throw new HttpError(409, evalResult.code ?? "ownership_overlap", evalResult.message ?? "Updated period conflicts", { overlapping_period_ids: evalResult.conflictingPeriodIds });
    const batchRes = await env.DB.batch([
      env.DB.prepare("UPDATE horses SET row_version = row_version + 1 WHERE id = ? AND deleted_at IS NULL AND row_version = ?").bind(horseId, horse.row_version),
      env.DB.prepare(`UPDATE horse_ownership_periods SET end_value = ?, end_precision = ?, end_calendar = ?, transition_type = ?, evidence_note = ?, source = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND horse_id = ?`).bind(endParsed.date.value, endParsed.date.precision, endParsed.date.calendar, payload.transition_type !== undefined ? payload.transition_type : targetRow.transition_type ?? null, payload.evidence_note !== undefined ? (payload.evidence_note?.trim() || null) : targetRow.evidence_note ?? null, payload.source !== undefined ? (payload.source?.trim() || null) : targetRow.source ?? null, periodId, horseId),
    ]);
    if (Number(batchRes[0]?.meta.changes ?? 0) !== 1) throw new HttpError(409, "ownership_conflict", "The horse record changed; reload and retry");
    await syncOwnerProjectionFromTimeline(env.DB, horseId, targetRow.owner_person_id).catch(() => {});
    const { periods, summary } = enrichOwnershipTimeline(((await env.DB.prepare(ADMIN_PERIOD_SELECT).bind(horseId).all<Record<string, unknown>>()).results ?? []).map(asPeriodRow));
    const updated = periods.find((p) => p.id === periodId) ?? null;
    await env.DB.prepare("INSERT INTO audit_events(actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, request_id, created_at) VALUES(?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)").bind(auth.user.id, "ownership_period.close", "horse", String(horseId), JSON.stringify(target), JSON.stringify(updated), `Closed ownership period #${periodId}`, reqId).run().catch(() => {});
    return json({ period: updated, possible_overlap_period_ids: evalResult.possibleOverlapPeriodIds, summary });
  }

  if (payload.mode === "change_share") {
    const effParsed = parseRegistryDate(payload.effective_date, maxYear);
    if (!effParsed.ok) throw new HttpError(422, "invalid_ownership_period", `Effective date: ${effParsed.message}`);
    const closeValidation = validateOwnershipPeriodInput({ owner_person_id: targetRow.owner_person_id, start: { value: targetRow.start_value, precision: targetRow.start_precision, calendar: targetRow.start_calendar }, end: payload.effective_date, share_percent: targetRow.share_percent });
    if (!closeValidation.ok) throw new HttpError(422, "invalid_ownership_period", closeValidation.issues[0]?.message ?? "Effective date precedes start date");
    const newValidation = validateOwnershipPeriodInput({ owner_person_id: targetRow.owner_person_id, start: payload.effective_date, end: targetRow.end_value && targetRow.end_precision && targetRow.end_calendar ? { value: targetRow.end_value, precision: targetRow.end_precision, calendar: targetRow.end_calendar } : null, share_percent: payload.new_share_percent, transition_type: payload.transition_type ?? "share_change" });
    if (!newValidation.ok) throw new HttpError(422, "invalid_ownership_period", newValidation.issues[0]?.message ?? "Invalid share change period");
    const evalResult = evaluateOwnershipPeriodConflicts(others, { id: -1, owner_person_id: targetRow.owner_person_id, start_value: newValidation.period.start.value, start_precision: newValidation.period.start.precision, start_calendar: newValidation.period.start.calendar, end_value: newValidation.period.end ? newValidation.period.end.value : null, end_precision: newValidation.period.end ? newValidation.period.end.precision : null, end_calendar: newValidation.period.end ? newValidation.period.end.calendar : null, share_percent: payload.new_share_percent });
    if (!evalResult.ok) throw new HttpError(409, evalResult.code ?? "ownership_share_sum_exceeded", evalResult.message ?? "Share change conflicts with co-owners", { overlapping_period_ids: evalResult.conflictingPeriodIds, ...(evalResult.peakSharePercent != null ? { peak_share_percent: evalResult.peakSharePercent } : {}) });
    const mutationId = crypto.randomUUID();
    const batchRes = await env.DB.batch([
      canonicalMutationIntentStatement(env.DB, { id: mutationId, actorUserId: auth.user.id, action: "ownership_period.change_share", entityType: "horse", entityId: String(horseId), requested: raw, requestId: reqId, searchStatus: "not_applicable" }),
      env.DB.prepare("UPDATE horses SET row_version = row_version + 1, last_mutation_id = ? WHERE id = ? AND deleted_at IS NULL AND row_version = ?").bind(mutationId, horseId, horse.row_version),
      env.DB.prepare(`UPDATE horse_ownership_periods SET end_value = ?, end_precision = ?, end_calendar = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND horse_id = ?`).bind(effParsed.date.value, effParsed.date.precision, effParsed.date.calendar, periodId, horseId),
      ownershipPeriodInsertStatement(env.DB, { horseId, ownerPersonId: targetRow.owner_person_id, period: newValidation.period, sharePercent: payload.new_share_percent, transitionType: payload.transition_type ?? "share_change", evidenceNote: payload.evidence_note !== undefined ? (payload.evidence_note?.trim() || null) : targetRow.evidence_note ?? null, source: payload.source !== undefined ? (payload.source?.trim() || null) : targetRow.source ?? null, createdByUserId: auth.user.id, mutationId }),
    ]);
    if (Number(batchRes[1]?.meta.changes ?? 0) !== 1 || Number(batchRes[3]?.meta.changes ?? 0) !== 1) {
      try { await abortCanonicalMutation(env.DB, mutationId, "ownership share change precondition changed"); } catch {}
      throw new HttpError(409, "ownership_conflict", "The horse or ownership history changed; reload and retry");
    }
    const newPeriodId = Number(batchRes[3]?.meta.last_row_id ?? 0);
    if (newPeriodId > 0) await env.DB.prepare("UPDATE horse_ownership_periods SET superseded_by_period_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND horse_id = ?").bind(newPeriodId, periodId, horseId).run();
    await syncOwnerProjectionFromTimeline(env.DB, horseId, targetRow.owner_person_id).catch(() => {});
    const { periods, summary } = enrichOwnershipTimeline(((await env.DB.prepare(ADMIN_PERIOD_SELECT).bind(horseId).all<Record<string, unknown>>()).results ?? []).map(asPeriodRow));
    const newPeriod = periods.find((p) => p.id === newPeriodId) ?? null;
    await settleWorkflowMutation(env.DB, mutationId, String(horseId), auth.user.id, "ownership_period.change_share", "horse", target, newPeriod, reqId);
    return json({ period: newPeriod, superseded_period: periods.find((p) => p.id === periodId) ?? null, possible_overlap_period_ids: evalResult.possibleOverlapPeriodIds, summary });
  }

  const nextOwnerId = payload.owner_person_id ?? targetRow.owner_person_id;
  if (nextOwnerId !== targetRow.owner_person_id) {
    const person = await env.DB.prepare("SELECT id FROM people WHERE id = ? AND deleted_at IS NULL").bind(nextOwnerId).first<{ id: number }>();
    if (!person) throw new HttpError(422, "unknown_owner_person", "The owner person record does not exist");
  }
  const nextStart = payload.start ?? { value: targetRow.start_value, precision: targetRow.start_precision, calendar: targetRow.start_calendar };
  const nextEnd = payload.end === undefined ? (targetRow.end_value && targetRow.end_precision && targetRow.end_calendar ? { value: targetRow.end_value, precision: targetRow.end_precision, calendar: targetRow.end_calendar } : null) : payload.end;
  const nextShare = payload.share_percent === undefined ? targetRow.share_percent : payload.share_percent;
  const nextTransition = payload.transition_type === undefined ? targetRow.transition_type ?? null : payload.transition_type;
  const validation = validateOwnershipPeriodInput({ owner_person_id: nextOwnerId, start: nextStart, end: nextEnd, share_percent: nextShare });
  if (!validation.ok) throw new HttpError(422, "invalid_ownership_period", validation.issues[0]?.message ?? "Invalid ownership period", { issues: validation.issues.map((i) => i.message) });
  const candidate: OwnershipPeriodRow = {
    id: periodId, owner_person_id: nextOwnerId,
    start_value: validation.period.start.value, start_precision: validation.period.start.precision, start_calendar: validation.period.start.calendar,
    end_value: validation.period.end ? validation.period.end.value : null, end_precision: validation.period.end ? validation.period.end.precision : null, end_calendar: validation.period.end ? validation.period.end.calendar : null,
    share_percent: nextShare, transition_type: nextTransition,
  };
  const evalResult = evaluateOwnershipPeriodConflicts(others, candidate);
  if (!evalResult.ok) throw new HttpError(409, evalResult.code ?? "ownership_overlap", evalResult.message ?? "Updated period conflicts", { overlapping_period_ids: evalResult.conflictingPeriodIds, ...(evalResult.peakSharePercent != null ? { peak_share_percent: evalResult.peakSharePercent } : {}) });
  const batchRes = await env.DB.batch([
    env.DB.prepare("UPDATE horses SET row_version = row_version + 1 WHERE id = ? AND deleted_at IS NULL AND row_version = ?").bind(horseId, horse.row_version),
    env.DB.prepare(`UPDATE horse_ownership_periods SET owner_person_id = ?, start_value = ?, start_precision = ?, start_calendar = ?, end_value = ?, end_precision = ?, end_calendar = ?, share_percent = ?, transition_type = ?, evidence_note = ?, source = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND horse_id = ?`).bind(nextOwnerId, candidate.start_value, candidate.start_precision, candidate.start_calendar, candidate.end_value, candidate.end_precision, candidate.end_calendar, nextShare, nextTransition, payload.evidence_note === undefined ? targetRow.evidence_note ?? null : (payload.evidence_note?.trim() || null), payload.source === undefined ? targetRow.source ?? null : (payload.source?.trim() || null), periodId, horseId),
  ]);
  if (Number(batchRes[0]?.meta.changes ?? 0) !== 1) throw new HttpError(409, "ownership_conflict", "The horse record changed; reload and retry");
  await syncOwnerProjectionFromTimeline(env.DB, horseId, nextOwnerId).catch(() => {});
  if (nextOwnerId !== targetRow.owner_person_id) await syncOwnerProjectionFromTimeline(env.DB, horseId, targetRow.owner_person_id).catch(() => {});
  const { periods, summary } = enrichOwnershipTimeline(((await env.DB.prepare(ADMIN_PERIOD_SELECT).bind(horseId).all<Record<string, unknown>>()).results ?? []).map(asPeriodRow));
  const updated = periods.find((p) => p.id === periodId) ?? null;
  await env.DB.prepare("INSERT INTO audit_events(actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, request_id, created_at) VALUES(?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)").bind(auth.user.id, "ownership_period.edit", "horse", String(horseId), JSON.stringify(target), JSON.stringify(updated), `Edited ownership period #${periodId}`, reqId).run().catch(() => {});
  return json({ period: updated, possible_overlap_period_ids: evalResult.possibleOverlapPeriodIds, summary });
}

export async function adminDeleteOwnershipPeriodHandler(request: Request, env: OwnershipTimelineEnv, horseId: number, periodId: number): Promise<Response> {
  const auth = await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "editor");
  requireCsrf(request, auth);
  const horse = await env.DB.prepare("SELECT id, row_version FROM horses WHERE id = ? AND deleted_at IS NULL").bind(horseId).first<{ id: number; row_version: number }>();
  if (!horse) throw new HttpError(404, "not_found", "Horse not found");
  const target = await fetchAdminPeriodById(env.DB, horseId, periodId);
  if (!target) throw new HttpError(404, "not_found", "Ownership period not found");
  const ownerPersonId = Number(target.owner_person_id);
  const batchRes = await env.DB.batch([
    env.DB.prepare("UPDATE horses SET row_version = row_version + 1 WHERE id = ? AND deleted_at IS NULL AND row_version = ?").bind(horseId, horse.row_version),
    env.DB.prepare("UPDATE horse_ownership_periods SET superseded_by_period_id = NULL WHERE horse_id = ? AND superseded_by_period_id = ?").bind(horseId, periodId),
    env.DB.prepare("DELETE FROM horse_ownership_periods WHERE id = ? AND horse_id = ?").bind(periodId, horseId),
  ]);
  if (Number(batchRes[0]?.meta.changes ?? 0) !== 1) throw new HttpError(409, "ownership_conflict", "The horse record changed; reload and retry");
  await syncOwnerProjectionFromTimeline(env.DB, horseId, ownerPersonId).catch(() => {});
  const { summary } = enrichOwnershipTimeline(((await env.DB.prepare(ADMIN_PERIOD_SELECT).bind(horseId).all<Record<string, unknown>>()).results ?? []).map(asPeriodRow));
  await env.DB.prepare("INSERT INTO audit_events(actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, request_id, created_at) VALUES(?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)").bind(auth.user.id, "ownership_period.delete", "horse", String(horseId), JSON.stringify(target), JSON.stringify(null), `Deleted ownership period #${periodId}`, requestId(request)).run().catch(() => {});
  return json({ ok: true, horse_id: horseId, deleted_period_id: periodId, summary });
}
