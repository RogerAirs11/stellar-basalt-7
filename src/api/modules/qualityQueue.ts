import { z } from "zod";
import { HttpError, json, readJson } from "../http";
import { requireAuth, requirePermission, requireCsrf } from "../../auth/guards";
import { resolveUserPermissions } from "../../auth/rbac";
import { capabilitiesForRole } from "../../auth/capabilities";
import { classifyBreedingSex } from "../../pedigree/breeding";
import type { D1Database } from "@cloudflare/workers-types";
import { databaseRuntimeIdentity } from "../../db/runtimeIdentity";

/**
 * R145-E04 (Master-AI plan) — the data-quality queue, made usable.
 *
 * Until now data_quality_issues could only RECORD a finding (0001) and the
 * admin feed could only LIST unresolved rows. Master AI's workflow-
 * completeness standard requires the full loop: assign a reviewer, resolve
 * with a reason, reopen, keep the resolution/reopening history, reconcile
 * dashboard counts, and allow bulk review ONLY for explicitly defined
 * low-risk cases. Name-only bulk auto-merging stays unavailable by design —
 * duplicate groups are surfaced by the R141 miner and resolved through the
 * versioned merge preview/commands, never by a bulk shortcut.
 *
 * E04 also seeds the queue from the R143-E01 corpus measurements so the
 * queue starts with the REAL, measured conflicts (106 sire-female / 161
 * dam-male role conflicts, register_no duplicate groups, birth-date/year
 * contradictions) instead of only import-time findings. `scan` is
 * idempotent: an (issue_code, horse_id, unresolved) row is never written
 * twice, so re-running the scan creates no duplicates.
 */

/** Issue codes the plan explicitly allows for bulk review (low-risk only). */
export const LOW_RISK_QUALITY_CODES = [
  "NAME_LATIN_CASEFOLD_COLLISION",
  "NAME_NATIVE_UNICODE_RESIDUE",
  "BIRTH_PLACE_MISSING_OPTIONAL",
] as const;

const QUALITY_EVENT_TYPES = ["detected", "assigned", "resolved", "reopened", "note"] as const;
type QualityEventType = (typeof QUALITY_EVENT_TYPES)[number];

const QUALITY_STATUSES = ["open", "assigned", "resolved"] as const;
type QualityStatus = (typeof QUALITY_STATUSES)[number];

const IssueScanRuleVersion = "e04-1.0.0";

const AssignSchema = z.object({
  assignee_user_id: z.string().min(1).max(120),
  note: z.string().trim().max(2000).nullable().optional(),
});

const ResolveSchema = z.object({
  resolution_note: z.string().trim().min(3).max(2000),
});

const ReopenSchema = z.object({
  note: z.string().trim().min(3).max(2000),
});

const NoteSchema = z.object({
  note: z.string().trim().min(1).max(2000),
});

const BulkResolveSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(100),
  resolution_note: z.string().trim().min(3).max(2000),
});

interface QualityAuthEnv {
  DB: D1Database;
  SESSION_COOKIE_NAME: string;
}

const ISSUE_LIST_COLUMNS =
  "q.id,q.horse_id,q.issue_code,q.severity,q.field_name,q.message,q.details_json,q.detected_at,q.resolved_at,q.resolution_note," +
  "q.status,q.assigned_to,q.assigned_at,q.source,q.rule_version,q.resolved_by," +
  "h.name_latin AS horse_name_latin,h.name_native AS horse_name_native,h.register_no AS horse_register_no," +
  "au.display_name AS assignee_name,ru.display_name AS resolver_name";

function isoNow(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

async function loadIssueOr404(db: D1Database, id: number): Promise<Record<string, unknown>> {
  const row = await db
    .prepare(`SELECT ${ISSUE_LIST_COLUMNS} FROM data_quality_issues q
              LEFT JOIN horses h ON h.id=q.horse_id
              LEFT JOIN users au ON au.id=q.assigned_to
              LEFT JOIN users ru ON ru.id=q.resolved_by
              WHERE q.id=?`)
    .bind(id)
    .first();
  if (!row) throw new HttpError(404, "not_found", "Quality issue not found");
  return row;
}

async function appendQualityEvent(db: D1Database, issueId: number, eventType: QualityEventType, actorUserId: string | null, note: string | null): Promise<void> {
  await db
    .prepare("INSERT INTO data_quality_events(issue_id,event_type,actor_user_id,note,created_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)")
    .bind(issueId, eventType, actorUserId, note)
    .run();
}

function serializeIssue(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: Number(row.id),
    horse_id: row.horse_id == null ? null : Number(row.horse_id),
    horse_name_latin: row.horse_name_latin ?? null,
    horse_name_native: row.horse_name_native ?? null,
    horse_register_no: row.horse_register_no ?? null,
    issue_code: row.issue_code,
    severity: row.severity,
    field_name: row.field_name ?? null,
    message: row.message,
    details: row.details_json ? safeParse(row.details_json as string) : null,
    detected_at: row.detected_at,
    resolved_at: row.resolved_at ?? null,
    resolution_note: row.resolution_note ?? null,
    status: row.status,
    assigned_to: row.assigned_to ?? null,
    assignee_name: row.assignee_name ?? null,
    assigned_at: row.assigned_at ?? null,
    source: row.source ?? null,
    rule_version: row.rule_version ?? null,
    resolved_by: row.resolved_by ?? null,
    resolver_name: row.resolver_name ?? null,
    age_days: row.detected_at ? Math.max(0, Math.floor((Date.now() - Date.parse(String(row.detected_at))) / 86_400_000)) : null,
  };
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * R145-E04: the queue list. Filters: status (open|assigned|resolved|all),
 * severity, issue_code, assigned=me|unassigned|<user-id>. The response always
 * carries the reconciled counts (open/assigned/resolved, by severity, by
 * code) computed from the SAME table so dashboard numbers and rows can
 * never drift apart.
 */
export async function adminQualityQueue(request: Request, env: QualityAuthEnv): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status") ?? "open";
  if (!["open", "assigned", "resolved", "all"].includes(statusParam)) {
    throw new HttpError(400, "invalid_status", "status must be one of open, assigned, resolved, all");
  }
  const severityParam = url.searchParams.get("severity");
  if (severityParam != null && !["info", "warning", "error"].includes(severityParam)) {
    throw new HttpError(400, "invalid_severity", "severity must be one of info, warning, error");
  }
  const codeParam = url.searchParams.get("issue_code");
  const codesParam = url.searchParams.get("issue_codes");
  const horseIdRaw = url.searchParams.get("horse_id");
  const assignedParam = url.searchParams.get("assigned");
  const limitRaw = Number(url.searchParams.get("limit") ?? "100");
  const limit = Number.isInteger(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 100;

  const clauses: string[] = [];
  const bindings: unknown[] = [];
  if (statusParam !== "all") {
    clauses.push("q.status=?");
    bindings.push(statusParam);
  }
  if (severityParam) {
    clauses.push("q.severity=?");
    bindings.push(severityParam);
  }
  if (codeParam) {
    clauses.push("q.issue_code=?");
    bindings.push(codeParam);
  } else if (codesParam) {
    const codes = codesParam.split(",").map((c) => c.trim()).filter((c) => /^[A-Z0-9_]{2,64}$/.test(c)).slice(0, 25);
    if (codes.length) {
      clauses.push(`q.issue_code IN (${codes.map(() => "?").join(",")})`);
      bindings.push(...codes);
    }
  }
  if (horseIdRaw != null && horseIdRaw !== "") {
    const horseId = Number(horseIdRaw);
    if (!Number.isInteger(horseId) || horseId <= 0) throw new HttpError(400, "invalid_horse_id", "horse_id must be a positive integer");
    clauses.push("q.horse_id=?");
    bindings.push(horseId);
  }
  if (assignedParam === "unassigned") {
    clauses.push("q.assigned_to IS NULL");
  } else if (assignedParam === "me") {
    clauses.push("q.assigned_to=?");
    bindings.push(auth.user.id);
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const [rows, statusCounts, severityCounts, codeCounts] = await env.DB.batch([
    env.DB
      .prepare(`SELECT ${ISSUE_LIST_COLUMNS} FROM data_quality_issues q
                LEFT JOIN horses h ON h.id=q.horse_id
                LEFT JOIN users au ON au.id=q.assigned_to
                LEFT JOIN users ru ON ru.id=q.resolved_by
                ${whereSql}
                ORDER BY CASE q.severity WHEN 'error' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, q.id DESC LIMIT ?`)
      .bind(...bindings, limit),
    env.DB.prepare("SELECT status AS value,COUNT(*) AS count FROM data_quality_issues GROUP BY status"),
    env.DB.prepare("SELECT severity AS value,COUNT(*) AS count FROM data_quality_issues WHERE status<>'resolved' GROUP BY severity"),
    env.DB.prepare("SELECT issue_code AS value,COUNT(*) AS count FROM data_quality_issues WHERE status<>'resolved' GROUP BY issue_code ORDER BY count DESC LIMIT 20"),
  ]);

  const statusMap = new Map((statusCounts.results as Array<Record<string, unknown>>).map((row) => [String(row.value), Number(row.count)]));
  return json({
    issues: (rows.results as Array<Record<string, unknown>>).map(serializeIssue),
    counts: {
      open: statusMap.get("open") ?? 0,
      assigned: statusMap.get("assigned") ?? 0,
      resolved: statusMap.get("resolved") ?? 0,
      total: [...statusMap.values()].reduce((sum, value) => sum + value, 0),
      unresolved_by_severity: (severityCounts.results as Array<Record<string, unknown>>).map((row) => ({ value: row.value, count: Number(row.count) })),
      unresolved_by_code: (codeCounts.results as Array<Record<string, unknown>>).map((row) => ({ value: row.value, count: Number(row.count) })),
    },
    low_risk_bulk_codes: [...LOW_RISK_QUALITY_CODES],
    limit,
    note: "Bulk review is restricted to the low-risk codes listed here; duplicate and parent-conflict cases must be resolved individually through the merge preview or a documented correction.",
  });
}

/** R145-E04: one issue + its full lifecycle history. */
export async function adminQualityIssueDetail(request: Request, env: QualityAuthEnv, issueId: number): Promise<Response> {
  await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  const row = await loadIssueOr404(env.DB, issueId);
  const events = await env.DB
    .prepare(`SELECT e.id,e.event_type,e.actor_user_id,e.note,e.created_at,u.display_name AS actor_name
              FROM data_quality_events e LEFT JOIN users u ON u.id=e.actor_user_id
              WHERE e.issue_id=? ORDER BY e.id ASC LIMIT 200`)
    .bind(issueId)
    .all();
  return json({
    issue: serializeIssue(row),
    history: (events.results as Array<Record<string, unknown>>).map((event) => ({
      id: Number(event.id),
      event_type: event.event_type,
      actor_user_id: event.actor_user_id ?? null,
      actor_name: event.actor_name ?? null,
      note: event.note ?? null,
      created_at: event.created_at,
    })),
  });
}

/** R145-E04: assign a reviewer (status open|resolved -> assigned). */
export async function adminAssignQualityIssue(request: Request, env: QualityAuthEnv, issueId: number): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const parsed = AssignSchema.safeParse(await readJson<unknown>(request, 16 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_assignment", "Assignment failed validation", parsed.error.flatten());
  const issue = await loadIssueOr404(env.DB, issueId);
  const assignee = await env.DB.prepare("SELECT id,is_active FROM users WHERE id=?").bind(parsed.data.assignee_user_id).first<{ id: string; is_active: number }>();
  if (!assignee) throw new HttpError(404, "assignee_not_found", "Assignee user does not exist");
  if (Number(assignee.is_active) !== 1) throw new HttpError(422, "assignee_inactive", "Assignee account is deactivated");
  const now = isoNow();
  await env.DB.batch([
    env.DB.prepare("UPDATE data_quality_issues SET status='assigned', assigned_to=?, assigned_at=? WHERE id=?").bind(assignee.id, now, issueId),
    appendQualityEventBatch(env.DB, issueId, "assigned", auth.user.id, parsed.data.note ?? `Assigned to ${assignee.id}`),
  ]);
  invalidateQualitySummaryCache(env.DB);
  return json({ ok: true, id: issueId, status: "assigned", assigned_to: assignee.id, assigned_at: now });
}

/** R145-E04: resolve with a mandatory reason (status -> resolved). */
export async function adminResolveQualityIssue(request: Request, env: QualityAuthEnv, issueId: number): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const parsed = ResolveSchema.safeParse(await readJson<unknown>(request, 16 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_resolution", "A resolution note of at least 3 characters is required", parsed.error.flatten());
  await loadIssueOr404(env.DB, issueId);
  const now = isoNow();
  await env.DB.batch([
    env.DB.prepare("UPDATE data_quality_issues SET status='resolved', resolved_at=?, resolved_by=?, resolution_note=? WHERE id=?").bind(now, auth.user.id, parsed.data.resolution_note, issueId),
    appendQualityEventBatch(env.DB, issueId, "resolved", auth.user.id, parsed.data.resolution_note),
  ]);
  invalidateQualitySummaryCache(env.DB);
  return json({ ok: true, id: issueId, status: "resolved", resolved_at: now });
}

/** R145-E04: reopen a resolved issue — history is preserved, never erased. */
export async function adminReopenQualityIssue(request: Request, env: QualityAuthEnv, issueId: number): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const parsed = ReopenSchema.safeParse(await readJson<unknown>(request, 16 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_reopen", "A reopen note of at least 3 characters is required", parsed.error.flatten());
  const issue = await loadIssueOr404(env.DB, issueId);
  const wasResolved = issue.status === "resolved";
  const now = isoNow();
  const nextStatus: QualityStatus = issue.assigned_to ? "assigned" : "open";
  await env.DB.batch([
    env.DB
      .prepare("UPDATE data_quality_issues SET status=?, resolved_at=NULL, resolved_by=NULL, resolution_note=NULL WHERE id=?")
      .bind(nextStatus, issueId),
    appendQualityEventBatch(env.DB, issueId, "reopened", auth.user.id, parsed.data.note),
  ]);
  invalidateQualitySummaryCache(env.DB);
  return json({ ok: true, id: issueId, status: nextStatus, reopened_from: wasResolved ? "resolved" : null });
}

/** R145-E04: append a free-text note to the issue history. */
export async function adminQualityIssueNote(request: Request, env: QualityAuthEnv, issueId: number): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const parsed = NoteSchema.safeParse(await readJson<unknown>(request, 16 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_note", "A note is required", parsed.error.flatten());
  await loadIssueOr404(env.DB, issueId);
  await appendQualityEvent(env.DB, issueId, "note", auth.user.id, parsed.data.note);
  return json({ ok: true, id: issueId, noted: true }, { status: 201 });
}

/**
 * R145-E04: bulk resolve — EXPLICIT low-risk codes only. Every id is checked
 * against LOW_RISK_QUALITY_CODES AND severity='info'; a single high-risk row
 * (e.g. a parent-role conflict or a register duplicate) refuses the whole
 * batch. This is the plan's "allow bulk review only for explicitly defined
 * low-risk cases" — and the reason name-only bulk auto-merging stays
 * unavailable: nothing here merges anything.
 */
export async function adminBulkResolveQualityIssues(request: Request, env: QualityAuthEnv): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const parsed = BulkResolveSchema.safeParse(await readJson<unknown>(request, 64 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_bulk_resolve", "Bulk resolve failed validation", parsed.error.flatten());
  const ids = [...new Set(parsed.data.ids)];
  const placeholders = ids.map(() => "?").join(",");
  const rows = (await env.DB.prepare(`SELECT id,issue_code,severity,status FROM data_quality_issues WHERE id IN (${placeholders})`).bind(...ids).all()).results as Array<Record<string, unknown>>;
  if (rows.length !== ids.length) throw new HttpError(404, "not_found", "One or more issues do not exist");
  const lowRisk = new Set<string>(LOW_RISK_QUALITY_CODES);
  const refused = rows.filter((row) => !lowRisk.has(String(row.issue_code)) || String(row.severity) !== "info");
  if (refused.length) {
    throw new HttpError(
      422,
      "bulk_resolve_restricted",
      "Bulk review is only available for the explicitly defined low-risk info codes; resolve the refused rows individually",
      { refused_ids: refused.map((row) => Number(row.id)) },
    );
  }
  const now = isoNow();
  await env.DB.batch([
    env.DB.prepare(`UPDATE data_quality_issues SET status='resolved', resolved_at=?, resolved_by=?, resolution_note=? WHERE id IN (${placeholders}) AND status<>'resolved'`).bind(now, auth.user.id, parsed.data.resolution_note, ...ids),
    ...ids.map((id) => appendQualityEventBatch(env.DB, id, "resolved", auth.user.id, `[bulk] ${parsed.data.resolution_note}`)),
  ]);
  invalidateQualitySummaryCache(env.DB);
  return json({ ok: true, resolved: ids.length, ids });
}

function appendQualityEventBatch(db: D1Database, issueId: number, eventType: QualityEventType, actorUserId: string, note: string) {
  return db
    .prepare("INSERT INTO data_quality_events(issue_id,event_type,actor_user_id,note,created_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)")
    .bind(issueId, eventType, actorUserId, note);
}

/**
 * R145-E04: seed the queue from the R143-E01 corpus measurements. Idempotent
 * detectors over live canonical rows; an unresolved (issue_code, horse_id)
 * row is never duplicated. Detectors (bounded, plan-derived):
 *   - SEX_ROLE_SIRE_FEMALE  (E01: 106)  — a female-classified horse assigned as father
 *   - SEX_ROLE_DAM_MALE     (E01: 161)  — a male-classified horse assigned as mother
 *   - PARENT_BOTH_SIDES     (E01: 2)    — the same horse on both parent sides
 *   - REGISTER_NO_DUPLICATE (E01: 15+)  — register_no shared by >1 live horse
 *   - BIRTH_DATE_YEAR_MISMATCH (E01: 11) — birth_date year contradicts birth_year
 * Scanning never writes canonical data; corrections follow the normal
 * validation/review path (merge commands / horse edit / change requests).
 */
export async function adminQualityScan(request: Request, env: QualityAuthEnv): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const url = new URL(request.url);
  const resumeRaw = Number(url.searchParams.get("resume_after") ?? "0");
  const resumeAfter = Number.isInteger(resumeRaw) && resumeRaw > 0 ? resumeRaw : 0;
  // Keyset-paged windows: one call processes at most SCAN_WINDOW horses per
  // detector. Production corpora (95k horses, ~60k parent links) NEVER fit a
  // single request — the caller loops on resume_after until completed=true.
  // R146 production fix: every detector scans a bounded ID RANGE
  // (id > resume_after AND id <= window_end), not "the first N matches over
  // the remaining table". At production scale a rare-match query with only
  // LIMIT bounds re-scans the whole 95k-row tail every pass (PARENT_BOTH_SIDES
  // alone measured 6.5s+), blew the adapter's 8s statement deadline and 500'd
  // every pass. An ID-range window is a PK range scan — O(window) always.
  const SCAN_WINDOW = 3_000; // free-tier Workers CPU budget: ~3k rows per pass keeps every pass under the 1102 limit
  const windowEnd = resumeAfter + SCAN_WINDOW;
  const maxHorseId = Number((await env.DB.prepare("SELECT COALESCE(MAX(id),0) AS m FROM horses").first<{ m: number | null }>())?.m ?? 0);
  // R146 gap skip: production ids are SPARSE (95,639 horses but imports carry
  // ids up to ~10.1M). Walking 3k-id windows through a 9M-id gap would burn
  // thousands of pointless passes. One PK probe — the next EXISTING id —
  // lets a pass whose window contains no horses jump the whole gap at once.
  const nextExistingId = Number((await env.DB.prepare("SELECT COALESCE(MIN(id),0) AS n FROM horses WHERE id>?").bind(resumeAfter).first<{ n: number | null }>())?.n ?? 0);
  const gapAhead = nextExistingId === 0 || nextExistingId > windowEnd;
  let detected: Array<{ horse_id: number | null; issue_code: string; severity: "info" | "warning" | "error"; field_name: string | null; message: string; details: string; dedupe: string }> = [];
  let maxProcessed = resumeAfter;
  let completed = gapAhead ? nextExistingId === 0 || nextExistingId - 1 >= maxHorseId : windowEnd >= maxHorseId;
  if (gapAhead) maxProcessed = nextExistingId === 0 ? maxHorseId : nextExistingId - 1;

  // Sex-role conflicts — the unified B09 classifier decides, never a substring.
  const parentRows = (await env.DB.prepare(
    `SELECT c.id AS child_id,c.name_latin AS child_name,f.id AS parent_id,f.name_latin AS parent_name,f.sex_desc
     FROM horses c JOIN horses f ON f.id=c.father_id
     WHERE c.deleted_at IS NULL AND f.deleted_at IS NULL AND c.id>? AND c.id<=?
     ORDER BY c.id LIMIT ${SCAN_WINDOW}`,
  ).bind(resumeAfter, windowEnd).all()).results as Array<Record<string, unknown>>;
  for (const row of parentRows) {
    maxProcessed = Math.max(maxProcessed, Number(row.child_id));
    if (classifyBreedingSex(row.sex_desc as string | null) === "female") {
      detected.push({
        horse_id: Number(row.parent_id),
        issue_code: "SEX_ROLE_SIRE_FEMALE",
        severity: "error",
        field_name: "father_id",
        message: `Recorded as sire (father) of #${Number(row.child_id)} (${String(row.child_name ?? "")}) but the sex classification is female`,
        details: JSON.stringify({ child_id: Number(row.child_id), parent_id: Number(row.parent_id), side: "father" }),
        dedupe: `SEX_ROLE_SIRE_FEMALE:${Number(row.parent_id)}:${Number(row.child_id)}`,
      });
    }
  }
  maxProcessed = Math.max(maxProcessed, windowEnd);

  const motherRows = (await env.DB.prepare(
    `SELECT c.id AS child_id,c.name_latin AS child_name,m.id AS parent_id,m.name_latin AS parent_name,m.sex_desc
     FROM horses c JOIN horses m ON m.id=c.mother_id
     WHERE c.deleted_at IS NULL AND m.deleted_at IS NULL AND c.id>? AND c.id<=?
     ORDER BY c.id LIMIT ${SCAN_WINDOW}`,
  ).bind(resumeAfter, windowEnd).all()).results as Array<Record<string, unknown>>;
  for (const row of motherRows) {
    maxProcessed = Math.max(maxProcessed, Number(row.child_id));
    if (classifyBreedingSex(row.sex_desc as string | null) === "male") {
      detected.push({
        horse_id: Number(row.parent_id),
        issue_code: "SEX_ROLE_DAM_MALE",
        severity: "error",
        field_name: "mother_id",
        message: `Recorded as dam (mother) of #${Number(row.child_id)} (${String(row.child_name ?? "")}) but the sex classification is male`,
        details: JSON.stringify({ child_id: Number(row.child_id), parent_id: Number(row.parent_id), side: "mother" }),
        dedupe: `SEX_ROLE_DAM_MALE:${Number(row.parent_id)}:${Number(row.child_id)}`,
      });
    }
  }
  maxProcessed = Math.max(maxProcessed, windowEnd);

  // Same horse on both parent sides (E01 P2).
  const bothSides = (await env.DB.prepare(
    `SELECT id,name_latin,father_id,mother_id FROM horses
     WHERE deleted_at IS NULL AND father_id IS NOT NULL AND father_id=mother_id AND id>? AND id<=?
     ORDER BY id LIMIT ${SCAN_WINDOW}`,
  ).bind(resumeAfter, windowEnd).all()).results as Array<Record<string, unknown>>;
  for (const row of bothSides) {
    maxProcessed = Math.max(maxProcessed, Number(row.id));
    detected.push({
      horse_id: Number(row.id),
      issue_code: "PARENT_BOTH_SIDES",
      severity: "warning",
      field_name: "father_id,mother_id",
      message: `Horse #${Number(row.father_id)} is recorded on BOTH parent sides`,
      details: JSON.stringify({ parent_id: Number(row.father_id) }),
      dedupe: `PARENT_BOTH_SIDES:${Number(row.id)}`,
    });
  }
  maxProcessed = Math.max(maxProcessed, windowEnd);

  // register_no duplicate groups (E01 P2) — one issue per EXTRA member row,
  // windowed on horse id. The duplicate-group subquery is globally capped:
  // the queue surfaces the first REGISTER_GROUP_CAP duplicate registers per
  // call; the idempotent dedupe makes repeated calls cheap, never duplicating.
  const REGISTER_GROUP_CAP = 200;
  const duplicateRegisters = (await env.DB.prepare(
    `SELECT id,register_no FROM horses
     WHERE deleted_at IS NULL AND register_no IS NOT NULL AND TRIM(register_no)<>'' AND id>? AND id<=?
       AND register_no IN (SELECT register_no FROM (SELECT register_no FROM horses WHERE deleted_at IS NULL AND register_no IS NOT NULL AND TRIM(register_no)<>'' GROUP BY register_no HAVING COUNT(*)>1 LIMIT ${REGISTER_GROUP_CAP}))
     ORDER BY id LIMIT ${SCAN_WINDOW}`,
  ).bind(resumeAfter, windowEnd).all()).results as Array<Record<string, unknown>>;
  const seenRegister = new Map<string, number>();
  for (const row of duplicateRegisters) {
    maxProcessed = Math.max(maxProcessed, Number(row.id));
    const key = String(row.register_no).trim();
    const firstId = seenRegister.get(key);
    if (firstId == null) {
      seenRegister.set(key, Number(row.id));
      continue;
    }
    detected.push({
      horse_id: Number(row.id),
      issue_code: "REGISTER_NO_DUPLICATE",
      severity: "warning",
      field_name: "register_no",
      message: `register_no '${key}' is shared with horse #${firstId} — route through the duplicate workbench, never bulk-merge`,
      details: JSON.stringify({ register_no: key, other_horse_id: firstId }),
      dedupe: `REGISTER_NO_DUPLICATE:${Number(row.id)}`,
    });
  }
  maxProcessed = Math.max(maxProcessed, windowEnd);

  // birth_date / birth_year contradictions (E01 P2).
  const dateMismatches = (await env.DB.prepare(
    `SELECT id,name_latin,birth_date,birth_year FROM horses
     WHERE deleted_at IS NULL AND birth_date IS NOT NULL AND TRIM(birth_date)<>''
       AND birth_year IS NOT NULL AND CAST(SUBSTR(TRIM(birth_date),1,4) AS INTEGER)<>birth_year AND id>? AND id<=?
     ORDER BY id LIMIT ${SCAN_WINDOW}`,
  ).bind(resumeAfter, windowEnd).all()).results as Array<Record<string, unknown>>;
  for (const row of dateMismatches) {
    maxProcessed = Math.max(maxProcessed, Number(row.id));
    detected.push({
      horse_id: Number(row.id),
      issue_code: "BIRTH_DATE_YEAR_MISMATCH",
      severity: "warning",
      field_name: "birth_date,birth_year",
      message: `birth_date '${String(row.birth_date).trim()}' contradicts birth_year ${Number(row.birth_year)}`,
      details: JSON.stringify({ birth_date: String(row.birth_date).trim(), birth_year: Number(row.birth_year) }),
      dedupe: `BIRTH_DATE_YEAR_MISMATCH:${Number(row.id)}`,
    });
  }
  maxProcessed = Math.max(maxProcessed, windowEnd);

  // Write cap: one call commits at most WRITE_CAP findings — a single pass
  // over a production window can detect far more than one batch should write.
  // Freshness is computed against ALL detections first; the cap then applies
  // to the FRESH rows only. When fresh findings exceed the cap the cursor
  // STAYS on the window (the next pass re-detects; the idempotent dedupe
  // skips everything already queued and writes the next slice — the window
  // drains pass by pass and the scan still terminates). When every detection
  // is already queued (fresh=0, e.g. re-running over a scanned window) the
  // cursor advances normally so the scan can never stall.
  const WRITE_CAP = 150;
  const detectedTotal = detected.length;

  let stayOnWindow = false;
  let created = 0;
  {
    const existing = new Set<string>();
    const codes = [...new Set(detected.map((d) => d.issue_code))];
    for (const code of codes) {
      const rows = (await env.DB.prepare("SELECT id,horse_id,details_json FROM data_quality_issues WHERE issue_code=? AND status<>'resolved'").bind(code).all()).results as Array<Record<string, unknown>>;
      for (const row of rows) {
        const details = typeof row.details_json === "string" ? safeParse(row.details_json) : row.details_json;
        const child = details && typeof details === "object" && (details as Record<string, unknown>).child_id != null ? `:${Number((details as Record<string, unknown>).child_id)}` : "";
        if (row.horse_id != null) existing.add(`${code}:${Number(row.horse_id)}${child}`);
      }
    }
    detected = detected.filter((d) => d.horse_id == null || !existing.has(d.dedupe));
    if (detected.length > WRITE_CAP) {
      detected = detected.slice(0, WRITE_CAP);
      stayOnWindow = true;
    }
  }

  if (detected.length) {
    const fresh = detected;
    if (fresh.length) {
      // Batched write: chunked pipelined INSERT batches (the previous per-row
      // INSERT+SELECT pairs were too slow through Hyperdrive at corpus scale;
      // a single 150-statement batch then blew the adapter's 20s batch
      // deadline in production — measured ~130ms/statement through the
      // Hyperdrive proxy, so chunks stay well under it at 40).
      const maxIdBefore = Number((await env.DB.prepare("SELECT COALESCE(MAX(id),0) AS m FROM data_quality_issues").first<{ m: number | null }>())?.m ?? 0);
      const WRITE_CHUNK = 40;
      for (let i = 0; i < fresh.length; i += WRITE_CHUNK) {
        await env.DB.batch(
          fresh.slice(i, i + WRITE_CHUNK).map((d) =>
            env.DB
              .prepare("INSERT INTO data_quality_issues(horse_id,issue_code,severity,field_name,message,details_json,source,rule_version) VALUES(?,?,?,?,?,?,?,?)")
              .bind(d.horse_id, d.issue_code, d.severity, d.field_name, d.message, d.details, "e04_corpus_scan", IssueScanRuleVersion),
          ),
        );
      }
      // Every fresh row now has id > maxIdBefore and source='e04_corpus_scan'
      // (a partially-failed chunk set is healed by the idempotent dedupe: the
      // next pass re-detects only the rows that never landed). One statement
      // appends the 'detected' event for each — and repairs any events a
      // previously interrupted scan pass left missing.
      const eventResult = await env.DB.prepare(
        `INSERT INTO data_quality_events(issue_id,event_type,actor_user_id,note,created_at)
         SELECT id,'detected',?,'Detected by '||issue_code||' rule ('||?||')',CURRENT_TIMESTAMP
         FROM data_quality_issues q
         WHERE q.source='e04_corpus_scan' AND q.id>?
           AND NOT EXISTS(SELECT 1 FROM data_quality_events e WHERE e.issue_id=q.id AND e.event_type='detected')
         LIMIT 4000`,
      ).bind(auth.user.id, IssueScanRuleVersion, maxIdBefore).run();
      void eventResult;
      const createdRows = await env.DB.prepare(
        `SELECT COUNT(*) AS count FROM data_quality_issues WHERE source='e04_corpus_scan' AND id>?`,
      ).bind(maxIdBefore).first<{ count: number }>();
      created = Number(createdRows?.count ?? 0);
    }
  }

  // Repair pass for rows a previously interrupted scan left without a
  // 'detected' event (bounded; cheap when nothing is missing).
  await env.DB.prepare(
    `INSERT INTO data_quality_events(issue_id,event_type,actor_user_id,note,created_at)
     SELECT q.id,'detected',?,'Detected by '||q.issue_code||' rule ('||?||') (repaired)',CURRENT_TIMESTAMP
     FROM data_quality_issues q
     WHERE q.source='e04_corpus_scan'
       AND NOT EXISTS(SELECT 1 FROM data_quality_events e WHERE e.issue_id=q.id AND e.event_type='detected')
     LIMIT 4000`,
  ).bind(auth.user.id, IssueScanRuleVersion).run();

  const openCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM data_quality_issues WHERE status<>'resolved'").first<{ count: number }>();
  const scanCompleted = completed && !stayOnWindow;
  invalidateQualitySummaryCache(env.DB);
  return json({
    ok: true,
    detected_candidates: detectedTotal,
    created,
    open_issues: Number(openCount?.count ?? 0),
    rule_version: IssueScanRuleVersion,
    completed: scanCompleted,
    resume_after: scanCompleted ? null : (stayOnWindow ? resumeAfter : maxProcessed),
    scanned_from: resumeAfter,
    scanned_to: stayOnWindow ? resumeAfter : maxProcessed,
    note: "Read-only canonical scan; queue rows only; keyset-paged — repeat with resume_after until completed=true. Canonical corrections follow the normal validation/review path (merge commands, horse edit, change requests).",
  });
}


// ---------------------------------------------------------------------------
// R153: Permission-scoped warnings summary, microchip/identifier conflict
// workbench, and manual staff flags/notes on horses.
// ---------------------------------------------------------------------------

const ResolveConflictSchema = z.object({
  decision: z.enum(["keep_both", "keep_primary", "keep_secondary", "escalate", "resolved"]).default("resolved"),
  resolution_note: z.string().trim().min(3, "Enter a brief resolution note").max(2000),
});

const CreateFlagSchema = z.object({
  horse_id: z.number().int().positive(),
  issue_code: z.string().trim().regex(/^[A-Z0-9_]{3,64}$/).default("STAFF_REVIEW_FLAG"),
  severity: z.enum(["info", "warning", "error"]).default("warning"),
  field_name: z.string().trim().max(80).nullable().optional(),
  message: z.string().trim().min(3, "Describe the flag or note").max(1200),
});

async function safePermissions(db: D1Database, user: Parameters<typeof resolveUserPermissions>[1]): Promise<Set<string>> {
  try {
    return new Set(await resolveUserPermissions(db, user));
  } catch {
    return new Set(capabilitiesForRole(user.role));
  }
}

const qualitySummaryCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();
const QUALITY_SUMMARY_TTL_MS = 15_000;

export function invalidateQualitySummaryCache(db?: D1Database): void {
  if (!db) {
    qualitySummaryCache.clear();
    return;
  }
  const prefix = `${databaseRuntimeIdentity(db)}::`;
  for (const key of qualitySummaryCache.keys()) {
    if (key.startsWith(prefix)) qualitySummaryCache.delete(key);
  }
}

export async function adminQualitySummary(request: Request, env: QualityAuthEnv): Promise<Response> {
  const auth = await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME);
  const perms = await safePermissions(env.DB, auth.user);
  const canQuality = perms.has("quality.read") || perms.has("horse.edit");
  const canConflicts = perms.has("horse.edit") || perms.has("quality.read");
  const canPeople = perms.has("person.read") || perms.has("person.edit");
  const canClaims = perms.has("claim.review") || perms.has("change.review");
  if (!canQuality && !canConflicts && !canPeople && !canClaims) {
    throw new HttpError(403, "forbidden", "Your account does not have access to registry warnings");
  }
  const cacheKey = `${databaseRuntimeIdentity(env.DB)}::${auth.user.role}::${canQuality ? 1 : 0}${canConflicts ? 1 : 0}${canPeople ? 1 : 0}${canClaims ? 1 : 0}`;
  const now = Date.now();
  const cached = qualitySummaryCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return json(cached.payload, { headers: { "cache-control": "private, max-age=10" } });
  }
  // Parallelize all authorized sections and fold manual_flags into the primary quality scan
  const [qualityPart, conflictsPart, peoplePart] = await Promise.all([
    canQuality
      ? (async () => {
          try {
            const [totRes, codeRes] = await Promise.all([
              env.DB.prepare(
                `SELECT COUNT(*) AS total,
                        COALESCE(SUM(CASE WHEN severity='error' THEN 1 ELSE 0 END), 0) AS errors,
                        COALESCE(SUM(CASE WHEN severity='warning' THEN 1 ELSE 0 END), 0) AS warnings,
                        COALESCE(SUM(CASE WHEN source='manual_staff_flag' THEN 1 ELSE 0 END), 0) AS manual_flags
                 FROM data_quality_issues WHERE status<>'resolved'`,
              ).first<{ total: number; errors: number; warnings: number; manual_flags: number }>(),
              env.DB.prepare(
                `SELECT issue_code AS value, COUNT(*) AS count
                 FROM data_quality_issues WHERE status<>'resolved'
                 GROUP BY issue_code ORDER BY count DESC LIMIT 20`,
              ).all<{ value: string; count: number }>(),
            ]);
            return {
              openIssues: Number(totRes?.total ?? 0),
              errorIssues: Number(totRes?.errors ?? 0),
              warningIssues: Number(totRes?.warnings ?? 0),
              manualFlags: Number(totRes?.manual_flags ?? 0),
              byCode: (codeRes.results ?? []).map((r) => ({ value: String(r.value), count: Number(r.count) })),
            };
          } catch {
            return { openIssues: 0, errorIssues: 0, warningIssues: 0, manualFlags: 0, byCode: [] as Array<{ value: string; count: number }> };
          }
        })()
      : Promise.resolve(null),
    canConflicts
      ? (async () => {
          try {
            const cRes = await env.DB.prepare(
              `SELECT kind, COUNT(*) AS count FROM identifier_conflicts WHERE resolved_at IS NULL GROUP BY kind`,
            ).all<{ kind: string; count: number }>();
            let unresolvedConflicts = 0;
            let diffYearConflicts = 0;
            let sameYearConflicts = 0;
            for (const r of cRes.results ?? []) {
              const cnt = Number(r.count ?? 0);
              unresolvedConflicts += cnt;
              if (String(r.kind).includes("diff_year")) diffYearConflicts += cnt;
              else if (String(r.kind).includes("same_year")) sameYearConflicts += cnt;
            }
            return { unresolvedConflicts, diffYearConflicts, sameYearConflicts };
          } catch {
            return { unresolvedConflicts: 0, diffYearConflicts: 0, sameYearConflicts: 0 };
          }
        })()
      : Promise.resolve(null),
    canPeople
      ? (async () => {
          try {
            const pRes = await env.DB.prepare(
              `SELECT
                  COALESCE(SUM(CASE WHEN name_native_status='copied_latin_needs_farsi' THEN 1 ELSE 0 END), 0) AS needs_farsi,
                  COALESCE(SUM(CASE WHEN TRIM(COALESCE(name_latin, ''))='' THEN 1 ELSE 0 END), 0) AS missing_en,
                  COALESCE(SUM(CASE WHEN TRIM(COALESCE(name_native, ''))='' THEN 1 ELSE 0 END), 0) AS missing_fa
               FROM people WHERE deleted_at IS NULL`,
            ).first<{ needs_farsi: number; missing_en: number; missing_fa: number }>();
            return {
              needsFarsi: Number(pRes?.needs_farsi ?? 0),
              missingEn: Number(pRes?.missing_en ?? 0),
              missingFa: Number(pRes?.missing_fa ?? 0),
            };
          } catch {
            return { needsFarsi: 0, missingEn: 0, missingFa: 0 };
          }
        })()
      : Promise.resolve(null),
  ]);
  const byCode = qualityPart?.byCode ?? [];
  const countFor = (codes: string[]) =>
    byCode.filter((c) => codes.includes(c.value)).reduce((s, c) => s + c.count, 0);
  const payload = {
    role: auth.user.role,
    permissions: {
      can_quality: canQuality,
      can_conflicts: canConflicts,
      can_people: canPeople,
      can_claims: canClaims,
    },
    quality_issues: qualityPart
      ? {
          open_total: qualityPart.openIssues,
          errors: qualityPart.errorIssues,
          warnings: qualityPart.warningIssues,
          manual_flags: qualityPart.manualFlags,
          pedigree_count: countFor(["SEX_ROLE_SIRE_FEMALE", "SEX_ROLE_DAM_MALE", "PARENT_BOTH_SIDES", "PARENT_YEAR_CONFLICT"]),
          dates_count: countFor(["BIRTH_DATE_YEAR_MISMATCH", "BIRTH_YEAR_OUTLIER"]),
          names_count: countFor(["MISSING_NAME_LATIN", "MISSING_NAME_NATIVE"]),
          duplicates_count: countFor(["DUPLICATE_CANDIDATE_FA_YEAR", "DUPLICATE_CANDIDATE_EN_YEAR", "REGISTER_NO_DUPLICATE"]),
          by_code: byCode,
        }
      : null,
    identifier_conflicts: conflictsPart
      ? {
          unresolved_total: conflictsPart.unresolvedConflicts,
          diff_year: conflictsPart.diffYearConflicts,
          same_year: conflictsPart.sameYearConflicts,
        }
      : null,
    people_bilingual: peoplePart
      ? {
          needs_farsi: peoplePart.needsFarsi,
          missing_en: peoplePart.missingEn,
          missing_fa: peoplePart.missingFa,
        }
      : null,
  };
  if (qualitySummaryCache.size > 32) qualitySummaryCache.clear();
  qualitySummaryCache.set(cacheKey, { expiresAt: now + QUALITY_SUMMARY_TTL_MS, payload });
  return json(payload, { headers: { "cache-control": "private, max-age=10" } });
}

export async function adminIdentifierConflicts(request: Request, env: QualityAuthEnv): Promise<Response> {
  await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status") ?? "unresolved";
  if (!["unresolved", "resolved", "all"].includes(statusParam)) {
    throw new HttpError(400, "invalid_status", "status must be unresolved, resolved, or all");
  }
  const kindParam = (url.searchParams.get("kind") ?? "").trim();
  const q = (url.searchParams.get("q") ?? "").trim();
  const limitRaw = Number(url.searchParams.get("limit") ?? "25");
  const limit = Number.isInteger(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 25;
  const offsetRaw = Number(url.searchParams.get("offset") ?? "0");
  const offset = Number.isInteger(offsetRaw) ? Math.min(Math.max(offsetRaw, 0), 200_000) : 0;

  const clauses: string[] = [];
  const bindings: unknown[] = [];
  if (statusParam === "unresolved") clauses.push("c.resolved_at IS NULL");
  else if (statusParam === "resolved") clauses.push("c.resolved_at IS NOT NULL");
  if (kindParam) {
    clauses.push("c.kind=?");
    bindings.push(kindParam);
  }
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    clauses.push("(c.normalized_value LIKE ? OR c.raw_value LIKE ? OR h1.name_latin LIKE ? OR h2.name_latin LIKE ? OR h1.name_native LIKE ? OR h2.name_native LIKE ?)");
    bindings.push(like, like, like, like, like, like);
  }
  const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const [listRes, countRes] = await Promise.all([
    env.DB.prepare(
      `SELECT c.id, c.kind, c.issuer_namespace, c.normalized_value, c.raw_value,
              c.kept_horse_id, c.conflicting_horse_id, c.detected_at, c.resolved_at, c.resolution_note,
              h1.name_latin AS kept_name_latin, h1.name_native AS kept_name_native,
              h1.register_no AS kept_register_no, h1.microchip_no AS kept_microchip,
              h1.birth_year AS kept_birth_year, h1.sex_desc AS kept_sex, h1.deleted_at AS kept_deleted_at,
              h2.name_latin AS conflict_name_latin, h2.name_native AS conflict_name_native,
              h2.register_no AS conflict_register_no, h2.microchip_no AS conflict_microchip,
              h2.birth_year AS conflict_birth_year, h2.sex_desc AS conflict_sex, h2.deleted_at AS conflict_deleted_at
       FROM identifier_conflicts c
       LEFT JOIN horses h1 ON h1.id=c.kept_horse_id
       LEFT JOIN horses h2 ON h2.id=c.conflicting_horse_id
       ${whereSql}
       ORDER BY CASE WHEN c.resolved_at IS NULL THEN 0 ELSE 1 END, c.id ASC
       LIMIT ? OFFSET ?`,
    ).bind(...bindings, limit + 1, offset).all<Record<string, unknown>>(),
    env.DB.prepare(
      `SELECT kind, COUNT(*) AS count FROM identifier_conflicts WHERE resolved_at IS NULL GROUP BY kind`,
    ).all<{ kind: string; count: number }>(),
  ]);

  const rows = listRes.results ?? [];
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).map((r) => ({
    id: Number(r.id),
    kind: String(r.kind),
    issuer_namespace: String(r.issuer_namespace),
    normalized_value: String(r.normalized_value),
    raw_value: String(r.raw_value),
    detected_at: r.detected_at ?? null,
    resolved_at: r.resolved_at ?? null,
    resolution_note: r.resolution_note ?? null,
    kept_horse: {
      id: Number(r.kept_horse_id),
      name_latin: r.kept_name_latin ?? null,
      name_native: r.kept_name_native ?? null,
      register_no: r.kept_register_no ?? null,
      microchip: r.kept_microchip ?? null,
      birth_year: r.kept_birth_year == null ? null : Number(r.kept_birth_year),
      sex: r.kept_sex ?? null,
      deleted_at: r.kept_deleted_at ?? null,
    },
    conflicting_horse: {
      id: Number(r.conflicting_horse_id),
      name_latin: r.conflict_name_latin ?? null,
      name_native: r.conflict_name_native ?? null,
      register_no: r.conflict_register_no ?? null,
      microchip: r.conflict_microchip ?? null,
      birth_year: r.conflict_birth_year == null ? null : Number(r.conflict_birth_year),
      sex: r.conflict_sex ?? null,
      deleted_at: r.conflict_deleted_at ?? null,
    },
  }));

  const unresolvedByKind = (countRes.results ?? []).map((r) => ({ kind: String(r.kind), count: Number(r.count) }));
  return json({
    conflicts: page,
    unresolved_by_kind: unresolvedByKind,
    unresolved_total: unresolvedByKind.reduce((s, x) => s + x.count, 0),
    limit,
    offset,
    nextOffset: hasMore ? offset + limit : null,
  });
}

export async function adminResolveIdentifierConflict(request: Request, env: QualityAuthEnv, conflictId: number): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const parsed = ResolveConflictSchema.safeParse(await readJson<unknown>(request, 8 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_resolution", parsed.error.issues[0]?.message || "Resolution note is required");

  const existing = await env.DB.prepare("SELECT id, resolved_at, kind, normalized_value, kept_horse_id, conflicting_horse_id FROM identifier_conflicts WHERE id=?")
    .bind(conflictId)
    .first<Record<string, unknown>>();
  if (!existing) throw new HttpError(404, "not_found", "Identifier conflict not found");

  const now = isoNow();
  const formattedNote = `[${parsed.data.decision}] ${parsed.data.resolution_note}`;
  await env.DB.prepare("UPDATE identifier_conflicts SET resolved_at=?, resolution_note=? WHERE id=?")
    .bind(now, formattedNote, conflictId)
    .run();

  try {
    await env.DB.prepare(
      `INSERT INTO audit_events(actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, request_id)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      auth.user.id,
      "identifier_conflict.resolve",
      "identifier_conflict",
      String(conflictId),
      JSON.stringify({ resolved_at: existing.resolved_at ?? null }),
      JSON.stringify({ resolved_at: now, decision: parsed.data.decision, note: parsed.data.resolution_note }),
      parsed.data.resolution_note,
      request.headers.get("cf-ray") ?? `req-${Date.now()}`,
    ).run();
  } catch {
    // Non-blocking audit resilience
  }

  invalidateQualitySummaryCache(env.DB);
  return json({ ok: true, id: conflictId, resolved_at: now, resolution_note: formattedNote });
}

export async function adminCreateQualityFlag(request: Request, env: QualityAuthEnv): Promise<Response> {
  const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  requireCsrf(request, auth);
  const parsed = CreateFlagSchema.safeParse(await readJson<unknown>(request, 8 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_flag", parsed.error.issues[0]?.message || "Invalid flag payload");

  const horse = await env.DB.prepare("SELECT id FROM horses WHERE id=?").bind(parsed.data.horse_id).first<{ id: number }>();
  if (!horse) throw new HttpError(404, "horse_not_found", "Horse not found");

  const res = await env.DB.prepare(
    `INSERT INTO data_quality_issues(horse_id, issue_code, severity, field_name, message, details_json, status, source, rule_version)
     VALUES(?, ?, ?, ?, ?, ?, 'open', 'manual_staff_flag', 'staff-1.0')`,
  ).bind(
    parsed.data.horse_id,
    parsed.data.issue_code,
    parsed.data.severity,
    parsed.data.field_name ?? null,
    parsed.data.message,
    JSON.stringify({ created_by_user_id: auth.user.id, created_by_name: auth.user.display_name || auth.user.email }),
  ).run();

  const issueId = Number(res.meta.last_row_id ?? 0);
  if (issueId > 0) {
    await appendQualityEvent(env.DB, issueId, "detected", auth.user.id, parsed.data.message);
  }
  const row = issueId > 0 ? await loadIssueOr404(env.DB, issueId) : null;
  invalidateQualitySummaryCache(env.DB);
  return json({ ok: true, issue: row ? serializeIssue(row) : { id: issueId, horse_id: parsed.data.horse_id, issue_code: parsed.data.issue_code, severity: parsed.data.severity, message: parsed.data.message, status: "open" } }, { status: 201 });
}

export async function adminHorseQualityFlags(request: Request, env: QualityAuthEnv, horseId: number): Promise<Response> {
  await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.edit");
  const rows = await env.DB.prepare(
    `SELECT ${ISSUE_LIST_COLUMNS} FROM data_quality_issues q
     LEFT JOIN horses h ON h.id=q.horse_id
     LEFT JOIN users au ON au.id=q.assigned_to
     LEFT JOIN users ru ON ru.id=q.resolved_by
     WHERE q.horse_id=?
     ORDER BY CASE WHEN q.status='resolved' THEN 1 ELSE 0 END,
              CASE q.severity WHEN 'error' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
              q.id DESC
     LIMIT 100`,
  ).bind(horseId).all<Record<string, unknown>>();
  return json({
    horse_id: horseId,
    issues: (rows.results ?? []).map(serializeIssue),
  });
}
