import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AdminHorseCoOwnerRecord, AdminHorseRecord, DamFoalingConflictItem, DuplicateQuickMatch, HorseRecord, PlatformClient } from "../contracts/platform";
import { BilingualSelect, type BilingualSelectOption } from "./BilingualSelect";
import { DualCalendarDatePicker } from "./DualCalendarDatePicker";
import { toPersianDigits } from "../registry/dates";
import { GeoCombobox } from "./GeoCombobox";
import { hasLatinLetters, hasPersianScript } from "../search/normalize";
import { draftTransliteratePersian } from "../search/phonetic";
import { classifyHorseSex, isEligibleParentSex, localizedSexLabel } from "../registry/parentageRules";
import { HorseCoOwnersEditor, HorseQualityFlagsPanel } from "./HorseCoOwnersEditor";
import {
  CURATION_DATE_KEYS,
  HORSE_CURATION_DATE_FIELDS,
  HORSE_CURATION_FIELD_SPECS,
  horseCurationChanges,
  horseCurationCreate,
  horseCurationDraft,
  type CurationDateField,
  type CurationFieldSpec,
} from "./horseCuration";
import { publicHorseDetailFields, staffHorseDetailFields } from "./horseFields";
import { uiText, type UiLocale } from "../shared/uiLocale";
import "./horse-curation.css";

type Props = {
  platform: PlatformClient;
  horse?: AdminHorseRecord;
  locale: UiLocale;
  scope: string;
  canEdit?: boolean;
  onSaved?: (horse: AdminHorseRecord) => void | Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
};

type CurationSectionId = "all" | "identity" | "identifiers" | "parents" | "dates" | "places" | "notes";

type GeoProvince = { code: string; name_fa: string; name_en: string };
type GeoCity = { code: string; province_code: string; name_fa: string; name_en: string };
const geoCacheByClient = new WeakMap<PlatformClient, Promise<{ provinces: GeoProvince[]; cities: GeoCity[] }>>();

function loadIranGeo(platform: PlatformClient): Promise<{ provinces: GeoProvince[]; cities: GeoCity[] }> {
  const existing = geoCacheByClient.get(platform);
  if (existing) return existing;
  const geoApi = (platform as Partial<PlatformClient>).geo;
  if (!geoApi?.provinces || !geoApi?.cities) {
    return Promise.resolve({ provinces: [], cities: [] });
  }
  const pending = Promise.all([
    geoApi.provinces().catch(() => null),
    geoApi.cities().catch(() => null),
  ]).then(([prov, city]) => {
    const provinces = Array.isArray(prov?.provinces) ? prov.provinces : [];
    const cities = Array.isArray(city?.cities) ? city.cities : [];
    if (!provinces.length && !cities.length) geoCacheByClient.delete(platform);
    return { provinces, cities };
  });
  geoCacheByClient.set(platform, pending);
  return pending;
}

type RefBreed = { code: string; canonical_en: string; name_fa: string; sort_order: number };
type RefColor = { code: string; canonical_en: string; name_fa: string; swatch_hex: string | null; sort_order: number };
const refCacheByClient = new WeakMap<PlatformClient, Promise<{ breeds: RefBreed[]; colors: RefColor[] }>>();

function loadRefLookups(platform: PlatformClient): Promise<{ breeds: RefBreed[]; colors: RefColor[] }> {
  const existing = refCacheByClient.get(platform);
  if (existing) return existing;
  const refApi = (platform as Partial<PlatformClient>).ref;
  if (!refApi?.breeds || !refApi?.colors) return Promise.resolve({ breeds: [], colors: [] });
  const pending = Promise.all([
    refApi.breeds().catch(() => null),
    refApi.colors().catch(() => null),
  ]).then(([b, c]) => {
    const breeds = Array.isArray(b?.breeds) ? b.breeds : [];
    const colors = Array.isArray(c?.colors) ? c.colors : [];
    if (!breeds.length && !colors.length) refCacheByClient.delete(platform);
    return { breeds, colors };
  });
  refCacheByClient.set(platform, pending);
  return pending;
}

const SEX_SUGGESTIONS: Array<[string, string, string]> = [
  ["stallion", "Stallion", "سیلمی"],
  ["colt", "Colt", "کره نریان"],
  ["male", "Male", "نریان"],
  ["mare", "Mare / Broodmare", "مادیان"],
  ["filly", "Filly", "کره مادیان"],
  ["gelding", "Gelding", "اخته"],
];

const BREED_SUGGESTIONS: Array<[string, string]> = [
  ["Arabian", "عرب"],
  ["Persian Arabian", "عرب ایرانی"],
  ["Turkmen", "ترکمن"],
  ["Akhal-Teke", "آخال‌تکه"],
  ["Kurdish", "کرد"],
  ["Caspian", "کاسپین"],
  ["Darehshori", "دره‌شوری"],
  ["Thoroughbred", "تروبرد"],
  ["Warmblood", "وارم‌بلاد"],
  ["Do-Khun (Half-blood)", "دوخون"],
  ["Crossbreed", "دورگه"],
];

const COLOR_SUGGESTIONS: Array<[string, string]> = [
  ["Bay", "کهر"],
  ["Dark Bay", "کهر تیره"],
  ["Chestnut", "کرند"],
  ["Grey", "نیله"],
  ["Black", "سیاه"],
  ["Roan", "قزل"],
  ["Palomino", "سمند"],
  ["Pinto", "ابلق"],
  ["White", "سفید"],
];

/** Account and loaded-row keys discard private drafts before another scope is rendered. */
export function HorseCurationForm(props: Props) {
  return <CurationForm key={`${props.scope}:${props.horse?.id ?? "create"}:${props.horse?.row_version ?? 0}`} {...props} />;
}

function CurationForm({ platform, horse, locale, canEdit = true, onSaved, onDirtyChange }: Props) {
  const L = (en: string, fa: string) => uiText(locale, en, fa);
  const fmtN = (v: string | number) => locale === "fa" ? toPersianDigits(String(v)) : String(v);
  const localizeAiWarn = (raw?: string | null) => {
    if (!raw) return L("AI suggestion is unavailable right now.", "پیشنهاد هوش مصنوعی در حال حاضر در دسترس نیست.");
    if (/not configured/i.test(raw)) return L("AI key is not configured on this server. Use the quick offline draft for FA → EN.", "کلید هوش مصنوعی روی این سرور فعال نیست؛ برای تبدیل فارسی به انگلیسی از پیش‌نویس سریع استفاده کنید.");
    if (/rate|429/i.test(raw)) return L("AI rate limit reached — please try again shortly.", "محدودیت موقت درخواست هوش مصنوعی؛ لطفاً چند لحظه بعد دوباره تلاش کنید.");
    return raw;
  };
  const [record, setRecord] = useState(horse);
  const [draft, setDraft] = useState(() => horseCurationDraft(horse));
  const [createOwners, setCreateOwners] = useState<AdminHorseCoOwnerRecord[]>([]);
  const [section, setSection] = useState<CurationSectionId>("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [geo, setGeo] = useState<{ provinces: GeoProvince[]; cities: GeoCity[] }>({ provinces: [], cities: [] });
  const [refs, setRefs] = useState<{ breeds: RefBreed[]; colors: RefColor[] }>({ breeds: [], colors: [] });
  const [dupMatches, setDupMatches] = useState<DuplicateQuickMatch[]>([]);
  const [nameAiBusy, setNameAiBusy] = useState<"fa_to_en" | "en_to_fa" | null>(null);
  const [nameSuggestion, setNameSuggestion] = useState<{ target: "name_latin" | "name_native"; text: string; source: string; warning: string | null } | null>(null);
  const alive = useRef(true);
  const working = useRef(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    alive.current = true;
    void loadIranGeo(platform).then(data => { if (alive.current) setGeo(data); });
    void loadRefLookups(platform).then(data => { if (alive.current) setRefs(data); });
    return () => { alive.current = false; controller.current?.abort(); };
  }, [platform]);

  useEffect(() => {
    const checkFn = (platform as Partial<PlatformClient>).admin?.duplicates?.check;
    if (!checkFn) return;
    const nameLatin = (draft.fields.name_latin ?? "").trim();
    const nameNative = (draft.fields.name_native ?? "").trim();
    const microchip = (draft.fields.microchip_no ?? "").trim();
    const registerNo = (draft.fields.register_no ?? "").trim();
    const birthYear = (draft.fields.birth_year ?? "").trim();
    if (nameLatin.length < 3 && nameNative.length < 3 && microchip.length < 6 && registerNo.length < 3) { setDupMatches([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      checkFn({ name_latin: nameLatin || undefined, name_native: nameNative || undefined, microchip_no: microchip || undefined, register_no: registerNo || undefined, birth_year: birthYear || undefined, exclude_id: record?.id }, { signal: ctrl.signal })
        .then((res) => { if (!ctrl.signal.aborted) setDupMatches(Array.isArray(res?.matches) ? res.matches : []); })
        .catch(() => { if (!ctrl.signal.aborted) setDupMatches([]); });
    }, 420);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [platform, record?.id, draft.fields.name_latin, draft.fields.name_native, draft.fields.microchip_no, draft.fields.register_no, draft.fields.birth_year]);

  const baseline = useMemo(() => horseCurationDraft(record), [record]);

  const changedFieldCount = useMemo(() => {
    let count = 0;
    for (const spec of HORSE_CURATION_FIELD_SPECS) {
      if ((draft.fields[spec.key] ?? "") !== (baseline.fields[spec.key] ?? "")) count++;
    }
    for (const key of CURATION_DATE_KEYS) {
      if (JSON.stringify(draft.dates[key]) !== JSON.stringify(baseline.dates[key])) count++;
    }
    return count;
  }, [draft, baseline]);

  useEffect(() => {
    onDirtyChange?.(changedFieldCount > 0);
  }, [changedFieldCount, onDirtyChange]);

  const set = (key: string, value: string) => { setMessage(""); setDraft(previous => ({ ...previous, fields: { ...previous.fields, [key]: value } })); };
  const setMany = (updates: Record<string, string>) => { setMessage(""); setDraft(previous => ({ ...previous, fields: { ...previous.fields, ...updates } })); };

  const setDate = (key: CurationDateField, part: "value" | "precision" | "calendar", value: string) => {
    setMessage("");
    setDraft(previous => ({ ...previous, dates: { ...previous.dates, [key]: { ...previous.dates[key], [part]: value } } }));
  };

  const discardDraftEdits = () => {
    setError("");
    setMessage("");
    setDraft(horseCurationDraft(record));
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || working.current) return;
    setError("");
    setMessage("");
    let changes;
    try {
      if (record) {
        changes = horseCurationChanges(draft, record, L);
        if (!Object.keys(changes).length) {
          setMessage(L("No fields have changed.", "هیچ فیلدی تغییر نکرده است."));
          return;
        }
      } else {
        const createPayload = horseCurationCreate(draft, L);
        const nonEmptyOwners = createOwners.filter((o) => (o.owner_name_native ?? "").trim() || (o.owner_name_latin ?? "").trim());
        const totalShare = Math.round(nonEmptyOwners.reduce((acc, o) => acc + (o.share_percent ?? 0), 0) * 100) / 100;
        if (totalShare > 100.001) {
          setError(L(`Total owner shares (${totalShare}%) exceed 100%.`, `مجموع درصد سهام مالکان (${totalShare}٪) از ۱۰۰٪ بیشتر است.`));
          return;
        }
        const seenPids = new Set<number>();
        for (const o of nonEmptyOwners) {
          const pid = o.person_id ?? o.legacy_person_id ?? null;
          if (pid != null) {
            if (seenPids.has(pid)) {
              setError(L(`Person #${pid} is listed more than once in owners.`, `شخص #${pid} بیش از یک بار در فهرست مالکان انتخاب شده است.`));
              return;
            }
            seenPids.add(pid);
          }
        }
        changes = nonEmptyOwners.length > 0 ? { ...createPayload, co_owners: nonEmptyOwners } : createPayload;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return;
    }
    working.current = true;
    setBusy(true);
    controller.current = new AbortController();
    try {
      const result = record
        ? await platform.admin.horses.update(record.id, record.row_version, changes, { signal: controller.current.signal })
        : await platform.admin.horses.create(changes as ReturnType<typeof horseCurationCreate>, { signal: controller.current.signal });
      if (!alive.current) return;
      if (record) {
        setRecord(result.horse);
        setDraft(horseCurationDraft(result.horse));
      } else {
        setDraft(horseCurationDraft());
        setCreateOwners([]);
      }
      setMessage(
        record
          ? L("Changes saved with row-version validation.", "تغییرات با کنترل نسخه رکورد ذخیره شد.")
          : L(`Created horse #${result.horse.id}.`, `اسب #${result.horse.id} ایجاد شد.`),
      );
      // The acknowledged mutation remains successful if a surrounding list fails to refresh.
      void Promise.resolve().then(() => onSaved?.(result.horse)).catch(() => {
        if (alive.current) setMessage(L("Record saved. Refresh the surrounding list to see its current state.", "رکورد ذخیره شد. برای مشاهده وضعیت فعلی، فهرست پیرامون را تازه کنید."));
      });
    } catch (cause) {
      if (alive.current) {
        setError(cause instanceof Error ? cause.message : L("Save could not be confirmed. Check the record before submitting again.", "ذخیره تأیید نشد. پیش از ارسال دوباره، رکورد را بررسی کنید."));
      }
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  };

  const groups = [
    ["identity", L("Identity, names & measurements", "هویت، نام‌ها و اندازه‌ها")],
    ["identifiers", L("Registration & issuing authorities", "ثبت و مراجع صادرکننده")],
    ["parents", L("Parents & strains", "والدین و تیره‌ها")],
    ["places", L("Places & private address", "مکان‌ها و نشانی خصوصی")],
    ["notes", L("Source notes", "یادداشت‌های منبع")],
  ] as const;

  const groupMetrics = useMemo(() => {
    const out: Record<string, { filled: number; total: number; dirty: number }> = {};
    for (const [key] of groups) {
      const specs = HORSE_CURATION_FIELD_SPECS.filter(s => s.group === key);
      let filled = 0;
      let dirty = 0;
      for (const s of specs) {
        if ((draft.fields[s.key] ?? "").trim()) filled++;
        if ((draft.fields[s.key] ?? "") !== (baseline.fields[s.key] ?? "")) dirty++;
      }
      out[key] = { filled, total: specs.length, dirty };
    }
    let dateFilled = 0;
    let dateDirty = 0;
    for (const key of CURATION_DATE_KEYS) {
      if (draft.dates[key].value.trim()) dateFilled++;
      if (JSON.stringify(draft.dates[key]) !== JSON.stringify(baseline.dates[key])) dateDirty++;
    }
    out.dates = { filled: dateFilled, total: CURATION_DATE_KEYS.length, dirty: dateDirty };
    return out;
  }, [draft, baseline]);

  const input = (spec: CurationFieldSpec) => {
    const label = L(spec.en, spec.fa);
    const value = draft.fields[spec.key] ?? "";
    const isDirty = value !== (baseline.fields[spec.key] ?? "");
    if (spec.key === "father_id" || spec.key === "mother_id") {
      return (
        <CurationParent
          key={spec.key}
          platform={platform}
          name={spec.key}
          role={spec.key === "father_id" ? "father" : "mother"}
          label={label}
          value={value}
          initialName={spec.key === "father_id" ? (record?.father_name_native || record?.father_name || null) : (record?.mother_name_native || record?.mother_name || null)}
          selfId={record?.id}
          candidateBirth={spec.key === "mother_id" ? {
            birth_year: /^\d{4}$/.test((draft.fields.birth_year ?? "").trim()) ? Number((draft.fields.birth_year ?? "").trim()) : null,
            birth_date_value: draft.dates.birth_date?.value?.trim() || null,
            birth_date_precision: draft.dates.birth_date?.value?.trim() ? draft.dates.birth_date.precision : null,
            birth_date_calendar: draft.dates.birth_date?.value?.trim() ? draft.dates.birth_date.calendar : null,
          } : undefined}
          isDirty={isDirty}
          locale={locale}
          onChange={next => set(spec.key, next)}
          L={L}
        />
      );
    }
    if (spec.key === "birth_province_code" || spec.key === "birth_city_code" || spec.key === "keeping_province_code" || spec.key === "keeping_city_code") return null;

    const fieldLabel = (
      <span className="curation-field-label">
        <span>{label}</span>
        {isDirty && <em className="curation-dirty-dot">{L("modified", "تغییریافته")}</em>}
      </span>
    );

    if (spec.key === "birth_province" || spec.key === "keeping_province") {
      const codeKey = spec.key === "birth_province" ? "birth_province_code" : "keeping_province_code";
      const cityKey = spec.key === "birth_province" ? "birth_city" : "keeping_city";
      const cityCodeKey = spec.key === "birth_province" ? "birth_city_code" : "keeping_city_code";
      return (
        <GeoCombobox key={spec.key} kind="province" name={spec.key} label={label} codeValue={draft.fields[codeKey] ?? ""} textValue={value} provinces={geo.provinces} cities={geo.cities} locale={locale} disabled={!canEdit} isDirty={isDirty || (draft.fields[codeKey] ?? "") !== (baseline.fields[codeKey] ?? "")} L={L}
          onSelectProvince={(prov, freeText) => {
            if (prov) {
              const keepCity = geo.cities.some(c => c.code === draft.fields[cityCodeKey] && c.province_code === prov.code);
              setMany({ [spec.key]: locale === "fa" ? prov.name_fa : prov.name_en, [codeKey]: prov.code, ...(keepCity ? {} : { [cityKey]: "", [cityCodeKey]: "" }) });
            } else setMany({ [spec.key]: freeText ?? "", [codeKey]: "" });
          }}
        />
      );
    }

    if (spec.key === "birth_city" || spec.key === "keeping_city") {
      const codeKey = spec.key === "birth_city" ? "birth_city_code" : "keeping_city_code";
      const provKey = spec.key === "birth_city" ? "birth_province" : "keeping_province";
      const provCodeKey = spec.key === "birth_city" ? "birth_province_code" : "keeping_province_code";
      return (
        <GeoCombobox key={spec.key} kind="city" name={spec.key} label={label} codeValue={draft.fields[codeKey] ?? ""} textValue={value} provinces={geo.provinces} cities={geo.cities} selectedProvinceCode={draft.fields[provCodeKey] || undefined} locale={locale} disabled={!canEdit} isDirty={isDirty || (draft.fields[codeKey] ?? "") !== (baseline.fields[codeKey] ?? "")} L={L}
          onSelectCity={(city, prov, freeText) => {
            if (city) setMany({ [spec.key]: locale === "fa" ? city.name_fa : city.name_en, [codeKey]: city.code, ...(prov ? { [provKey]: locale === "fa" ? prov.name_fa : prov.name_en, [provCodeKey]: prov.code } : {}) });
            else setMany({ [spec.key]: freeText ?? "", [codeKey]: "" });
          }}
        />
      );
    }

    if (spec.key === "name_latin" || spec.key === "name_native") {
      const isLatin = spec.key === "name_latin";
      const otherKey: "name_latin" | "name_native" = isLatin ? "name_native" : "name_latin";
      const otherVal = (draft.fields[otherKey] ?? "").trim();
      const hasWrongScript = isLatin
        ? hasPersianScript(value)
        : hasLatinLetters(value) && !/\([A-Z]{2,3}\)/.test(value);
      const otherHasOppositeWrong = isLatin
        ? hasLatinLetters(otherVal) && !/\([A-Z]{2,3}\)/.test(otherVal)
        : hasPersianScript(otherVal);
      const scriptWarn = hasWrongScript
        ? (isLatin
            ? L("Contains Persian script — move to Persian name (studbook).", "دارای حروف فارسی است؛ به فیلد نام فارسی منتقل کنید.")
            : L("Contains Latin letters — move to Latin name.", "دارای حروف لاتین است؛ به فیلد نام لاتین منتقل کنید."))
        : false;
      const canDraft = !isLatin && hasPersianScript(value);
      const translitFn = platform.admin?.transliterate ?? platform.transliterate;
      const canAiSuggest = canEdit && Boolean(translitFn) && (isLatin ? hasLatinLetters(value) : hasPersianScript(value));
      const direction: "fa_to_en" | "en_to_fa" = isLatin ? "en_to_fa" : "fa_to_en";
      const targetKey: "name_latin" | "name_native" = otherKey;
      const requestSuggest = async () => {
        if (!translitFn || !value.trim()) return;
        setNameAiBusy(direction);
        try {
          const res = await translitFn({ text: value.trim(), direction, entity_type: "horse" });
          if (res.suggestion) {
            setNameSuggestion({
              target: targetKey,
              text: res.suggestion,
              source: res.source === "ai" ? "AI" : L("Offline draft", "پیش‌نویس آفلاین"),
              warning: res.warning ? localizeAiWarn(res.warning) : null,
            });
          } else {
            setNameSuggestion({
              target: targetKey,
              text: "",
              source: L("Unavailable", "در دسترس نیست"),
              warning: localizeAiWarn(res.warning),
            });
          }
        } catch (err) {
          setNameSuggestion({ target: targetKey, text: "", source: L("Error", "خطا"), warning: localizeAiWarn((err as Error).message) });
        } finally {
          setNameAiBusy(null);
        }
      };
      const moveOrSwap = () => {
        if (otherHasOppositeWrong) {
          setMany({ [spec.key]: otherVal, [otherKey]: value.trim() });
        } else if (!otherVal) {
          setMany({ [otherKey]: value.trim(), [spec.key]: "" });
        } else {
          setMany({ [spec.key]: otherVal, [otherKey]: value.trim() });
        }
      };
      return (
        <div key={spec.key} className={`curation-name-field${isDirty ? " is-dirty" : ""}`}>
          <label>
            {fieldLabel}
            <input name={spec.key} value={value} dir={isLatin ? "ltr" : "rtl"} readOnly={!canEdit} onChange={event => set(spec.key, event.target.value)} placeholder={isLatin ? L("e.g. CHABOCK", "مثال: CHABOCK") : "مثال: چابک"} />
          </label>
          {scriptWarn && (
            <div className="curation-script-warn-box" role="note">
              <span>{scriptWarn}</span>
              {canEdit && (
                <button type="button" className="curation-move-btn" onClick={moveOrSwap}>
                  {otherHasOppositeWrong
                    ? L("⇄ Swap names", "⇄ جابه‌جایی نام‌ها")
                    : isLatin
                      ? L("Move to Persian", "انتقال به فارسی")
                      : L("Move to Latin", "انتقال به لاتین")}
                </button>
              )}
            </div>
          )}
          {(canAiSuggest || (canDraft && canEdit)) && (
            <div className="curation-name-actions">
              {canAiSuggest && (
                <button type="button" className="curation-draft-btn is-ai" disabled={nameAiBusy !== null} onClick={() => void requestSuggest()}>
                  <span aria-hidden="true">✦</span>{" "}
                  {nameAiBusy === direction
                    ? L("Converting…", "در حال تبدیل…")
                    : isLatin
                      ? L("Convert EN → FA (AI)", "تبدیل انگلیسی ← فارسی (AI)")
                      : L("Convert FA → EN (AI)", "تبدیل فارسی ← انگلیسی (AI)")}
                </button>
              )}
              {canDraft && canEdit && (
                <button type="button" className="curation-draft-btn" onClick={() => set("name_latin", draftTransliteratePersian(value).toUpperCase())}>
                  {L("Quick EN draft", "پیش‌نویس سریع EN")}
                </button>
              )}
            </div>
          )}
          {nameSuggestion && nameSuggestion.target === targetKey && (
            <div className="curation-ai-suggestion" role="status">
              {nameSuggestion.text ? (
                <>
                  <div className="curation-ai-preview">
                    <span className="curation-ai-badge">{nameSuggestion.source === "AI" ? "✦ AI" : nameSuggestion.source}</span>
                    <strong dir={targetKey === "name_latin" ? "ltr" : "rtl"}><bdi>{nameSuggestion.text}</bdi></strong>
                    {nameSuggestion.warning && <small className="curation-ai-subwarn">{nameSuggestion.warning}</small>}
                  </div>
                  <div className="curation-subpanel-actions">
                    <button type="button" className="curation-draft-btn is-apply" onClick={() => { set(targetKey, nameSuggestion.text); setNameSuggestion(null); }}>
                      {L("Apply", "اعمال")}
                    </button>
                    <button type="button" className="curation-draft-btn" onClick={() => setNameSuggestion(null)}>
                      {L("Dismiss", "رد")}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="curation-ai-subwarn">{nameSuggestion.warning}</span>
                  <button type="button" className="curation-draft-btn" onClick={() => setNameSuggestion(null)}>{L("Close", "بستن")}</button>
                </>
              )}
            </div>
          )}
        </div>
      );
    }

    if (spec.key === "breed_desc") {
      const hasCurrent = !value || refs.breeds.some(b => b.canonical_en === value);
      const breedOptions: BilingualSelectOption[] = refs.breeds.map(b => ({
        value: b.canonical_en,
        labelFa: b.name_fa,
        labelEn: b.canonical_en,
      }));
      if (!hasCurrent) {
        breedOptions.push({ value, labelFa: value, badge: L("legacy", "قدیمی") });
      }
      return (
        <label key={spec.key} className={isDirty ? "is-dirty" : undefined}>
          {fieldLabel}
          <BilingualSelect
            name={spec.key}
            value={value}
            options={breedOptions}
            placeholder={L("— Select breed —", "— انتخاب نژاد —")}
            emptyOptionLabel={L("— Select breed —", "— انتخاب نژاد —")}
            locale={locale}
            disabled={!canEdit}
            ariaLabel={L("Breed", "نژاد")}
            onChange={(nextVal) => set(spec.key, nextVal)}
          />
        </label>
      );
    }
    if (spec.key === "color_desc") {
      const match = refs.colors.find(c => c.canonical_en === value);
      const hasCurrent = !value || Boolean(match);
      const colorOptions: BilingualSelectOption[] = refs.colors.map(c => ({
        value: c.canonical_en,
        labelFa: c.name_fa,
        labelEn: c.canonical_en,
        swatchHex: c.swatch_hex ?? null,
      }));
      if (!hasCurrent) {
        colorOptions.push({ value, labelFa: value, badge: L("legacy", "قدیمی") });
      }
      return (
        <label key={spec.key} className={isDirty ? "is-dirty" : undefined}>
          {fieldLabel}
          <BilingualSelect
            name={spec.key}
            value={value}
            options={colorOptions}
            placeholder={L("— Select coat color —", "— انتخاب رنگ پوشش —")}
            emptyOptionLabel={L("— Select coat color —", "— انتخاب رنگ پوشش —")}
            locale={locale}
            disabled={!canEdit}
            ariaLabel={L("Coat color", "رنگ پوشش")}
            onChange={(nextVal) => set(spec.key, nextVal)}
          />
        </label>
      );
    }
    if (spec.key === "sex_desc") {
      const normSex = value.trim().toLowerCase();
      const matchedVal = SEX_SUGGESTIONS.find(([v]) => v === normSex)?.[0] ?? "";
      const hasLegacy = Boolean(value.trim()) && !matchedVal;
      const sexOptions: BilingualSelectOption[] = SEX_SUGGESTIONS.map(([val, en, fa]) => ({
        value: val,
        labelFa: fa,
        labelEn: en,
      }));
      if (hasLegacy) {
        sexOptions.push({ value, labelFa: value, badge: L("legacy", "قدیمی") });
      }
      return (
        <label key={spec.key} className={isDirty ? "is-dirty" : undefined}>
          {fieldLabel}
          <BilingualSelect
            name={spec.key}
            value={matchedVal || value}
            options={sexOptions}
            placeholder={L("Unknown / not recorded", "نامشخص / ثبت نشده")}
            emptyOptionLabel={L("Unknown / not recorded", "نامشخص / ثبت نشده")}
            locale={locale}
            disabled={!canEdit}
            ariaLabel={L("Sex", "جنسیت")}
            onChange={(nextVal) => set(spec.key, nextVal)}
          />
        </label>
      );
    }
    const geoListId = undefined;

    if (spec.key === "life_status") {
      return (
        <label key={spec.key} className={isDirty ? "is-dirty" : undefined}>
          {fieldLabel}
          <select name={spec.key} value={value} onChange={event => set(spec.key, event.target.value)} disabled={!canEdit}>
            <option value="unknown">{L("Unknown", "نامشخص")}</option>
            <option value="alive">{L("Alive", "زنده")}</option>
            <option value="dead">{L("Deceased", "تلف‌شده")}</option>
            <option value="missing">{L("Missing", "مفقود")}</option>
          </select>
        </label>
      );
    }

    if (spec.kind === "multiline" || spec.key === "previous_names") {
      return (
        <label key={spec.key} className={`curation-wide${isDirty ? " is-dirty" : ""}`}>
          {fieldLabel}
          <textarea
            name={spec.key}
            value={value}
            rows={spec.key === "description" ? 3 : 2}
            dir="auto"
            readOnly={!canEdit}
            onChange={event => set(spec.key, event.target.value)}
            placeholder={spec.key === "previous_names" ? L("One previous name per line", "هر نام قبلی در یک سطر") : undefined}
          />
        </label>
      );
    }

    if (spec.key === "birth_year") {
      const displayYear = value.trim() ? (locale === "fa" ? toPersianDigits(value.trim()) : value.trim()) : "";
      const jumpToBirthDate = () => {
        setSection("dates");
        requestAnimationFrame(() => {
          const target = document.querySelector<HTMLElement>('[data-date-field="birth_date"]');
          target?.scrollIntoView({ behavior: "smooth", block: "center" });
          target?.querySelector<HTMLButtonElement>(".dual-cal-open-btn")?.focus();
        });
      };
      return (
        <div key={spec.key} className={`curation-derived-year${isDirty ? " is-dirty" : ""}`}>
          {fieldLabel}
          <div className="curation-derived-row">
            <span className="curation-derived-pill">
              {displayYear ? L(`Indexed Gregorian year: ${displayYear}`, `سال میلادی ثبت‌شده: ${displayYear}`) : L("Auto-filled from birth date", "خودکار از تاریخ تولد پر می‌شود")}
            </span>
            <button type="button" className="curation-inline-jump" onClick={jumpToBirthDate} disabled={!canEdit}>
              {L("Set in calendar", "تنظیم در تقویم")}
            </button>
          </div>
          <details className="curation-legacy-year">
            <summary>{L("Only know the Gregorian year?", "فقط سال میلادی را می‌دانید؟")}</summary>
            <input
              name={spec.key}
              value={value}
              dir={locale === "fa" && !value ? "rtl" : "ltr"}
              inputMode="numeric"
              maxLength={4}
              readOnly={!canEdit}
              onChange={event => set(spec.key, event.target.value)}
              placeholder={L("e.g. 2019", "مثلاً ۲۰۱۹")}
            />
          </details>
        </div>
      );
    }
    const isNumericId = spec.key === "height_cm" || spec.key === "register_no" || spec.key === "microchip_no" || spec.key === "passport_no" || spec.key === "uel_no" || spec.key === "life_number";
    return (
      <label key={spec.key} className={spec.key === "precise_address" ? `curation-wide${isDirty ? " is-dirty" : ""}` : (isDirty ? "is-dirty" : undefined)}>
        {fieldLabel}
        <input
          name={spec.key}
          value={value}
          list={geoListId}
          dir={isNumericId ? (locale === "fa" && !value ? "rtl" : "ltr") : "auto"}
          inputMode={spec.kind === "number" ? "decimal" : undefined}
          readOnly={!canEdit}
          onChange={event => set(spec.key, event.target.value)}
          placeholder={spec.key === "microchip_no" ? L("15 digits", "۱۵ رقم") : undefined}
        />
        {spec.key === "microchip_no" && value.trim() && (() => {
          const len = value.replace(/\D/g, "").length;
          const ok = len === 15;
          return <small className={`curation-chip-counter${ok ? " is-ok" : " is-warn"}`}>{ok ? L("15/15 digits ✓", "۱۵/۱۵ رقم ✓") : L(`${len}/15 digits`, `${fmtN(len)}/۱۵ رقم`)}</small>;
        })()}
      </label>
    );
  };

  const identitySpecs = HORSE_CURATION_FIELD_SPECS.filter(spec => spec.group === "identity");
  const secondaryGroups = groups.slice(1);
  const totalSpecs = HORSE_CURATION_FIELD_SPECS.length + CURATION_DATE_KEYS.length;
  const filledTotal = Object.values(groupMetrics).reduce((acc, m) => acc + m.filled, 0);
  const completionPct = Math.round((filledTotal / Math.max(1, totalSpecs)) * 100);

  const navItems: Array<[CurationSectionId, string, string]> = [
    ["all", L("All sections", "همه بخش‌ها"), `${fmtN(filledTotal)}/${fmtN(totalSpecs)}`],
    ["identity", L("Identity", "هویت"), `${fmtN(groupMetrics.identity.filled)}/${fmtN(groupMetrics.identity.total)}`],
    ["identifiers", L("Identifiers", "شناسه‌ها"), `${fmtN(groupMetrics.identifiers.filled)}/${fmtN(groupMetrics.identifiers.total)}`],
    ["parents", L("Pedigree", "شجره"), `${fmtN(groupMetrics.parents.filled)}/${fmtN(groupMetrics.parents.total)}`],
    ["dates", L("Dates", "تاریخ‌ها"), `${fmtN(groupMetrics.dates.filled)}/${fmtN(groupMetrics.dates.total)}`],
    ["places", L("Places", "مکان‌ها"), `${fmtN(groupMetrics.places.filled)}/${fmtN(groupMetrics.places.total)}`],
    ["notes", L("Notes", "یادداشت‌ها"), `${fmtN(groupMetrics.notes.filled)}/${fmtN(groupMetrics.notes.total)}`],
  ];

  const passportCheckMissing = Boolean((draft.fields.passport_no ?? "").trim() && (draft.fields.passport_issuer ?? "").trim().length < 2);
  const foreignCheckMissing = Boolean((draft.fields.foreign_registration_no ?? "").trim() && (draft.fields.foreign_registration_issuer ?? "").trim().length < 2);
  const deathStatusMismatch = Boolean(draft.dates.death_date.value.trim() && draft.fields.life_status !== "dead");

  return (
    <div className="horse-curation-workspace">
      <div className="curation-record-banner">
        <div className="curation-record-meta">
          <div className="curation-record-title">
            <strong dir="auto">{record ? (locale === "fa" ? (record.name_native || record.name_latin) : (record.name_latin || record.name_native)) : L("New canonical horse record", "ثبت پرونده اسب جدید در مرجع")}</strong>
            {record ? <span className="curation-version-tag">#{fmtN(record.id)} · v{fmtN(record.row_version)}</span> : <span className="curation-version-tag">{L("Create mode", "حالت ایجاد")}</span>}
          </div>
          <p className="curation-help">
            {record
              ? L("Private fields stay hidden from public profiles. Partial dates preserve source precision and calendar.", "فیلدهای خصوصی در پروفایل عمومی نمایش داده نمی‌شوند. تاریخ‌های ناقص تقویم و دقت منبع را حفظ می‌کنند.")
              : L("Enter the authoritative horse identity first. Passport and private contact facts remain restricted to authorized staff.", "ابتدا هویت رسمی اسب را وارد کنید. شماره پاسپورت و نشانی خصوصی فقط برای کارکنان مجاز است.")}
          </p>
        </div>
        <div className="curation-progress-box" aria-label={L("Record completeness", "تکمیل پرونده")}>
          <div className="curation-progress-row">
            <span>{L("Field coverage", "پوشش فیلدها")}</span>
            <strong>{fmtN(completionPct)}% ({fmtN(filledTotal)}/{fmtN(totalSpecs)})</strong>
          </div>
          <div className="curation-progress-track"><span style={{ width: `${completionPct}%` }} /></div>
          {changedFieldCount > 0 && <small className="curation-unsaved-badge">{fmtN(changedFieldCount)} {L("unsaved change(s)", "تغییر ذخیره‌نشده")}</small>}
        </div>
      </div>

      <div className="curation-section-tabs" role="tablist" aria-label={L("Form sections", "بخش‌های فرم")}>
        {navItems.map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={section === id}
            className={section === id ? "active" : undefined}
            onClick={() => setSection(id)}
          >
            <span>{label}</span>
            <small>{count}</small>
          </button>
        ))}
      </div>

      {dupMatches.length > 0 && (
        <div className="curation-dup-alert" role="alert">
          <strong>{L(`Possible duplicate(s) already in registry (${dupMatches.length})`, `احتمال وجود رکورد تکراری در دفتر کل (${dupMatches.length})`)}</strong>
          <ul>{dupMatches.map((m) => <li key={m.id}><span dir="auto"><strong>#{fmtN(m.id)}</strong> · {m.name_latin || "—"} / {m.name_native || "—"}</span><small>{[m.birth_year ? (locale === "fa" ? toPersianDigits(String(m.birth_year)) : String(m.birth_year)) : null, m.register_no, m.microchip_no, m.reasons.join(", ")].filter(Boolean).join(" · ")}</small></li>)}</ul>
        </div>
      )}
      <form className="horse-curation-form" onSubmit={save} noValidate>
        <fieldset disabled={!canEdit || busy} hidden={section !== "all" && section !== "identity"}>
          <div className="curation-group-card" data-zone="identity">
            <div className="curation-group-head">
              <h4>{groups[0][1]}</h4>
              <span className="curation-group-count">{fmtN(groupMetrics.identity.filled)}/{fmtN(groupMetrics.identity.total)}</span>
            </div>
            <div className="curation-grid">{identitySpecs.map(input)}</div>
          </div>
        </fieldset>

        {secondaryGroups.map(([group, label]) => (
          <details key={group} className="curation-group" data-zone={group} open hidden={section !== "all" && section !== group}>
            <summary>
              <span>{label}</span>
              <span className="curation-group-pills">
                {groupMetrics[group].dirty > 0 && <em className="curation-dirty-dot">{fmtN(groupMetrics[group].dirty)} {L("edited", "ویرایش‌شده")}</em>}
                <small className="curation-group-count">{fmtN(groupMetrics[group].filled)}/{fmtN(groupMetrics[group].total)}</small>
              </span>
            </summary>
            <div className="curation-grid">
              {HORSE_CURATION_FIELD_SPECS.filter(spec => spec.group === group).map(input)}
            </div>
          </details>
        ))}

        <fieldset disabled={!canEdit || busy} hidden={section !== "all" && section !== "dates"}>
          <details className="curation-group" data-zone="dates" open>
            <summary>
              <span>{L("Dated source facts", "تاریخ‌های دارای منبع")}</span>
              <span className="curation-group-pills">
                {groupMetrics.dates.dirty > 0 && <em className="curation-dirty-dot">{fmtN(groupMetrics.dates.dirty)} {L("edited", "ویرایش‌شده")}</em>}
                <small className="curation-group-count">{fmtN(groupMetrics.dates.filled)}/{fmtN(groupMetrics.dates.total)}</small>
              </span>
            </summary>
            {CURATION_DATE_KEYS.map(key => {
              const dateDirty = JSON.stringify(draft.dates[key]) !== JSON.stringify(baseline.dates[key]);
              return (
                <div key={key} data-date-field={key} className={`curation-date${dateDirty ? " is-dirty" : ""}`}>
                  <div className="curation-date-head">
                    <h4>{L(HORSE_CURATION_DATE_FIELDS[key].en, HORSE_CURATION_DATE_FIELDS[key].fa)}</h4>
                    {draft.dates[key].value && (
                      <button type="button" className="curation-inline-clear" onClick={() => setDate(key, "value", "")} disabled={!canEdit}>
                        {L("Clear date", "پاک کردن تاریخ")}
                      </button>
                    )}
                  </div>
                  <DualCalendarDatePicker namePrefix={key} label={L(HORSE_CURATION_DATE_FIELDS[key].en, HORSE_CURATION_DATE_FIELDS[key].fa)} value={draft.dates[key]} locale={locale} disabled={!canEdit} maxGregorianYear={key.startsWith("passport_") ? 2300 : new Date().getUTCFullYear() + (key === "birth_date" ? 1 : 0)} L={L}
                    onChange={(next, gregorianYearHint) => {
                      setMessage("");
                      setDraft((previous) => {
                        const nextFields = { ...previous.fields };
                        if (key === "birth_date" && gregorianYearHint) nextFields.birth_year = String(gregorianYearHint);
                        if (key === "death_date" && next.value.trim() && nextFields.life_status !== "dead") nextFields.life_status = "dead";
                        return { ...previous, fields: nextFields, dates: { ...previous.dates, [key]: next } };
                      });
                    }}
                  />
                </div>
              );
            })}
          </details>
        </fieldset>

        {(passportCheckMissing || foreignCheckMissing || deathStatusMismatch) && (
          <div className="curation-preflight" role="note">
            {passportCheckMissing && <p>{L("Passport number is filled — also enter Passport issuing authority before saving.", "شماره پاسپورت وارد شده است؛ پیش از ذخیره مرجع صادرکننده پاسپورت را نیز وارد کنید.")}</p>}
            {foreignCheckMissing && <p>{L("Foreign registration number is filled — also enter its issuing authority before saving.", "شماره ثبت خارجی وارد شده است؛ مرجع صادرکننده را نیز وارد کنید.")}</p>}
            {deathStatusMismatch && <p>{L("A death date is set — switch Life status to Deceased before saving.", "تاریخ تلف ثبت شده است؛ پیش از ذخیره وضعیت حیات را روی «تلف‌شده» قرار دهید.")}</p>}
          </div>
        )}

        {error && <p role="alert" className="curation-error">{error}</p>}
        {message && <p role="status" className="curation-message">{message}</p>}

        <datalist id="curation-sex-options">
          {SEX_SUGGESTIONS.map(([val, en, fa]) => <option key={val} value={val}>{L(en, fa)}</option>)}
        </datalist>



        {canEdit && (
          <footer className="curation-action-bar">
            <span className="curation-action-meta">
              {changedFieldCount > 0
                ? L(`${changedFieldCount} field(s) ready to commit`, `${fmtN(changedFieldCount)} فیلد آماده ثبت`)
                : L("No unsaved changes", "بدون تغییر ذخیره‌نشده")}
            </span>
            <div className="curation-action-buttons">
              {changedFieldCount > 0 && (
                <button type="button" className="curation-secondary-btn" disabled={busy} onClick={discardDraftEdits}>
                  {L("Discard edits", "لغو تغییرات")}
                </button>
              )}
              <button type="submit" className="primary" disabled={busy}>
                {busy
                  ? L("Saving…", "در حال ذخیره…")
                  : record
                    ? L("Save canonical changes", "ذخیره تغییرات مرجع")
                    : L("Create record", "ایجاد رکورد")}
              </button>
            </div>
          </footer>
        )}
      </form>

      {!record && canEdit && (
        <HorseCoOwnersEditor
          horseId={null}
          platform={platform}
          locale={locale}
          canEdit={canEdit}
          draftRows={createOwners}
          onDraftChange={setCreateOwners}
          defaultSource="admin_create"
        />
      )}
      {record && (
        <>
          <HorseCoOwnersEditor horseId={record.id} platform={platform} locale={locale} canEdit={canEdit} />
          <HorseQualityFlagsPanel horseId={record.id} platform={platform} locale={locale} canEdit={canEdit} />
          <StaffHorseLedger horse={record} locale={locale} />
        </>
      )}
    </div>
  );
}

function CurationParent({
  platform,
  name,
  role,
  label,
  value,
  initialName,
  selfId,
  candidateBirth,
  isDirty,
  locale,
  onChange,
  L,
}: {
  platform: PlatformClient;
  name: string;
  role: "father" | "mother";
  label: string;
  value: string;
  initialName?: string | null;
  selfId?: number;
  candidateBirth?: { birth_year: number | null; birth_date_value: string | null; birth_date_precision: string | null; birth_date_calendar: string | null };
  isDirty: boolean;
  locale: UiLocale;
  onChange: (value: string) => void;
  L: (en: string, fa: string) => string;
}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<HorseRecord[]>([]);
  const [picked, setPicked] = useState<{ id: number; name: string; meta: string; sex?: string | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [includeUnknownSex, setIncludeUnknownSex] = useState(false);
  const [foalingConflicts, setFoalingConflicts] = useState<DamFoalingConflictItem[]>([]);
  const [foalingChecking, setFoalingChecking] = useState(false);
  const searchSex = role === "father" ? "male" : "female";

  useEffect(() => {
    setRows([]);
    setFailed(false);
    if (query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      platform.search.horses(query.trim(), { limit: 12, sex: searchSex, includeUnknownSex, signal: controller.signal })
        .then(result => {
          if (!controller.signal.aborted) {
            setRows(result.results.filter(row => row.id !== selfId && isEligibleParentSex(row.sex_desc, role, includeUnknownSex)));
          }
        })
        .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [platform, query, selfId, searchSex, role, includeUnknownSex]);

  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed || !/^\d+$/.test(trimmed)) { setPicked(null); return; }
    const numId = Number(trimmed);
    if (picked?.id === numId) return;
    const getHorse = (platform as Partial<PlatformClient>).horses?.get;
    if (!getHorse) {
      if (initialName) setPicked({ id: numId, name: initialName, meta: "" });
      return;
    }
    const controller = new AbortController();
    getHorse(numId, { signal: controller.signal })
      .then(res => {
        if (controller.signal.aborted || !res?.horse) return;
        const h = res.horse;
        const hName = locale === "fa" ? (h.name_native || h.name_latin || `#${h.id}`) : (h.name_latin || h.name_native || `#${h.id}`);
        const meta = [h.breed_desc, h.birth_year ? (locale === "fa" ? toPersianDigits(String(h.birth_year)) : String(h.birth_year)) : null].filter(Boolean).join(" · ");
        setPicked({ id: h.id, name: hName, meta, sex: h.sex_desc });
      })
      .catch(() => {
        if (!controller.signal.aborted && initialName) setPicked({ id: numId, name: initialName, meta: "" });
      });
    return () => controller.abort();
  }, [value, platform, locale, initialName]);

  useEffect(() => {
    setFoalingConflicts([]);
    const trimmed = value.trim();
    if (role !== "mother" || !/^\d+$/.test(trimmed)) { setFoalingChecking(false); return; }
    const damId = Number(trimmed);
    const hasBirth = Boolean(candidateBirth?.birth_year || candidateBirth?.birth_date_value);
    const checkFn = (platform as Partial<PlatformClient>).horses?.foalingCheck;
    if (!hasBirth || !checkFn || damId <= 0) { setFoalingChecking(false); return; }
    const controller = new AbortController();
    setFoalingChecking(true);
    const timer = setTimeout(() => {
      checkFn(damId, {
        birth_year: candidateBirth?.birth_year ?? undefined,
        birth_date_value: candidateBirth?.birth_date_value ?? undefined,
        birth_date_precision: candidateBirth?.birth_date_precision ?? undefined,
        birth_date_calendar: candidateBirth?.birth_date_calendar ?? undefined,
        exclude_id: selfId ?? undefined,
      }, { signal: controller.signal })
        .then(res => { if (!controller.signal.aborted) setFoalingConflicts(res.conflicts ?? []); })
        .catch(() => { if (!controller.signal.aborted) setFoalingConflicts([]); })
        .finally(() => { if (!controller.signal.aborted) setFoalingChecking(false); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [role, value, selfId, platform, candidateBirth?.birth_year, candidateBirth?.birth_date_value, candidateBirth?.birth_date_precision, candidateBirth?.birth_date_calendar]);

  const pickedSexClass = picked ? classifyHorseSex(picked.sex) : null;
  const sexWarning = picked && pickedSexClass != null && pickedSexClass !== "unknown" && !isEligibleParentSex(picked.sex, role, false)
    ? role === "father"
      ? pickedSexClass === "gelding"
        ? L("Selected horse is recorded as a gelding and cannot normally be a sire.", "اسب انتخاب‌شده به‌عنوان اخته ثبت شده و معمولاً نمی‌تواند پدر باشد.")
        : L("Selected horse is recorded as female for a sire slot.", "اسب انتخاب‌شده برای جایگاه پدر، مادیان ثبت شده است.")
      : pickedSexClass === "gelding"
        ? L("Selected horse is recorded as a gelding for a dam slot.", "اسب انتخاب‌شده برای جایگاه مادر، اخته ثبت شده است.")
        : L("Selected horse is recorded as male for a dam slot.", "اسب انتخاب‌شده برای جایگاه مادر، نریان / سیلمی ثبت شده است.")
    : "";

  const formatConflictDate = (c: DamFoalingConflictItem) => {
    if (c.birth_date_value && (c.birth_date_precision === "day" || c.birth_date_precision === "month")) {
      const dv = locale === "fa" ? toPersianDigits(c.birth_date_calendar === "solar_hijri" ? c.birth_date_value.replace(/-/g, "/") : c.birth_date_value) : c.birth_date_value;
      return dv + (c.birth_date_calendar === "solar_hijri" ? L(" (SH)", " (شمسی)") : "");
    }
    return c.birth_year ? (locale === "fa" ? toPersianDigits(String(c.birth_year)) : String(c.birth_year)) : L("unknown date", "تاریخ نامشخص");
  };

  return (
    <div className={`curation-parent${isDirty ? " is-dirty" : ""}`}>
      <label>
        <span className="curation-field-label">
          <span>{label}</span>
          {isDirty && <em className="curation-dirty-dot">{L("modified", "تغییریافته")}</em>}
        </span>
        <input name={name} value={value} onChange={event => onChange(event.target.value)} inputMode="numeric" dir="ltr" placeholder={L("Numeric horse ID", "شناسه عددی اسب")} />
      </label>
      {(picked || initialName) && value.trim() && (
        <div className="curation-parent-card">
          <div>
            <strong dir="auto">{picked?.name || initialName}</strong>
            <small>
              #{value.trim()}{picked?.meta ? ` · ${picked.meta}` : ""}{" "}
              {picked && <span className={`parent-sex-badge is-${pickedSexClass ?? "unknown"}`}>{localizedSexLabel(picked.sex, locale)}</span>}
            </small>
          </div>
          <button type="button" className="curation-inline-clear" onClick={() => { onChange(""); setPicked(null); setFoalingConflicts([]); }}>
            {L("Unlink", "حذف پیوند")}
          </button>
        </div>
      )}
      {sexWarning && <small className="curation-parent-warn" role="alert">{sexWarning}</small>}
      {role === "mother" && foalingChecking && <small className="curation-parent-hint" role="status">{L("Checking dam's foaling interval…", "در حال بررسی فاصله زایش‌های مادیان…")}</small>}
      {role === "mother" && foalingConflicts.length > 0 && (
        <div className="curation-foaling-warn" role="note">
          <strong>{L("Foaling interval warning (under 11 months)", "هشدار فاصله زایش (کمتر از ۱۱ ماه)")}</strong>
          <p>{L("Equine gestation is ~11 months. This dam already has another foal recorded close to this birth date:", "دوره آبستنی مادیان حدود ۱۱ ماه است. کره دیگری برای این مادیان نزدیک به این تاریخ تولد ثبت شده است:")}</p>
          <ul>
            {foalingConflicts.slice(0, 5).map(c => {
              const foalName = locale === "fa" ? (c.name_native || c.name_latin || `#${c.foal_id}`) : (c.name_latin || c.name_native || `#${c.foal_id}`);
              const gapText = c.reason === "interval_days" && c.gap_days != null
                ? L(`${c.gap_days} days apart`, `فاصله ${c.gap_days} روز`)
                : c.reason === "interval_months" && c.gap_months != null
                  ? L(`~${c.gap_months} mo apart`, `فاصله حدود ${c.gap_months} ماه`)
                  : L("same birth year — verify exact dates", "هم‌سال تولد — تاریخ دقیق را بررسی کنید");
              return <li key={c.foal_id}><strong dir="auto">{foalName}</strong> · #{c.foal_id} · <b dir="ltr">{formatConflictDate(c)}</b> — <em>{gapText}</em></li>;
            })}
          </ul>
        </div>
      )}
      <label>
        <span>{role === "father" ? L("Find an existing sire", "یافتن پدر موجود (نریان / سیلمی)") : L("Find an existing dam", "یافتن مادر موجود (مادیان)")}</span>
        <input
          aria-label={`${label} — ${L("search", "جست‌وجو")}`}
          value={query}
          onChange={event => setQuery(event.target.value)}
          dir="auto"
          placeholder={role === "father" ? L("Search stallions/colts by name or ID", "جست‌وجوی نام یا شماره ثبت نریان / سیلمی") : L("Search mares/fillies by name or ID", "جست‌وجوی نام یا شماره ثبت مادیان")}
        />
      </label>
      <label className="parent-unknown-sex-toggle">
        <input type="checkbox" checked={includeUnknownSex} onChange={event => setIncludeUnknownSex(event.target.checked)} />
        <span>{role === "father" ? L("Include unknown sex (default: males only)", "نمایش موارد با جنسیت نامشخص (پیش‌فرض: فقط نریان)") : L("Include unknown sex (default: females only)", "نمایش موارد با جنسیت نامشخص (پیش‌فرض: فقط مادیان)")}</span>
      </label>
      {failed && <small role="alert">{L("Parent search failed. Enter a known registry ID or try again.", "جست‌وجوی والد ناموفق بود. شناسه ثبت معلوم را وارد کنید یا دوباره تلاش کنید.")}</small>}
      {rows.length > 0 && (
        <ul className="curation-parent-results">
          {rows.map(row => {
            const sxClass = classifyHorseSex(row.sex_desc);
            return (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => {
                    const rowName = locale === "fa" ? (row.name_native || row.name_latin || `#${row.id}`) : (row.name_latin || row.name_native || `#${row.id}`);
                    const meta = [row.breed_desc, row.birth_year ? (locale === "fa" ? toPersianDigits(String(row.birth_year)) : String(row.birth_year)) : null].filter(Boolean).join(" · ");
                    setPicked({ id: row.id, name: rowName, meta, sex: row.sex_desc });
                    onChange(String(row.id));
                    setQuery("");
                  }}
                >
                  <span dir="auto">{locale === "fa" ? (row.name_native || row.name_latin) : (row.name_latin || row.name_native)}</span>
                  <small className="parent-result-meta">
                    <span className={`parent-sex-badge is-${sxClass}`}>{localizedSexLabel(row.sex_desc, locale)}</span>
                    <span>#{row.id}{row.birth_year ? ` · ${row.birth_year}` : ""}</span>
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function StaffHorseLedger({ horse, locale }: { horse: AdminHorseRecord; locale: UiLocale }) {
  const L = (en: string, fa: string) => uiText(locale, en, fa);
  const staff = staffHorseDetailFields(horse, { includeEmpty: true });
  const publicFields = publicHorseDetailFields(horse, { includeEmpty: true, locale });
  return (
    <details className="horse-staff-ledger">
      <summary>{L("Complete canonical staff record", "رکورد کامل مرجع کارکنان")}</summary>
      <dl>
        <div>
          <dt>{L("Horse ID / row version", "شناسه اسب / نسخه رکورد")}</dt>
          <dd>#{horse.id} / {horse.row_version}</dd>
        </div>
        {[...staff, ...publicFields].map(field => (
          <div key={field.key}>
            <dt>{L(field.label.en, field.label.fa)}</dt>
            <dd dir="auto">
              {field.value === null
                ? "—"
                : field.kind === "boolean"
                  ? Number(field.value) === 1
                    ? L("Yes", "بله")
                    : L("No", "خیر")
                  : String(field.value)}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
