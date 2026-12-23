import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, RefreshCw, Search } from "lucide-react";
import type {
  AdminIdentifierConflictRecord,
  AdminQualitySummaryResponse,
  PlatformClient,
} from "../../contracts/platform";
import type { UiLocale } from "../../shared/uiLocale";

export const QUALITY_CODE_LABELS: Record<string, { en: string; fa: string }> = {
  BIRTH_DATE_YEAR_MISMATCH: { en: "Birth Date vs Year Mismatch", fa: "مغایرت تاریخ و سال تولد" },
  PARENT_YEAR_CONFLICT: { en: "Parent Birth-Year Conflict", fa: "تعارض سال تولد والد" },
  BIRTH_YEAR_OUTLIER: { en: "Outlier Birth Year", fa: "سال تولد غیرمعمول" },
  MISSING_NAME_LATIN: { en: "Missing English Name", fa: "فقدان نام لاتین" },
  MISSING_NAME_NATIVE: { en: "Missing Persian Name", fa: "فقدان نام فارسی" },
  DUPLICATE_CANDIDATE_FA_YEAR: { en: "Duplicate Candidate (FA + Year)", fa: "رکورد مشابه (نام فارسی + سال)" },
  DUPLICATE_CANDIDATE_EN_YEAR: { en: "Duplicate Candidate (EN + Year)", fa: "رکورد مشابه (نام لاتین + سال)" },
  SEX_ROLE_DAM_MALE: { en: "Dam Marked Male", fa: "مادیان (مادر) با جنسیت نر" },
  SEX_ROLE_SIRE_FEMALE: { en: "Sire Marked Female", fa: "سیلمی (پدر) با جنسیت مادیان" },
  PARENT_BOTH_SIDES: { en: "Same Horse on Both Parent Sides", fa: "تکرار اسب در هر دو سمت شجره" },
  REGISTER_NO_DUPLICATE: { en: "Duplicate Registration Number", fa: "شماره ثبت تبارنامه تکراری" },
  STAFF_REVIEW_FLAG: { en: "Staff Review Flag", fa: "پرچم بررسی کارشناس" },
  PEDIGREE_CHECK_NEEDED: { en: "Pedigree Check Needed", fa: "نیازمند بررسی شجره" },
  OWNERSHIP_CHECK_NEEDED: { en: "Ownership Check Needed", fa: "نیازمند بررسی مالکیت" },
  NAME_VERIFICATION_NEEDED: { en: "Name Verification Needed", fa: "نیازمند بررسی نام" },
  MICROCHIP_CHECK_NEEDED: { en: "Microchip Check Needed", fa: "نیازمند بررسی میکروچیپ" },
};

export function qualityCodeLabel(code: string, locale: UiLocale): string {
  const entry = QUALITY_CODE_LABELS[code];
  if (!entry) return code.replace(/_/g, " ");
  return locale === "fa" ? entry.fa : entry.en;
}

export function AdminAttentionWarnings({
  summary,
  locale,
  onOpenConflicts,
  onOpenQualityCategory,
  onOpenPeopleFilter,
}: {
  summary: AdminQualitySummaryResponse | null;
  locale: UiLocale;
  onOpenConflicts: () => void;
  onOpenQualityCategory: (codes: string) => void;
  onOpenPeopleFilter: (filter: "needs_farsi" | "missing_en" | "missing_fa") => void;
}) {
  if (!summary) return null;
  const L = (en: string, fa: string) => (locale === "fa" ? fa : en);
  const fmt = (v: number) => v.toLocaleString(locale === "fa" ? "fa-IR" : "en-US");

  const cards: Array<{ key: string; label: string; count: number; meta: string; tone: "danger" | "amber" | "indigo"; onClick: () => void }> = [];

  if (summary.identifier_conflicts && summary.identifier_conflicts.unresolved_total > 0) {
    cards.push({
      key: "microchips",
      label: L("Microchip / ID Conflicts", "تعارض میکروچیپ / شناسه"),
      count: summary.identifier_conflicts.unresolved_total,
      meta: L(
        `${fmt(summary.identifier_conflicts.diff_year)} diff-year · ${fmt(summary.identifier_conflicts.same_year)} same-year`,
        `${fmt(summary.identifier_conflicts.diff_year)} سال متفاوت · ${fmt(summary.identifier_conflicts.same_year)} هم‌سال`,
      ),
      tone: "danger",
      onClick: onOpenConflicts,
    });
  }

  if (summary.quality_issues) {
    const q = summary.quality_issues;
    if (q.pedigree_count > 0) {
      cards.push({
        key: "pedigree",
        label: L("Pedigree & Sex Warnings", "هشدارهای شجره و جنسیت"),
        count: q.pedigree_count,
        meta: L("Sex/role and parent-year conflicts", "تعارض نقش والد و سال تولد"),
        tone: "danger",
        onClick: () => onOpenQualityCategory("SEX_ROLE_SIRE_FEMALE,SEX_ROLE_DAM_MALE,PARENT_BOTH_SIDES,PARENT_YEAR_CONFLICT"),
      });
    }
    if (q.dates_count > 0) {
      cards.push({
        key: "dates",
        label: L("Date & Year Mismatches", "مغایرت تاریخ و سال تولد"),
        count: q.dates_count,
        meta: L("Birth date vs birth year outliers", "تفاوت تاریخ تولد با سال تولد"),
        tone: "amber",
        onClick: () => onOpenQualityCategory("BIRTH_DATE_YEAR_MISMATCH,BIRTH_YEAR_OUTLIER"),
      });
    }
    if (q.duplicates_count > 0) {
      cards.push({
        key: "dups",
        label: L("Possible Duplicates", "رکوردهای احتمالاً تکراری"),
        count: q.duplicates_count,
        meta: L("Name + year & registration matches", "تشابه نام و سال یا شماره ثبت"),
        tone: "amber",
        onClick: () => onOpenQualityCategory("DUPLICATE_CANDIDATE_FA_YEAR,DUPLICATE_CANDIDATE_EN_YEAR,REGISTER_NO_DUPLICATE"),
      });
    }
    if (q.names_count > 0) {
      cards.push({
        key: "names",
        label: L("Missing Horse Names", "نام‌های ناقص اسب‌ها"),
        count: q.names_count,
        meta: L("Missing EN or FA display spelling", "فاقد نام لاتین یا فارسی"),
        tone: "indigo",
        onClick: () => onOpenQualityCategory("MISSING_NAME_LATIN,MISSING_NAME_NATIVE"),
      });
    }
  }

  if (summary.people_bilingual) {
    const p = summary.people_bilingual;
    if (p.needs_farsi > 0) {
      cards.push({
        key: "people_fa",
        label: L("People Needing Persian Name", "اشخاص نیازمند نام فارسی"),
        count: p.needs_farsi,
        meta: L("Currently copied from Latin spelling", "موقتاً از املای لاتین کپی شده"),
        tone: "indigo",
        onClick: () => onOpenPeopleFilter("needs_farsi"),
      });
    }
  }

  if (cards.length === 0) return null;

  return (
    <section className="as-attention-wrap" aria-label={L("Items needing attention", "موارد نیازمند توجه")}>
      <div className="as-attention-head">
        <AlertTriangle className="as-icon-sm" />
        <strong>{L("Needs Attention", "موارد نیازمند بررسی")}</strong>
      </div>
      <div className="as-attention-grid">
        {cards.map((c) => (
          <button key={c.key} type="button" className={`as-attention-card is-${c.tone}`} onClick={c.onClick}>
            <span className="as-attention-label">{c.label}</span>
            <strong className="as-attention-num">{fmt(c.count)}</strong>
            <span className="as-attention-meta">{c.meta}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function IdentifierConflictsPanel({
  platform,
  locale,
  onInspectHorse,
  onNotify,
}: {
  platform: PlatformClient;
  locale: UiLocale;
  onInspectHorse: (horseId: number) => void;
  onNotify: (msg: string, ok?: boolean) => void;
}) {
  const L = (en: string, fa: string) => (locale === "fa" ? fa : en);
  const [status, setStatus] = useState<"unresolved" | "resolved" | "all">("unresolved");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<AdminIdentifierConflictRecord[]>([]);
  const [totalOpen, setTotalOpen] = useState(0);
  const [loading, setLoading] = useState(true);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [decision, setDecision] = useState<"keep_both" | "keep_primary" | "keep_secondary" | "escalate" | "resolved">("keep_both");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (offset = 0, append = false) => {
    if (!platform.admin.identifierConflicts) return;
    setLoading(true);
    try {
      const res = await platform.admin.identifierConflicts({
        status,
        kind: kind || undefined,
        q: q.trim() || undefined,
        limit: 20,
        offset,
      });
      setRows((prev) => (append ? [...prev, ...res.conflicts] : res.conflicts));
      setTotalOpen(res.unresolved_total);
      setNextOffset(res.nextOffset);
    } catch (e) {
      onNotify((e as Error).message, false);
    } finally {
      setLoading(false);
    }
  }, [platform, status, kind, q, onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(0, false), 150);
    return () => window.clearTimeout(t);
  }, [load]);

  const resolveConflict = async (id: number) => {
    if (!platform.admin.resolveIdentifierConflict || note.trim().length < 3) return;
    setBusy(true);
    try {
      await platform.admin.resolveIdentifierConflict(id, { decision, resolution_note: note.trim() });
      setActiveId(null);
      setNote("");
      onNotify(L("Conflict resolved and recorded.", "تعارض بررسی و ثبت شد."));
      await load(0, false);
    } catch (e) {
      onNotify((e as Error).message, false);
    } finally {
      setBusy(false);
    }
  };

  const horseLabel = (h: AdminIdentifierConflictRecord["kept_horse"]) =>
    (locale === "fa" ? h.name_native || h.name_latin : h.name_latin || h.name_native) || `#${h.id}`;

  return (
    <div className="as-perm-group">
      <div className="as-perm-group-head as-heading-amber">
        <span>{L(`Microchip & Identifier Conflicts (${totalOpen})`, `تعارض‌های میکروچیپ و شناسه (${totalOpen})`)}</span>
        <div className="as-topbar-actions">
          <select className="as-select sm" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="unresolved">{L("Unresolved", "حل‌نشده")}</option>
            <option value="resolved">{L("Resolved", "حل‌شده")}</option>
            <option value="all">{L("All", "همه")}</option>
          </select>
          <select className="as-select sm" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">{L("All types", "همه انواع")}</option>
            <option value="microchip_diff_year_conflict">{L("Different birth year", "سال تولد متفاوت")}</option>
            <option value="microchip_same_year_conflict">{L("Same birth year", "هم‌سال")}</option>
          </select>
          <div className="as-conflict-search">
            <Search className="as-icon-sm" />
            <input
              dir="ltr"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={L("Microchip or horse…", "میکروچیپ یا نام اسب…")}
            />
          </div>
          <button type="button" className="as-btn sm" onClick={() => void load(0, false)}>
            <RefreshCw className="as-icon-sm" />
          </button>
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <p className="as-empty-state">{L("Loading conflicts…", "در حال بارگذاری تعارض‌ها…")}</p>
      ) : rows.length === 0 ? (
        <p className="as-empty-state">{L("No conflicts match this filter.", "تعارضی با این فیلتر پیدا نشد.")}</p>
      ) : (
        <div className="as-conflict-list">
          {rows.map((c) => (
            <div key={c.id} className="as-conflict-card">
              <div className="as-conflict-meta">
                <span className="as-pill danger">{c.normalized_value}</span>
                <span className="as-pill slate">{c.kind.includes("diff_year") ? L("Diff year", "سال متفاوت") : L("Same year", "هم‌سال")}</span>
                {c.resolved_at && <span className="as-pill emerald"><Check className="as-icon-sm" /> {L("Resolved", "حل‌شده")}</span>}
              </div>

              <div className="as-conflict-pair">
                <div className="as-conflict-side">
                  <small>{L("Primary record", "رکورد اول")}</small>
                  <strong dir="auto">{horseLabel(c.kept_horse)}</strong>
                  <span>#{c.kept_horse.id} · {c.kept_horse.birth_year ?? "—"} · {c.kept_horse.sex ?? "—"} · {c.kept_horse.register_no ?? "—"}</span>
                  <button type="button" className="as-btn sm" onClick={() => onInspectHorse(c.kept_horse.id)}>
                    {L("Inspect horse", "بررسی اسب")}
                  </button>
                </div>
                <div className="as-conflict-side">
                  <small>{L("Conflicting record", "رکورد متعارض")}</small>
                  <strong dir="auto">{horseLabel(c.conflicting_horse)}</strong>
                  <span>#{c.conflicting_horse.id} · {c.conflicting_horse.birth_year ?? "—"} · {c.conflicting_horse.sex ?? "—"} · {c.conflicting_horse.register_no ?? "—"}</span>
                  <button type="button" className="as-btn sm" onClick={() => onInspectHorse(c.conflicting_horse.id)}>
                    {L("Inspect horse", "بررسی اسب")}
                  </button>
                </div>
              </div>

              {c.resolution_note && <p className="as-conflict-note">{c.resolution_note}</p>}

              {!c.resolved_at && (
                activeId === c.id ? (
                  <div className="as-conflict-resolve">
                    <select className="as-select sm" value={decision} onChange={(e) => setDecision(e.target.value as typeof decision)}>
                      <option value="keep_both">{L("Keep both distinct", "نگهداری هر دو (مجزا)")}</option>
                      <option value="keep_primary">{L("Keep primary ID", "اولویت با رکورد اول")}</option>
                      <option value="keep_secondary">{L("Keep secondary ID", "اولویت با رکورد دوم")}</option>
                      <option value="escalate">{L("Escalate for studbook check", "ارجاع به بررسی دفتر انساب")}</option>
                      <option value="resolved">{L("Resolved (general)", "حل‌شده")}</option>
                    </select>
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={L("Resolution reason (required)…", "علت تصمیم (الزامی)…")}
                    />
                    <button type="button" className="as-btn emerald sm" disabled={busy || note.trim().length < 3} onClick={() => void resolveConflict(c.id)}>
                      {busy ? L("Saving…", "در حال ثبت…") : L("Confirm", "تأیید")}
                    </button>
                    <button type="button" className="as-btn sm" onClick={() => setActiveId(null)}>
                      {L("Cancel", "انصراف")}
                    </button>
                  </div>
                ) : (
                  <button type="button" className="as-btn amber sm" onClick={() => { setActiveId(c.id); setNote(""); }}>
                    {L("Record decision", "ثبت تصمیم")}
                  </button>
                )
              )}
            </div>
          ))}
          {nextOffset != null && (
            <button type="button" className="as-btn" disabled={loading} onClick={() => void load(nextOffset, true)}>
              {L("Load more conflicts…", "بارگذاری موارد بیشتر…")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
