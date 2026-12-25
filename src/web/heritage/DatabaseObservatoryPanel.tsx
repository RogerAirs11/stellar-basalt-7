import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  GitBranch,
  HardDrive,
  Info,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
  Terminal,
} from "lucide-react";
import { uiText } from "../../shared/uiLocale";
import { useI18n } from "../i18n";
import type { DatabaseObservatoryResponse as ObservatoryResponse, PlatformClient } from "../../contracts/platform";

type ObservatorySubTab = "overview" | "architecture" | "tables" | "export";
type TableSortKey = "size" | "dead_pct" | "seq_scan" | "live_tuples";

const EXCEL_ROW_LIMIT = 1_048_576;

const VACUUM_SQL = `-- Run in Supabase SQL Editor or psql during a low-traffic window
VACUUM (ANALYZE) public.horse_co_owners;
VACUUM (ANALYZE) public.person_roles;
VACUUM (ANALYZE) public.people;
VACUUM (ANALYZE) public.horse_people;
VACUUM (ANALYZE) public.horses;
VACUUM (ANALYZE) public.registry_public_meta_state;`;

const COPY_EXPORT_SCRIPT = `#!/usr/bin/env bash
set -euo pipefail
# Low-strain PostgreSQL offline CSV archive for Horse-DB.
# Usage: PG_URI="postgresql://..." ./export-horse-db-copy.sh [output_dir]
: "\${PG_URI:?Set PG_URI to your read-only PostgreSQL direct/session URI}"
OUT_DIR="\${1:-./horse-db-archive-\$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "\$OUT_DIR"

TABLES=(
  horses
  people
  horse_people
  horse_co_owners
  person_roles
  person_aliases
  person_merges
  owner_split_backups
  owner_review_queue
  breeding_records
  horse_racing_stats
  racing_results
  data_quality_issues
  registry_state
)

for t in "\${TABLES[@]}"; do
  echo "Exporting public.\$t ..."
  psql "\$PG_URI" -v ON_ERROR_STOP=1 --single-transaction \\
    -c "SET statement_timeout = '120s';" \\
    -c "\\copy (SELECT * FROM public.\${t}) TO STDOUT WITH CSV HEADER" \\
    | gzip -1 > "\$OUT_DIR/\${t}.csv.gz"
done

echo "Archive complete: \$OUT_DIR"
`;

const XLSX_EXPORT_SCRIPT = `#!/usr/bin/env python3
"""
Streaming offline .xlsx export from Horse-DB without spiking Supabase RAM.
Dependencies: pip install psycopg[binary] xlsxwriter
Usage: PG_URI="postgresql://..." python3 export-horse-db-xlsx.py horse-db.xlsx
"""
import os
import sys
import psycopg
import xlsxwriter

PG_URI = os.environ.get("PG_URI")
if not PG_URI:
    sys.exit("Set PG_URI in your shell environment first (never hardcode credentials).")

OUT_FILE = sys.argv[1] if len(sys.argv) > 1 else "horse-db-export.xlsx"
EXCEL_LIMIT = 1_048_576
TABLES = [
    "horses",
    "people",
    "horse_people",
    "horse_co_owners",
    "person_roles",
    "person_aliases",
    "person_merges",
    "owner_split_backups",
    "owner_review_queue",
    "breeding_records",
    "horse_racing_stats",
    "racing_results",
    "data_quality_issues",
    "registry_state",
]

wb = xlsxwriter.Workbook(OUT_FILE, {"constant_memory": True, "strings_to_urls": False})
with psycopg.connect(PG_URI, options="-c default_transaction_read_only=on -c statement_timeout=120000") as conn:
    for table in TABLES:
        ws = wb.add_worksheet(table[:31])
        with conn.cursor(name=f"cur_{table}") as cur:
            cur.itersize = 5000
            cur.execute(f'SELECT * FROM public."{table}"')
            cols = [desc.name for desc in cur.description] if cur.description else []
            for c, name in enumerate(cols):
                ws.write(0, c, name)
            r = 1
            for row in cur:
                if r >= EXCEL_LIMIT:
                    print(f"WARN: {table} truncated at Excel row limit ({EXCEL_LIMIT}). Use CSV for full dump.")
                    break
                for c, val in enumerate(row):
                    ws.write(r, c, None if val is None else str(val) if not isinstance(val, (int, float, bool)) else val)
                r += 1
        print(f"Wrote {table}: {r - 1} rows")
wb.close()
print(f"Saved {OUT_FILE}")
`;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function formatShortDate(raw: string | null): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

function humanPgVersion(raw: string | undefined): string {
  if (!raw) return "PostgreSQL";
  const m = /PostgreSQL\s+[\d.]+/i.exec(raw);
  return m ? m[0] : raw.slice(0, 32);
}

function triggerTextDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function queueReasonLabel(reason: string, L: (en: string, fa: string) => string): string {
  switch (reason) {
    case "incomplete_or_initial_token":
      return L("Initial or incomplete name token", "نام ناقص یا حرف اول");
    case "comma_person_and_org":
      return L("Comma mixes person & organization", "ترکیب شخص و سازمان با ویرگول");
    case "comma_delimited_requires_review":
      return L("Comma-delimited co-owners need review", "مالکیت مشترک با ویرگول نیازمند بررسی");
    case "both_names_empty":
      return L("Both Persian & Latin names empty", "نام فارسی و لاتین خالی");
    case "contains_organization_keyword":
      return L("Contains organization/club keyword", "دارای کلیدواژه باشگاه یا سازمان");
    case "truncated_source_text":
      return L("Truncated source text", "متن منبع بریده‌شده");
    default:
      return reason.replaceAll("_", " ");
  }
}

export interface DatabaseObservatoryPanelProps {
  platform: PlatformClient;
  onOpenQueue?: () => void;
}

export function DatabaseObservatoryPanel({ platform, onOpenQueue }: DatabaseObservatoryPanelProps) {
  const { locale, n } = useI18n();
  const L = useCallback((en: string, fa: string) => uiText(locale, en, fa), [locale]);

  const [subTab, setSubTab] = useState<ObservatorySubTab>("overview");
  const [data, setData] = useState<ObservatoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [tableSearch, setTableSearch] = useState("");
  const [tableSort, setTableSort] = useState<TableSortKey>("size");
  const [expandedTable, setExpandedTable] = useState<string | null>(null);
  const [fkFilter, setFkFilter] = useState<string>("all");

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await platform.admin.databaseObservatory();
      setData(payload);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : L("Unable to load live database diagnostics.", "دریافت وضعیت زنده پایگاه داده ناموفق بود."),
      );
    } finally {
      setLoading(false);
    }
  }, [L, platform]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const copyText = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  }, []);

  const filteredTables = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = (data?.tables ?? []).filter((t) =>
      q ? t.table_name.toLowerCase().includes(q) : true,
    );
    return [...list].sort((a, b) => {
      if (tableSort === "dead_pct") return b.dead_pct - a.dead_pct;
      if (tableSort === "seq_scan") return b.seq_scan - a.seq_scan;
      if (tableSort === "live_tuples") return b.live_tuples - a.live_tuples;
      return b.total_bytes - a.total_bytes;
    });
  }, [data?.tables, tableSearch, tableSort]);

  const fkTables = useMemo(() => {
    const set = new Set<string>();
    for (const fk of data?.foreignKeys ?? []) set.add(fk.source_table);
    return ["all", ...Array.from(set).sort()];
  }, [data?.foreignKeys]);

  const filteredFks = useMemo(() => {
    const list = data?.foreignKeys ?? [];
    if (fkFilter === "all") return list;
    return list.filter((fk) => fk.source_table === fkFilter || fk.target_table === fkFilter);
  }, [data?.foreignKeys, fkFilter]);

  const queueTotal = useMemo(
    () => (data?.reviewQueue ?? []).reduce((sum, r) => sum + r.cnt, 0),
    [data?.reviewQueue],
  );
  const queueMax = useMemo(
    () => Math.max(1, ...(data?.reviewQueue ?? []).map((r) => r.cnt)),
    [data?.reviewQueue],
  );

  const largestTable = useMemo(() => {
    if (!data?.tables?.length) return null;
    return data.tables.reduce((best, row) => (row.live_tuples > best.live_tuples ? row : best), data.tables[0]);
  }, [data?.tables]);

  const highDeadCount = useMemo(
    () => (data?.tables ?? []).filter((t) => t.dead_pct >= 5 && t.live_tuples >= 100).length,
    [data?.tables],
  );

  return (
    <section className="as-zone-panel" data-zone="database">
      <div className="as-zone-header">
        <div>
          <h2>
            <Database className="as-icon" />
            <span>{L("Database Architecture & Health Observatory", "رصدخانه معماری و سلامت پایگاه داده")}</span>
          </h2>
          <p>
            {L(
              "Live Super-Admin diagnostics from PostgreSQL catalog views (zero full-table scans, zero separate passcode).",
              "گزارش زنده ویژه مدیر کل از نماهای کاتالوگ PostgreSQL بدون اسکن کامل جدول‌ها و بدون رمز جداگانه.",
            )}
          </p>
        </div>
        <div className="as-topbar-actions">
          <button type="button" className="as-btn" onClick={() => void loadSnapshot()} disabled={loading}>
            <RefreshCw className={`as-icon-sm${loading ? " as-db-spin" : ""}`} />
            <span>{loading ? L("Loading…", "در حال دریافت…") : L("Refresh Live", "تازه‌سازی زنده")}</span>
          </button>
          <a
            className="as-btn"
            href={platform.admin.databaseObservatoryCsvUrl()}
            download="horse-db-health.csv"
          >
            <Download className="as-icon-sm" />
            <span>{L("Health CSV", "خروجی CSV")}</span>
          </a>
        </div>
      </div>

      {/* Sub-navigation bar matching Admin Studio native tabs */}
      <div className="as-db-subnav" role="tablist" aria-label={L("Database Observatory Views", "بخش‌های رصدخانه پایگاه داده")}>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "overview"}
          className={`as-btn sm${subTab === "overview" ? " is-db-active" : ""}`}
          onClick={() => setSubTab("overview")}
        >
          <Activity className="as-icon-sm" />
          <span>{L("Overview & Health", "خلاصه و سلامت")}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "architecture"}
          className={`as-btn sm${subTab === "architecture" ? " is-db-active" : ""}`}
          onClick={() => setSubTab("architecture")}
        >
          <GitBranch className="as-icon-sm" />
          <span>{L("Architecture & Links", "معماری و ارتباط‌ها")}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "tables"}
          className={`as-btn sm${subTab === "tables" ? " is-db-active" : ""}`}
          onClick={() => setSubTab("tables")}
        >
          <Table2 className="as-icon-sm" />
          <span>{L("Tables & Indexes", "جدول‌ها و ایندکس‌ها")}</span>
          {data?.tables.length ? <span className="as-tab-count">{n(data.tables.length)}</span> : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "export"}
          className={`as-btn sm${subTab === "export" ? " is-db-active" : ""}`}
          onClick={() => setSubTab("export")}
        >
          <FileSpreadsheet className="as-icon-sm" />
          <span>{L("Queue & Offline Export", "صف بررسی و خروجی آفلاین")}</span>
          {queueTotal > 0 ? <span className="as-tab-count">{n(queueTotal)}</span> : null}
        </button>
      </div>

      {error && (
        <div className="as-db-banner is-warn" role="alert">
          <AlertTriangle className="as-icon-sm" />
          <div>
            <strong>{L("Could not load live diagnostics", "دریافت گزارش زنده ناموفق بود")}</strong>
            <p>{error}</p>
          </div>
        </div>
      )}

      {data?.provider === "d1_fallback" && (
        <div className="as-db-banner is-warn" role="status">
          <Info className="as-icon-sm" />
          <div>
            <strong>{L("Running on Cloudflare D1 Fallback", "حالت پشتیبان Cloudflare D1 فعال است")}</strong>
            <p>
              {L(
                "Full-table scans and PostgreSQL catalog views are paused automatically to protect D1's daily row-read quota (resets 00:00 UTC).",
                "برای حفظ سهمیه خواندن روزانه D1 (بازنشانی در ۰۰:۰۰ UTC)، خواندن کامل جدول‌ها به‌صورت خودکار متوقف شده است.",
              )}
            </p>
          </div>
        </div>
      )}

      {data && (
        <div className="as-db-meta-strip">
          <span>
            <ShieldCheck className="as-icon-sm" />
            <strong>{data.provider === "supabase_postgres" ? "Supabase PostgreSQL" : "Cloudflare D1"}</strong>
            {" · "}
            {data.catalog ? humanPgVersion(data.catalog.pgVersion) : data.runtimeMode}
          </span>
          <span>
            {L("Runtime:", "موتور فعال:")} <code>{data.runtimeActive}</code> ({data.runtimeMode})
          </span>
          <span>
            {L("Captured:", "زمان دریافت:")} {formatShortDate(data.capturedAt)}
          </span>
        </div>
      )}

      {!data && loading ? (
        <div className="as-db-loading" role="status">
          {L("Querying lightweight PostgreSQL catalog views…", "در حال خواندن نماهای سبک کاتالوگ PostgreSQL…")}
        </div>
      ) : null}

      {/* SUB-TAB 1: OVERVIEW & HEALTH */}
      {data && subTab === "overview" && (
        <div className="as-db-stack">
          <div className="as-db-kpi-grid">
            <div className="as-db-kpi">
              <div className="as-db-kpi-label">
                <HardDrive className="as-icon-sm" />
                <span>{L("Database Size", "حجم کل پایگاه داده")}</span>
              </div>
              <strong className="as-db-kpi-val">
                {data.catalog ? data.catalog.totalSizePretty : L("D1 Fallback", "پشتیبان D1")}
              </strong>
              <span className="as-db-kpi-sub">
                {data.catalog
                  ? `${n(data.catalog.tableCount)} ${L("tables", "جدول")} · ${n(data.catalog.indexCount)} ${L("indexes", "ایندکس")}`
                  : L("Catalog metrics paused", "متریک کاتالوگ متوقف")}
              </span>
            </div>

            <div className="as-db-kpi">
              <div className="as-db-kpi-label">
                <Activity className="as-icon-sm" />
                <span>{L("Cache Hit Ratio", "نرخ اصابت حافظه کش")}</span>
              </div>
              <strong className="as-db-kpi-val">
                {data.stats ? `${data.stats.cacheHitPct.toFixed(2)}%` : "—"}
              </strong>
              <span className="as-db-kpi-sub">
                {data.stats
                  ? data.stats.cacheHitPct >= 99
                    ? L("Excellent (reads served from RAM)", "عالی (خواندن از حافظه RAM)")
                    : L("Monitor working-set memory", "نیاز به بررسی حافظه کاری")
                  : L("Available on PostgreSQL", "مختص PostgreSQL")}
              </span>
            </div>

            <div className="as-db-kpi">
              <div className="as-db-kpi-label">
                <Layers className="as-icon-sm" />
                <span>{L("Constraints", "محدودیت‌های سلامت داده")}</span>
              </div>
              <strong className="as-db-kpi-val">
                {data.catalog ? n(data.catalog.fkCount + data.catalog.checkCount + data.catalog.uniqueCount) : "—"}
              </strong>
              <span className="as-db-kpi-sub">
                {data.catalog
                  ? `${n(data.catalog.fkCount)} FK · ${n(data.catalog.checkCount)} CHECK · ${n(data.catalog.uniqueCount)} UNIQUE`
                  : L("Integrity rules active", "قوانین یکپارچگی فعال")}
              </span>
            </div>

            <div className="as-db-kpi">
              <div className="as-db-kpi-label">
                <AlertTriangle className="as-icon-sm" />
                <span>{L("Maintenance Watch", "پایش نگهداری و صف")}</span>
              </div>
              <strong className="as-db-kpi-val">
                {data.provider === "supabase_postgres" ? n(highDeadCount) : n(queueTotal)}
              </strong>
              <span className="as-db-kpi-sub">
                {data.provider === "supabase_postgres"
                  ? `${L("tables ≥5% dead tuples", "جدول با بیش از ۵٪ ردیف مرده")} · ${n(data.stats?.deadlocks ?? 0)} ${L("deadlocks", "بن‌بست")}`
                  : L("Open review items", "موارد باز صف بررسی")}
              </span>
            </div>
          </div>

          <div className="as-db-two-col">
            <div className="as-subsection" data-tint="teal">
              <div className="as-subsection-head">
                <h3>{L("Plain-Language Health Verdict", "جمع‌بندی ساده وضعیت")}</h3>
              </div>
              <div className="as-subsection-body as-db-prose">
                <p>
                  {L(
                    "Your primary PostgreSQL database is structurally solid: foreign keys, check constraints, and unique rules protect core relationships, and cache hit performance is in the high-efficiency tier.",
                    "پایگاه داده اصلی PostgreSQL از نظر ساختار بسیار سالم است: کلیدهای خارجی، محدودیت‌های CHECK و قواعد یکتایی روابط اصلی را محافظت می‌کنند و نرخ اصابت کش در محدوده بسیار بهینه قرار دارد.",
                  )}
                </p>
                <p>
                  {L(
                    "What needs periodic care—not emergency repair—is routine PostgreSQL housekeeping (VACUUM/ANALYZE on tables updated heavily during deduplication), reviewing unused non-unique indexes only after traffic history confirms they are unnecessary, and working down the open owner review queue.",
                    "آنچه نیاز به رسیدگی دوره‌ای دارد (نه تعمیر اضطراری): نگهداری معمول VACUUM/ANALYZE روی جدول‌هایی که در جریان پاک‌سازی زیاد ویرایش شده‌اند، بررسی ایندکس‌های غیرمنحصربه‌فرد بدون استفاده پس از بررسی ترافیک واقعی، و کاهش موارد باز در صف بررسی مالکان.",
                  )}
                </p>
                {data.notes.length > 0 && (
                  <ul className="as-db-notes">
                    {data.notes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="as-subsection" data-tint="indigo">
              <div className="as-subsection-head">
                <h3>{L("Registry State & Audit Lineage", "وضعیت نسل داده و تاریخچه ممیزی")}</h3>
              </div>
              <div className="as-subsection-body">
                <dl className="as-db-kv-list">
                  <div>
                    <dt>{L("Canonical Revision", "نسخه اصلی (Canonical)")}</dt>
                    <dd className="as-db-mono">{data.registryState.canonicalRevision != null ? n(data.registryState.canonicalRevision) : "—"}</dd>
                  </div>
                  <div>
                    <dt>{L("Analytics Stale Flag", "وضعیت به‌روزبودن تحلیل")}</dt>
                    <dd>
                      {data.registryState.analyticsStale == null
                        ? "—"
                        : data.registryState.analyticsStale
                          ? L("Stale (needs rebuild)", "نیازمند بازسازی")
                          : L("Fresh / synced", "به‌روز و همگام")}
                    </dd>
                  </div>
                  <div>
                    <dt>{L("Source Revision Pin", "پین نسخه منبع (health check)")}</dt>
                    <dd className="as-db-mono as-db-break" title={data.registryState.analyticsSourceRevision ?? ""}>
                      {data.registryState.analyticsSourceRevision
                        ? `${data.registryState.analyticsSourceRevision.slice(0, 26)}…`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{L("Person Merges Recorded", "ادغام اشخاص ثبت‌شده")}</dt>
                    <dd className="as-db-mono">{data.auditCounts.personMerges != null ? n(data.auditCounts.personMerges) : "—"}</dd>
                  </div>
                  <div>
                    <dt>{L("Person Aliases Mapped", "نام‌های مستعار نگاشت‌شده")}</dt>
                    <dd className="as-db-mono">{data.auditCounts.personAliases != null ? n(data.auditCounts.personAliases) : "—"}</dd>
                  </div>
                  <div>
                    <dt>{L("Owner Split Backups", "نسخه پشتیبان تفکیک مالک")}</dt>
                    <dd className="as-db-mono">{data.auditCounts.ownerSplitBackups != null ? n(data.auditCounts.ownerSplitBackups) : "—"}</dd>
                  </div>
                  <div>
                    <dt>{L("Super Admins / Total Users", "مدیران کل / کل کاربران")}</dt>
                    <dd className="as-db-mono">
                      {data.auditCounts.superAdmins != null ? n(data.auditCounts.superAdmins) : "—"} /{" "}
                      {data.auditCounts.totalUsers != null ? n(data.auditCounts.totalUsers) : "—"}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>

          {data.stats && (
            <div className="as-subsection" data-tint="amber">
              <div className="as-subsection-head">
                <h3>{L("Engine Activity Counters (Since Last Stats Reset)", "شمارنده‌های فعالیت موتور PostgreSQL")}</h3>
                <span className="as-db-muted-sm">{formatShortDate(data.stats.statsResetAt)}</span>
              </div>
              <div className="as-subsection-body">
                <div className="as-db-mini-stats">
                  <div>
                    <span>{L("Active Backends", "اتصالات فعال")}</span>
                    <strong>{n(data.stats.numBackends)}</strong>
                  </div>
                  <div>
                    <span>{L("Committed Tx", "تراکنش‌های موفق")}</span>
                    <strong>{n(data.stats.xactCommit)}</strong>
                  </div>
                  <div>
                    <span>{L("Rolled Back Tx", "تراکنش‌های برگشتی")}</span>
                    <strong>{n(data.stats.xactRollback)}</strong>
                  </div>
                  <div>
                    <span>{L("Temp Disk Files", "فایل‌های موقت دیسک")}</span>
                    <strong>
                      {n(data.stats.tempFiles)} ({data.stats.tempSizePretty})
                    </strong>
                  </div>
                  <div>
                    <span>{L("Unused Indexes", "ایندکس بدون اسکن")}</span>
                    <strong>{data.catalog ? n(data.catalog.unusedIndexCount) : "—"}</strong>
                  </div>
                  <div>
                    <span>{L("Deadlocks", "تداخل بن‌بست")}</span>
                    <strong>{n(data.stats.deadlocks)}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="as-subsection">
            <div className="as-subsection-head">
              <h3>
                <Terminal className="as-icon-sm" />{" "}
                {L("Safe Maintenance SQL (Copy-Only, Read-Safe Panel)", "دستور SQL ایمن نگهداری (فقط کپی)")}
              </h3>
              <button type="button" className="as-btn sm" onClick={() => void copyText("vacuum", VACUUM_SQL)}>
                {copiedId === "vacuum" ? <Check className="as-icon-sm" /> : <Copy className="as-icon-sm" />}
                <span>{copiedId === "vacuum" ? L("Copied", "کپی شد") : L("Copy SQL", "کپی دستور")}</span>
              </button>
            </div>
            <div className="as-subsection-body">
              <pre className="as-db-code">{VACUUM_SQL}</pre>
              <p className="as-db-muted-sm">
                {L(
                  "This page never executes write commands. Paste the snippet above into Supabase SQL Editor or psql during low traffic to reclaim MVCC dead tuples and refresh planner statistics.",
                  "این صفحه هیچ دستور نوشتنی اجرا نمی‌کند. برای پاک‌سازی ردیف‌های مرده MVCC و به‌روزرسانی آمار برنامه‌ریز کوئری، دستور بالا را در ساعات کم‌ترافیک در Supabase SQL Editor اجرا کنید.",
                )}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: ARCHITECTURE & LINKS */}
      {data && subTab === "architecture" && (
        <div className="as-db-stack">
          <div className="as-subsection" data-tint="teal">
            <div className="as-subsection-head">
              <h3>{L("Production Request & Storage Pipeline", "مسیر زنده درخواست‌ها و لایه‌های ذخیره‌سازی")}</h3>
            </div>
            <div className="as-subsection-body">
              <div className="as-db-flow" role="list">
                <div className="as-db-flow-node" role="listitem">
                  <span className="as-db-flow-step">1</span>
                  <strong>{L("Web App / Admin Studio", "وب‌سایت و استودیو مدیریت")}</strong>
                  <small>{L("Session cookie + MFA", "نشست کاربری و تأیید دومرحله‌ای")}</small>
                </div>
                <ArrowRight className="as-db-flow-arrow" aria-hidden="true" />
                <div className="as-db-flow-node" role="listitem">
                  <span className="as-db-flow-step">2</span>
                  <strong>{L("Cloudflare Worker API", "سرویس API کلودفلر")}</strong>
                  <small>{L("RBAC + read-only guard", "کنترل دسترسی و گارد فقط‌خواندنی")}</small>
                </div>
                <ArrowRight className="as-db-flow-arrow" aria-hidden="true" />
                <div className="as-db-flow-node" role="listitem">
                  <span className="as-db-flow-step">3</span>
                  <strong>{L("Hyperdrive Connection Pool", "استخر اتصال Hyperdrive")}</strong>
                  <small>{L("Edge pooling + deadlines", "کاهش تأخیر اتصال و زمان‌سنج")}</small>
                </div>
                <ArrowRight className="as-db-flow-arrow" aria-hidden="true" />
                <div className="as-db-flow-node is-primary" role="listitem">
                  <span className="as-db-flow-step">4</span>
                  <strong>{L("Supabase PostgreSQL 17", "پایگاه داده اصلی Supabase")}</strong>
                  <small>{L("Primary authoritative DB", "منبع اصلی و مرجع داده")}</small>
                </div>
              </div>
              <p className="as-db-muted-sm">
                {L(
                  "Fallback layer: Cloudflare D1 holds an emergency read-only mirror pinned to registry_state.analytics_source_revision. When active, heavy catalog scans are automatically skipped to avoid exhausting D1's daily free-tier read quota.",
                  "لایه پشتیبان: Cloudflare D1 یک نسخه اضطراری فقط‌خواندنی منطبق با پین registry_state.analytics_source_revision نگه می‌دارد تا در صورت قطع موقت، خواندن‌های اصلی ادامه یابد.",
                )}
              </p>
            </div>
          </div>

          <div className="as-subsection" data-tint="indigo">
            <div className="as-subsection-head">
              <h3>
                {L("Core Foreign Key Relationships", "ارتباط کلیدهای خارجی جدول‌های اصلی")} ({n(filteredFks.length)})
              </h3>
              <select
                className="as-db-select"
                value={fkFilter}
                onChange={(e) => setFkFilter(e.target.value)}
                aria-label={L("Filter foreign keys by table", "فیلتر کلیدهای خارجی بر اساس جدول")}
              >
                {fkTables.map((t) => (
                  <option key={t} value={t}>
                    {t === "all" ? L("All core tables", "همه جدول‌های اصلی") : t}
                  </option>
                ))}
              </select>
            </div>
            <div className="as-subsection-body">
              {filteredFks.length === 0 ? (
                <p className="as-db-muted-sm">
                  {L("No foreign key catalog rows returned in current provider mode.", "در حالت فعلی، ردیفی از کلیدهای خارجی در دسترس نیست.")}
                </p>
              ) : (
                <div className="as-db-fk-grid">
                  {filteredFks.map((fk, idx) => (
                    <div key={`${fk.source_table}.${fk.source_column}.${idx}`} className="as-db-fk-card">
                      <div className="as-db-fk-main">
                        <code>{fk.source_table}</code>
                        <span className="as-db-muted-sm">.{fk.source_column}</span>
                        <ArrowRight className="as-icon-sm as-db-fk-arrow" />
                        <code>{fk.target_table}</code>
                      </div>
                      <span className={`as-db-rule${fk.delete_rule === "CASCADE" ? " is-warn" : ""}`}>
                        ON DELETE {fk.delete_rule}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="as-subsection">
            <div className="as-subsection-head">
              <h3>{L("Plain-Language Glossary (Owner & Engineer)", "واژه‌نامه فنی و ساده")}</h3>
            </div>
            <div className="as-subsection-body as-db-glossary">
              <div>
                <strong>{L("Dead Tuples (MVCC)", "ردیف‌های مرده (MVCC)")}</strong>
                <p>
                  {L(
                    "Old row versions left behind after updates or deletes so running queries stay consistent. Auto-vacuum reclaims them; anything under 5–10% is normal on active tables.",
                    "نسخه‌های قبلی ردیف‌ها پس از ویرایش یا حذف. ابزار VACUUM آن‌ها را بازپس می‌گیرد؛ زیر ۵ تا ۱۰٪ در جدول‌های پرتغییر عادی است.",
                  )}
                </p>
              </div>
              <div>
                <strong>{L("Cache Hit Ratio", "نرخ اصابت کش")}</strong>
                <p>
                  {L(
                    "Percentage of database block reads served from memory instead of disk. Above 99% means reads are fast and memory sizing is healthy.",
                    "درصدی از خواندن‌ها که به‌جای دیسک از حافظه RAM پاسخ داده شده‌اند. بالای ۹۹٪ نشان‌دهنده سرعت عالی است.",
                  )}
                </p>
              </div>
              <div>
                <strong>{L("Sequential vs Index Scan", "اسکن ترتیبی در برابر ایندکس")}</strong>
                <p>
                  {L(
                    "High seq_scan on small lookup tables is normal and fast; high seq_scan on large tables (>50k rows) can hint at a missing filter index.",
                    "اسکن ترتیبی روی جدول‌های کوچک طبیعی است؛ اما روی جدول‌های بزرگ ممکن است نشانه نیاز به ایندکس جدید باشد.",
                  )}
                </p>
              </div>
              <div>
                <strong>{L("Source Revision Pin", "پین نسخه منبع")}</strong>
                <p>
                  {L(
                    "A SHA-256 fingerprint stored in registry_state that the health endpoint checks so stale fallback snapshots are never served as current data.",
                    "اثر انگشت SHA-256 ذخیره شده در registry_state که سلامت the health endpoint را تضمین می‌کند تا داده قدیمی اشتباهی نمایش داده نشود.",
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: TABLES & INDEXES */}
      {data && subTab === "tables" && (
        <div className="as-db-stack">
          <div className="as-db-toolbar">
            <label className="as-db-search">
              <Search className="as-icon-sm" />
              <input
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder={L("Filter tables by name…", "جست‌وجوی نام جدول…")}
                aria-label={L("Filter tables by name", "جست‌وجوی نام جدول")}
              />
            </label>
            <select
              className="as-db-select"
              value={tableSort}
              onChange={(e) => setTableSort(e.target.value as TableSortKey)}
              aria-label={L("Sort tables by", "مرتب‌سازی جدول‌ها بر اساس")}
            >
              <option value="size">{L("Sort: Total Size", "مرتب‌سازی: حجم کل")}</option>
              <option value="dead_pct">{L("Sort: Dead Tuple %", "مرتب‌سازی: درصد ردیف مرده")}</option>
              <option value="seq_scan">{L("Sort: Seq Scans", "مرتب‌سازی: اسکن ترتیبی")}</option>
              <option value="live_tuples">{L("Sort: Live Rows", "مرتب‌سازی: ردیف‌های زنده")}</option>
            </select>
          </div>

          {/* Desktop table */}
          <div className="as-db-table-wrap">
            <table className="as-db-table">
              <thead>
                <tr>
                  <th>{L("Table", "جدول")}</th>
                  <th className="num">{L("Live Rows", "ردیف زنده")}</th>
                  <th className="num">{L("Dead %", "ردیف مرده")}</th>
                  <th className="num">{L("Total Size", "حجم کل")}</th>
                  <th className="num">{L("Seq Scan", "اسکن ترتیبی")}</th>
                  <th className="num">{L("Idx Scan", "اسکن ایندکس")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredTables.map((t) => {
                  const isOpen = expandedTable === t.table_name;
                  const heapPct = t.total_bytes > 0 ? Math.round((t.heap_bytes / t.total_bytes) * 100) : 0;
                  return (
                    <React.Fragment key={t.table_name}>
                      <tr
                        className={`as-db-row${isOpen ? " is-open" : ""}`}
                        onClick={() => setExpandedTable(isOpen ? null : t.table_name)}
                      >
                        <td>
                          <code>{t.table_name}</code>
                        </td>
                        <td className="num">{n(t.live_tuples)}</td>
                        <td className={`num${t.dead_pct >= 10 ? " is-bad" : t.dead_pct >= 5 ? " is-warn" : ""}`}>
                          {t.dead_pct.toFixed(2)}%
                        </td>
                        <td className="num">{formatBytes(t.total_bytes)}</td>
                        <td className="num">{n(t.seq_scan)}</td>
                        <td className="num">{n(t.idx_scan)}</td>
                      </tr>
                      {isOpen && (
                        <tr className="as-db-row-detail">
                          <td colSpan={6}>
                            <div className="as-db-detail-grid">
                              <div>
                                <span>{L("Heap vs Index Footprint", "نسبت داده اصلی به ایندکس")}</span>
                                <div className="as-db-bar" aria-hidden="true">
                                  <span style={{ width: `${heapPct}%` }} />
                                </div>
                                <small>
                                  {L("Heap:", "داده:")} {formatBytes(t.heap_bytes)} · {L("Index:", "ایندکس:")} {formatBytes(t.index_bytes)}
                                </small>
                              </div>
                              <div>
                                <span>{L("Dead Tuples", "ردیف‌های مرده")}</span>
                                <strong>{n(t.dead_tuples)}</strong>
                              </div>
                              <div>
                                <span>{L("Last Vacuum / Autovacuum", "آخرین Vacuum")}</span>
                                <strong>{formatShortDate(t.last_vacuum || t.last_autovacuum)}</strong>
                              </div>
                              <div>
                                <span>{L("Last Autoanalyze", "آخرین Analyze")}</span>
                                <strong>{formatShortDate(t.last_autoanalyze)}</strong>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {filteredTables.length === 0 && (
                  <tr>
                    <td colSpan={6} className="as-db-empty-cell">
                      {L("No tables match your filter.", "هیچ جدولی با این فیلتر پیدا نشد.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="as-db-mobile-cards">
            {filteredTables.map((t) => (
              <div key={t.table_name} className="as-db-card">
                <div className="as-db-card-head">
                  <code>{t.table_name}</code>
                  <span>{formatBytes(t.total_bytes)}</span>
                </div>
                <div className="as-db-card-stats">
                  <span>{L("Live", "زنده")}: <strong>{n(t.live_tuples)}</strong></span>
                  <span className={t.dead_pct >= 10 ? "is-bad" : t.dead_pct >= 5 ? "is-warn" : ""}>
                    {L("Dead", "مرده")}: <strong>{t.dead_pct.toFixed(1)}%</strong>
                  </span>
                  <span>Seq: <strong>{n(t.seq_scan)}</strong></span>
                  <span>Idx: <strong>{n(t.idx_scan)}</strong></span>
                </div>
              </div>
            ))}
          </div>

          {/* Unused non-unique indexes */}
          <div className="as-subsection" data-tint="amber">
            <div className="as-subsection-head">
              <h3>
                {L("Largest Unused Non-Unique Indexes", "بزرگ‌ترین ایندکس‌های غیرمنحصربه‌فرد بدون استفاده")} ({n(data.unusedIndexes.length)})
              </h3>
            </div>
            <div className="as-subsection-body">
              <p className="as-db-muted-sm">
                {L(
                  "Caution: idx_scan = 0 only reflects activity since stats reset. Verify against monthly exports, admin maintenance jobs, and backup queries before dropping any index.",
                  "احتیاط: عدد صفر فقط فعالیت از زمان بازنشانی آمار را نشان می‌دهد. پیش از حذف هر ایندکس، کاربرد آن در گزارش‌های ماهانه و عملیات مدیریتی بررسی شود.",
                )}
              </p>
              {data.unusedIndexes.length === 0 ? (
                <p className="as-db-muted-sm">{L("No unused non-unique indexes reported.", "ایندکس غیرمنحصربه‌فرد بدون استفاده‌ای گزارش نشد.")}</p>
              ) : (
                <div className="as-db-fk-grid">
                  {data.unusedIndexes.map((ix) => (
                    <div key={`${ix.table_name}.${ix.index_name}`} className="as-db-fk-card">
                      <div className="as-db-fk-main">
                        <code>{ix.index_name}</code>
                        <span className="as-db-muted-sm">({ix.table_name})</span>
                      </div>
                      <span className="as-db-rule">{ix.size_pretty}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: QUEUE & OFFLINE EXPORT */}
      {data && subTab === "export" && (
        <div className="as-db-stack">
          <div className="as-subsection" data-tint="amber">
            <div className="as-subsection-head">
              <h3>
                {L("Owner Review Queue Breakdown", "تفکیک صف بررسی مالکان")} ({n(queueTotal)})
              </h3>
              {onOpenQueue && (
                <button type="button" className="as-btn sm amber" onClick={onOpenQueue}>
                  <span>{L("Open Review Queue", "رفتن به صف بررسی")}</span>
                </button>
              )}
            </div>
            <div className="as-subsection-body">
              {data.reviewQueue.length === 0 ? (
                <p className="as-db-muted-sm">{L("No review queue entries returned.", "موردی در صف بررسی بازگردانده نشد.")}</p>
              ) : (
                <div className="as-db-bars">
                  {data.reviewQueue.map((row) => (
                    <div key={`${row.status}:${row.reason}`} className="as-db-bar-row">
                      <div className="as-db-bar-label">
                        <span>{queueReasonLabel(row.reason, L)}</span>
                        <span className="as-db-muted-sm">
                          <code>{row.status}</code> · <strong>{n(row.cnt)}</strong>
                        </span>
                      </div>
                      <div className="as-db-bar" aria-hidden="true">
                        <span style={{ width: `${Math.max(2, Math.round((row.cnt / queueMax) * 100))}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="as-subsection" data-tint="emerald">
            <div className="as-subsection-head">
              <h3>{L("Offline Export & Zero-Strain Strategy", "استراتژی خروجی آفلاین بدون فشار روی Supabase")}</h3>
            </div>
            <div className="as-subsection-body as-db-stack-sm">
              <p className="as-db-muted-sm">
                {largestTable
                  ? L(
                      `Your largest table (${largestTable.table_name}) currently holds ~${n(largestTable.live_tuples)} rows (${((largestTable.live_tuples / EXCEL_ROW_LIMIT) * 100).toFixed(1)}% of Excel's 1,048,576-row sheet limit). Streaming psql \\copy to compressed CSV is fastest and lowest strain; xlsxwriter constant_memory builds an offline .xlsx workbook safely for spreadsheets.`,
                      `بزرگ‌ترین جدول فعلی (${largestTable.table_name}) حدود ${n(largestTable.live_tuples)} ردیف دارد (${((largestTable.live_tuples / EXCEL_ROW_LIMIT) * 100).toFixed(1)}٪ سقف اکسل). روش psql \\copy فشرده سریع‌ترین و کم‌فشارترین روش پشتیبان آفلاین است.`,
                    )
                  : L(
                      "Use server-side streaming psql \\copy or constant_memory xlsxwriter for full offline backups so your browser and Supabase never spike RAM.",
                      "برای خروجی آفلاین کامل از psql \\copy یا اسکریپت جریانی xlsxwriter استفاده کنید تا هیچ فشاری به مرورگر یا Supabase وارد نشود.",
                    )}
              </p>

              <div className="as-db-export-grid">
                <div className="as-db-export-card">
                  <strong>{L("Instant Health CSV", "گزارش CSV سلامت جدول‌ها")}</strong>
                  <p>{L("Downloads live pg_stat_user_tables metadata (zero user PII, zero strain).", "دانلود متادیتای سلامت جدول‌ها بدون اطلاعات شخصی.")}</p>
                  <a className="as-btn sm emerald" href={platform.admin.databaseObservatoryCsvUrl()} download="horse-db-health.csv">
                    <Download className="as-icon-sm" />
                    <span>{L("Download CSV", "دانلود CSV")}</span>
                  </a>
                </div>

                <div className="as-db-export-card">
                  <strong>{L("Full CSV Archive (.sh)", "اسکریپت آرشیو کامل CSV")}</strong>
                  <p>{L("Uses PostgreSQL \\copy + gzip --single-transaction. Zero embedded secrets.", "با \\copy و gzip فشرده و بدون هیچ رمز داخلی.")}</p>
                  <div className="as-db-btn-row">
                    <button
                      type="button"
                      className="as-btn sm"
                      onClick={() => triggerTextDownload("export-horse-db-copy.sh", COPY_EXPORT_SCRIPT, "text/x-shellscript")}
                    >
                      <Download className="as-icon-sm" />
                      <span>export-horse-db-copy.sh</span>
                    </button>
                    <button type="button" className="as-btn sm" onClick={() => void copyText("sh", COPY_EXPORT_SCRIPT)}>
                      {copiedId === "sh" ? <Check className="as-icon-sm" /> : <Copy className="as-icon-sm" />}
                    </button>
                  </div>
                </div>

                <div className="as-db-export-card">
                  <strong>{L("Streaming Excel (.py)", "اسکریپت خروجی Excel (.xlsx)")}</strong>
                  <p>{L("Python psycopg server cursor + xlsxwriter constant_memory mode.", "کرنل جریانی پایتون برای تولید ایمن فایل اکسل آفلاین.")}</p>
                  <div className="as-db-btn-row">
                    <button
                      type="button"
                      className="as-btn sm"
                      onClick={() => triggerTextDownload("export-horse-db-xlsx.py", XLSX_EXPORT_SCRIPT, "text/x-python")}
                    >
                      <Download className="as-icon-sm" />
                      <span>export-horse-db-xlsx.py</span>
                    </button>
                    <button type="button" className="as-btn sm" onClick={() => void copyText("py", XLSX_EXPORT_SCRIPT)}>
                      {copiedId === "py" ? <Check className="as-icon-sm" /> : <Copy className="as-icon-sm" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
