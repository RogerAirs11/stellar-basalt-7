import { requireAuth } from "../../auth/guards";
import { isSupabaseD1Database, querySupabaseCatalogReadOnly } from "../../db/supabaseCompat";
import { json } from "../http";

interface ObservatoryEnv {
  DB: D1Database;
  SESSION_COOKIE_NAME: string;
  DB_RUNTIME?: {
    configuredMode: string;
    primary: "d1" | "turso" | "supabase";
    fallback?: "d1" | "turso" | "supabase";
    active: "d1" | "turso" | "supabase";
    failoverUsed: boolean;
    failoverEligible: boolean;
    reason: string;
  };
}

export interface ObservatoryTableRow {
  table_name: string;
  live_tuples: number;
  dead_tuples: number;
  dead_pct: number;
  total_bytes: number;
  heap_bytes: number;
  index_bytes: number;
  seq_scan: number;
  idx_scan: number;
  last_vacuum: string | null;
  last_autovacuum: string | null;
  last_autoanalyze: string | null;
}

export interface ObservatoryUnusedIndexRow {
  table_name: string;
  index_name: string;
  size_bytes: number;
  size_pretty: string;
  idx_scan: number;
}

export interface ObservatoryFkRow {
  source_table: string;
  source_column: string;
  target_table: string;
  delete_rule: string;
}

export interface ObservatoryReviewQueueRow {
  status: string;
  reason: string;
  cnt: number;
}

export interface ObservatoryResponse {
  provider: "supabase_postgres" | "d1_fallback";
  runtimeActive: string;
  runtimeMode: string;
  capturedAt: string;
  catalog: {
    dbName: string;
    pgVersion: string;
    totalBytes: number;
    totalSizePretty: string;
    tableCount: number;
    indexCount: number;
    unusedIndexCount: number;
    fkCount: number;
    checkCount: number;
    uniqueCount: number;
  } | null;
  stats: {
    numBackends: number;
    xactCommit: number;
    xactRollback: number;
    blksHit: number;
    blksRead: number;
    cacheHitPct: number;
    deadlocks: number;
    tempFiles: number;
    tempSizePretty: string;
    statsResetAt: string | null;
  } | null;
  registryState: {
    canonicalRevision: number | null;
    analyticsStale: boolean | null;
    analyticsSourceRevision: string | null;
    updatedAt: string | null;
  };
  auditCounts: {
    personMerges: number | null;
    personAliases: number | null;
    ownerSplitBackups: number | null;
    superAdmins: number | null;
    totalUsers: number | null;
  };
  tables: ObservatoryTableRow[];
  unusedIndexes: ObservatoryUnusedIndexRow[];
  foreignKeys: ObservatoryFkRow[];
  reviewQueue: ObservatoryReviewQueueRow[];
  notes: string[];
}

const CATALOG_SUMMARY_SQL = `
SELECT
  current_database()::text AS db_name,
  version()::text AS pg_version,
  pg_database_size(current_database())::bigint AS total_bytes,
  pg_size_pretty(pg_database_size(current_database()))::text AS total_size_pretty,
  (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS table_count,
  (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public') AS index_count,
  (SELECT count(*)::int FROM pg_stat_user_indexes WHERE schemaname = 'public' AND idx_scan = 0) AS unused_index_count,
  (SELECT count(*)::int FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype = 'f') AS fk_count,
  (SELECT count(*)::int FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype = 'c') AS check_count,
  (SELECT count(*)::int FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype = 'u') AS unique_count
`;

const DB_STATS_SQL = `
SELECT
  numbackends::int AS num_backends,
  xact_commit::bigint AS xact_commit,
  xact_rollback::bigint AS xact_rollback,
  blks_hit::bigint AS blks_hit,
  blks_read::bigint AS blks_read,
  COALESCE(ROUND(100.0 * blks_hit / NULLIF(blks_hit + blks_read, 0), 3), 0)::float8 AS cache_hit_pct,
  deadlocks::int AS deadlocks,
  temp_files::bigint AS temp_files,
  pg_size_pretty(temp_bytes)::text AS temp_size_pretty,
  stats_reset::text AS stats_reset_at
FROM pg_stat_database
WHERE datname = current_database()
`;

const TOP_TABLES_SQL = `
SELECT
  s.relname::text AS table_name,
  s.n_live_tup::bigint AS live_tuples,
  s.n_dead_tup::bigint AS dead_tuples,
  COALESCE(ROUND(100.0 * s.n_dead_tup / NULLIF(s.n_live_tup + s.n_dead_tup, 0), 2), 0)::float8 AS dead_pct,
  pg_total_relation_size(s.relid)::bigint AS total_bytes,
  pg_relation_size(s.relid)::bigint AS heap_bytes,
  pg_indexes_size(s.relid)::bigint AS index_bytes,
  s.seq_scan::bigint AS seq_scan,
  s.idx_scan::bigint AS idx_scan,
  s.last_vacuum::text AS last_vacuum,
  s.last_autovacuum::text AS last_autovacuum,
  s.last_autoanalyze::text AS last_autoanalyze
FROM pg_stat_user_tables s
WHERE s.schemaname = 'public'
ORDER BY pg_total_relation_size(s.relid) DESC
LIMIT 30
`;

const UNUSED_INDEXES_SQL = `
SELECT
  i.relname::text AS table_name,
  i.indexrelname::text AS index_name,
  pg_relation_size(i.indexrelid)::bigint AS size_bytes,
  pg_size_pretty(pg_relation_size(i.indexrelid))::text AS size_pretty,
  i.idx_scan::bigint AS idx_scan
FROM pg_stat_user_indexes i
JOIN pg_index ix ON ix.indexrelid = i.indexrelid
WHERE i.schemaname = 'public'
  AND i.idx_scan = 0
  AND NOT ix.indisprimary
  AND NOT ix.indisunique
ORDER BY pg_relation_size(i.indexrelid) DESC
LIMIT 15
`;

const CORE_FKS_SQL = `
SELECT
  tc.table_name::text AS source_table,
  kcu.column_name::text AS source_column,
  ccu.table_name::text AS target_table,
  rc.delete_rule::text AS delete_rule
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage ccu
  ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
JOIN information_schema.referential_constraints rc
  ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_schema = 'public'
  AND tc.table_name IN (
    'horses', 'people', 'horse_people', 'horse_co_owners',
    'person_aliases', 'person_merges', 'owner_split_backups',
    'owner_review_queue', 'horse_search_source', 'person_roles',
    'breeding_records', 'horse_racing_stats', 'data_quality_issues'
  )
ORDER BY tc.table_name, kcu.column_name
`;

const REVIEW_QUEUE_SQL = `
SELECT status::text AS status, reason::text AS reason, count(*)::int AS cnt
FROM public.owner_review_queue
GROUP BY status, reason
ORDER BY cnt DESC
LIMIT 30
`;

const PG_REGISTRY_STATE_SQL = `
SELECT
  canonical_revision::int AS canonical_revision,
  analytics_stale::int AS analytics_stale,
  analytics_source_revision::text AS analytics_source_revision,
  updated_at::text AS updated_at
FROM public.registry_state
WHERE id = 1
`;

const AUDIT_COUNTS_SQL = `
SELECT
  (SELECT count(*)::int FROM public.person_merges) AS person_merges,
  (SELECT count(*)::int FROM public.person_aliases) AS person_aliases,
  (SELECT count(*)::int FROM public.owner_split_backups) AS owner_split_backups,
  (SELECT count(*)::int FROM public.users WHERE role = 'super_admin') AS super_admins,
  (SELECT count(*)::int FROM public.users) AS total_users
`;

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function strOrNull(v: unknown): string | null {
  return v === null || v === undefined ? null : String(v);
}

export function csvEscapeObservatoryCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

async function safeCatalog(db: D1Database, sql: string, params?: unknown[]): Promise<Array<Record<string, unknown>>> {
  try {
    return (await querySupabaseCatalogReadOnly(db, sql, params)) ?? [];
  } catch {
    return [];
  }
}

async function loadObservatorySnapshot(env: ObservatoryEnv): Promise<ObservatoryResponse> {
  const runtimeActive = env.DB_RUNTIME?.active ?? (isSupabaseD1Database(env.DB) ? "supabase" : "d1");
  const runtimeMode = env.DB_RUNTIME?.configuredMode ?? (isSupabaseD1Database(env.DB) ? "full" : "fallback");
  const capturedAt = new Date().toISOString();

  if (!isSupabaseD1Database(env.DB)) {
    const notes = [
      "Running on Cloudflare D1 fallback mode: full-table scans and PostgreSQL catalog views are skipped automatically to protect daily D1 row-read limits.",
    ];
    let stateRow: Record<string, unknown> | null = null;
    try {
      stateRow = await env.DB.prepare(
        "SELECT canonical_revision, analytics_stale, analytics_source_revision, updated_at FROM registry_state WHERE id = 1",
      ).first<Record<string, unknown>>();
    } catch {
      stateRow = null;
    }
    return {
      provider: "d1_fallback",
      runtimeActive,
      runtimeMode,
      capturedAt,
      catalog: null,
      stats: null,
      registryState: {
        canonicalRevision: stateRow ? num(stateRow.canonical_revision) : null,
        analyticsStale: stateRow ? num(stateRow.analytics_stale) !== 0 : null,
        analyticsSourceRevision: stateRow ? strOrNull(stateRow.analytics_source_revision) : null,
        updatedAt: stateRow ? strOrNull(stateRow.updated_at) : null,
      },
      auditCounts: {
        personMerges: null,
        personAliases: null,
        ownerSplitBackups: null,
        superAdmins: null,
        totalUsers: null,
      },
      tables: [],
      unusedIndexes: [],
      foreignKeys: [],
      reviewQueue: [],
      notes,
    };
  }

  const [catalogRows, statsRows, tableRows, indexRows, fkRows, queueRows, stateRows, auditRows] =
    await Promise.all([
      safeCatalog(env.DB, CATALOG_SUMMARY_SQL),
      safeCatalog(env.DB, DB_STATS_SQL),
      safeCatalog(env.DB, TOP_TABLES_SQL),
      safeCatalog(env.DB, UNUSED_INDEXES_SQL),
      safeCatalog(env.DB, CORE_FKS_SQL),
      safeCatalog(env.DB, REVIEW_QUEUE_SQL),
      safeCatalog(env.DB, PG_REGISTRY_STATE_SQL),
      safeCatalog(env.DB, AUDIT_COUNTS_SQL),
    ]);

  const cat = catalogRows[0] ?? null;
  const st = statsRows[0] ?? null;
  const rs = stateRows[0] ?? null;
  const ac = auditRows[0] ?? null;

  const notes: string[] = [
    "All metrics are read directly from PostgreSQL catalog/statistics views (pg_stat_user_tables, pg_stat_database, pg_stat_user_indexes, information_schema) with zero full-table scans on live records.",
  ];
  if (env.DB_RUNTIME?.fallback) {
    notes.push("Cloudflare D1 fallback binding is configured; avoid full-table scans on D1 until its 00:00 UTC daily read quota resets.");
  }

  return {
    provider: "supabase_postgres",
    runtimeActive,
    runtimeMode,
    capturedAt,
    catalog: cat
      ? {
          dbName: String(cat.db_name ?? "postgres"),
          pgVersion: String(cat.pg_version ?? "PostgreSQL"),
          totalBytes: num(cat.total_bytes),
          totalSizePretty: String(cat.total_size_pretty ?? "0 B"),
          tableCount: num(cat.table_count),
          indexCount: num(cat.index_count),
          unusedIndexCount: num(cat.unused_index_count),
          fkCount: num(cat.fk_count),
          checkCount: num(cat.check_count),
          uniqueCount: num(cat.unique_count),
        }
      : null,
    stats: st
      ? {
          numBackends: num(st.num_backends),
          xactCommit: num(st.xact_commit),
          xactRollback: num(st.xact_rollback),
          blksHit: num(st.blks_hit),
          blksRead: num(st.blks_read),
          cacheHitPct: num(st.cache_hit_pct),
          deadlocks: num(st.deadlocks),
          tempFiles: num(st.temp_files),
          tempSizePretty: String(st.temp_size_pretty ?? "0 B"),
          statsResetAt: strOrNull(st.stats_reset_at),
        }
      : null,
    registryState: {
      canonicalRevision: rs ? num(rs.canonical_revision) : null,
      analyticsStale: rs ? num(rs.analytics_stale) !== 0 : null,
      analyticsSourceRevision: rs ? strOrNull(rs.analytics_source_revision) : null,
      updatedAt: rs ? strOrNull(rs.updated_at) : null,
    },
    auditCounts: {
      personMerges: ac ? num(ac.person_merges) : null,
      personAliases: ac ? num(ac.person_aliases) : null,
      ownerSplitBackups: ac ? num(ac.owner_split_backups) : null,
      superAdmins: ac ? num(ac.super_admins) : null,
      totalUsers: ac ? num(ac.total_users) : null,
    },
    tables: tableRows.map((r) => ({
      table_name: String(r.table_name ?? ""),
      live_tuples: num(r.live_tuples),
      dead_tuples: num(r.dead_tuples),
      dead_pct: num(r.dead_pct),
      total_bytes: num(r.total_bytes),
      heap_bytes: num(r.heap_bytes),
      index_bytes: num(r.index_bytes),
      seq_scan: num(r.seq_scan),
      idx_scan: num(r.idx_scan),
      last_vacuum: strOrNull(r.last_vacuum),
      last_autovacuum: strOrNull(r.last_autovacuum),
      last_autoanalyze: strOrNull(r.last_autoanalyze),
    })),
    unusedIndexes: indexRows.map((r) => ({
      table_name: String(r.table_name ?? ""),
      index_name: String(r.index_name ?? ""),
      size_bytes: num(r.size_bytes),
      size_pretty: String(r.size_pretty ?? "0 B"),
      idx_scan: num(r.idx_scan),
    })),
    foreignKeys: fkRows.map((r) => ({
      source_table: String(r.source_table ?? ""),
      source_column: String(r.source_column ?? ""),
      target_table: String(r.target_table ?? ""),
      delete_rule: String(r.delete_rule ?? "NO ACTION"),
    })),
    reviewQueue: queueRows.map((r) => ({
      status: String(r.status ?? "open"),
      reason: String(r.reason ?? "unknown"),
      cnt: num(r.cnt),
    })),
    notes,
  };
}

/**
 * Super-Admin-only endpoint reusing the website's existing session cookie & MFA.
 * No separate passcode; lower roles (admin/editor/owner/user) receive 403 Forbidden.
 */
export async function getDatabaseObservatory(request: Request, env: ObservatoryEnv): Promise<Response> {
  await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "super_admin");
  const snapshot = await loadObservatorySnapshot(env);
  return json(snapshot, {
    status: 200,
    headers: {
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function exportDatabaseHealthCsv(request: Request, env: ObservatoryEnv): Promise<Response> {
  await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "super_admin");
  const snapshot = await loadObservatorySnapshot(env);
  const header = [
    "table_name",
    "live_tuples",
    "dead_tuples",
    "dead_pct",
    "total_bytes",
    "heap_bytes",
    "index_bytes",
    "seq_scan",
    "idx_scan",
    "last_vacuum",
    "last_autovacuum",
    "last_autoanalyze",
  ].join(",");

  const lines = snapshot.tables.map((t) =>
    [
      csvEscapeObservatoryCell(t.table_name),
      csvEscapeObservatoryCell(t.live_tuples),
      csvEscapeObservatoryCell(t.dead_tuples),
      csvEscapeObservatoryCell(t.dead_pct.toFixed(2)),
      csvEscapeObservatoryCell(t.total_bytes),
      csvEscapeObservatoryCell(t.heap_bytes),
      csvEscapeObservatoryCell(t.index_bytes),
      csvEscapeObservatoryCell(t.seq_scan),
      csvEscapeObservatoryCell(t.idx_scan),
      csvEscapeObservatoryCell(t.last_vacuum ?? ""),
      csvEscapeObservatoryCell(t.last_autovacuum ?? ""),
      csvEscapeObservatoryCell(t.last_autoanalyze ?? ""),
    ].join(","),
  );

  return new Response([header, ...lines].join("\n"), {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="horse-db-health.csv"',
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

const SAFE_PG_IDENT = /^[a-z_][a-z0-9_]*$/;
const SENSITIVE_COL_RE = /(password|secret|token|cipher|private_key|api_key|credential|recovery_code|totp|salt|hash|session_id|reset_code|otp)/i;

const ALL_TABLES_SQL = `
SELECT
  t.table_name::text AS table_name,
  COALESCE(s.n_live_tup, 0)::bigint AS live_tuples,
  COALESCE(s.n_dead_tup, 0)::bigint AS dead_tuples,
  COALESCE(ROUND(100.0 * COALESCE(s.n_dead_tup, 0) / NULLIF(COALESCE(s.n_live_tup, 0) + COALESCE(s.n_dead_tup, 0), 0), 2), 0)::float8 AS dead_pct,
  COALESCE(pg_total_relation_size(c.oid), 0)::bigint AS total_bytes,
  COALESCE(pg_relation_size(c.oid), 0)::bigint AS heap_bytes,
  COALESCE(pg_indexes_size(c.oid), 0)::bigint AS index_bytes,
  COALESCE(s.seq_scan, 0)::bigint AS seq_scan,
  COALESCE(s.idx_scan, 0)::bigint AS idx_scan,
  (SELECT count(*)::int FROM information_schema.columns ic WHERE ic.table_schema = 'public' AND ic.table_name = t.table_name) AS column_count
FROM information_schema.tables t
LEFT JOIN pg_class c ON c.relname = t.table_name AND c.relnamespace = 'public'::regnamespace
LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
ORDER BY COALESCE(pg_total_relation_size(c.oid), 0) DESC, t.table_name ASC
`;

export function isSensitiveObservatoryColumn(columnName: string): boolean {
  return SENSITIVE_COL_RE.test(columnName);
}

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

function privateJson(data: unknown, status = 200): Response {
  return json(data, {
    status,
    headers: {
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
}

async function resolvePublicTable(db: D1Database, rawName: string | null): Promise<string | null> {
  if (!rawName || !SAFE_PG_IDENT.test(rawName)) return null;
  const rows = await safeCatalog(
    db,
    `SELECT table_name::text AS table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name = $1 LIMIT 1`,
    [rawName],
  );
  return rows.length > 0 ? String(rows[0].table_name) : null;
}

async function loadTableColumns(db: D1Database, tableName: string) {
  const [cols, pks, fks] = await Promise.all([
    safeCatalog(
      db,
      `SELECT
        ordinal_position::int AS ordinal_position,
        column_name::text AS column_name,
        data_type::text AS data_type,
        udt_name::text AS udt_name,
        (is_nullable = 'YES') AS is_nullable,
        column_default::text AS column_default,
        character_maximum_length::int AS max_length
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position ASC`,
      [tableName],
    ),
    safeCatalog(
      db,
      `SELECT kcu.column_name::text AS column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = 'public' AND tc.table_name = $1`,
      [tableName],
    ),
    safeCatalog(
      db,
      `SELECT
        kcu.column_name::text AS column_name,
        ccu.table_name::text AS target_table,
        ccu.column_name::text AS target_column,
        rc.delete_rule::text AS delete_rule
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
      JOIN information_schema.referential_constraints rc
        ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public' AND tc.table_name = $1`,
      [tableName],
    ),
  ]);

  const pkSet = new Set(pks.map((p) => String(p.column_name)));
  const fkMap = new Map<string, { target_table: string; target_column: string; delete_rule: string }>();
  for (const fk of fks) {
    fkMap.set(String(fk.column_name), {
      target_table: String(fk.target_table ?? ""),
      target_column: String(fk.target_column ?? ""),
      delete_rule: String(fk.delete_rule ?? "NO ACTION"),
    });
  }

  return cols.map((c) => {
    const colName = String(c.column_name ?? "");
    const fk = fkMap.get(colName) ?? null;
    return {
      ordinal_position: num(c.ordinal_position),
      column_name: colName,
      data_type: String(c.data_type ?? ""),
      udt_name: String(c.udt_name ?? ""),
      is_nullable: Boolean(c.is_nullable),
      column_default: strOrNull(c.column_default),
      max_length: c.max_length == null ? null : num(c.max_length),
      is_pk: pkSet.has(colName),
      fk_target_table: fk ? fk.target_table : null,
      fk_target_column: fk ? fk.target_column : null,
      fk_delete_rule: fk ? fk.delete_rule : null,
      is_sensitive: isSensitiveObservatoryColumn(colName),
    };
  });
}

function serializeCell(val: unknown, sensitive: boolean): string | number | boolean | null {
  if (val === null || val === undefined) return null;
  if (sensitive) return "[REDACTED]";
  if (typeof val === "number" || typeof val === "boolean") return val;
  if (typeof val === "bigint") return val.toString();
  if (typeof val === "string") return val.length > 2000 ? `${val.slice(0, 2000)}… [truncated]` : val;
  if (val instanceof Date) return val.toISOString();
  try {
    const s = JSON.stringify(val);
    return s.length > 2000 ? `${s.slice(0, 2000)}… [truncated]` : s;
  } catch {
    return String(val);
  }
}

export async function listDatabaseTables(request: Request, env: ObservatoryEnv): Promise<Response> {
  await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "super_admin");
  if (!isSupabaseD1Database(env.DB)) {
    return privateJson({ provider: "d1_fallback", tables: [] });
  }
  const rows = await safeCatalog(env.DB, ALL_TABLES_SQL);
  return privateJson({
    provider: "supabase_postgres",
    tables: rows.map((r) => ({
      table_name: String(r.table_name ?? ""),
      live_tuples: num(r.live_tuples),
      dead_tuples: num(r.dead_tuples),
      dead_pct: num(r.dead_pct),
      total_bytes: num(r.total_bytes),
      heap_bytes: num(r.heap_bytes),
      index_bytes: num(r.index_bytes),
      seq_scan: num(r.seq_scan),
      idx_scan: num(r.idx_scan),
      column_count: num(r.column_count),
    })),
  });
}

export async function getDatabaseTableSchema(request: Request, env: ObservatoryEnv): Promise<Response> {
  await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "super_admin");
  if (!isSupabaseD1Database(env.DB)) {
    return privateJson({ error: { code: "d1_fallback", message: "Schema inspector requires active PostgreSQL provider." } }, 503);
  }
  const url = new URL(request.url);
  const tableName = await resolvePublicTable(env.DB, url.searchParams.get("table"));
  if (!tableName) {
    return privateJson({ error: { code: "invalid_table", message: "Table not found in public schema." } }, 404);
  }

  const [columns, indexes, checks, triggers, statRows] = await Promise.all([
    loadTableColumns(env.DB, tableName),
    safeCatalog(
      env.DB,
      `SELECT
        pi.indexname::text AS index_name,
        ix.indisprimary AS is_primary,
        ix.indisunique AS is_unique,
        COALESCE(ps.idx_scan, 0)::bigint AS idx_scan,
        pg_size_pretty(pg_relation_size(ix.indexrelid))::text AS size_pretty,
        pi.indexdef::text AS index_def
      FROM pg_indexes pi
      JOIN pg_class c ON c.relname = pi.indexname AND c.relnamespace = 'public'::regnamespace
      JOIN pg_index ix ON ix.indexrelid = c.oid
      LEFT JOIN pg_stat_user_indexes ps ON ps.indexrelid = ix.indexrelid
      WHERE pi.schemaname = 'public' AND pi.tablename = $1
      ORDER BY ix.indisprimary DESC, ix.indisunique DESC, pi.indexname ASC`,
      [tableName],
    ),
    safeCatalog(
      env.DB,
      `SELECT
        conname::text AS name,
        pg_get_constraintdef(oid)::text AS definition
      FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace
        AND conrelid = (SELECT oid FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname = $1 LIMIT 1)
        AND contype = 'c'
      ORDER BY conname ASC`,
      [tableName],
    ),
    safeCatalog(
      env.DB,
      `SELECT
        trigger_name::text AS name,
        event_manipulation::text AS event,
        action_timing::text AS timing
      FROM information_schema.triggers
      WHERE trigger_schema = 'public' AND event_object_table = $1
      ORDER BY trigger_name ASC`,
      [tableName],
    ),
    safeCatalog(
      env.DB,
      `SELECT
        COALESCE(s.n_live_tup, 0)::bigint AS live_tuples,
        COALESCE(s.n_dead_tup, 0)::bigint AS dead_tuples,
        COALESCE(pg_total_relation_size(c.oid), 0)::bigint AS total_bytes,
        COALESCE(pg_relation_size(c.oid), 0)::bigint AS heap_bytes,
        COALESCE(pg_indexes_size(c.oid), 0)::bigint AS index_bytes,
        COALESCE(s.seq_scan, 0)::bigint AS seq_scan,
        COALESCE(s.idx_scan, 0)::bigint AS idx_scan
      FROM pg_class c
      LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
      WHERE c.relnamespace = 'public'::regnamespace AND c.relname = $1
      LIMIT 1`,
      [tableName],
    ),
  ]);

  const st = statRows[0] ?? null;
  return privateJson({
    provider: "supabase_postgres",
    table: tableName,
    stats: st
      ? {
          live_tuples: num(st.live_tuples),
          dead_tuples: num(st.dead_tuples),
          total_bytes: num(st.total_bytes),
          heap_bytes: num(st.heap_bytes),
          index_bytes: num(st.index_bytes),
          seq_scan: num(st.seq_scan),
          idx_scan: num(st.idx_scan),
        }
      : null,
    columns,
    indexes: indexes.map((i) => ({
      index_name: String(i.index_name ?? ""),
      is_primary: Boolean(i.is_primary),
      is_unique: Boolean(i.is_unique),
      idx_scan: num(i.idx_scan),
      size_pretty: String(i.size_pretty ?? "0 B"),
      index_def: String(i.index_def ?? ""),
    })),
    checks: checks.map((c) => ({
      name: String(c.name ?? ""),
      definition: String(c.definition ?? ""),
    })),
    triggers: triggers.map((tr) => ({
      name: String(tr.name ?? ""),
      event: String(tr.event ?? ""),
      timing: String(tr.timing ?? ""),
    })),
  });
}

async function queryTableSlice(
  db: D1Database,
  tableName: string,
  opts: { limit: number; offset: number; search: string; orderBy: string | null; orderDir: "asc" | "desc" },
) {
  const started = Date.now();
  const columns = await loadTableColumns(db, tableName);
  const colNames = columns.map((c) => c.column_name);
  const safeSelect = colNames.map(quoteIdent).join(", ");
  const sensitiveSet = new Set(columns.filter((c) => c.is_sensitive).map((c) => c.column_name));

  const pkCol = columns.find((c) => c.is_pk)?.column_name ?? colNames[0] ?? null;
  const validOrder = opts.orderBy && colNames.includes(opts.orderBy) ? opts.orderBy : pkCol;
  const orderClause = validOrder ? ` ORDER BY ${quoteIdent(validOrder)} ${opts.orderDir.toUpperCase()} NULLS LAST` : "";

  const params: unknown[] = [];
  let whereClause = "";
  const trimmedSearch = opts.search.trim();
  if (trimmedSearch.length > 0) {
    const searchableCols = columns
      .filter((c) => !c.is_sensitive && /char|text|uuid|int|numeric/i.test(c.data_type))
      .slice(0, 6)
      .map((c) => c.column_name);
    if (searchableCols.length > 0) {
      params.push(`%${trimmedSearch.slice(0, 80)}%`);
      whereClause = ` WHERE ${searchableCols.map((cn) => `CAST(${quoteIdent(cn)} AS text) ILIKE $1`).join(" OR ")}`;
    }
  }

  const limitParam = params.length + 1;
  const offsetParam = params.length + 2;
  params.push(opts.limit + 1, opts.offset);

  const sql = `SELECT ${safeSelect} FROM public.${quoteIdent(tableName)}${whereClause}${orderClause} LIMIT $${limitParam} OFFSET $${offsetParam}`;
  const [rawRows, estRows] = await Promise.all([
    safeCatalog(db, sql, params),
    safeCatalog(
      db,
      `SELECT COALESCE(n_live_tup, 0)::bigint AS est FROM pg_stat_user_tables WHERE schemaname = 'public' AND relname = $1 LIMIT 1`,
      [tableName],
    ),
  ]);

  const hasMore = rawRows.length > opts.limit;
  const slice = hasMore ? rawRows.slice(0, opts.limit) : rawRows;
  const rows = slice.map((r) => {
    const out: Record<string, string | number | boolean | null> = {};
    for (const col of colNames) {
      out[col] = serializeCell(r[col], sensitiveSet.has(col));
    }
    return out;
  });

  return {
    columns,
    rows,
    totalEstimate: estRows[0] ? num(estRows[0].est) : rows.length,
    hasMore,
    orderBy: validOrder,
    orderDir: opts.orderDir,
    redactedColumns: Array.from(sensitiveSet),
    durationMs: Date.now() - started,
  };
}

export async function getDatabaseTableRows(request: Request, env: ObservatoryEnv): Promise<Response> {
  await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "super_admin");
  if (!isSupabaseD1Database(env.DB)) {
    return privateJson({ error: { code: "d1_fallback", message: "Row explorer requires active PostgreSQL provider." } }, 503);
  }
  const url = new URL(request.url);
  const tableName = await resolvePublicTable(env.DB, url.searchParams.get("table"));
  if (!tableName) {
    return privateJson({ error: { code: "invalid_table", message: "Table not found in public schema." } }, 404);
  }
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") ?? 50) || 50));
  const offset = Math.max(0, Math.min(50_000, Number(url.searchParams.get("offset") ?? 0) || 0));
  const search = url.searchParams.get("search") ?? "";
  const orderBy = url.searchParams.get("orderBy");
  const orderDir: "asc" | "desc" = url.searchParams.get("orderDir") === "asc" ? "asc" : "desc";

  const result = await queryTableSlice(env.DB, tableName, { limit, offset, search, orderBy, orderDir });
  return privateJson({
    provider: "supabase_postgres",
    table: tableName,
    limit,
    offset,
    ...result,
  });
}

export async function exportDatabaseTableCsv(request: Request, env: ObservatoryEnv): Promise<Response> {
  await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, "super_admin");
  if (!isSupabaseD1Database(env.DB)) {
    return privateJson({ error: { code: "d1_fallback", message: "Table export requires active PostgreSQL provider." } }, 503);
  }
  const url = new URL(request.url);
  const tableName = await resolvePublicTable(env.DB, url.searchParams.get("table"));
  if (!tableName) {
    return privateJson({ error: { code: "invalid_table", message: "Table not found in public schema." } }, 404);
  }
  const limit = Math.max(1, Math.min(500, Number(url.searchParams.get("limit") ?? 500) || 500));
  const offset = Math.max(0, Math.min(50_000, Number(url.searchParams.get("offset") ?? 0) || 0));
  const search = url.searchParams.get("search") ?? "";
  const orderBy = url.searchParams.get("orderBy");
  const orderDir: "asc" | "desc" = url.searchParams.get("orderDir") === "asc" ? "asc" : "desc";

  const result = await queryTableSlice(env.DB, tableName, { limit, offset, search, orderBy, orderDir });
  const colNames = result.columns.map((c) => c.column_name);
  const header = colNames.map(csvEscapeObservatoryCell).join(",");
  const lines = result.rows.map((row) => colNames.map((cn) => csvEscapeObservatoryCell(row[cn])).join(","));

  return new Response([header, ...lines].join("\n"), {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="horse-db-${tableName}.csv"`,
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
}
