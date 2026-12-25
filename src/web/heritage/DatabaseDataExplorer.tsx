import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  KeyRound,
  Link2,
  Lock,
  RefreshCw,
  Search,
  Table2,
  X,
} from "lucide-react";
import type {
  DatabaseTableInventoryItem,
  DatabaseTableRowsResponse,
  DatabaseTableSchemaResponse,
  PlatformClient,
} from "../../contracts/platform";

type ExplorerSubView = "rows" | "columns" | "indexes";

interface ExplorerProps {
  platform: PlatformClient;
  initialTable: string;
  onTableChange?: (table: string) => void;
  L: (en: string, fa: string) => string;
  n: (v: number | string) => string;
  formatBytes: (b: number) => string;
}

function tryPrettyJson(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "object") return JSON.stringify(val, null, 2);
  const s = String(val);
  if ((s.startsWith("{") && s.endsWith("}")) || (s.startsWith("[") && s.endsWith("]"))) {
    try {
      return JSON.stringify(JSON.parse(s), null, 2);
    } catch {
      return s;
    }
  }
  return s;
}

export function DatabaseDataExplorer({
  platform,
  initialTable,
  onTableChange,
  L,
  n,
  formatBytes,
}: ExplorerProps) {
  const [tables, setTables] = useState<DatabaseTableInventoryItem[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tableFilter, setTableFilter] = useState("");
  const [selectedTable, setSelectedTable] = useState(initialTable || "horses");
  const [subView, setSubView] = useState<ExplorerSubView>("rows");

  const [schema, setSchema] = useState<DatabaseTableSchemaResponse | null>(null);
  const [rowsData, setRowsData] = useState<DatabaseTableRowsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providerFallback, setProviderFallback] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [limit, setLimit] = useState(25);
  const [offset, setOffset] = useState(0);
  const [orderBy, setOrderBy] = useState<string | undefined>(undefined);
  const [orderDir, setOrderDir] = useState<"asc" | "desc">("desc");

  const [inspectedRow, setInspectedRow] = useState<Record<string, string | number | boolean | null> | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  useEffect(() => {
    if (initialTable && initialTable !== selectedTable) {
      setSelectedTable(initialTable);
      setOffset(0);
      setOrderBy(undefined);
      setSearchInput("");
      setAppliedSearch("");
      setInspectedRow(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTable]);

  useEffect(() => {
    let active = true;
    setTablesLoading(true);
    platform.admin
      .databaseTables()
      .then((res) => {
        if (!active) return;
        if (res.provider === "d1_fallback") {
          setProviderFallback(true);
          setTables([]);
          return;
        }
        setProviderFallback(false);
        setTables(res.tables);
        if (res.tables.length > 0 && !res.tables.some((t) => t.table_name === selectedTable)) {
          const fallbackName = res.tables.find((t) => t.table_name === "horses")?.table_name ?? res.tables[0].table_name;
          setSelectedTable(fallbackName);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : L("Unable to list tables.", "دریافت فهرست جدول‌ها ناموفق بود."));
      })
      .finally(() => {
        if (active) setTablesLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform]);

  const loadTable = useCallback(async () => {
    if (!selectedTable || providerFallback) return;
    setLoading(true);
    setError(null);
    try {
      const [sRes, rRes] = await Promise.all([
        platform.admin.databaseTableSchema(selectedTable),
        platform.admin.databaseTableRows({
          table: selectedTable,
          limit,
          offset,
          search: appliedSearch || undefined,
          orderBy,
          orderDir,
        }),
      ]);
      setSchema(sRes);
      setRowsData(rRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : L("Unable to load table data.", "دریافت داده‌های جدول ناموفق بود."));
    } finally {
      setLoading(false);
    }
  }, [platform, selectedTable, limit, offset, appliedSearch, orderBy, orderDir, providerFallback, L]);

  useEffect(() => {
    void loadTable();
  }, [loadTable]);

  const filteredTables = useMemo(() => {
    const q = tableFilter.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter((t) => t.table_name.toLowerCase().includes(q));
  }, [tables, tableFilter]);

  function pickTable(name: string) {
    setSelectedTable(name);
    setOffset(0);
    setOrderBy(undefined);
    setOrderDir("desc");
    setSearchInput("");
    setAppliedSearch("");
    setInspectedRow(null);
    onTableChange?.(name);
  }

  function toggleSort(col: string) {
    if (orderBy === col) {
      setOrderDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setOrderBy(col);
      setOrderDir("asc");
    }
    setOffset(0);
  }

  async function copyRowJson() {
    if (!inspectedRow) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(inspectedRow, null, 2));
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1600);
    } catch {
      // clipboard blocked
    }
  }

  if (providerFallback) {
    return (
      <div className="as-db-banner is-warn" role="status">
        <Table2 className="as-icon-sm" />
        <div>
          <strong>{L("Live Row Explorer paused in D1 fallback mode", "مرورگر زنده ردیف‌ها در حالت پشتیبان D1 متوقف است")}</strong>
          <p>
            {L(
              "To protect Cloudflare D1 daily row-read limits, full table browsing is enabled automatically whenever primary Supabase PostgreSQL is active.",
              "برای محافظت از سهمیه روزانه D1، مرور کامل جدول‌ها تنها هنگام اتصال فعال به PostgreSQL اصلی انجام می‌شود.",
            )}
          </p>
        </div>
      </div>
    );
  }

  const csvHref = platform.admin.databaseTableCsvUrl({
    table: selectedTable,
    limit: 500,
    offset: 0,
    search: appliedSearch || undefined,
    orderBy,
    orderDir,
  });

  const activeCols = rowsData?.columns ?? schema?.columns ?? [];

  return (
    <div className="as-db-explorer">
      {/* Searchable Table Picker */}
      <aside className="as-db-exp-sidebar" aria-label={L("All database tables", "تمام جدول‌های پایگاه داده")}>
        <div className="as-db-exp-side-head">
          <strong>{L("All Tables", "همه جدول‌ها")} ({n(tables.length)})</strong>
          <label className="as-db-search">
            <Search className="as-icon-sm" />
            <input
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              placeholder={L("Find table…", "جست‌وجوی جدول…")}
              aria-label={L("Find table", "جست‌وجوی جدول")}
            />
          </label>
        </div>
        <div className="as-db-exp-list">
          {tablesLoading && <div className="as-db-muted-sm">{L("Loading catalog…", "در حال بارگذاری…")}</div>}
          {filteredTables.map((t) => (
            <button
              key={t.table_name}
              type="button"
              className={`as-db-exp-item${selectedTable === t.table_name ? " is-active" : ""}`}
              onClick={() => pickTable(t.table_name)}
            >
              <code>{t.table_name}</code>
              <span>
                {n(t.live_tuples)} {L("rows", "ردیف")} · {n(t.column_count)} {L("cols", "ستون")} · {formatBytes(t.total_bytes)}
              </span>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Inspector Workspace */}
      <div className="as-db-exp-main">
        {/* Mobile table selector dropdown */}
        <div className="as-db-exp-mobile-pick">
          <select
            className="as-db-select"
            value={selectedTable}
            onChange={(e) => pickTable(e.target.value)}
            aria-label={L("Select database table", "انتخاب جدول پایگاه داده")}
          >
            {tables.map((t) => (
              <option key={t.table_name} value={t.table_name}>
                {t.table_name} ({t.live_tuples} rows · {formatBytes(t.total_bytes)})
              </option>
            ))}
          </select>
        </div>

        <div className="as-db-exp-header">
          <div>
            <h3>
              <Table2 className="as-icon-sm" /> <code>public.{selectedTable}</code>
            </h3>
            <p className="as-db-muted-sm">
              {schema?.stats
                ? `~${n(schema.stats.live_tuples)} ${L("live rows", "ردیف زنده")} · ${n(schema.stats.dead_tuples)} ${L("dead", "مرده")} · ${formatBytes(schema.stats.total_bytes)} · ${n(activeCols.length)} ${L("columns", "ستون")}`
                : L("Loading schema stats…", "در حال خواندن آمار جدول…")}
              {rowsData ? ` · ${rowsData.durationMs}ms` : ""}
            </p>
          </div>
          <div className="as-topbar-actions">
            <button type="button" className="as-btn sm" onClick={() => void loadTable()} disabled={loading}>
              <RefreshCw className={`as-icon-sm${loading ? " as-db-spin" : ""}`} />
              <span>{L("Reload", "بارگذاری")}</span>
            </button>
            <a className="as-btn sm emerald" href={csvHref} download={`horse-db-${selectedTable}.csv`}>
              <Download className="as-icon-sm" />
              <span>{L("Export CSV (500)", "دانلود CSV")}</span>
            </a>
          </div>
        </div>

        <div className="as-db-exp-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subView === "rows"}
            className={`as-btn sm${subView === "rows" ? " is-db-active" : ""}`}
            onClick={() => setSubView("rows")}
          >
            {L("Rows & Cells", "ردیف‌ها و سلول‌ها")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === "columns"}
            className={`as-btn sm${subView === "columns" ? " is-db-active" : ""}`}
            onClick={() => setSubView("columns")}
          >
            {L("Columns & Types", "ستون‌ها و نوع داده")} ({n(activeCols.length)})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === "indexes"}
            className={`as-btn sm${subView === "indexes" ? " is-db-active" : ""}`}
            onClick={() => setSubView("indexes")}
          >
            {L("Indexes & Rules", "ایندکس‌ها و قوانین")} ({n((schema?.indexes.length ?? 0) + (schema?.checks.length ?? 0))})
          </button>
        </div>

        {error && (
          <div className="as-db-banner is-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        {rowsData && rowsData.redactedColumns.length > 0 && subView === "rows" && (
          <div className="as-db-redact-note">
            <Lock className="as-icon-sm" />
            <span>
              {L("Security redaction active:", "حفاظت امنیتی فعال:")}{" "}
              {rowsData.redactedColumns.map((c) => (
                <code key={c}>{c}</code>
              ))}{" "}
              {L("masked as [REDACTED].", "به‌صورت [REDACTED] پنهان شده‌اند.")}
            </span>
          </div>
        )}

        {/* VIEW 1: SPREADSHEET ROWS */}
        {subView === "rows" && (
          <div className="as-db-stack-sm">
            <form
              className="as-db-toolbar"
              onSubmit={(e) => {
                e.preventDefault();
                setOffset(0);
                setAppliedSearch(searchInput);
              }}
            >
              <label className="as-db-search">
                <Search className="as-icon-sm" />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={L("Search text columns in this table…", "جست‌وجو در ستون‌های متنی این جدول…")}
                />
              </label>
              <button type="submit" className="as-btn sm slate">
                {L("Filter", "فیلتر")}
              </button>
              {appliedSearch && (
                <button
                  type="button"
                  className="as-btn sm"
                  onClick={() => {
                    setSearchInput("");
                    setAppliedSearch("");
                    setOffset(0);
                  }}
                >
                  {L("Clear", "پاک کردن")}
                </button>
              )}
              <select
                className="as-db-select"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setOffset(0);
                }}
                aria-label={L("Rows per page", "تعداد ردیف در صفحه")}
              >
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
            </form>

            <div className="as-db-grid-wrap">
              <table className="as-db-table as-db-spreadsheet">
                <thead>
                  <tr>
                    {activeCols.map((col) => {
                      const activeSort = rowsData?.orderBy === col.column_name;
                      return (
                        <th key={col.column_name}>
                          <button type="button" className="as-db-sort-btn" onClick={() => toggleSort(col.column_name)}>
                            <span>{col.column_name}</span>
                            {col.is_pk && <KeyRound className="as-db-mini-ic" />}
                            {col.fk_target_table && <Link2 className="as-db-mini-ic" />}
                            {col.is_sensitive && <Lock className="as-db-mini-ic" />}
                            {activeSort &&
                              (rowsData?.orderDir === "asc" ? <ArrowUp className="as-db-mini-ic" /> : <ArrowDown className="as-db-mini-ic" />)}
                          </button>
                          <div className="as-db-col-type">{col.udt_name}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {(rowsData?.rows ?? []).map((row, idx) => (
                    <tr key={idx} className="as-db-row" onClick={() => setInspectedRow(row)}>
                      {activeCols.map((col) => {
                        const val = row[col.column_name];
                        if (val === null || val === undefined) {
                          return (
                            <td key={col.column_name} className="as-db-null-cell">
                              NULL
                            </td>
                          );
                        }
                        if (val === "[REDACTED]") {
                          return (
                            <td key={col.column_name} className="as-db-redact-cell">
                              [REDACTED]
                            </td>
                          );
                        }
                        const txt = String(val);
                        return (
                          <td key={col.column_name} title={txt}>
                            <span className="as-db-cell-clip">{txt}</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {!loading && (rowsData?.rows.length ?? 0) === 0 && (
                    <tr>
                      <td colSpan={Math.max(1, activeCols.length)} className="as-db-empty-cell">
                        {L("No rows match this view.", "هیچ ردیفی پیدا نشد.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="as-db-pager">
              <span className="as-db-muted-sm">
                {L("Showing", "نمایش")} {n(rowsData && rowsData.rows.length > 0 ? offset + 1 : 0)}–
                {n(offset + (rowsData?.rows.length ?? 0))} {L("of ~", "از حدود ")}
                {n(rowsData?.totalEstimate ?? 0)} ({L("click any row to inspect full record", "برای مشاهده کامل روی هر ردیف کلیک کنید")})
              </span>
              <div className="as-db-btn-row">
                <button type="button" className="as-btn sm" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - limit))}>
                  <ChevronLeft className="as-icon-sm" />
                  <span>{L("Prev", "قبلی")}</span>
                </button>
                <button type="button" className="as-btn sm" disabled={!rowsData?.hasMore || loading} onClick={() => setOffset(offset + limit)}>
                  <span>{L("Next", "بعدی")}</span>
                  <ChevronRight className="as-icon-sm" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: COLUMNS & TYPES */}
        {subView === "columns" && (
          <div className="as-db-grid-wrap">
            <table className="as-db-table">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>{L("Column", "ستون")}</th>
                  <th>{L("Type", "نوع داده")}</th>
                  <th>{L("Nullable", "خالی‌پذیر")}</th>
                  <th>{L("Keys & Links", "کلید و ارتباط")}</th>
                  <th>{L("Default", "مقدار پیش‌فرض")}</th>
                </tr>
              </thead>
              <tbody>
                {activeCols.map((c) => (
                  <tr key={c.column_name}>
                    <td className="num">{n(c.ordinal_position)}</td>
                    <td>
                      <code>{c.column_name}</code>{" "}
                      {c.is_sensitive && <span className="as-db-rule is-warn">{L("Redacted", "محرمانه")}</span>}
                    </td>
                    <td>
                      <code>{c.data_type}</code>
                      {c.max_length != null && <span className="as-db-muted-sm"> ({c.max_length})</span>}
                    </td>
                    <td>{c.is_nullable ? L("YES", "بله") : <strong>{L("NOT NULL", "الزامی")}</strong>}</td>
                    <td>
                      <div className="as-db-btn-row">
                        {c.is_pk && <span className="as-db-rule">PK</span>}
                        {c.fk_target_table && (
                          <button type="button" className="as-db-link-btn" onClick={() => pickTable(c.fk_target_table!)}>
                            → <code>{c.fk_target_table}.{c.fk_target_column}</code> ({c.fk_delete_rule})
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="as-db-muted-sm">{c.column_default ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* VIEW 3: INDEXES, CHECKS & TRIGGERS */}
        {subView === "indexes" && (
          <div className="as-db-stack-sm">
            <div className="as-db-fk-grid">
              {(schema?.indexes ?? []).map((ix) => (
                <div key={ix.index_name} className="as-db-export-card">
                  <div className="as-db-card-head">
                    <code>{ix.index_name}</code>
                    <span className="as-db-rule">{ix.size_pretty}</span>
                  </div>
                  <div className="as-db-card-stats">
                    {ix.is_primary && <span className="as-db-rule">PRIMARY</span>}
                    {ix.is_unique && <span className="as-db-rule">UNIQUE</span>}
                    <span>{L("Scans:", "اسکن:")} <strong>{n(ix.idx_scan)}</strong></span>
                  </div>
                  <pre className="as-db-code">{ix.index_def}</pre>
                </div>
              ))}
            </div>
            {(schema?.checks.length ?? 0) > 0 && (
              <div className="as-subsection">
                <div className="as-subsection-head">
                  <h3>{L("CHECK Constraints", "محدودیت‌های CHECK")} ({n(schema?.checks.length ?? 0)})</h3>
                </div>
                <div className="as-subsection-body as-db-stack-sm">
                  {schema?.checks.map((ch) => (
                    <div key={ch.name}>
                      <code>{ch.name}</code>
                      <pre className="as-db-code">{ch.definition}</pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {(schema?.triggers.length ?? 0) > 0 && (
              <div className="as-subsection">
                <div className="as-subsection-head">
                  <h3>{L("Triggers", "تریگرها")} ({n(schema?.triggers.length ?? 0)})</h3>
                </div>
                <div className="as-subsection-body as-db-fk-grid">
                  {schema?.triggers.map((tr) => (
                    <div key={`${tr.name}-${tr.event}`} className="as-db-fk-card">
                      <code>{tr.name}</code>
                      <span className="as-db-rule">{tr.timing} {tr.event}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Row Record Inspector Modal */}
      {inspectedRow && (
        <div className="as-db-modal-backdrop" role="presentation" onClick={() => setInspectedRow(null)}>
          <div
            className="as-db-modal"
            role="dialog"
            aria-modal="true"
            aria-label={L("Record Inspector", "مشاهده کامل رکورد")}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="as-db-modal-head">
              <div>
                <strong>{L("Record Inspector", "مشاهده کامل رکورد")}</strong>
                <div className="as-db-muted-sm"><code>public.{selectedTable}</code></div>
              </div>
              <div className="as-db-btn-row">
                <button type="button" className="as-btn sm" onClick={() => void copyRowJson()}>
                  {copiedJson ? <Check className="as-icon-sm" /> : <Copy className="as-icon-sm" />}
                  <span>{copiedJson ? L("Copied JSON", "کپی شد") : L("Copy JSON", "کپی JSON")}</span>
                </button>
                <button type="button" className="as-btn sm" onClick={() => setInspectedRow(null)} aria-label={L("Close", "بستن")}>
                  <X className="as-icon-sm" />
                </button>
              </div>
            </div>
            <div className="as-db-modal-body">
              {activeCols.map((col) => {
                const raw = inspectedRow[col.column_name];
                return (
                  <div key={col.column_name} className="as-db-field-row">
                    <div className="as-db-field-meta">
                      <code>{col.column_name}</code>
                      <span>{col.data_type}</span>
                      {col.fk_target_table && raw != null && (
                        <button
                          type="button"
                          className="as-db-link-btn"
                          onClick={() => {
                            setInspectedRow(null);
                            pickTable(col.fk_target_table!);
                          }}
                        >
                          → {col.fk_target_table}
                        </button>
                      )}
                    </div>
                    <pre className="as-db-field-val">{tryPrettyJson(raw)}</pre>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
