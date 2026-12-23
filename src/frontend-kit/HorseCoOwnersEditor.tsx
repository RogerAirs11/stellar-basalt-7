import React, { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AdminHorseCoOwnerRecord,
  AdminQualityIssue,
  PersonSummary,
  PlatformClient,
} from "../contracts/platform";
import type { UiLocale } from "../shared/uiLocale";

const hasPersianScript = (value: string) => /[\u0600-\u06FF]/.test(value);
const hasLatinLetters = (value: string) => /[A-Za-z]/.test(value);

interface RowDraft extends AdminHorseCoOwnerRecord {
  _key: string;
  _shareInput: string;
  _suggestion?: { text: string; target: "owner_name_latin" | "owner_name_native"; source: string } | null;
  _suggestBusy?: boolean;
  _warning?: string | null;
}

let keyCounter = 0;
function nextKey(): string {
  keyCounter += 1;
  return `co-${keyCounter}`;
}

function toDraft(row: AdminHorseCoOwnerRecord): RowDraft {
  return {
    ...row,
    _key: nextKey(),
    _shareInput: row.share_percent == null ? "" : String(row.share_percent),
    _suggestion: null,
    _suggestBusy: false,
    _warning: null,
  };
}

export function HorseCoOwnersEditor({
  horseId,
  platform,
  locale,
  canEdit,
}: {
  horseId: number;
  platform: PlatformClient;
  locale: UiLocale;
  canEdit: boolean;
}) {
  const L = (en: string, fa: string) => (locale === "fa" ? fa : en);
  const [rows, setRows] = useState<RowDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [pickerRowKey, setPickerRowKey] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerHits, setPickerHits] = useState<PersonSummary[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  const load = useCallback(async () => {
    if (!platform.admin.coOwners) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await platform.admin.coOwners.list(horseId);
      setRows((res.co_owners ?? []).map(toDraft));
      setDirty(false);
    } catch (e) {
      setNotice({ text: (e as Error).message, ok: false });
    } finally {
      setLoading(false);
    }
  }, [platform, horseId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!pickerRowKey || pickerQuery.trim().length < 2) {
      setPickerHits([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setPickerLoading(true);
      platform.people
        .list({ q: pickerQuery.trim(), limit: 8 }, { signal: ctrl.signal })
        .then((res) => setPickerHits(res.people ?? []))
        .catch(() => {})
        .finally(() => setPickerLoading(false));
    }, 200);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [pickerRowKey, pickerQuery, platform]);

  const summary = useMemo(() => {
    let total = 0;
    let missing = 0;
    let invalid = false;
    for (const r of rows) {
      const raw = r._shareInput.trim();
      if (raw === "") {
        missing += 1;
        continue;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0 || num > 100) {
        invalid = true;
      } else {
        total += num;
      }
    }
    total = Math.round(total * 100) / 100;
    return {
      total,
      remaining: Math.max(0, Math.round((100 - total) * 100) / 100),
      missing,
      invalid,
      exceeds: total > 100,
    };
  }, [rows]);

  const updateRow = (key: string, patch: Partial<RowDraft>) => {
    setRows((prev) => prev.map((r) => (r._key === key ? { ...r, ...patch } : r)));
    setDirty(true);
    setNotice(null);
  };

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      toDraft({
        owner_name_native: "",
        owner_name_latin: "",
        share_percent: null,
        share_status: "unknown_unreported",
        legacy_person_id: null,
        observed_date: null,
        source: "admin_curation",
      }),
    ]);
    setDirty(true);
  };

  const removeRow = (key: string) => {
    setRows((prev) => prev.filter((r) => r._key !== key));
    if (pickerRowKey === key) setPickerRowKey(null);
    setDirty(true);
  };

  const suggestName = async (row: RowDraft, direction: "fa_to_en" | "en_to_fa") => {
    if (!platform.admin.transliterate) return;
    const text = (direction === "fa_to_en" ? row.owner_name_native : row.owner_name_latin)?.trim() ?? "";
    if (!text) return;
    updateRow(row._key, { _suggestBusy: true, _warning: null });
    try {
      const res = await platform.admin.transliterate({ text, direction, entity_type: "person" });
      if (res.suggestion) {
        setRows((prev) =>
          prev.map((r) =>
            r._key === row._key
              ? {
                  ...r,
                  _suggestBusy: false,
                  _suggestion: {
                    text: res.suggestion!,
                    target: direction === "fa_to_en" ? "owner_name_latin" : "owner_name_native",
                    source: res.source === "ai" ? "AI" : L("Offline draft", "پیش‌نویس آفلاین"),
                  },
                  _warning: res.warning,
                }
              : r,
          ),
        );
      } else {
        setRows((prev) =>
          prev.map((r) =>
            r._key === row._key
              ? { ...r, _suggestBusy: false, _warning: res.warning || L("No suggestion available.", "پیشنهادی در دسترس نیست.") }
              : r,
          ),
        );
      }
    } catch (e) {
      setRows((prev) =>
        prev.map((r) => (r._key === row._key ? { ...r, _suggestBusy: false, _warning: (e as Error).message } : r)),
      );
    }
  };

  const save = async () => {
    if (!platform.admin.coOwners) return;
    if (summary.invalid) {
      setNotice({ text: L("Each share must be between 0.01% and 100% (or left blank if unknown).", "درصد هر مالک باید بین ۰.۰۱ تا ۱۰۰ یا خالی (نامشخص) باشد."), ok: false });
      return;
    }
    if (summary.exceeds) {
      setNotice({ text: L(`Total shares (${summary.total}%) exceed 100%.`, `مجموع سهام (${summary.total}%) از ۱۰۰٪ بیشتر است.`), ok: false });
      return;
    }
    const payload: AdminHorseCoOwnerRecord[] = rows.map((r, idx) => {
      const raw = r._shareInput.trim();
      const share = raw === "" ? null : Math.round(Number(raw) * 100) / 100;
      return {
        legacy_person_id: r.legacy_person_id ?? null,
        owner_name_native: (r.owner_name_native ?? "").trim() || null,
        owner_name_latin: (r.owner_name_latin ?? "").trim() || null,
        owner_order: idx + 1,
        share_percent: share,
        share_status: share == null ? "unknown_unreported" : r.share_status === "unknown_unreported" ? "confirmed" : r.share_status,
        observed_date: (r.observed_date ?? "").trim() || null,
        source: (r.source ?? "").trim() || "admin_curation",
      };
    });
    if (payload.some((r) => !r.owner_name_native && !r.owner_name_latin)) {
      setNotice({ text: L("Each owner row needs at least a Persian or Latin name.", "هر ردیف مالک باید حداقل نام فارسی یا لاتین داشته باشد."), ok: false });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await platform.admin.coOwners.replace(horseId, payload);
      setRows((res.co_owners ?? []).map(toDraft));
      setDirty(false);
      setNotice({ text: L(`Saved ${res.co_owners.length} owner(s) (${res.summary.total_share_percent}% allocated).`, `${res.co_owners.length} مالک ذخیره شد (مجموع ${res.summary.total_share_percent}٪).`), ok: true });
    } catch (e) {
      setNotice({ text: (e as Error).message, ok: false });
    } finally {
      setSaving(false);
    }
  };

  if (!platform.admin.coOwners) return null;

  return (
    <section className="curation-subpanel" aria-label={L("Co-owners and ownership shares", "مالکان مشترک و درصد سهام")}>
      <div className="curation-subpanel-head">
        <div>
          <h4>{L("Co-Owners & Shares", "مالکان مشترک و درصد سهام")}</h4>
          <p className="curation-subpanel-meta">
            {rows.length === 0
              ? L("No structured co-owner rows yet.", "هنوز ردیف مالکیت مشترک ثبت نشده است.")
              : summary.exceeds
                ? L(`Total ${summary.total}% — exceeds 100% by ${Math.round((summary.total - 100) * 100) / 100}%`, `مجموع ${summary.total}٪ — از ۱۰۰٪ بیشتر است`)
                : L(`${summary.total}% allocated · ${summary.remaining}% unallocated${summary.missing ? ` · ${summary.missing} unknown` : ""}`, `${summary.total}٪ تخصیص‌یافته · ${summary.remaining}٪ باقی‌مانده${summary.missing ? ` · ${summary.missing} نامشخص` : ""}`)}
          </p>
        </div>
        {canEdit && (
          <div className="curation-subpanel-actions">
            <button type="button" className="curation-secondary-btn" onClick={addRow}>
              {L("+ Add owner", "+ افزودن مالک")}
            </button>
            <button
              type="button"
              className="primary"
              disabled={saving || !dirty || summary.exceeds || summary.invalid}
              onClick={() => void save()}
            >
              {saving ? L("Saving…", "در حال ذخیره…") : L("Save owners", "ذخیره مالکان")}
            </button>
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <div className="curation-share-bar" aria-hidden="true">
          <div
            className={`curation-share-fill${summary.exceeds ? " is-over" : summary.total === 100 ? " is-full" : ""}`}
            style={{ width: `${Math.min(summary.total, 100)}%` }}
          />
        </div>
      )}

      {notice && (
        <p className={`curation-inline-notice${notice.ok ? " is-ok" : " is-err"}`} role="status">
          {notice.text}
        </p>
      )}

      {loading ? (
        <p className="curation-subpanel-meta">{L("Loading co-owners…", "در حال بارگذاری مالکان…")}</p>
      ) : (
        <div className="curation-coowner-list">
          {rows.map((row, idx) => {
            const canFaToEn = hasPersianScript(row.owner_name_native ?? "") && canEdit;
            const canEnToFa = hasLatinLetters(row.owner_name_latin ?? "") && canEdit;
            return (
              <div key={row._key} className="curation-coowner-row">
                <div className="curation-coowner-grid">
                  <span className="curation-coowner-idx">#{idx + 1}</span>
                  <div className="curation-coowner-field">
                    <label>{L("Persian Name", "نام فارسی")}</label>
                    <input
                      dir="rtl"
                      value={row.owner_name_native ?? ""}
                      readOnly={!canEdit}
                      onChange={(e) => updateRow(row._key, { owner_name_native: e.target.value })}
                      placeholder="نام مالک"
                    />
                    {canFaToEn && (
                      <button
                        type="button"
                        className="curation-draft-btn"
                        disabled={row._suggestBusy}
                        onClick={() => void suggestName(row, "fa_to_en")}
                      >
                        {row._suggestBusy ? L("Suggesting…", "در حال پیشنهاد…") : L("Suggest EN", "پیشنهاد انگلیسی")}
                      </button>
                    )}
                  </div>
                  <div className="curation-coowner-field">
                    <label>{L("Latin Name", "نام لاتین")}</label>
                    <input
                      dir="ltr"
                      value={row.owner_name_latin ?? ""}
                      readOnly={!canEdit}
                      onChange={(e) => updateRow(row._key, { owner_name_latin: e.target.value })}
                      placeholder="Owner Name"
                    />
                    {canEnToFa && (
                      <button
                        type="button"
                        className="curation-draft-btn"
                        disabled={row._suggestBusy}
                        onClick={() => void suggestName(row, "en_to_fa")}
                      >
                        {row._suggestBusy ? L("Suggesting…", "در حال پیشنهاد…") : L("Suggest FA", "پیشنهاد فارسی")}
                      </button>
                    )}
                  </div>
                  <div className="curation-coowner-field is-share">
                    <label>{L("Share %", "درصد سهم")}</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      dir="ltr"
                      value={row._shareInput}
                      readOnly={!canEdit}
                      onChange={(e) => updateRow(row._key, { _shareInput: e.target.value })}
                      placeholder="?"
                    />
                  </div>
                  <div className="curation-coowner-field is-status">
                    <label>{L("Status", "وضعیت")}</label>
                    <select
                      value={row.share_status}
                      disabled={!canEdit}
                      onChange={(e) => updateRow(row._key, { share_status: e.target.value as RowDraft["share_status"] })}
                    >
                      <option value="confirmed">{L("Confirmed", "قطعی")}</option>
                      <option value="estimated">{L("Estimated", "تخمینی")}</option>
                      <option value="unknown_unreported">{L("Unknown", "نامشخص")}</option>
                    </select>
                  </div>
                  {canEdit && (
                    <div className="curation-coowner-row-actions">
                      <button
                        type="button"
                        className="curation-secondary-btn"
                        onClick={() => {
                          if (pickerRowKey === row._key) {
                            setPickerRowKey(null);
                          } else {
                            setPickerRowKey(row._key);
                            setPickerQuery((row.owner_name_latin || row.owner_name_native || "").trim());
                          }
                        }}
                      >
                        {row.legacy_person_id ? `#${row.legacy_person_id}` : L("Link", "اتصال")}
                      </button>
                      <button type="button" className="curation-secondary-btn is-danger" onClick={() => removeRow(row._key)}>
                        {L("Remove", "حذف")}
                      </button>
                    </div>
                  )}
                </div>

                {row._suggestion && (
                  <div className="curation-ai-suggestion" role="status">
                    <span dir="auto">
                      <strong>{row._suggestion.source}:</strong> {row._suggestion.text}
                    </span>
                    <div className="curation-subpanel-actions">
                      <button
                        type="button"
                        className="curation-draft-btn"
                        onClick={() =>
                          updateRow(row._key, {
                            [row._suggestion!.target]: row._suggestion!.text,
                            _suggestion: null,
                            _warning: null,
                          })
                        }
                      >
                        {L("Apply", "اعمال")}
                      </button>
                      <button
                        type="button"
                        className="curation-draft-btn"
                        onClick={() => setRows((prev) => prev.map((r) => (r._key === row._key ? { ...r, _suggestion: null } : r)))}
                      >
                        {L("Dismiss", "رد")}
                      </button>
                    </div>
                  </div>
                )}

                {row._warning && <small className="curation-script-warn">{row._warning}</small>}

                {pickerRowKey === row._key && (
                  <div className="curation-person-picker">
                    <input
                      dir="auto"
                      value={pickerQuery}
                      onChange={(e) => setPickerQuery(e.target.value)}
                      placeholder={L("Search directory person to link…", "جست‌وجو در افراد برای اتصال…")}
                    />
                    {pickerLoading && <small>{L("Searching…", "در حال جست‌وجو…")}</small>}
                    {!pickerLoading && pickerHits.length > 0 && (
                      <div className="curation-person-hits">
                        {pickerHits.map((hit) => (
                          <button
                            key={hit.id}
                            type="button"
                            onClick={() => {
                              updateRow(row._key, {
                                legacy_person_id: hit.id,
                                owner_name_native: hit.name_native || row.owner_name_native,
                                owner_name_latin: hit.name_latin || row.owner_name_latin,
                              });
                              setPickerRowKey(null);
                            }}
                          >
                            <span dir="auto">{hit.name_native || hit.name_latin}</span>
                            {hit.name_latin && hit.name_native && <small dir="ltr">{hit.name_latin}</small>}
                            <small>#{hit.id}</small>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function HorseQualityFlagsPanel({
  horseId,
  platform,
  locale,
  canEdit,
}: {
  horseId: number;
  platform: PlatformClient;
  locale: UiLocale;
  canEdit: boolean;
}) {
  const L = (en: string, fa: string) => (locale === "fa" ? fa : en);
  const [flags, setFlags] = useState<AdminQualityIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [severity, setSeverity] = useState<"info" | "warning" | "error">("warning");
  const [code, setCode] = useState("STAFF_REVIEW_FLAG");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!platform.admin.horseQualityFlags) return;
    setLoading(true);
    try {
      const res = await platform.admin.horseQualityFlags(horseId);
      setFlags(res.issues ?? []);
    } catch {
      setFlags([]);
    } finally {
      setLoading(false);
    }
  }, [platform, horseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platform.admin.createQualityFlag || message.trim().length < 3) return;
    setBusy(true);
    setNotice(null);
    try {
      await platform.admin.createQualityFlag({
        horse_id: horseId,
        issue_code: code,
        severity,
        message: message.trim(),
      });
      setMessage("");
      setAdding(false);
      await load();
      setNotice(L("Flag recorded in review queue.", "یادداشت/پرچم در صف بررسی ثبت شد."));
    } catch (err) {
      setNotice((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!platform.admin.horseQualityFlags) return null;

  return (
    <section className="curation-subpanel" aria-label={L("Review flags and notes", "پرچم‌ها و یادداشت‌های بررسی")}>
      <div className="curation-subpanel-head">
        <div>
          <h4>{L("Review Flags & Notes", "پرچم‌ها و یادداشت‌های بررسی")}</h4>
          <p className="curation-subpanel-meta">
            {L(`${flags.filter((f) => f.status !== "resolved").length} open · ${flags.length} total`, `${flags.filter((f) => f.status !== "resolved").length} باز · ${flags.length} کل`)}
          </p>
        </div>
        {canEdit && platform.admin.createQualityFlag && (
          <button type="button" className="curation-secondary-btn" onClick={() => setAdding((v) => !v)}>
            {adding ? L("Cancel", "انصراف") : L("+ Add flag / note", "+ افزودن پرچم / یادداشت")}
          </button>
        )}
      </div>

      {notice && <p className="curation-inline-notice is-ok" role="status">{notice}</p>}

      {adding && (
        <form className="curation-flag-form" onSubmit={(e) => void submitFlag(e)}>
          <div className="curation-flag-controls">
            <select value={severity} onChange={(e) => setSeverity(e.target.value as "info" | "warning" | "error")}>
              <option value="info">{L("Info note", "یادداشت اطلاعاتی")}</option>
              <option value="warning">{L("Needs review", "نیازمند بررسی")}</option>
              <option value="error">{L("Data conflict", "تعارض داده")}</option>
            </select>
            <select value={code} onChange={(e) => setCode(e.target.value)}>
              <option value="STAFF_REVIEW_FLAG">{L("General staff flag", "پرچم بررسی کارشناس")}</option>
              <option value="PEDIGREE_CHECK_NEEDED">{L("Pedigree check", "بررسی شجره")}</option>
              <option value="OWNERSHIP_CHECK_NEEDED">{L("Ownership check", "بررسی مالکیت")}</option>
              <option value="NAME_VERIFICATION_NEEDED">{L("Name / spelling check", "بررسی نام/املا")}</option>
              <option value="MICROCHIP_CHECK_NEEDED">{L("Microchip / ID check", "بررسی میکروچیپ/شناسه")}</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={L("Describe what needs attention or record a verification note…", "توضیح دهید چه موردی نیاز به بررسی یا مستندسازی دارد…")}
            required
          />
          <button type="submit" className="primary" disabled={busy || message.trim().length < 3}>
            {busy ? L("Saving…", "در حال ثبت…") : L("Save flag", "ثبت پرچم")}
          </button>
        </form>
      )}

      {loading ? (
        <p className="curation-subpanel-meta">{L("Loading flags…", "در حال بارگذاری…")}</p>
      ) : flags.length === 0 ? (
        <p className="curation-subpanel-meta">{L("No flags or quality alerts for this horse.", "هیچ پرچم یا هشداری برای این اسب ثبت نشده است.")}</p>
      ) : (
        <ul className="curation-flag-list">
          {flags.map((f) => (
            <li key={f.id} className={`curation-flag-item is-${f.severity}${f.status === "resolved" ? " is-resolved" : ""}`}>
              <div>
                <strong>{f.issue_code}</strong> · <span>{f.status ?? "open"}</span>
                <p dir="auto">{f.message}</p>
              </div>
              {f.status !== "resolved" && canEdit && (
                <button
                  type="button"
                  className="curation-secondary-btn"
                  onClick={async () => {
                    await platform.admin.qualityResolve(f.id, "Resolved from horse curation view");
                    await load();
                  }}
                >
                  {L("Resolve", "حل شد")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
