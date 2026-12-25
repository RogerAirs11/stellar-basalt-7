import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Cpu,
  Database,
  HardDrive,
  Layers,
  Lock,
  Network,
  Server,
  ShieldCheck,
  Table2,
  Zap,
} from "lucide-react";
import type { DatabaseObservatoryResponse } from "../../contracts/platform";

interface SchematicProps {
  data: DatabaseObservatoryResponse;
  L: (en: string, fa: string) => string;
  n: (v: number | string) => string;
  formatBytes: (b: number) => string;
  onInspectTable: (table: string) => void;
}

type NodeKey = "client" | "worker" | "hyperdrive" | "postgres" | "d1";

const DOMAIN_GROUPS: Array<{
  id: string;
  tint: string;
  en: string;
  fa: string;
  descEn: string;
  descFa: string;
  tables: Array<{ name: string; roleEn: string; roleFa: string }>;
}> = [
  {
    id: "core",
    tint: "emerald",
    en: "Registry Core",
    fa: "هسته ثبت اسب",
    descEn: "Canonical horses, lineage links, breeding & racing history.",
    descFa: "پرونده اصلی اسب‌ها، شجره، تولیدمثل و سوابق مسابقات.",
    tables: [
      { name: "horses", roleEn: "Master registry rows", roleFa: "رکورد اصلی اسب‌ها" },
      { name: "breeding_records", roleEn: "Stud & foaling events", roleFa: "سوابق تولیدمثل" },
      { name: "horse_racing_stats", roleEn: "Per-horse aggregates", roleFa: "آمار تجمیعی مسابقه" },
      { name: "racing_results", roleEn: "Largest event table", roleFa: "بزرگ‌ترین جدول نتایج" },
    ],
  },
  {
    id: "people",
    tint: "indigo",
    en: "People & Ownership",
    fa: "اشخاص و مالکیت",
    descEn: "Normalized people, co-owners, aliases & merge lineage.",
    descFa: "افراد یکتاسازی‌شده، مالکان مشترک، نام‌های مستعار و ادغام‌ها.",
    tables: [
      { name: "people", roleEn: "Persons & entities", roleFa: "افراد و موجودیت‌ها" },
      { name: "horse_people", roleEn: "Primary role links", roleFa: "پیوند نقش‌های اصلی" },
      { name: "horse_co_owners", roleEn: "Multi-owner splits", roleFa: "مالکیت‌های مشترک" },
      { name: "person_roles", roleEn: "Normalized role index", roleFa: "ایندکس نقش اشخاص" },
      { name: "person_aliases", roleEn: "Alternate spellings", roleFa: "املاهای جایگزین" },
      { name: "person_merges", roleEn: "Dedupe audit ledger", roleFa: "تاریخچه ادغام" },
    ],
  },
  {
    id: "governance",
    tint: "amber",
    en: "Quality & Governance",
    fa: "کیفیت و حاکمیت داده",
    descEn: "Review queues, rollback backups, health pins & RBAC.",
    descFa: "صف بررسی، پشتیبان بازگشت، پین سلامت و سطوح دسترسی.",
    tables: [
      { name: "owner_review_queue", roleEn: "Flagged compound names", roleFa: "نام‌های نیازمند بررسی" },
      { name: "owner_split_backups", roleEn: "Undo snapshots", roleFa: "پشتیبان بازگشت" },
      { name: "data_quality_issues", roleEn: "Open quality alerts", roleFa: "هشدارهای کیفیت" },
      { name: "registry_state", roleEn: "Health revision pin", roleFa: "پین نسخه سلامت" },
    ],
  },
];

export function DatabaseSchematicInfographic({ data, L, n, formatBytes, onInspectTable }: SchematicProps) {
  const [selected, setSelected] = useState<NodeKey>("postgres");

  const nodes: Record<
    NodeKey,
    {
      title: string;
      badge: string;
      plain: string;
      eng: string;
      guard: string;
      metric: string;
      icon: React.ReactNode;
    }
  > = {
    client: {
      title: L("Web Browser & Admin Studio", "مرورگر و استودیو مدیریت"),
      badge: L("Edge Client", "کلاینت"),
      plain: L(
        "The website you interact with on desktop or phone. Every super-admin request automatically sends your existing login session cookie — no separate database password needed.",
        "وب‌سایتی که روی دسکتاپ یا موبایل استفاده می‌کنید. تمام درخواست‌ها از نشست ورود فعلی استفاده می‌کنند و نیازی به رمز جداگانه نیست.",
      ),
      eng: L(
        "React SPA communicating strictly through PlatformClient typed methods. Zero raw SQL, zero credentials, and zero third-party DB endpoints are exposed to the browser.",
        "رابط React که منحصراً از طریق PlatformClient ارتباط می‌گیرد و هیچ کلید یا SQL خامی به مرورگر ارسال نمی‌شود.",
      ),
      guard: L("HttpOnly session cookie + same-origin CSRF", "کوکی امن HttpOnly و حفاظت CSRF"),
      metric: L("Desktop + Mobile responsive", "واکنش‌گرا در دسکتاپ و موبایل"),
      icon: <Layers className="as-icon" />,
    },
    worker: {
      title: L("Cloudflare Worker API", "سرویس API کلودفلر"),
      badge: L("Auth & Guard Layer", "لایه امنیت"),
      plain: L(
        "The traffic controller running near users worldwide. It checks who you are, verifies you are a Super Admin, blocks dangerous commands, and hides sensitive password/token fields.",
        "کنترل‌کننده ترافیک که هویت و سطح دسترسی مدیر کل را بررسی کرده، دستورات خطرناک را مسدود می‌کند و فیلدهای حساس را پنهان نگه می‌دارد.",
      ),
      eng: L(
        "Enforces requireAuth(..., 'super_admin'), MFA assurance, strict SQL read-only lexer, table/column allow-lists from information_schema, parameterized ILIKE filters, and CSV formula escaping.",
        "اعمال requireAuth(..., 'super_admin')، بررسی MFA، مسدودساز کوئری نوشتنی، لیست سفید جدول/ستون و ماسک‌کردن ستون‌های حساس.",
      ),
      guard: L("RBAC + MFA + Read-only AST guard", "کنترل دسترسی و گارد فقط‌خواندنی"),
      metric: L("401/403 enforced at edge", "بازرسی ۴۰۱/۴۰۳ در لبه شبکه"),
      icon: <ShieldCheck className="as-icon" />,
    },
    hyperdrive: {
      title: L("Hyperdrive Edge Pool", "استخر اتصال Hyperdrive"),
      badge: L("Acceleration", "شتاب‌دهنده"),
      plain: L(
        "Keeps warm, reusable tunnels open to the database so every click feels snappy instead of opening a slow brand-new connection each time.",
        "اتصالات آماده و بهینه به پایگاه داده را باز نگه می‌دارد تا صفحات سریع‌تر و پایدارتر بارگذاری شوند.",
      ),
      eng: L(
        "Request-scoped postgres.js client backed by Hyperdrive connection pooling with bounded STATEMENT_DEADLINE_MS / BATCH_DEADLINE_MS timeouts and single-retry on half-open reads.",
        "استخر اتصال Hyperdrive با زمان‌سنج محدود برای هر کوئری و تلاش مجدد امن در خواندن‌ها.",
      ),
      guard: L("TLS + bounded query deadline", "رمزنگاری TLS و محدودیت زمان کوئری"),
      metric: data.stats ? `${n(data.stats.numBackends)} ${L("active backends", "اتصال فعال")}` : L("Pooled TLS", "استخر امن"),
      icon: <Zap className="as-icon" />,
    },
    postgres: {
      title: L("Supabase PostgreSQL 17 (Primary)", "پایگاه داده اصلی Supabase PostgreSQL 17"),
      badge: L("Source of Truth", "منبع مرجع"),
      plain: L(
        "The master vault storing every horse, person, pedigree link, race result, and audit backup safely with strict rules preventing broken or duplicate links.",
        "مخزن اصلی تمام اسب‌ها، اشخاص، شجره‌نامه‌ها، نتایج مسابقه و تاریخچه پشتیبان‌ها با قوانین سخت‌گیرانه سلامت داده.",
      ),
      eng: L(
        "Authoritative RDBMS enforcing relational FKs, CHECKs, UNIQUEs, MVCC snapshot isolation, B-tree/composite indexes, and live pg_stat_* observability views.",
        "پایگاه داده رابطه‌ای مرجع با کلید خارجی، CHECK، UNIQUE، ایزوله‌سازی MVCC و نماهای آماری pg_stat_*.",
      ),
      guard: L("259+ FKs · 344+ CHECKs · ACID", "محدودیت‌های کامل یکپارچگی و ACID"),
      metric: data.catalog ? `${data.catalog.totalSizePretty} · ${n(data.catalog.tableCount)} ${L("tables", "جدول")}` : "PostgreSQL 17",
      icon: <Database className="as-icon" />,
    },
    d1: {
      title: L("Cloudflare D1 Mirror (Failover)", "آینه پشتیبان Cloudflare D1"),
      badge: L("Emergency Read", "پشتیبان اضطراری"),
      plain: L(
        "A lightweight backup copy used only if the primary database temporarily blinks. Heavy diagnostic scans automatically pause in this mode to avoid hitting daily read limits.",
        "نسخه پشتیبان سبک فقط برای مواقع قطع موقت پایگاه داده اصلی؛ در این حالت اسکن‌های سنگین به‌طور خودکار متوقف می‌شوند.",
      ),
      eng: L(
        "SQLite-backed edge failover mirror pinned to registry_state.analytics_source_revision so stale generations are rejected automatically by the health gate.",
        "آینه اضطراری SQLite متصل به پین registry_state.analytics_source_revision برای جلوگیری از سرو داده قدیمی.",
      ),
      guard: L("Read-only + quota protection", "فقط‌خواندنی با حفاظت سهمیه روزانه"),
      metric: data.provider === "d1_fallback" ? L("ACTIVE NOW", "هم‌اکنون فعال") : L("Standby / pinned", "آماده‌باش و پین‌شده"),
      icon: <Server className="as-icon" />,
    },
  };

  const cacheHit = data.stats ? Math.max(0, Math.min(100, data.stats.cacheHitPct)) : 0;
  const donutCirc = 2 * Math.PI * 36;
  const donutDash = (cacheHit / 100) * donutCirc;

  const totals = useMemo(() => {
    let heap = 0;
    let idx = 0;
    let total = 0;
    for (const t of data.tables) {
      heap += t.heap_bytes;
      idx += t.index_bytes;
      total += t.total_bytes;
    }
    const other = Math.max(0, total - heap - idx);
    return { heap, idx, other, total: Math.max(1, total) };
  }, [data.tables]);

  const heapPct = Math.round((totals.heap / totals.total) * 100);
  const idxPct = Math.round((totals.idx / totals.total) * 100);
  const otherPct = Math.max(0, 100 - heapPct - idxPct);

  const mvccRows = useMemo(
    () => [...data.tables].filter((t) => t.live_tuples + t.dead_tuples > 0).sort((a, b) => b.dead_pct - a.dead_pct).slice(0, 6),
    [data.tables],
  );

  const activeNode = nodes[selected];

  return (
    <div className="as-db-stack-sm">
      {/* Interactive Architecture Pipeline Infographic */}
      <div className="as-subsection" data-tint="teal">
        <div className="as-subsection-head">
          <h3>
            <Network className="as-icon-sm" />{" "}
            {L("Interactive System Schematic (Click Any Stage)", "شماتیک تعاملی سیستم (روی هر بخش کلیک کنید)")}
          </h3>
          <span className="as-db-muted-sm">
            {data.provider === "supabase_postgres"
              ? L("Live path: Primary PostgreSQL", "مسیر فعال: PostgreSQL اصلی")
              : L("Live path: D1 Fallback", "مسیر فعال: D1 پشتیبان")}
          </span>
        </div>
        <div className="as-subsection-body as-db-stack-sm">
          <div className="as-db-schematic-canvas" role="group" aria-label={L("Database Architecture Pipeline", "مراحل معماری پایگاه داده")}>
            <div className="as-db-sch-main">
              {(["client", "worker", "hyperdrive", "postgres"] as NodeKey[]).map((key, idx) => (
                <React.Fragment key={key}>
                  <button
                    type="button"
                    className={`as-db-sch-node${key === "postgres" ? " is-core" : ""}${selected === key ? " is-selected" : ""}`}
                    onClick={() => setSelected(key)}
                    aria-pressed={selected === key}
                  >
                    <div className="as-db-sch-node-top">
                      <span className="as-db-sch-icon">{nodes[key].icon}</span>
                      <span className="as-db-sch-step">{n(idx + 1)}</span>
                    </div>
                    <strong>{nodes[key].title}</strong>
                    <span className="as-db-sch-metric">{nodes[key].metric}</span>
                  </button>
                  {idx < 3 && (
                    <span className="as-db-sch-connector" aria-hidden="true">
                      <ArrowRight className="as-icon-sm" />
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className="as-db-sch-failover-row">
              <div className="as-db-sch-dashed" aria-hidden="true" />
              <button
                type="button"
                className={`as-db-sch-node is-failover${selected === "d1" ? " is-selected" : ""}${data.provider === "d1_fallback" ? " is-active-fb" : ""}`}
                onClick={() => setSelected("d1")}
                aria-pressed={selected === "d1"}
              >
                <div className="as-db-sch-node-top">
                  <span className="as-db-sch-icon">{nodes.d1.icon}</span>
                  <span className="as-db-rule">{L("Failover Mirror", "مسیر پشتیبان")}</span>
                </div>
                <strong>{nodes.d1.title}</strong>
                <span className="as-db-sch-metric">{nodes.d1.metric}</span>
              </button>
            </div>
          </div>

          <div className="as-db-sch-detail" role="region" aria-live="polite">
            <div className="as-db-sch-detail-head">
              <span className="as-db-sch-icon">{activeNode.icon}</span>
              <div>
                <strong>{activeNode.title}</strong>
                <span className="as-db-rule">{activeNode.badge}</span>
              </div>
              <span className="as-db-sch-guard">
                <Lock className="as-icon-sm" /> {activeNode.guard}
              </span>
            </div>
            <div className="as-db-two-col">
              <div>
                <div className="as-db-detail-label">{L("Plain-Language Role", "توضیح ساده")}</div>
                <p className="as-db-muted-sm">{activeNode.plain}</p>
              </div>
              <div>
                <div className="as-db-detail-label">{L("Engineer Internals", "جزئیات فنی مهندسی")}</div>
                <p className="as-db-muted-sm">{activeNode.eng}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Visual Internals Gauges */}
      {data.provider === "supabase_postgres" && (
        <div className="as-db-gauges-grid">
          <div className="as-subsection" data-tint="emerald">
            <div className="as-subsection-head">
              <h3>
                <Cpu className="as-icon-sm" /> {L("RAM Cache Efficiency", "بهره‌وری حافظه کش RAM")}
              </h3>
            </div>
            <div className="as-subsection-body as-db-donut-row">
              <svg viewBox="0 0 96 96" className="as-db-donut" role="img" aria-label={`Cache hit ratio ${cacheHit.toFixed(2)}%`}>
                <circle cx="48" cy="48" r="36" fill="none" stroke="var(--as-line)" strokeWidth="10" />
                <circle
                  cx="48"
                  cy="48"
                  r="36"
                  fill="none"
                  stroke={cacheHit >= 99 ? "var(--zone-emerald)" : cacheHit >= 95 ? "var(--zone-amber)" : "var(--zone-danger)"}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={`${donutDash} ${donutCirc}`}
                  transform="rotate(-90 48 48)"
                />
                <text x="48" y="46" textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--as-ink)">
                  {cacheHit.toFixed(1)}%
                </text>
                <text x="48" y="61" textAnchor="middle" fontSize="9.5" fill="var(--as-muted)">
                  {L("RAM HIT", "حافظه RAM")}
                </text>
              </svg>
              <div className="as-db-prose">
                <p>
                  {L(
                    "Almost all database reads hit memory instead of slow disk storage — keeping search, pedigree, and admin views fast.",
                    "تقریباً تمام خواندن‌ها مستقیم از حافظه RAM پاسخ داده می‌شوند و نیازی به خواندن کند دیسک نیست.",
                  )}
                </p>
                {data.stats && (
                  <small className="as-db-muted-sm">
                    {L("Hits:", "کش:")} {n(data.stats.blksHit)} · {L("Disk reads:", "دیسک:")} {n(data.stats.blksRead)}
                  </small>
                )}
              </div>
            </div>
          </div>

          <div className="as-subsection" data-tint="indigo">
            <div className="as-subsection-head">
              <h3>
                <HardDrive className="as-icon-sm" /> {L("Storage Split (Top 30 Tables)", "ترکیب فضای دیسک")}
              </h3>
            </div>
            <div className="as-subsection-body as-db-stack-sm">
              <div className="as-db-stacked-bar" role="img" aria-label={`Heap ${heapPct}%, Indexes ${idxPct}%, Other ${otherPct}%`}>
                <span className="seg-heap" style={{ width: `${heapPct}%` }} title={`Heap ${heapPct}%`} />
                <span className="seg-idx" style={{ width: `${idxPct}%` }} title={`Indexes ${idxPct}%`} />
                <span className="seg-other" style={{ width: `${otherPct}%` }} title={`Other/TOAST ${otherPct}%`} />
              </div>
              <div className="as-db-legend">
                <span><i className="seg-heap" /> {L("Table Rows (Heap)", "داده جدول‌ها")}: <strong>{formatBytes(totals.heap)} ({heapPct}%)</strong></span>
                <span><i className="seg-idx" /> {L("Search Indexes", "ایندکس‌ها")}: <strong>{formatBytes(totals.idx)} ({idxPct}%)</strong></span>
                <span><i className="seg-other" /> {L("TOAST / Overhead", "فراداده")}: <strong>{formatBytes(totals.other)} ({otherPct}%)</strong></span>
              </div>
            </div>
          </div>

          <div className="as-subsection" data-tint="amber">
            <div className="as-subsection-head">
              <h3>
                <Table2 className="as-icon-sm" /> {L("MVCC Dead-Tuple Watch", "پایش ردیف‌های مرده MVCC")}
              </h3>
            </div>
            <div className="as-subsection-body as-db-bars">
              {mvccRows.map((row) => (
                <div key={row.table_name} className="as-db-bar-row">
                  <div className="as-db-bar-label">
                    <button type="button" className="as-db-link-btn" onClick={() => onInspectTable(row.table_name)}>
                      <code>{row.table_name}</code>
                    </button>
                    <span className={row.dead_pct >= 10 ? "is-bad" : row.dead_pct >= 5 ? "is-warn" : "as-db-muted-sm"}>
                      {row.dead_pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="as-db-bar" aria-hidden="true">
                    <span
                      style={{
                        width: `${Math.min(100, Math.max(2, Math.round(row.dead_pct * 5)))}%`,
                        background: row.dead_pct >= 10 ? "var(--zone-danger)" : row.dead_pct >= 5 ? "var(--zone-amber)" : "var(--zone-emerald)",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Visual Domain ER Map */}
      <div className="as-subsection">
        <div className="as-subsection-head">
          <h3>{L("Domain Map — Click Any Table to Open Live Rows & Schema", "نقشه دامنه — برای مشاهده ردیف‌ها و ستون‌ها کلیک کنید")}</h3>
        </div>
        <div className="as-subsection-body as-db-domain-map">
          {DOMAIN_GROUPS.map((g) => (
            <div key={g.id} className="as-db-domain-box" data-tint={g.tint}>
              <div className="as-db-domain-title">
                <strong>{L(g.en, g.fa)}</strong>
                <small>{L(g.descEn, g.descFa)}</small>
              </div>
              <div className="as-db-domain-pills">
                {g.tables.map((tb) => (
                  <button
                    key={tb.name}
                    type="button"
                    className="as-db-table-chip"
                    onClick={() => onInspectTable(tb.name)}
                    title={L(`Inspect ${tb.name} in Data Explorer`, `باز کردن ${tb.name} در مرورگر داده`)}
                  >
                    <code>{tb.name}</code>
                    <span>{L(tb.roleEn, tb.roleFa)}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
