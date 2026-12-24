import { WorkbenchLink } from "../shared/WorkbenchLink";
import { uiText } from "../../shared/uiLocale";
import { toAsciiDigits } from "../../shared/numerals";
export { toAsciiDigits } from "../../shared/numerals";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  ChangeRequestRecord,
  DamFoalingConflictItem,
  HorseRecord,
  HorseSubmission,
  PlatformClient,
  PlatformMetaResponse,
  PlatformPermission,
  PlatformUser,
  AdminHorseCoOwnerRecord,
  PersonSummary,
  RegistryDateInput,
} from "../../contracts/platform";
import { hasPlatformPermission, supportsPlatformFeature } from "../../frontend-kit";
import { useI18n } from "../i18n";
import { parseRegistryDate , toPersianDigits } from "../../registry/dates";
import { classifyHorseSex, isEligibleParentSex, localizedSexLabel } from "../../registry/parentageRules";
import { BilingualSelect, formatCleanBilingualText, type BilingualSelectOption } from "../../frontend-kit/BilingualSelect";
import { DualCalendarDatePicker } from "../../frontend-kit/DualCalendarDatePicker";
import { GeoCombobox } from "../../frontend-kit/GeoCombobox";
import { draftTransliteratePersian } from "../../search/phonetic";
import { HorseCoOwnersEditor } from "../../frontend-kit/HorseCoOwnersEditor";
import { isCompoundOwnerName, validateCoOwners } from "../../registry/coOwners";
import { SubmissionEvidencePanel } from "./SubmissionEvidencePanel";
import { forgetSubmissionDraft, readSubmissionDraft, rememberSubmissionDraft, setSubmissionDraftPrincipal } from "./submissionDraftMemory";
import "../shared/horse-curation.css";
import "../styles/heritage.submission.css";

/**
 * Master-Ai plan T11: the public new-horse submission workflow.
 *
 * Owners register a horse without SQL and without an editor re-typing it:
 * native-only names are fine (Latin is optional), parents are picked from the
 * EXISTING registry through search or explicitly marked unresolved (never
 * auto-created from free text), and the request travels the
 * draft -> pending -> needs_changes -> approved/rejected state machine with a
 * per-client idempotency key so a double click cannot double-submit.
 *
 * R143-C02 (Master-AI plan): the page is a RESUMABLE workflow with explicit
 * steps — identity -> parents -> people & evidence -> review. Drafts can save
 * at every step (and must save before file/evidence work). The stepper survives
 * in-tab navigation through account-bound memory; private content is never
 * written to browser storage. The
 * parent step offers IN-PLACE registry lookup (search results you can click)
 * instead of copying a numeric id from another tab. Unresolved parent claims
 * are preserved as source assertions — the workflow never invents canonical
 * horses.
 */

interface ParentPick {
  mode: "id" | "unresolved" | "none";
  horse_id: string;
  unresolved_name: string;
  unresolved_note: string;
}

interface SubmissionFormState {
  name_native: string;
  name_latin: string;
  register_no: string;
  microchip_no: string;
  passport_no: string;
  passport_issuer: string;
  passport_issue_value: string;
  passport_issue_precision: RegistryDateInput["precision"];
  passport_issue_calendar: RegistryDateInput["calendar"];
  passport_expiry_value: string;
  passport_expiry_precision: RegistryDateInput["precision"];
  passport_expiry_calendar: RegistryDateInput["calendar"];
  uel_no: string;
  life_number: string;
  foreign_registration_no: string;
  foreign_registration_issuer: string;
  birth_name: string;
  previous_names: string;
  life_status: NonNullable<HorseSubmission["life_status"]>;
  height_cm: string;
  markings: string;
  birth_year: string;
  birth_date_value: string;
  birth_date_precision: string;
  birth_date_calendar: string;
  death_date_value: string;
  death_date_precision: RegistryDateInput["precision"];
  death_date_calendar: RegistryDateInput["calendar"];
  birth_place_desc: string;
  birth_city: string;
  birth_province: string;
  keeping_city: string;
  keeping_province: string;
  breed_desc: string;
  sex_desc: string;
  color_desc: string;
  main_strain_desc: string;
  sub_strain_desc: string;
  description: string;
  reviewer_note: string;
  breeder_person_id: string;
  current_owner_person_id: string;
}

const EMPTY_FORM: SubmissionFormState = {
  name_native: "", name_latin: "", register_no: "", microchip_no: "", birth_year: "",
  passport_no: "", passport_issuer: "", passport_issue_value: "", passport_issue_precision: "day", passport_issue_calendar: "gregorian",
  passport_expiry_value: "", passport_expiry_precision: "day", passport_expiry_calendar: "gregorian",
  uel_no: "", life_number: "", foreign_registration_no: "", foreign_registration_issuer: "", birth_name: "", previous_names: "",
  life_status: "unknown", height_cm: "", markings: "",
  birth_date_value: "", birth_date_precision: "year", birth_date_calendar: "gregorian",
  death_date_value: "", death_date_precision: "year", death_date_calendar: "gregorian",
  birth_place_desc: "", birth_city: "", birth_province: "", keeping_city: "", keeping_province: "",
  breed_desc: "", sex_desc: "", color_desc: "", main_strain_desc: "",
  sub_strain_desc: "", description: "", reviewer_note: "", breeder_person_id: "", current_owner_person_id: "",
};

const EMPTY_PARENT: ParentPick = { mode: "none", horse_id: "", unresolved_name: "", unresolved_note: "" };

// R143-C03: Persian (۰-۹) and Arabic-Indic (٠-٩) digits are normalized to
// ASCII BEFORE validation/filtering. The old /[^0-9]/g stripper silently
// deleted Persian keystrokes, so an owner typing «۱۴۰۰» into the birth-year
// field got an empty value instead of 1400.
const digitsOnly = (value: string) => toAsciiDigits(value).replace(/[^0-9]/g, "");
export const normalizeRegistrationDateValue = (value: string) => toAsciiDigits(value.trim()).replace(/[\/／]/g, "-");
const hasPersianScript = (value: string) => /[\u0600-\u06FF]/.test(value);
const hasLatinLetters = (value: string) => /[A-Za-z]/.test(value);

interface UnsavedDraft {
  form: SubmissionFormState;
  father: ParentPick;
  mother: ParentPick;
  fatherIsNative: boolean;
  motherIsNative: boolean;
  owners?: AdminHorseCoOwnerRecord[];
  microchip_exempt?: boolean;
  activeDraftId: string | null;
  step: number;
  idempotencyKey: string;
  pendingCreate: { submission: HorseSubmission; evidence?: Record<string, unknown>; key: string } | null;
  privateEvidence?: Record<string, unknown>;
  /** R148 Task 5: the content_revision the restored form loaded at. */
  draftRevision?: number | null;
}

const STEP_COUNT = 4;
const mintIdempotencyKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

type SubmissionPageProps = {
  platform: PlatformClient; platformMeta: PlatformMetaResponse | null; user: PlatformUser | null;
  permissions: PlatformPermission[]; navigate: (path: string) => void;
};

const submissionCatalogCacheByClient = new WeakMap<
  PlatformClient,
  Promise<[
    { provinces: Array<{ code: string; name_fa: string; name_en: string }> } | null,
    { cities: Array<{ code: string; province_code: string; name_fa: string; name_en: string }> } | null,
    { breeds: Array<{ code: string; canonical_en: string; name_fa: string }> } | null,
    { colors: Array<{ code: string; canonical_en: string; name_fa: string; swatch_hex: string | null }> } | null,
  ]>
>();

export function HorseSubmissionPage(props: SubmissionPageProps) {
  return <HorseSubmissionForm key={props.user?.id ?? "anonymous"} {...props} />;
}

function HorseSubmissionForm({
  platform,
  platformMeta,
  user,
  permissions,
  navigate,
}: SubmissionPageProps) {
  const { t, n, year, locale } = useI18n();
  const L = (en: string, fa: string) => (uiText(locale, en, fa));

  const initialDraft = useRef(readSubmissionDraft<UnsavedDraft>(user?.id ?? null));
  const [form, setForm] = useState<SubmissionFormState>(() => ({ ...EMPTY_FORM, ...initialDraft.current?.form }));
  const [father, setFather] = useState<ParentPick>(() => ({ ...EMPTY_PARENT, ...initialDraft.current?.father }));
  const [mother, setMother] = useState<ParentPick>(() => ({ ...EMPTY_PARENT, ...initialDraft.current?.mother }));
  const [fatherIsNative, setFatherIsNative] = useState(initialDraft.current?.fatherIsNative ?? false);
  const [motherIsNative, setMotherIsNative] = useState(initialDraft.current?.motherIsNative ?? false);
  const [mine, setMine] = useState<ChangeRequestRecord[]>([]);
  const [listError, setListError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorText, setErrorText] = useState("");
  const [nameAiBusy, setNameAiBusy] = useState<"fa_to_en" | "en_to_fa" | null>(null);
  const [nameSuggestion, setNameSuggestion] = useState<{ target: "name_latin" | "name_native"; text: string; source: string; warning?: string | null } | null>(null);
  // R143-C03: after a successful submit the page shows the explicit
  // "register another horse" confirmation instead of silently reusing the
  // (now pending) request as the edit target.
  const [justSubmitted, setJustSubmitted] = useState(false);
  // R143-C02: the resumable workflow step (0 = identity .. 3 = review).
  const [step, setStep] = useState(initialDraft.current?.step ?? 0);
  const [dirty, setDirty] = useState(Boolean(initialDraft.current));
  const [idempotencyKey, setIdempotencyKey] = useState(initialDraft.current?.idempotencyKey ?? mintIdempotencyKey());
  const pendingCreate = useRef(initialDraft.current?.pendingCreate ?? null);
  // R148 Task 5: tracks the content_revision the currently-open draft form was
  // loaded at; sent as expected_content_revision on every draft edit.
  const draftRevisionRef = useRef<number | null>(initialDraft.current?.draftRevision ?? null);
  const privateEvidence = useRef<Record<string, unknown>>(initialDraft.current?.privateEvidence ?? {});
  const commandBusy = useRef(false);
  const evidenceBusyRef = useRef(false);
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const handleEvidenceBusy = React.useCallback((value: boolean) => { evidenceBusyRef.current = value; setEvidenceBusy(value); }, []);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setSubmissionDraftPrincipal(user?.id ?? null); }, [user?.id]);
  const [viewEvidenceRequestId, setViewEvidenceRequestId] = useState<string | null>(null);
  const [geoProvinces, setGeoProvinces] = useState<Array<{ code: string; name_fa: string; name_en: string }>>([]);
  const [geoCities, setGeoCities] = useState<Array<{ code: string; province_code: string; name_fa: string; name_en: string }>>([]);
  const [refBreeds, setRefBreeds] = useState<Array<{ code: string; canonical_en: string; name_fa: string }>>([]);
  const [refColors, setRefColors] = useState<Array<{ code: string; canonical_en: string; name_fa: string; swatch_hex: string | null }>>([]);
  const [resolvedPeopleNames, setResolvedPeopleNames] = useState<Record<string, string>>({});
  const [resolvedParentNames, setResolvedParentNames] = useState<Record<string, string>>({});
  const [owners, setOwners] = useState<AdminHorseCoOwnerRecord[]>(() => initialDraft.current?.owners ?? []);
  const [microchipExempt, setMicrochipExempt] = useState<boolean>(() => Boolean(initialDraft.current?.microchip_exempt));
  useEffect(() => {
    let active = true;
    const loadStaticCatalogs = () => {
      const existing = submissionCatalogCacheByClient.get(platform);
      if (existing) return existing;
      const pending = Promise.all([
        platform.geo?.provinces?.().catch(() => null) ?? Promise.resolve(null),
        platform.geo?.cities?.().catch(() => null) ?? Promise.resolve(null),
        platform.ref?.breeds?.().catch(() => null) ?? Promise.resolve(null),
        platform.ref?.colors?.().catch(() => null) ?? Promise.resolve(null),
      ]).then((res) => {
        if (!res[0] && !res[1] && !res[2] && !res[3]) submissionCatalogCacheByClient.delete(platform);
        return res;
      });
      submissionCatalogCacheByClient.set(platform, pending);
      return pending;
    };
    void loadStaticCatalogs().then(([provData, cityData, breedData, colorData]) => {
      if (!active) return;
      if (Array.isArray(provData?.provinces)) setGeoProvinces(provData.provinces);
      if (Array.isArray(cityData?.cities)) setGeoCities(cityData.cities);
      if (Array.isArray(breedData?.breeds)) setRefBreeds(breedData.breeds);
      if (Array.isArray(colorData?.colors)) setRefColors(colorData.colors);
    });
    return () => { active = false; };
  }, [platform]);
  const resolveProvinceCode = (value: string) => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return "";
    const match = geoProvinces.find(p => p.name_fa.trim().toLowerCase() === trimmed || p.name_en.trim().toLowerCase() === trimmed || p.code.toLowerCase() === trimmed);
    return match?.code ?? "";
  };
  const birthProvinceCode = useMemo(() => resolveProvinceCode(form.birth_province), [geoProvinces, form.birth_province]);
  const keepingProvinceCode = useMemo(() => resolveProvinceCode(form.keeping_province), [geoProvinces, form.keeping_province]);
  const resolveCityCode = (value: string, provCode: string) => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return "";
    const pool = provCode ? geoCities.filter(c => c.province_code === provCode) : geoCities;
    const match = pool.find(c => c.name_fa.trim().toLowerCase() === trimmed || c.name_en.trim().toLowerCase() === trimmed || c.code.toLowerCase() === trimmed);
    return match?.code ?? "";
  };
  const birthCityCode = useMemo(() => resolveCityCode(form.birth_city, birthProvinceCode), [geoCities, form.birth_city, birthProvinceCode]);
  const keepingCityCode = useMemo(() => resolveCityCode(form.keeping_city, keepingProvinceCode), [geoCities, form.keeping_city, keepingProvinceCode]);

  const changesAvailable = supportsPlatformFeature(platformMeta, "change_requests");
  const canCreate = Boolean(user && hasPlatformPermission(permissions, "change.create"));
  const canReadMine = Boolean(user && hasPlatformPermission(permissions, "change.read_own"));
  const isStaffCreator = Boolean(user && hasPlatformPermission(permissions, "horse.create"));

  // Draft round-trip: after needs_changes the submitter edits this draft in place.
  const [activeDraftId, setActiveDraftId] = useState<string | null>(initialDraft.current?.activeDraftId ?? null);

  // R143-C03: restore unsaved form state (from a parent/person lookup
  // navigation) BEFORE the mine() response can hydrate an older draft — the
  // restore wins, otherwise typed-but-unsaved data would be clobbered.
  // restoredUnsavedRef records whether a saved unsaved draft EXISTED, so the
  // server-draft hydrate still runs on a normal first visit.
  const restoredUnsavedRef = useRef(Boolean(initialDraft.current));
  const markEdited = () => { restoredUnsavedRef.current = true; setDirty(true); setJustSubmitted(false); };

  useEffect(() => {
    // The two select defaults (precision/calendar) are not user input —
    // an untouched form is empty even though they carry "year"/"gregorian".
    const touched = Object.entries(form)
      .filter(([key]) => !key.endsWith("_precision") && !key.endsWith("_calendar") && key !== "life_status")
      .some(([, value]) => String(value).trim() !== "");
    const parentsTouched = father.mode !== "none" || mother.mode !== "none";
    const isEmpty = activeDraftId == null && !parentsTouched && owners.length === 0 && !microchipExempt && !touched && form.life_status === "unknown";
    if (isEmpty) forgetSubmissionDraft(user?.id ?? null);
    else rememberSubmissionDraft(user?.id ?? null,
      { form, father, mother, fatherIsNative, motherIsNative, owners, microchip_exempt: microchipExempt, activeDraftId, step, idempotencyKey, pendingCreate: pendingCreate.current, privateEvidence: privateEvidence.current, draftRevision: draftRevisionRef.current } satisfies UnsavedDraft);
  }, [form, father, mother, fatherIsNative, motherIsNative, owners, microchipExempt, activeDraftId, step, idempotencyKey, busy, user?.id]);

  const resetForm = () => {
    setForm(EMPTY_FORM); setFather(EMPTY_PARENT); setMother(EMPTY_PARENT);
    setFatherIsNative(false); setMotherIsNative(false);
    setOwners([]);
    setMicrochipExempt(false);
    setActiveDraftId(null);
    draftRevisionRef.current = null;
    setStep(0);
    restoredUnsavedRef.current = true;
    pendingCreate.current = null;
    privateEvidence.current = {};
    setIdempotencyKey(mintIdempotencyKey());
    setDirty(false);
    forgetSubmissionDraft(user?.id ?? null);
  };

  const hydrateForm = (submission: HorseSubmission, evidence?: Record<string, unknown> | null) => {
    privateEvidence.current = evidence ?? {};
    setMicrochipExempt(Boolean(evidence?.microchip_exempt));
    setForm({
      name_native: submission.name_native ?? "",
      name_latin: submission.name_latin ?? "",
      register_no: submission.register_no ?? "",
      microchip_no: submission.microchip_no ?? "",
      passport_no: submission.passport_no ?? "", passport_issuer: submission.passport_issuer ?? "",
      passport_issue_value: submission.passport_issue_date?.value ?? "", passport_issue_precision: submission.passport_issue_date?.precision ?? "day", passport_issue_calendar: submission.passport_issue_date?.calendar ?? "gregorian",
      passport_expiry_value: submission.passport_expiry?.value ?? "", passport_expiry_precision: submission.passport_expiry?.precision ?? "day", passport_expiry_calendar: submission.passport_expiry?.calendar ?? "gregorian",
      uel_no: submission.uel_no ?? "", life_number: submission.life_number ?? "", foreign_registration_no: submission.foreign_registration_no ?? "", foreign_registration_issuer: submission.foreign_registration_issuer ?? "",
      birth_name: submission.birth_name ?? "", previous_names: submission.previous_names?.join("\n") ?? "", life_status: submission.life_status ?? "unknown",
      height_cm: submission.height_cm == null ? "" : String(submission.height_cm), markings: submission.markings ?? "",
      birth_year: submission.birth_year != null ? String(submission.birth_year) : "",
      birth_date_value: submission.birth_date?.value ?? "",
      birth_date_precision: submission.birth_date?.precision ?? "year",
      birth_date_calendar: submission.birth_date?.calendar ?? "gregorian",
      death_date_value: submission.death_date?.value ?? "",
      death_date_precision: submission.death_date?.precision ?? "year",
      death_date_calendar: submission.death_date?.calendar ?? "gregorian",
      birth_place_desc: submission.birth_place_desc ?? "",
      birth_city: submission.birth_city ?? "",
      birth_province: submission.birth_province ?? "",
      keeping_city: submission.keeping_city ?? "",
      keeping_province: submission.keeping_province ?? "",
      breed_desc: submission.breed_desc ?? "",
      sex_desc: submission.sex_desc ?? "",
      color_desc: submission.color_desc ?? "",
      main_strain_desc: submission.main_strain_desc ?? "",
      sub_strain_desc: submission.sub_strain_desc ?? "",
      description: submission.description ?? "",
      reviewer_note: typeof evidence?.reviewer_note === "string" ? evidence.reviewer_note : "",
      breeder_person_id: submission.breeder_person_id != null ? String(submission.breeder_person_id) : "",
      current_owner_person_id: submission.current_owner_person_id != null ? String(submission.current_owner_person_id) : "",
    });
    setFather(submission.father_horse_id != null
      ? { ...EMPTY_PARENT, mode: "id", horse_id: String(submission.father_horse_id) }
      : submission.father_unresolved
        ? { ...EMPTY_PARENT, mode: "unresolved", unresolved_name: submission.father_unresolved.name_native ?? submission.father_unresolved.name_latin ?? "", unresolved_note: submission.father_unresolved.note ?? "" }
        : EMPTY_PARENT);
    setFatherIsNative(Boolean(submission.father_unresolved?.name_native));
    setMother(submission.mother_horse_id != null
      ? { ...EMPTY_PARENT, mode: "id", horse_id: String(submission.mother_horse_id) }
      : submission.mother_unresolved
        ? { ...EMPTY_PARENT, mode: "unresolved", unresolved_name: submission.mother_unresolved.name_native ?? submission.mother_unresolved.name_latin ?? "", unresolved_note: submission.mother_unresolved.note ?? "" }
        : EMPTY_PARENT);
    setMotherIsNative(Boolean(submission.mother_unresolved?.name_native));
    if (Array.isArray(submission.owners) && submission.owners.length > 0) {
      setOwners(submission.owners);
    } else if (submission.current_owner_person_id != null) {
      setOwners([{ person_id: submission.current_owner_person_id, legacy_person_id: submission.current_owner_person_id, owner_name_native: null, owner_name_latin: `#${submission.current_owner_person_id}`, share_percent: 100, share_status: "confirmed", source: "submission" }]);
    } else {
      setOwners([]);
    }
  };

  const mineGeneration = useRef(0);
  const reloadMine = React.useCallback((hydrate = false) => {
    const generation = ++mineGeneration.current;
    if (!changesAvailable || !canReadMine) { setMine([]); return; }
    platform.changes.mine().then((value) => {
      if (!mounted.current || generation !== mineGeneration.current) return;
      const submissions = value.requests.filter((request) => request.request_type === "create_horse");
      setMine(submissions);
      setListError("");
      // R143-C03: never hydrate an older server draft over data the owner
      // just restored from an interrupted lookup session (a saved unsaved
      // draft wins; a normal first visit still hydrates the server draft).
      const draft = submissions.find((request) => request.status === "draft");
      if (hydrate && draft?.submission && !restoredUnsavedRef.current) {
        setActiveDraftId(draft.id);
        draftRevisionRef.current = Number.isFinite(draft.content_revision) ? draft.content_revision! : null;
        hydrateForm(draft.submission, draft.evidence);
        setDirty(false);
        restoredUnsavedRef.current = true;
      }
    }).catch((cause) => { if (mounted.current && generation === mineGeneration.current) setListError((cause as Error).message); });
  }, [platform, changesAvailable, canReadMine]);

  useEffect(() => { reloadMine(true); }, [reloadMine]);

  const birthYearError = (rawYear: string): string | null => {
    if (!rawYear.trim()) return null;
    const year = Number(toAsciiDigits(rawYear.trim()));
    if (!Number.isSafeInteger(year) || year < 1500 || year > new Date().getUTCFullYear() + 1) {
      // R143-C03: a year like ۱۴۰۲ is a plausible Solar Hijri year (≈2023
      // Gregorian) — the registry stores Gregorian years, so reject it with
      // an honest bilingual hint instead of a bare "not valid".
      if (Number.isSafeInteger(year) && year >= 1100 && year <= 1500) {
        return L(`Birth year ${year} looks like a Solar Hijri year (≈ ${year + 621} Gregorian). This field expects a Gregorian year — for exact dates use the date field with the Solar Hijri calendar below.`, `سال تولد ${year} ظاهراً هجری شمسی است (≈ ${year + 621} میلادی). این فیلد سال میلادی می‌پذیرد — برای تاریخ دقیق از فیلد تاریخ با تقویم هجری شمسی استفاده کنید.`);
      }
      return L("Birth year is not valid.", "سال تولد معتبر نیست.");
    }
    return null;
  };

  const parentStepError = (label: "father" | "mother", pick: ParentPick): string | null => {
    if (pick.mode === "id") {
      const id = Number(toAsciiDigits(pick.horse_id.trim()));
      if (!Number.isSafeInteger(id) || id <= 0) return L(`The selected ${label === "father" ? "sire" : "dam"} number is not valid.`, `شماره ${label === "father" ? "پدر" : "مادر"} معتبر نیست.`);
    } else if (pick.mode === "unresolved") {
      if (!pick.unresolved_name.trim()) return L(`The unresolved ${label === "father" ? "sire" : "dam"} needs a name.`, `نام ${label === "father" ? "پدر" : "مادر"} نامشخص الزامی است.`);
    }
    return null;
  };

  const buildSubmission = (): { submission: HorseSubmission } | { error: string } => {
    if (!form.name_native.trim() && !form.name_latin.trim()) {
      return { error: L("Enter at least one name (native or Latin).", "حداقل یک نام (فارسی یا لاتین) وارد کنید.") };
    }
    const submission: HorseSubmission = { life_status: form.life_status };
    if (form.name_native.trim()) submission.name_native = form.name_native.trim();
    if (form.name_latin.trim()) submission.name_latin = form.name_latin.trim();
    if (form.register_no.trim()) submission.register_no = toAsciiDigits(form.register_no.trim());
    if (form.microchip_no.trim()) submission.microchip_no = toAsciiDigits(form.microchip_no.trim());
    if (form.passport_no.trim() && form.passport_issuer.trim().length < 2) return { error: L("Enter the issuing authority for this passport.", "مرجع صادرکننده این پاسپورت / دفترچه تبارنامه را وارد کنید.") };
    if (form.foreign_registration_no.trim() && form.foreign_registration_issuer.trim().length < 2) return { error: L("Enter the issuing authority for the foreign registration number.", "مرجع صادرکننده شماره ثبت خارجی را وارد کنید.") };
    for (const key of ["passport_no", "uel_no", "life_number", "foreign_registration_no"] as const) {
      if (form[key].trim()) submission[key] = toAsciiDigits(form[key].trim());
    }
    for (const key of ["passport_issuer", "foreign_registration_issuer", "birth_name", "markings"] as const) {
      if (form[key].trim()) submission[key] = form[key].trim();
    }
    const names = [...new Set(form.previous_names.split(/\r?\n/).map(value => value.trim()).filter(Boolean))];
    if (names.length > 30 || names.some(value => value.length > 200)) return { error: L("Enter up to 30 previous names, each at most 200 characters.", "حداکثر ۳۰ نام قبلی، هرکدام تا ۲۰۰ نویسه وارد کنید.") };
    submission.previous_names = names;
    if (form.height_cm.trim()) {
      const height = Number(toAsciiDigits(form.height_cm).replace(/٫/g, "."));
      if (!Number.isFinite(height) || height < 30 || height > 250) return { error: L("Height must be between 30 and 250 centimetres.", "قد باید بین ۳۰ و ۲۵۰ سانتی‌متر باشد.") };
      submission.height_cm = height;
    }
    for (const [field, prefix] of [["passport_issue_date", "passport_issue"], ["passport_expiry", "passport_expiry"]] as const) {
      if (form[`${prefix}_value`].trim()) submission[field] = { value: normalizeRegistrationDateValue(form[`${prefix}_value`]), precision: form[`${prefix}_precision`], calendar: form[`${prefix}_calendar`] };
    }
    const yearError = birthYearError(form.birth_year);
    if (yearError) return { error: yearError };
    if (form.birth_year.trim()) submission.birth_year = Number(toAsciiDigits(form.birth_year.trim()));
    // T12: the typed birth date keeps its precision and calendar — a year-only
    // date is stored as a year, never an invented January 1.
    if (form.birth_date_value.trim()) {
      submission.birth_date = {
        value: normalizeRegistrationDateValue(form.birth_date_value),
        precision: form.birth_date_precision as RegistryDateInput["precision"],
        calendar: form.birth_date_calendar as RegistryDateInput["calendar"],
      };
    }
    if (form.life_status === "dead" && form.death_date_value.trim()) submission.death_date = { value: normalizeRegistrationDateValue(form.death_date_value), precision: form.death_date_precision, calendar: form.death_date_calendar };
    for (const [label, date, maximum] of [[L("Birth date", "تاریخ تولد"), submission.birth_date, new Date().getUTCFullYear() + 1], [L("Death date", "تاریخ تلف / فوت"), submission.death_date, new Date().getUTCFullYear()], [L("Passport issue date", "تاریخ صدور پاسپورت / دفترچه تبارنامه"), submission.passport_issue_date, 2300], [L("Passport expiry date", "تاریخ انقضای پاسپورت / دفترچه تبارنامه"), submission.passport_expiry, 2300]] as const) {
      if (date && !parseRegistryDate(date, maximum).ok) {
        if (date === submission.birth_date && date.calendar === "gregorian" && /^\d{4}$/.test(date.value)) {
          const shHint = birthYearError(date.value);
          if (shHint) return { error: shHint };
        }
        return { error: L(`${label}: enter a valid date for the selected calendar and precision.`, `${label}: تاریخ معتبر با تقویم و دقت انتخاب‌شده وارد کنید.`) };
      }
    }
    for (const [key, value] of Object.entries({
      birth_place_desc: form.birth_place_desc, birth_city: form.birth_city, birth_province: form.birth_province,
      keeping_city: form.keeping_city, keeping_province: form.keeping_province,
      breed_desc: form.breed_desc, sex_desc: form.sex_desc,
      color_desc: form.color_desc, main_strain_desc: form.main_strain_desc, sub_strain_desc: form.sub_strain_desc, description: form.description,
    })) if (value.trim()) (submission as Record<string, unknown>)[key] = value.trim();
    for (const [label, pick] of [["father", father] as const, ["mother", mother] as const]) {
      const stepError = parentStepError(label, pick);
      if (stepError) return { error: stepError };
      if (pick.mode === "id") {
        (submission as Record<string, unknown>)[`${label}_horse_id`] = Number(toAsciiDigits(pick.horse_id.trim()));
      } else if (pick.mode === "unresolved") {
        const assertion: Record<string, unknown> = {};
        assertion[label === "father" ? (fatherIsNative ? "name_native" : "name_latin") : (motherIsNative ? "name_native" : "name_latin")] =
          label === "father" ? father.unresolved_name.trim() : mother.unresolved_name.trim();
        if (pick.unresolved_note.trim()) assertion.note = pick.unresolved_note.trim();
        (submission as Record<string, unknown>)[`${label}_unresolved`] = assertion;
      }
    }
    if (form.breeder_person_id.trim()) {
      const id = Number(toAsciiDigits(form.breeder_person_id.trim()));
      if (!Number.isSafeInteger(id) || id <= 0) return { error: L("Breeder reference is not a valid registry number.", "شماره پرورش‌دهنده معتبر نیست.") };
      submission.breeder_person_id = id;
    }
    const cleanOwners = owners.filter((o) => (o.owner_name_native ?? "").trim() || (o.owner_name_latin ?? "").trim());
    if (cleanOwners.length > 0) {
      const checked = validateCoOwners(cleanOwners);
      if (!checked.ok) return { error: checked.message };
      submission.owners = checked.normalized as AdminHorseCoOwnerRecord[];
      const firstLinked = checked.normalized.find((o) => o.person_id != null)?.person_id ?? null;
      if (firstLinked != null) submission.current_owner_person_id = firstLinked;
    } else if (form.current_owner_person_id.trim()) {
      const id = Number(toAsciiDigits(form.current_owner_person_id.trim()));
      if (!Number.isSafeInteger(id) || id <= 0) return { error: L("Current owner reference is not a valid registry number.", "شماره مالک معتبر نیست.") };
      submission.current_owner_person_id = id;
    }
    return { submission };
  };

  const acknowledgeSubmit = () => {
    resetForm();
    setJustSubmitted(true);
    setMessage(L("Submission sent for review.", "درخواست برای بررسی ارسال شد."));
  };

  // Always create a draft first. A lost create response retains its original
  // payload/key; a retry recovers that same draft before applying newer edits.
  // Files and the final submit therefore always belong to a known request.
  const save = async (submit: boolean): Promise<string | null> => {
    if (!canCreate || commandBusy.current || evidenceBusyRef.current) return null;
    const built = buildSubmission();
    if ("error" in built) { setStep(0); setErrorText(built.error); return null; }
    if (submit) {
      const chipDigits = toAsciiDigits(form.microchip_no).replace(/\D/g, "");
      if (!microchipExempt && form.microchip_no.trim() && chipDigits.length !== 15) {
        setStep(0);
        setErrorText(L(`Microchip must be exactly 15 digits (currently ${chipDigits.length}), or check the newborn/historical exception box.`, `میکروچیپ باید دقیقاً ۱۵ رقم باشد (فعلاً ${toPersianDigits(String(chipDigits.length))} رقم) یا گزینه استثنای کره نوزاد / تاریخی را علامت بزنید.`));
        return null;
      }
      if (missingRequired.length > 0) {
        const first = missingRequired[0];
        setStep(first.step);
        const list = missingRequired.map(item => item.label).join(locale === "fa" ? "، " : ", ");
        setErrorText(L(`Complete the required fields before submitting: ${list}.`, `پیش از ارسال نهایی، فیلدهای الزامی زیر را تکمیل کنید: ${list}.`));
        return null;
      }
    }
    commandBusy.current = true;
    setBusy(true); setMessage(""); setErrorText("");
    restoredUnsavedRef.current = true;
    let requestId = activeDraftId;
    try {
      const submission = built.submission;
      const rawNote = form.reviewer_note.trim();
      const exemptTag = "[Microchip pending: newborn foal / historical exception]";
      const nextNote = microchipExempt && !form.microchip_no.trim()
        ? (rawNote.includes(exemptTag) ? rawNote : (rawNote ? `${rawNote}\n${exemptTag}` : exemptTag))
        : (rawNote || null);
      const evidence: Record<string, unknown> = { ...privateEvidence.current, reviewer_note: nextNote };
      if (microchipExempt && !form.microchip_no.trim()) {
        evidence.microchip_exempt = true;
      } else {
        delete evidence.microchip_exempt;
      }
      if (!requestId) {
        pendingCreate.current ??= { submission, evidence, key: idempotencyKey };
        const intent = pendingCreate.current;
        const created = await platform.changes.create({ request_type: "create_horse", submission: intent.submission, evidence: intent.evidence, idempotency_key: intent.key, submit: false });
        if (!mounted.current) return null;
        requestId = created.request.id;
        if (created.request.status !== "draft") {
          if (submit && (created.request.status === "pending" || created.request.status === "approved")) { acknowledgeSubmit(); reloadMine(); return requestId; }
          throw new Error(L("This request has already left draft status. Open its current status from your submissions.", "این درخواست دیگر پیش‌نویس نیست. وضعیت فعلی آن را در درخواست‌های خود ببینید."));
        }
        setActiveDraftId(requestId);
        draftRevisionRef.current = Number.isFinite(created.request.content_revision) ? created.request.content_revision! : null;
        pendingCreate.current = null;
        setIdempotencyKey(mintIdempotencyKey());
        if (JSON.stringify(intent.submission) !== JSON.stringify(submission) || JSON.stringify(intent.evidence) !== JSON.stringify(evidence)) {
          const edited = await platform.changes.update(requestId, { expected_content_revision: draftRevisionRef.current!, submission, evidence });
          draftRevisionRef.current = Number.isFinite(edited.request.content_revision) ? edited.request.content_revision! : draftRevisionRef.current;
        }
      } else {
        // R148 Task 5: the draft edit contract — the revision this form loaded
        // at must still be current, or the server answers 409
        // content_revision_conflict with the current version.
        if (draftRevisionRef.current == null) {
          throw new Error(L("This draft was opened before its current version. Refresh the page to load the latest draft, then save again.", "این پیش‌نویس پیش از نسخه فعلی آن باز شده است. صفحه را تازه‌سازی کنید تا آخرین پیش‌نویس بارگذاری شود، سپس دوباره ذخیره کنید."));
        }
        const edited = await platform.changes.update(requestId, { expected_content_revision: draftRevisionRef.current, submission, evidence });
        draftRevisionRef.current = Number.isFinite(edited.request.content_revision) ? edited.request.content_revision! : draftRevisionRef.current;
      }
      if (!mounted.current) return null;
      if (submit) {
        const submitted = await platform.changes.submit(requestId);
        if (!mounted.current) return null;
        if (submitted.request.status !== "pending" && submitted.request.status !== "approved") throw new Error(L("The request has not entered review. Check its current status before retrying.", "درخواست هنوز وارد مرحله بررسی نشده است. پیش از تلاش دوباره وضعیت فعلی را بررسی کنید."));
        acknowledgeSubmit();
      } else {
        privateEvidence.current = evidence;
        setDirty(false);
        setMessage(L("Draft saved to your account.", "پیش‌نویس در حساب شما ذخیره شد."));
      }
      reloadMine();
      return requestId;
    } catch (cause) {
      if (!mounted.current) return null;
      // A successful final submission may have lost its HTTP response. Read
      // the actual server state before leaving a pending request as editable.
      if (submit && requestId) {
        try {
          const refreshed = await platform.changes.mine();
          if (!mounted.current) return null;
          const recorded = refreshed.requests.find(request => request.id === requestId);
          if (recorded && (recorded.status === "pending" || recorded.status === "approved")) {
            setMine(refreshed.requests.filter(request => request.request_type === "create_horse"));
            acknowledgeSubmit();
            return requestId;
          }
        } catch { /* Keep the exact draft and retry identity below. */ }
      }
      setErrorText(cause instanceof Error ? cause.message : L("The save could not be confirmed. Your input is preserved in this tab; retry the save.", "ذخیره تأیید نشد. اطلاعات در این برگه حفظ شده است؛ دوباره ذخیره کنید."));
      return null;
    } finally { commandBusy.current = false; if (mounted.current) setBusy(false); }
  };

  const withdraw = async () => {
    if (!activeDraftId || commandBusy.current || evidenceBusyRef.current) return;
    commandBusy.current = true;
    setBusy(true); setMessage(""); setErrorText("");
    try {
      await platform.changes.withdraw(activeDraftId);
      if (!mounted.current) return;
      resetForm();
      setMessage(L("Submission withdrawn.", "درخواست پس گرفته شد."));
      reloadMine();
    } catch (cause) { if (mounted.current) setErrorText((cause as Error).message); } finally { commandBusy.current = false; if (mounted.current) setBusy(false); }
  };

  // R143-C02: step navigation — Next validates the current step honestly and
  // blocks with the same bilingual error text the reviewer would raise.
  const validateStep = (index: number): string | null => {
    if (index === 0) {
      if (!form.name_native.trim() && !form.name_latin.trim()) {
        return L("Enter at least one name (native or Latin).", "حداقل یک نام (فارسی یا لاتین) وارد کنید.");
      }
      const built = buildSubmission();
      return "error" in built ? built.error : null;
    }
    if (index === 1) {
      return parentStepError("father", father) ?? parentStepError("mother", mother);
    }
    if (index === 2) {
      if (form.breeder_person_id.trim()) {
        const id = Number(toAsciiDigits(form.breeder_person_id.trim()));
        if (!Number.isSafeInteger(id) || id <= 0) return L("A person reference is not a valid registry number.", "شماره فرد معتبر نیست.");
      }
      const cleanOwners = owners.filter((o) => (o.owner_name_native ?? "").trim() || (o.owner_name_latin ?? "").trim());
      if (cleanOwners.length > 0) {
        const checked = validateCoOwners(cleanOwners);
        if (!checked.ok) return checked.message;
      }
    }
    return null;
  };

  const goToStep = (index: number) => {
    if (busy || evidenceBusy) return;
    setMessage(""); setErrorText("");
    if (index > step) {
      for (let cursor = step; cursor < index; cursor += 1) {
        const problem = validateStep(cursor);
        if (problem) { setStep(cursor); setErrorText(problem); return; }
      }
    }
    setStep(index);
  };

  const nextStep = () => {
    if (busy || evidenceBusy) return;
    const problem = validateStep(step);
    if (problem) { setErrorText(problem); return; }
    setErrorText("");
    setStep((value) => Math.min(STEP_COUNT - 1, value + 1));
  };

  const statusLabel = (request: ChangeRequestRecord) => {
    const status = request.review_status ?? request.status;
    return workflowStatus(status, locale);
  };

  const STEPS: Array<readonly [string, string]> = [
    [L("Identity", "هویت"), L("Names, numbers, birth", "نام‌ها، شماره‌ها، تولد")],
    [L("Parents", "والدین"), L("Sire and dam of the horse", "پدر و مادر اسب")],
    [L("People", "افراد"), L("Breeder, owner, evidence & notes", "پرورش‌دهنده، مالک، شواهد و یادداشت‌ها")],
    [L("Review", "بازبینی"), L("Check and submit", "بررسی و ارسال")],
  ];

  const stepChips = <nav className="submission-steps" aria-label={L("Registration steps", "مراحل ثبت")}>
    {STEPS.map(([title, hint], index) => <button
      key={title} type="button"
      className={`submission-step${index === step ? " current" : ""}${index < step ? " done" : ""}`}
      aria-current={index === step ? "step" : undefined}
      disabled={busy || evidenceBusy}
      title={hint}
      onClick={() => goToStep(index)}>
      <b>{n(index + 1)}</b><span>{title}</span>
    </button>)}
  </nav>;

  // R143-C02: in-place parent lookup — search the registry while filling the
  // form instead of copying a number from another tab. Results come from the
  // same public search the browse page uses; nothing is created implicitly.
  const candidateBirthForDam = useMemo(() => ({
    birth_year: /^\d{4}$/.test(form.birth_year.trim()) ? Number(form.birth_year.trim()) : null,
    birth_date_value: form.birth_date_value.trim() || null,
    birth_date_precision: form.birth_date_value.trim() ? form.birth_date_precision : null,
    birth_date_calendar: form.birth_date_value.trim() ? form.birth_date_calendar : null,
  }), [form.birth_year, form.birth_date_value, form.birth_date_precision, form.birth_date_calendar]);

  const parentHorseLookup = (label: "father" | "mother", pick: ParentPick, setPick: React.Dispatch<React.SetStateAction<ParentPick>>) =>
    <ParentHorseLookup
      platform={platform}
      locale={locale}
      n={n}
      fmtId={year}
      L={L}
      navigate={navigate}
      label={label}
      pick={pick}
      setPick={setPick}
      candidateBirth={label === "mother" ? candidateBirthForDam : undefined}
      onResolvedName={(id, name) => setResolvedParentNames((prev) => (prev[String(id)] === name ? prev : { ...prev, [String(id)]: name }))}
    />;

  const parentFields = (label: "father" | "mother", pick: typeof father, setPick: React.Dispatch<React.SetStateAction<typeof father>>, isNative: boolean, setNative: (value: boolean) => void) => {
    const title = label === "father" ? L("Sire", "پدر") : L("Dam", "مادر");
    return <fieldset className="submission-parent" data-zone={label === "father" ? "sire" : "dam"}>
      <legend>{title}</legend>
      <div className="submission-parent-modes">
        <label><input type="radio" name={`${label}-mode`} checked={pick.mode === "none"} onChange={() => setPick(EMPTY_PARENT)} />{L("Unknown / not stated", "نامشخص / ذکر نشده")}</label>
        <label><input type="radio" name={`${label}-mode`} checked={pick.mode === "id"} onChange={() => setPick({ ...EMPTY_PARENT, mode: "id" })} />{L("Existing registry horse", "اسب موجود در سامانه")}</label>
        <label><input type="radio" name={`${label}-mode`} checked={pick.mode === "unresolved"} onChange={() => setPick({ ...EMPTY_PARENT, mode: "unresolved" })} />{L("Unresolved (source assertion)", "نامشخص (استناد منبع)")}</label>
      </div>
      {pick.mode === "id" && parentHorseLookup(label, pick, setPick)}
      {pick.mode === "unresolved" && <div className="submission-parent-unresolved">
        <input dir="auto" placeholder={L("Name as written in the source", "نام مطابق منبع")} value={pick.unresolved_name} onChange={(event) => setPick({ ...pick, unresolved_name: event.target.value })} />
        <label className="submission-native-toggle"><input type="checkbox" checked={isNative} onChange={(event) => setNative(event.target.checked)} />{L("The name is in Persian script", "نام با خط فارسی است")}</label>
        <textarea dir="auto" placeholder={L("Where does this come from? (studbook page, breeder statement…)", "منبع این اطلاعات چیست؟ (صفحه کتاب ثبت، اظهار پرورش‌دهنده…)") } value={pick.unresolved_note} onChange={(event) => setPick({ ...pick, unresolved_note: event.target.value })} />
      </div>}
    </fieldset>;
  };

  useEffect(() => {
    if (step !== STEP_COUNT - 1) return;
    const idsToFetch = [form.breeder_person_id, form.current_owner_person_id]
      .map((v) => v.trim())
      .filter((v) => /^\d+$/.test(v) && !resolvedPeopleNames[v]);
    const parentIdsToFetch = [father.mode === "id" ? father.horse_id : "", mother.mode === "id" ? mother.horse_id : ""]
      .map((v) => v.trim())
      .filter((v) => /^\d+$/.test(v) && !resolvedParentNames[v]);
    if (!idsToFetch.length && !parentIdsToFetch.length) return;
    const controller = new AbortController();
    for (const pid of idsToFetch) {
      platform.people.get(Number(pid), { signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted || !res?.person) return;
          const pr = res.person;
          const label = locale === "fa" ? (pr.name_native || pr.name_latin) : (pr.name_latin || pr.name_native);
          if (label) setResolvedPeopleNames((prev) => ({ ...prev, [pid]: label }));
        })
        .catch(() => {});
    }
    const getHorse = (platform as Partial<PlatformClient>).horses?.get;
    if (getHorse) {
      for (const hid of parentIdsToFetch) {
        getHorse(Number(hid), { signal: controller.signal })
          .then((res) => {
            if (controller.signal.aborted || !res?.horse) return;
            const h = res.horse;
            const label = locale === "fa" ? (h.name_native || h.name_latin) : (h.name_latin || h.name_native);
            if (label) setResolvedParentNames((prev) => ({ ...prev, [hid]: label }));
          })
          .catch(() => {});
      }
    }
    return () => controller.abort();
  }, [step, form.breeder_person_id, form.current_owner_person_id, father, mother, platform, locale, resolvedPeopleNames, resolvedParentNames]);

  const formatReviewPerson = (rawId: string) => {
    const id = rawId.trim();
    if (!id) return "";
    const num = Number(id);
    const idText = Number.isSafeInteger(num) && num > 0 ? `#${year(num)}` : id;
    const nm = resolvedPeopleNames[id];
    return nm ? `${nm} · ${idText}` : idText;
  };
  const formatReviewSex = (raw: string) => {
    const v = raw.trim();
    if (!v) return "";
    const lower = v.toLowerCase();
    if (lower === "male") return L("Stallion / colt", "نریان / سیلمی");
    if (lower === "female") return L("Mare / filly", "مادیان");
    if (lower === "gelding") return L("Gelding", "اخته");
    return localizedSexLabel(v, locale);
  };
  const formatReviewColor = (raw: string) => {
    const v = raw.trim();
    if (!v) return { text: "", hex: null as string | null };
    const found = refColors.find((c) => c.canonical_en.toLowerCase() === v.toLowerCase() || c.name_fa === v);
    if (!found) return { text: v, hex: null as string | null };
    return {
      text: formatCleanBilingualText(found.name_fa, found.canonical_en, locale),
      hex: found.swatch_hex,
    };
  };
  const formatReviewBreed = (raw: string) => {
    const v = raw.trim();
    if (!v) return "";
    const found = refBreeds.find((b) => b.canonical_en.toLowerCase() === v.toLowerCase() || b.name_fa === v);
    if (!found) return v;
    return formatCleanBilingualText(found.name_fa, found.canonical_en, locale);
  };

  const reviewRows = useMemo<Array<{ label: string; value: string; zone: string; swatch?: string | null; dir?: "ltr" | "rtl" | "auto" }>>(() => {
    const rows: Array<{ label: string; value: string; zone: string; swatch?: string | null; dir?: "ltr" | "rtl" | "auto" }> = [];
    const add = (label: string, value: string, zone: string, extra?: { swatch?: string | null; dir?: "ltr" | "rtl" | "auto" }) => {
      if (value.trim()) rows.push({ label, value, zone, ...extra });
    };
    add(L("Name (Persian)", "نام (فارسی)"), form.name_native, "identity");
    add(L("Name (Latin)", "نام لاتین"), form.name_latin, "identity", { dir: "ltr" });
    add(L("Registry number", "شماره ثبت"), form.register_no, "passport", { dir: "ltr" });
    add(L("Microchip (15 digits)", "میکروچیپ (۱۵ رقمی)"), form.microchip_no.trim() ? form.microchip_no : (microchipExempt ? L("Exempt (newborn foal / historical exception)", "استثنا (کره نوزاد / تاریخی)") : ""), "passport", { dir: form.microchip_no.trim() ? "ltr" : "auto" });
    add(L("Birth / foal name", "نام زمان تولد (کرگی)"), form.birth_name, "identity");
    add(L("Previous names", "نام‌های قبلی"), form.previous_names, "identity");
    add(L("Passport number", "شماره پاسپورت / دفترچه تبارنامه"), form.passport_no, "passport", { dir: "ltr" });
    add(L("Passport issuer", "صادرکننده پاسپورت / دفترچه تبارنامه"), form.passport_issuer, "passport");
    const fmtRevDate = (val: string, cal: string) => locale === "fa" ? toPersianDigits(cal === "solar_hijri" ? val.replace(/-/g, "/") : val) : val;
    add(L("Passport issue date", "تاریخ صدور پاسپورت / دفترچه تبارنامه"), form.passport_issue_value ? `${fmtRevDate(form.passport_issue_value, form.passport_issue_calendar)} · ${L(form.passport_issue_calendar === "solar_hijri" ? "Solar Hijri" : "Gregorian", form.passport_issue_calendar === "solar_hijri" ? "هجری شمسی" : "میلادی")}` : "", "passport");
    add(L("Passport expiry date", "تاریخ انقضای پاسپورت / دفترچه تبارنامه"), form.passport_expiry_value ? `${fmtRevDate(form.passport_expiry_value, form.passport_expiry_calendar)} · ${L(form.passport_expiry_calendar === "solar_hijri" ? "Solar Hijri" : "Gregorian", form.passport_expiry_calendar === "solar_hijri" ? "هجری شمسی" : "میلادی")}` : "", "passport");
    add(L("UELN", "کد بین‌المللی UELN"), form.uel_no, "passport", { dir: "ltr" });
    add(L("Life number", "شماره مادام‌العمر"), form.life_number, "passport", { dir: "ltr" });
    add(L("Foreign registration number", "شماره ثبت خارجی"), form.foreign_registration_no, "passport", { dir: "ltr" });
    add(L("Foreign registry issuer", "مرجع ثبت خارجی"), form.foreign_registration_issuer, "passport");
    add(L("Birth year", "سال تولد"), form.birth_year.trim() && /^\d+$/.test(form.birth_year.trim()) ? year(Number(form.birth_year.trim())) : form.birth_year, "birth");
    add(L("Birth date", "تاریخ تولد"),
      form.birth_date_value ? `${fmtRevDate(form.birth_date_value, form.birth_date_calendar)} (${precisionLabel(form.birth_date_precision, locale)} · ${L(form.birth_date_calendar === "solar_hijri" ? "Solar Hijri" : "Gregorian", form.birth_date_calendar === "solar_hijri" ? "هجری شمسی" : "میلادی")})` : "", "birth");
    add(L("Birth place", "محل تولد"), form.birth_place_desc, "birth");
    add(L("Birth city / province", "شهر / استان تولد"), [form.birth_city, form.birth_province].filter(Boolean).join(" / "), "birth");
    add(L("Keeping city / province", "شهر / استان نگهداری"), [form.keeping_city, form.keeping_province].filter(Boolean).join(" / "), "birth");
    const colorInfo = formatReviewColor(form.color_desc);
    add(L("Sex", "جنسیت"), formatReviewSex(form.sex_desc), "traits");
    add(L("Color", "رنگ پوشش"), colorInfo.text, "traits", { swatch: colorInfo.hex });
    add(L("Breed", "نژاد"), formatReviewBreed(form.breed_desc), "traits");
    add(L("Main strain", "تیره / خط خونی اصلی"), form.main_strain_desc, "traits");
    add(L("Sub strain", "تیره فرعی"), form.sub_strain_desc, "traits");
    add(L("Height (cm)", "قد (سانتی‌متر)"), form.height_cm.trim() && /^\d+(\.\d+)?$/.test(form.height_cm.trim()) ? `${locale === "fa" ? form.height_cm.trim().replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]) : form.height_cm.trim()} ${L("cm", "سانتی‌متر")}` : form.height_cm, "traits");
    add(L("Markings", "نشانه‌های ظاهری"), form.markings, "traits");
    add(L("Life status", "وضعیت حیات"), lifeStatusLabel(form.life_status, locale), "traits");
    if (form.life_status === "dead") add(L("Death date", "تاریخ تلف / فوت"), form.death_date_value ? `${form.death_date_value} (${precisionLabel(form.death_date_precision, locale)} · ${L(form.death_date_calendar === "solar_hijri" ? "Solar Hijri" : "Gregorian", form.death_date_calendar === "solar_hijri" ? "هجری شمسی" : "میلادی")})` : "", "traits");
    for (const [label, pick, isNative] of [["father", father, fatherIsNative], ["mother", mother, motherIsNative]] as const) {
      const title = label === "father" ? L("Sire", "پدر") : L("Dam", "مادر");
      const zone = label === "father" ? "sire" : "dam";
      if (pick.mode === "id" && pick.horse_id) {
        const nm = resolvedParentNames[pick.horse_id.trim()];
        const num = Number(pick.horse_id.trim());
        const idText = Number.isSafeInteger(num) && num > 0 ? `#${year(num)}` : `#${pick.horse_id}`;
        rows.push({ label: title, value: nm ? `${nm} · ${idText}` : `${L("Registry horse", "اسب سامانه")} ${idText}`, zone });
      }
      if (pick.mode === "unresolved" && pick.unresolved_name.trim()) {
        rows.push({ label: title, value: `${L("Unresolved source assertion", "استناد منبع نامشخص")}: ${pick.unresolved_name}${pick.unresolved_note.trim() ? ` — ${pick.unresolved_note}` : ""}${isNative ? ` (${L("Persian script", "خط فارسی")})` : ""}`, zone });
      }
    }
    add(L("Breeder", "پرورش‌دهنده"), formatReviewPerson(form.breeder_person_id), "people");
    const reviewOwners = owners.filter((o) => (o.owner_name_native ?? "").trim() || (o.owner_name_latin ?? "").trim());
    if (reviewOwners.length > 0) {
      const summary = reviewOwners
        .map((o) => {
          const nm = o.owner_name_native || o.owner_name_latin || "";
          const pid = o.person_id ?? o.legacy_person_id;
          const pct = o.share_percent != null ? `${o.share_percent}%` : L("?", "نامشخص");
          return `${nm}${pid ? ` (#${year(pid)})` : ""} — ${pct}`;
        })
        .join(" · ");
      add(L("Owners & shares", "مالکان و درصد سهام"), summary, "people");
    } else {
      add(L("Current owner", "مالک فعلی"), formatReviewPerson(form.current_owner_person_id), "people");
    }
    add(L("Public profile description", "توضیح عمومی پرونده"), form.description, "evidence");
    add(L("Private notes for the reviewer", "یادداشت خصوصی برای بررسی‌کننده"), form.reviewer_note, "evidence");
    return rows;
  }, [form, father, mother, fatherIsNative, motherIsNative, owners, microchipExempt, locale, refBreeds, refColors, resolvedPeopleNames, resolvedParentNames, year]);

  const requiredItems = useMemo(() => {
    const chipDigits = toAsciiDigits(form.microchip_no).replace(/\D/g, "");
    const hasOwner = owners.some(o => (o.owner_name_native ?? "").trim() || (o.owner_name_latin ?? "").trim() || o.person_id != null || o.legacy_person_id != null) || Boolean(form.current_owner_person_id.trim());
    return [
      { key: "name", label: L("Horse name", "نام اسب"), step: 0, ok: Boolean(form.name_native.trim() || form.name_latin.trim()) },
      { key: "microchip", label: L("Microchip (15 digits)", "میکروچیپ (۱۵ رقمی)"), step: 0, ok: chipDigits.length === 15 || microchipExempt },
      { key: "birth", label: L("Birth date / year", "تاریخ / سال تولد"), step: 0, ok: Boolean(form.birth_date_value.trim() || form.birth_year.trim()) },
      { key: "sex", label: L("Sex", "جنسیت"), step: 0, ok: Boolean(form.sex_desc.trim()) },
      { key: "color", label: L("Coat color", "رنگ پوشش"), step: 0, ok: Boolean(form.color_desc.trim()) },
      { key: "breed", label: L("Breed", "نژاد"), step: 0, ok: Boolean(form.breed_desc.trim()) },
      { key: "owner", label: L("Current owner(s)", "مالک / مالکان فعلی"), step: 2, ok: hasOwner },
    ];
  }, [form.name_native, form.name_latin, form.microchip_no, form.birth_date_value, form.birth_year, form.sex_desc, form.color_desc, form.breed_desc, form.current_owner_person_id, owners, microchipExempt, locale]);

  const missingRequired = useMemo(() => requiredItems.filter(item => !item.ok), [requiredItems]);
  const completedRequiredCount = requiredItems.length - missingRequired.length;
  const requiredProgressPct = Math.round((completedRequiredCount / requiredItems.length) * 100);
  const jumpToStepDirect = (targetStep: number) => {
    if (busy || evidenceBusy) return;
    setErrorText("");
    setMessage("");
    setStep(targetStep);
  };
  const reqMark = (required?: boolean) => required ? (
    <><span className="sub-req-star" aria-hidden="true">*</span><span className="sub-req-badge">{L("Required", "الزامی")}</span></>
  ) : null;

  const field = (label: string, key: keyof SubmissionFormState, options: { dir?: "ltr" | "rtl" | "auto"; maxLength?: number; inputMode?: "text" | "numeric" | "decimal"; placeholder?: string; list?: string; required?: boolean } = {}) => <label><span className="sub-label-text">{label}{reqMark(options.required)}</span><input dir={options.dir ?? "auto"} maxLength={options.maxLength ?? 200} inputMode={options.inputMode} placeholder={options.placeholder} list={options.list} aria-required={options.required || undefined} value={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} /></label>;
  const dateField = (label: string, prefix: "birth_date" | "death_date" | "passport_issue" | "passport_expiry", options: { required?: boolean } = {}) => (
    <div className="submission-date-field">
      <div className="curation-date-head">
        <strong className="sub-label-text">{label}{reqMark(options.required)}</strong>
        {form[`${prefix}_value`].trim() && (
          <button type="button" className="curation-inline-clear" onClick={() => { markEdited(); setForm(current => ({ ...current, [`${prefix}_value`]: "", ...(prefix === "birth_date" ? { birth_year: "" } : {}) })); }}>
            {L("Clear date", "پاک کردن تاریخ")}
          </button>
        )}
      </div>
      <DualCalendarDatePicker
        namePrefix={`sub_${prefix}`}
        label={label}
        value={{
          value: form[`${prefix}_value`],
          precision: form[`${prefix}_precision`] as RegistryDateInput["precision"],
          calendar: form[`${prefix}_calendar`] as RegistryDateInput["calendar"],
        }}
        locale={locale}
        maxGregorianYear={prefix.startsWith("passport_") ? 2300 : new Date().getUTCFullYear() + (prefix === "birth_date" ? 1 : 0)}
        L={L}
        onChange={(next, gregorianYearHint) => {
          markEdited();
          setForm(current => ({
            ...current,
            [`${prefix}_value`]: next.value,
            [`${prefix}_precision`]: next.precision || "day",
            [`${prefix}_calendar`]: next.calendar || "gregorian",
            ...(prefix === "birth_date" && gregorianYearHint ? { birth_year: String(gregorianYearHint) } : {}),
          }));
        }}
      />
    </div>
  );

  const identityStep = <>
    <div className="submission-req-banner" role="note">
      <span>
        <strong>{L("Required for final submission", "فیلدهای الزامی برای ارسال نهایی")}:</strong>{" "}
        {L("Name, 15-digit microchip (or newborn/historical exception), birth date/year, sex, coat color, breed, and current owner(s) in Step 3 (People).", "نام، میکروچیپ ۱۵ رقمی (یا استثنای کره نوزاد / تاریخی)، تاریخ یا سال تولد، جنسیت، رنگ پوشش، نژاد و مالک فعلی در مرحله ۳ (افراد).")}
      </span>
      <button type="button" className="sub-banner-btn" onClick={() => jumpToStepDirect(2)}>
        {L("Owner & Breeder →", "تعیین مالک و پرورش‌دهنده ←")}
      </button>
    </div>
    <section className="submission-field-group" data-zone="identity">
      <h3>{L("Names & identity", "نام‌ها و هویت")}</h3>
      <p>{L("At least one name is required. Leave unknown details blank.", "حداقل یک نام لازم است. اطلاعات نامشخص را خالی بگذارید.")}</p>
      <div>{(["name_native", "name_latin"] as const).map(key => {
        const isLatin = key === "name_latin";
        const otherKey: "name_latin" | "name_native" = isLatin ? "name_native" : "name_latin";
        const value = form[key];
        const otherVal = form[otherKey].trim();
        const direction: "fa_to_en" | "en_to_fa" = isLatin ? "en_to_fa" : "fa_to_en";
        const targetKey: "name_latin" | "name_native" = otherKey;
        const translitFn = platform.transliterate ?? platform.admin?.transliterate;
        const canAi = Boolean(translitFn) && (isLatin ? hasLatinLetters(value) : hasPersianScript(value));
        const canDraft = !isLatin && hasPersianScript(value);
        const scriptWarn = isLatin
          ? hasPersianScript(value) && L("Contains Persian script — move to Persian name.", "دارای حروف فارسی است؛ به فیلد نام فارسی منتقل کنید.")
          : hasLatinLetters(value) && !/\([A-Z]{2,3}\)/.test(value) && L("Contains Latin letters — move to Latin name.", "دارای حروف لاتین است؛ به فیلد نام لاتین منتقل کنید.");
        const otherWrong = isLatin
          ? hasLatinLetters(otherVal) && !/\([A-Z]{2,3}\)/.test(otherVal)
          : hasPersianScript(otherVal);
        const localizeWarn = (raw?: string | null) => {
          if (!raw) return L("AI suggestion is unavailable right now.", "پیشنهاد هوش مصنوعی در حال حاضر در دسترس نیست.");
          if (/not configured/i.test(raw)) return L("AI key is not configured on this server. Use the quick offline draft for FA → EN.", "کلید هوش مصنوعی روی این سرور فعال نیست؛ برای تبدیل فارسی به انگلیسی از پیش‌نویس سریع استفاده کنید.");
          if (/rate|429/i.test(raw)) return L("AI rate limit reached — please try again shortly.", "محدودیت موقت درخواست هوش مصنوعی؛ لطفاً چند لحظه بعد دوباره تلاش کنید.");
          return raw;
        };
        const runAi = async () => {
          if (!translitFn || !value.trim()) return;
          setNameAiBusy(direction);
          try {
            const res = await translitFn({ text: value.trim(), direction, entity_type: "horse" });
            if (res.suggestion) {
              setNameSuggestion({
                target: targetKey,
                text: res.suggestion,
                source: res.source === "ai" ? "AI" : L("Offline draft", "پیش‌نویس آفلاین"),
                warning: res.warning ? localizeWarn(res.warning) : undefined,
              });
            } else {
              setNameSuggestion({ target: targetKey, text: "", source: L("Unavailable", "در دسترس نیست"), warning: localizeWarn(res.warning) });
            }
          } catch (err) {
            setNameSuggestion({ target: targetKey, text: "", source: L("Error", "خطا"), warning: localizeWarn((err as Error).message) });
          } finally { setNameAiBusy(null); }
        };
        const moveOrSwap = () => {
          markEdited();
          if (otherWrong || otherVal) {
            setForm(current => ({ ...current, [key]: otherVal, [otherKey]: value.trim() }));
          } else {
            setForm(current => ({ ...current, [otherKey]: value.trim(), [key]: "" }));
          }
        };
        return (
          <div key={key} className="curation-name-field">
            <label>
              <span className="sub-label-text">{isLatin ? L("Name (Latin / English)", "نام لاتین / انگلیسی (تبارنامه)") : L("Name (Persian studbook)", "نام فارسی (تبارنامه)")}{!isLatin && reqMark(true)}</span>
              <input dir={isLatin ? "ltr" : "rtl"} maxLength={200} value={value} placeholder={isLatin ? "CHABOCK" : "چابک"} onChange={event => { markEdited(); setForm(current => ({ ...current, [key]: event.target.value })); }} />
            </label>
            {scriptWarn && (
              <div className="curation-script-warn-box" role="note">
                <span>{scriptWarn}</span>
                <button type="button" className="curation-move-btn" onClick={moveOrSwap}>
                  {otherWrong ? L("⇄ Swap names", "⇄ جابه‌جایی نام‌ها") : isLatin ? L("Move to Persian", "انتقال به فارسی") : L("Move to Latin", "انتقال به لاتین")}
                </button>
              </div>
            )}
            {(canAi || canDraft) && (
              <div className="curation-name-actions">
                {canAi && (
                  <button type="button" className="curation-draft-btn is-ai" disabled={nameAiBusy !== null} onClick={() => void runAi()}>
                    <span aria-hidden="true">✦</span>{" "}
                    {nameAiBusy === direction ? L("Converting…", "در حال تبدیل…") : isLatin ? L("Convert EN → FA (AI)", "تبدیل انگلیسی ← فارسی (AI)") : L("Convert FA → EN (AI)", "تبدیل فارسی ← انگلیسی (AI)")}
                  </button>
                )}
                {canDraft && (
                  <button type="button" className="curation-draft-btn" onClick={() => { markEdited(); setForm(current => ({ ...current, name_latin: draftTransliteratePersian(value).toUpperCase() })); }}>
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
                      <button type="button" className="curation-draft-btn is-apply" onClick={() => { markEdited(); setForm(current => ({ ...current, [targetKey]: nameSuggestion.text })); setNameSuggestion(null); }}>{L("Apply", "اعمال")}</button>
                      <button type="button" className="curation-draft-btn" onClick={() => setNameSuggestion(null)}>{L("Dismiss", "رد")}</button>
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
      })}</div>
      <div>{field(L("Birth / foal name (if different)", "نام زمان تولد (کرگی)"), "birth_name")}<label>{L("Previous names — one per line", "نام‌های قبلی — هر نام در یک خط")}<textarea dir="auto" rows={2} maxLength={6030} value={form.previous_names} onChange={event => setForm(current => ({ ...current, previous_names: event.target.value }))} /></label></div>
      <div>{field(L("Registry number", "شماره ثبت"), "register_no", { dir: "ltr", maxLength: 120 })}<div className="submission-chip-wrap">{field(L("Microchip (15 digits)", "میکروچیپ (۱۵ رقمی)"), "microchip_no", { dir: "ltr", maxLength: 120, inputMode: "numeric", placeholder: "982000123456789", required: !microchipExempt })}{form.microchip_no.trim() && (() => { const len = toAsciiDigits(form.microchip_no).replace(/\D/g, "").length; const ok = len === 15; return <small className={`curation-chip-counter${ok ? " is-ok" : " is-warn"}`}>{ok ? L("15/15 digits ✓", "۱۵/۱۵ رقم ✓") : L(`${len}/15 digits`, `${toPersianDigits(String(len))}/۱۵ رقم`)}</small>; })()}<label className="submission-microchip-exempt"><input type="checkbox" checked={microchipExempt} onChange={event => { markEdited(); setMicrochipExempt(event.target.checked); }} /><span>{L("No microchip yet (newborn foal / historical exception)", "هنوز میکروچیپ ندارد (کره نوزاد / استثنای تاریخی)")}</span></label></div></div>
    </section>
    <section className="submission-field-group" data-zone="passport">
      <h3>{L("Passport & external identifiers", "پاسپورت / دفترچه تبارنامه و شناسه‌ها")}</h3>
      <p>{L("Record the issuing authority along with each passport or foreign registration number.", "مرجع صادرکننده را همراه شماره پاسپورت / دفترچه تبارنامه یا ثبت خارجی وارد کنید.")}</p>
      <div>{field(L("Passport number", "شماره پاسپورت / دفترچه تبارنامه"), "passport_no", { dir: "ltr", maxLength: 120 })}{field(L("Passport issuer", "مرجع صادرکننده پاسپورت / دفترچه تبارنامه"), "passport_issuer")}</div>
      {dateField(L("Passport issue date (optional)", "تاریخ صدور پاسپورت / دفترچه تبارنامه (اختیاری)"), "passport_issue")}
      {dateField(L("Passport expiry date (optional)", "تاریخ انقضای پاسپورت / دفترچه تبارنامه (اختیاری)"), "passport_expiry")}
      <div>{field(L("UELN (international ID)", "کد بین‌المللی UELN"), "uel_no", { dir: "ltr", maxLength: 120 })}{field(L("Life number", "شماره مادام‌العمر"), "life_number", { dir: "ltr", maxLength: 120 })}</div>
      <div>{field(L("Foreign registration number", "شماره ثبت خارجی"), "foreign_registration_no", { dir: "ltr", maxLength: 120 })}{field(L("Foreign registry issuer", "مرجع ثبت خارجی"), "foreign_registration_issuer")}</div>
    </section>
    <section className="submission-field-group" data-zone="birth">
      <h3>{L("Birth & location", "تولد و محل نگهداری")}</h3>
      {dateField(L("Birth date (Shamsi or Miladi)", "تاریخ تولد (شمسی یا میلادی)"), "birth_date", { required: true })}
      {form.birth_year.trim() && (
        <p className="submission-derived-year">
          {L(`Indexed Gregorian year: ${form.birth_year.trim()}`, `سال میلادی ثبت‌شده در فهرست: ${year(Number(toAsciiDigits(form.birth_year.trim())))}`)}
        </p>
      )}
      <div>{field(L("Birth place", "محل تولد"), "birth_place_desc")}</div>
      <div>
        <GeoCombobox
          kind="province"
          name="birth_province"
          label={L("Birth province", "استان تولد")}
          codeValue={birthProvinceCode}
          textValue={form.birth_province}
          provinces={geoProvinces}
          cities={geoCities}
          locale={locale}
          L={L}
          onSelectProvince={(prov, freeText) => {
            markEdited();
            setForm(current => {
              const nextProvText = prov ? (locale === "fa" ? prov.name_fa : prov.name_en) : (freeText ?? "");
              const nextCode = prov?.code ?? "";
              const cityStillValid = !current.birth_city.trim() || !nextCode
                ? true
                : geoCities.some(c => c.province_code === nextCode && (
                    c.name_fa.trim().toLowerCase() === current.birth_city.trim().toLowerCase() ||
                    c.name_en.trim().toLowerCase() === current.birth_city.trim().toLowerCase()
                  ));
              return {
                ...current,
                birth_province: nextProvText,
                ...((!cityStillValid || (!prov && !(freeText ?? "").trim())) ? { birth_city: "" } : {}),
              };
            });
          }}
        />
        <GeoCombobox
          kind="city"
          name="birth_city"
          label={L("Birth city", "شهر تولد")}
          codeValue={birthCityCode}
          textValue={form.birth_city}
          provinces={geoProvinces}
          cities={geoCities}
          selectedProvinceCode={birthProvinceCode || undefined}
          locale={locale}
          L={L}
          onSelectCity={(city, prov, freeText) => {
            markEdited();
            setForm(current => ({
              ...current,
              birth_city: city ? (locale === "fa" ? city.name_fa : city.name_en) : (freeText ?? ""),
              ...(prov ? { birth_province: locale === "fa" ? prov.name_fa : prov.name_en } : {}),
            }));
          }}
        />
      </div>
      <div>
        <GeoCombobox
          kind="province"
          name="keeping_province"
          label={L("Current keeping province", "استان نگهداری فعلی")}
          codeValue={keepingProvinceCode}
          textValue={form.keeping_province}
          provinces={geoProvinces}
          cities={geoCities}
          locale={locale}
          L={L}
          onSelectProvince={(prov, freeText) => {
            markEdited();
            setForm(current => {
              const nextProvText = prov ? (locale === "fa" ? prov.name_fa : prov.name_en) : (freeText ?? "");
              const nextCode = prov?.code ?? "";
              const cityStillValid = !current.keeping_city.trim() || !nextCode
                ? true
                : geoCities.some(c => c.province_code === nextCode && (
                    c.name_fa.trim().toLowerCase() === current.keeping_city.trim().toLowerCase() ||
                    c.name_en.trim().toLowerCase() === current.keeping_city.trim().toLowerCase()
                  ));
              return {
                ...current,
                keeping_province: nextProvText,
                ...((!cityStillValid || (!prov && !(freeText ?? "").trim())) ? { keeping_city: "" } : {}),
              };
            });
          }}
        />
        <GeoCombobox
          kind="city"
          name="keeping_city"
          label={L("Current keeping city", "شهر نگهداری فعلی")}
          codeValue={keepingCityCode}
          textValue={form.keeping_city}
          provinces={geoProvinces}
          cities={geoCities}
          selectedProvinceCode={keepingProvinceCode || undefined}
          locale={locale}
          L={L}
          onSelectCity={(city, prov, freeText) => {
            markEdited();
            setForm(current => ({
              ...current,
              keeping_city: city ? (locale === "fa" ? city.name_fa : city.name_en) : (freeText ?? ""),
              ...(prov ? { keeping_province: locale === "fa" ? prov.name_fa : prov.name_en } : {}),
            }));
          }}
        />
      </div>
    </section>
    <section className="submission-field-group" data-zone="traits">
      <h3>{L("Description & life status", "مشخصات و وضعیت حیات")}</h3>
      <div><label><span className="sub-label-text">{L("Sex", "جنسیت")}{reqMark(true)}</span><BilingualSelect value={form.sex_desc} locale={locale} ariaLabel={L("Sex", "جنسیت")} placeholder={L("— Select sex —", "— انتخاب جنسیت —")} emptyOptionLabel={L("— Select sex —", "— انتخاب جنسیت —")} options={([
        { value: "male", labelFa: "سیلمی / نریان", labelEn: "Stallion / colt" },
        { value: "female", labelFa: "مادیان", labelEn: "Mare / filly" },
        { value: "gelding", labelFa: "اخته", labelEn: "Gelding" },
        ...(form.sex_desc && !["male","female","gelding"].includes(form.sex_desc) ? [{ value: form.sex_desc, labelFa: form.sex_desc }] : []),
      ] as BilingualSelectOption[])} onChange={nextVal => { markEdited(); setForm(current => ({ ...current, sex_desc: nextVal })); }} /></label><label><span className="sub-label-text">{L("Coat color", "رنگ پوشش")}{reqMark(true)}</span><BilingualSelect value={form.color_desc} locale={locale} ariaLabel={L("Coat color", "رنگ پوشش")} placeholder={L("— Select coat color —", "— انتخاب رنگ پوشش —")} emptyOptionLabel={L("— Select coat color —", "— انتخاب رنگ پوشش —")} options={([
        ...refColors.map(c => ({ value: c.canonical_en, labelFa: c.name_fa, labelEn: c.canonical_en, swatchHex: c.swatch_hex ?? null })),
        ...(form.color_desc && !refColors.some(c => c.canonical_en === form.color_desc) ? [{ value: form.color_desc, labelFa: form.color_desc }] : []),
      ] as BilingualSelectOption[])} onChange={nextVal => { markEdited(); setForm(current => ({ ...current, color_desc: nextVal })); }} /></label></div>
      <div><label><span className="sub-label-text">{L("Breed", "نژاد")}{reqMark(true)}</span><BilingualSelect value={form.breed_desc} locale={locale} ariaLabel={L("Breed", "نژاد")} placeholder={L("— Select breed —", "— انتخاب نژاد —")} emptyOptionLabel={L("— Select breed —", "— انتخاب نژاد —")} options={([
        ...refBreeds.map(b => ({ value: b.canonical_en, labelFa: b.name_fa, labelEn: b.canonical_en })),
        ...(form.breed_desc && !refBreeds.some(b => b.canonical_en === form.breed_desc) ? [{ value: form.breed_desc, labelFa: form.breed_desc }] : []),
      ] as BilingualSelectOption[])} onChange={nextVal => { markEdited(); setForm(current => ({ ...current, breed_desc: nextVal })); }} /></label><label>{L("Life status", "وضعیت حیات")}<select value={form.life_status} onChange={event => setForm(current => ({ ...current, life_status: event.target.value as SubmissionFormState["life_status"] }))}>{(["unknown","alive","dead","missing"] as const).map(value => <option key={value} value={value}>{lifeStatusLabel(value, locale)}</option>)}</select></label></div>
      {form.life_status === "dead" && <>{dateField(L("Death date (optional; retain its recorded precision)", "تاریخ تلف / فوت (اختیاری؛ با دقت ثبت‌شده)"), "death_date")}<p className="submission-step-hint">{L("Leave the death date blank when unknown. A year or month is kept at that precision; an exact day is never inferred.", "اگر تاریخ تلف نامعلوم است خالی بگذارید. سال یا ماه با همان دقت حفظ می‌شود؛ روز دقیق حدس زده نمی‌شود.")}</p></>}
      <div>{field(L("Main strain", "تیره / خط خونی اصلی"), "main_strain_desc")}{field(L("Sub strain", "تیره فرعی"), "sub_strain_desc")}</div>
      {field(L("Height at withers (cm, optional)", "قد تا جدوگاه (سانتی‌متر، اختیاری)"), "height_cm", { inputMode: "decimal", dir: "ltr", maxLength: 6 })}
      <label>{L("Distinctive markings", "نشانه‌ها و علائم ظاهری")}<textarea dir="auto" rows={3} maxLength={2000} value={form.markings} onChange={event => setForm(current => ({ ...current, markings: event.target.value }))} /></label>
    </section>
  </>;

  const peopleStep = <>
    <section className="submission-owners-card" data-zone="owners">
      <div className="submission-owners-card-head">
        <h3>{L("Current owner(s)", "مالک / مالکان فعلی")}{reqMark(true)}</h3>
        <p>{L("Add at least one current owner (choose from the registry or type a full name) and optional ownership share.", "حداقل یک مالک فعلی (از فهرست سامانه یا نام کامل آزاد) ثبت کنید؛ درصد سهام اختیاری است.")}</p>
      </div>
      <HorseCoOwnersEditor
        horseId={null}
        platform={platform}
        locale={locale}
        canEdit={true}
        draftRows={owners}
        onDraftChange={rows => { markEdited(); setOwners(rows); }}
        defaultSource="submission"
      />
    </section>
    <div className="submission-people-stack" data-zone="people" style={{ marginTop: 12 }}><PersonLookup platform={platform} label={L("Breeder (optional)", "پرورش‌دهنده (اختیاری)")} value={form.breeder_person_id} onChange={value => { markEdited(); setForm(current => ({ ...current, breeder_person_id: value })); }} onResolvedName={(id, name) => setResolvedPeopleNames(prev => prev[id] === name ? prev : ({ ...prev, [id]: name }))} />
    </div>
    <p className="submission-step-hint">{L("Selecting a person records a proposed relationship. Registry review and access authorization are separate decisions.", "انتخاب فرد، یک رابطه پیشنهادی را ثبت می‌کند. بررسی ثبت و اعطای دسترسی تصمیم‌های جداگانه‌اند.")}</p>
    <label>{L("Public profile description (optional)", "توضیح عمومی پرونده (اختیاری)")}<textarea dir="auto" maxLength={4000} value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} /><small>{L("This description may appear on the horse's profile after approval. Keep private information out of it.", "این توضیح ممکن است پس از پذیرش در پرونده اسب نمایش داده شود. اطلاعات خصوصی را در آن ننویسید.")}</small></label>
    <label>{L("Private notes for the reviewer (source context, unresolved parents)", "یادداشت خصوصی برای بررسی‌کننده (منابع، والدین نامشخص)")}<textarea dir="auto" maxLength={4000} rows={4} value={form.reviewer_note} onChange={event => setForm(current => ({ ...current, reviewer_note: event.target.value }))} /></label>
    {activeDraftId ? <SubmissionEvidencePanel key={activeDraftId} platform={platform} requestId={activeDraftId} onBusyChange={handleEvidenceBusy} disabled={busy || evidenceBusy} /> : <section className="submission-evidence" data-zone="evidence"><h3>{L("Attach private supporting documents", "افزودن مدارک پشتیبان خصوصی")}</h3><p>{L("Save this draft to your account first. Then attach passport scans, identity photos or reports to this specific request.", "ابتدا پیش‌نویس را در حساب خود ذخیره کنید؛ سپس پاسپورت / دفترچه تبارنامه، عکس شناسایی یا گزارش را به همین درخواست پیوست کنید.")}</p><button type="button" disabled={busy || evidenceBusy} onClick={() => void save(false)}>{L("Save draft to attach files", "ذخیره پیش‌نویس و افزودن پیوست")}</button></section>}
  </>;

  const reviewStep = <>
    {missingRequired.length > 0 ? (
      <div className="submission-readiness-banner is-missing" role="alert">
        <strong>{L(`${missingRequired.length} required item(s) still missing before final submission:`, `${toPersianDigits(String(missingRequired.length))} مورد الزامی پیش از ارسال نهایی باقی مانده است:`)}</strong>
        <div className="submission-missing-chips">
          {missingRequired.map(item => (
            <button key={item.key} type="button" onClick={() => jumpToStepDirect(item.step)}>
              {item.label} →
            </button>
          ))}
        </div>
      </div>
    ) : (
      <div className="submission-readiness-banner is-ready" role="status">
        <strong>{L("All required fields are complete — ready to submit for review.", "همه فیلدهای الزامی تکمیل شده‌اند — آماده ارسال برای بررسی.")}</strong>
      </div>
    )}
    <dl className="submission-review-grid">
      {reviewRows.map((row) => <div key={row.label} className="submission-review-row" data-zone={row.zone}>
        <dt><span className="submission-review-dot" aria-hidden="true" />{row.label}</dt>
        <dd dir={row.dir ?? "auto"}>{row.swatch ? <span className="submission-review-swatch-wrap"><span className="ref-color-swatch" style={{ backgroundColor: row.swatch }} aria-hidden="true" />{row.value}</span> : row.value}</dd>
      </div>)}
      {reviewRows.length === 0 && <div className="submission-review-row"><dt>{L("Nothing entered yet", "هنوز چیزی وارد نشده")}</dt><dd /></div>}
    </dl>
    {activeDraftId && <SubmissionEvidencePanel key={`review:${activeDraftId}`} platform={platform} requestId={activeDraftId} readOnly />}
    <p className="submission-step-hint">{L("Review the details above, then submit for registry review or keep editing. Submission does not itself establish official identity, ownership or parentage.", "جزئیات بالا را بازبینی کنید؛ سپس برای بررسی ارسال کنید یا به ویرایش ادامه دهید. ارسال درخواست به‌تنهایی تأیید رسمی هویت، مالکیت یا نسب نیست.")}</p>
  </>;

  const onFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (step < STEP_COUNT - 1) { nextStep(); return; }
    void save(true);
  };

  return <main className="page heritage-desk-page submission-page">
    <section className="premium-page-head heritage-desk-head" data-h-surface-role="major">
      <div>
        <div className="eyebrow"><span className="eyebrow-rule" />{L("New-horse submission", "ثبت اسب جدید")}</div>
        <h1>{L("Register a horse", "ثبت یک اسب")}</h1>
        <p>{L("Submit a new horse for registry review. Pick its parents from the existing registry or record them as unresolved source assertions — parent profiles are never created automatically.", "اسب جدید را برای بررسی ثبت ارائه کنید. والدین را از سامانه موجود انتخاب کنید یا به‌عنوان استناد منبع نامشخص ثبت کنید — پرونده والدین هرگز خودکار ساخته نمی‌شود.")}</p>
        {isStaffCreator && (
          <p style={{ marginTop: 8 }}>
            <button type="button" className="secondary" onClick={() => navigate("/admin")}>
              {L("Staff: Add directly in Management Studio →", "کارکنان: ثبت مستقیم در استودیو مدیریت ←")}
            </button>
          </p>
        )}
      </div>
    </section>

    {!changesAvailable
      ? <div className="desk-dormant-note">{t("desk.unsupported")}</div>
      : !user
        ? <div className="desk-auth-note"><span>{t("desk.signInBody")}</span><button onClick={() => navigate("/login")}>{t("desk.signIn")}</button></div>
        : !canCreate
          ? <div className="desk-dormant-note">{t("desk.noPermission")}</div>
          : <section className="heritage-desk-grid submission-grid">
            <article data-h-surface-role="panel" className="desk-panel h-glass-1 submission-form-panel">
              <header><span><small>{L("Submission", "درخواست")}</small><h2>{activeDraftId ? L("Edit your draft", "ویرایش پیش‌نویس") : L("Horse details", "مشخصات اسب")}</h2></span></header>
              {stepChips}
              <div className="submission-save-state" data-state={busy ? "saving" : dirty ? "dirty" : activeDraftId ? "saved" : "new"}><strong>{busy ? L("Saving…", "در حال ذخیره…") : dirty ? L("Unsaved changes", "تغییرات ذخیره‌نشده") : activeDraftId ? L("Saved draft", "پیش‌نویس ذخیره‌شده") : L("New record", "پرونده جدید")}</strong><span>{L("Save to your account before refreshing or signing out. Unsaved input stays only in this tab.", "پیش از تازه‌سازی صفحه یا خروج، در حساب خود ذخیره کنید. اطلاعات ذخیره‌نشده فقط در این برگه می‌ماند.")}</span></div>
              {/* Capture protects new input from a late draft hydrate without
                  rerendering a controlled field before its change is read. */}
              <form className="desk-change-form submission-form" onSubmit={onFormSubmit}
                onInputCapture={event => { if (!(event.target as HTMLElement).closest(".submission-evidence")) restoredUnsavedRef.current = true; }}
                onChangeCapture={event => { if (!(event.target as HTMLElement).closest(".submission-evidence")) restoredUnsavedRef.current = true; }}
                onChange={event => { if (!(event.target as HTMLElement).closest(".submission-evidence")) markEdited(); }}>
                <fieldset className="submission-fields" disabled={busy || evidenceBusy}>
                {step === 0 && identityStep}
                {step === 1 && <>
                  {parentFields("father", father, setFather, fatherIsNative, setFatherIsNative)}
                  {parentFields("mother", mother, setMother, motherIsNative, setMotherIsNative)}
                </>}
                {step === 2 && peopleStep}
                {step === 3 && reviewStep}
                </fieldset>
                <div className="submission-actions">
                  {step > 0 && <button type="button" onClick={() => goToStep(step - 1)} disabled={busy || evidenceBusy}>{L("Back", "قبلی")}</button>}
                  {step < STEP_COUNT - 1 && <button type="button" className="primary" onClick={nextStep} disabled={busy || evidenceBusy}>{L("Next", "بعدی")}</button>}
                  <button type="button" onClick={() => void save(false)} disabled={busy || evidenceBusy}>{L("Save as draft", "ذخیره پیش‌نویس")}</button>
                  {step === STEP_COUNT - 1 && <button type="submit" className="primary" disabled={busy || evidenceBusy}>{busy ? L("Working…", "در حال انجام…") : L("Submit for review", "ارسال برای بررسی")}</button>}
                  {activeDraftId && <button type="button" className="reject" onClick={() => void withdraw()} disabled={busy || evidenceBusy}>{L("Withdraw", "پس‌گرفتن")}</button>}
                  {justSubmitted && !busy && <button type="button" onClick={() => { setJustSubmitted(false); setMessage(""); }}>{L("Register another horse", "ثبت اسب دیگر")}</button>}
                </div>
              </form>
              {message && <div className="submission-message" role="status">{message}{justSubmitted && ` ${L("The form is clear — you can register the next horse now.", "فرم خالی است — می‌توانید اسب بعدی را همین حالا ثبت کنید.")}`}</div>}
              {errorText && <div className="desk-error" role="alert">{errorText}</div>}
            </article>

            <aside className="submission-side-rail">
              <article data-h-surface-role="panel" className="desk-panel h-glass-1 submission-checklist-panel">
                <header>
                  <span>
                    <small>{L("Readiness", "آمادگی ثبت")}</small>
                    <h2>{L("Required checklist", "چک‌لیست فیلدهای الزامی")}</h2>
                  </span>
                  <span className={`sub-progress-count${missingRequired.length === 0 ? " is-done" : ""}`}>
                    {locale === "fa"
                      ? `${toPersianDigits(String(completedRequiredCount))}/${toPersianDigits(String(requiredItems.length))}`
                      : `${completedRequiredCount}/${requiredItems.length}`}
                  </span>
                </header>
                <div className="sub-progress-track" role="progressbar" aria-valuenow={requiredProgressPct} aria-valuemin={0} aria-valuemax={100} aria-label={L("Required fields completion", "میزان تکمیل فیلدهای الزامی")}>
                  <div className="sub-progress-fill" style={{ width: `${requiredProgressPct}%` }} />
                </div>
                <ul className="sub-checklist-list">
                  {requiredItems.map(item => (
                    <li key={item.key}>
                      <button type="button" className={`sub-checklist-item${item.ok ? " is-ok" : " is-missing"}`} onClick={() => jumpToStepDirect(item.step)}>
                        <span className="sub-checklist-left">
                          <span className="sub-check-dot" aria-hidden="true">{item.ok ? "✓" : "!"}</span>
                          <span>{item.label}</span>
                        </span>
                        <span className="sub-checklist-step">{STEPS[item.step][0]}</span>
                      </button>
                    </li>
                  ))}
                  <li>
                    <button type="button" className={`sub-checklist-item${father.mode !== "none" || mother.mode !== "none" ? " is-ok" : ""}`} onClick={() => jumpToStepDirect(1)}>
                      <span className="sub-checklist-left">
                        <span className="sub-check-dot" aria-hidden="true">{father.mode !== "none" || mother.mode !== "none" ? "✓" : "○"}</span>
                        <span>{L("Parents (Sire & Dam)", "والدین (پدر و مادر)")}</span>
                      </span>
                      <span className="sub-opt-badge">{L("Optional", "اختیاری")}</span>
                    </button>
                  </li>
                </ul>
              </article>

              <article data-h-surface-role="panel" className="desk-panel h-glass-1 submission-list-panel">
              <header><span><small>{L("Your submissions", "درخواست‌های شما")}</small><h2>{L("My horse submissions", "درخواست‌های ثبت اسب من")}</h2></span></header>
              {listError && <div className="desk-error">{listError}</div>}
              <div className="desk-claim-list">
                {mine.length ? mine.map((request) => <div key={request.id} className="submission-record">
                  <button disabled={busy || evidenceBusy} onClick={() => (request.canonical_horse_id != null ? navigate(`/horse/${request.canonical_horse_id}`) : request.status === "draft" && request.submission ? (restoredUnsavedRef.current = true, pendingCreate.current = null, setIdempotencyKey(mintIdempotencyKey()), setActiveDraftId(request.id), draftRevisionRef.current = Number.isFinite(request.content_revision) ? request.content_revision! : null, hydrateForm(request.submission, request.evidence), setDirty(false), setStep(0), setJustSubmitted(false)) : undefined)}>
                    <span><strong dir="auto">{request.submission?.name_native || request.submission?.name_latin || request.summary || "—"}</strong>
                      <small>
                        {(request.review_status ?? request.status) === "approved" && request.canonical_horse_id != null ? `#${n(request.canonical_horse_id)} · ` : ""}
                        {(request.submission?.register_no ? `${request.submission.register_no} · ` : "") + statusLabel(request)}
                      </small>
                    </span>
                    <b className={`claim-status status-${request.status === "draft" && request.review_outcome === "needs_changes" ? "needs-changes" : request.status}`}>{statusLabel(request)}</b>
                  </button>
                  {request.review_note && <div className="submission-review-note" dir="auto">{request.review_note}</div>}
                  <button className="submission-open-evidence" type="button" onClick={() => setViewEvidenceRequestId(value => value === request.id ? null : request.id)}>{L("View private attachments", "مشاهده پیوست‌های خصوصی")}</button>
                  {viewEvidenceRequestId === request.id && <SubmissionEvidencePanel key={`saved:${request.id}`} platform={platform} requestId={request.id} readOnly />}
                </div>) : <div className="desk-empty">{L("No horse submissions yet.", "هنوز درخواستی ثبت نشده است.")}</div>}
              </div>
              </article>
            </aside>
          </section>}
  </main>;
}

function precisionLabel(value: string, locale: string): string {
  return locale === "fa" ? ({ year: "فقط سال", month: "سال و ماه", day: "روز دقیق" } as Record<string, string>)[value] ?? value : ({ year: "Year only", month: "Year and month", day: "Exact day" } as Record<string, string>)[value] ?? value;
}

function lifeStatusLabel(value: string, locale: string): string {
  return locale === "fa" ? ({ unknown: "نامشخص", alive: "زنده", dead: "تلف‌شده", missing: "مفقود" } as Record<string, string>)[value] ?? value : ({ unknown: "Unknown", alive: "Alive", dead: "Deceased", missing: "Missing" } as Record<string, string>)[value] ?? value;
}

function personNameParts(person: Pick<PersonSummary, "name_native" | "name_latin">, locale: string, fallback: string) {
  const native = person.name_native?.trim() || "";
  const latin = person.name_latin?.trim() || "";
  const primary = (locale === "fa" ? (native || latin) : (latin || native)) || fallback;
  const secondary = native && latin && native.toLowerCase() !== latin.toLowerCase()
    ? (locale === "fa" ? latin : native)
    : "";
  const scriptTag = !native && latin ? "EN" : native && !latin ? (locale === "fa" ? "" : "فا") : "";
  const primaryDir: "rtl" | "ltr" | "auto" = primary === native && native ? "rtl" : primary === latin && latin ? "ltr" : "auto";
  const secondaryDir: "rtl" | "ltr" = secondary === latin ? "ltr" : "rtl";
  return { primary, secondary, scriptTag, primaryDir, secondaryDir };
}

function PersonLookup({ platform, label, value, onChange, onResolvedName }: {
  platform: PlatformClient; label: string; value: string; onChange: (value: string) => void;
  onResolvedName?: (id: string, name: string) => void;
}) {
  const { locale, year } = useI18n();
  const L = (en: string, fa: string) => uiText(locale, en, fa);
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedPerson, setSelectedPerson] = useState<Pick<PersonSummary, "name_native" | "name_latin"> | null>(null);
  const [manualId, setManualId] = useState("");
  const chosen = Number(value);
  useEffect(() => {
    setSelectedPerson(null);
    if (!Number.isSafeInteger(chosen) || chosen <= 0) return;
    const controller = new AbortController();
    platform.people.get(chosen, { signal: controller.signal }).then(response => {
      if (controller.signal.aborted || !response?.person) return;
      setSelectedPerson(response.person);
      const parts = personNameParts(response.person, locale, "");
      if (parts.primary) onResolvedName?.(String(chosen), parts.primary);
    }).catch(() => { /* The selected ID remains explicit if its public display name cannot load. */ });
    return () => controller.abort();
  }, [platform, chosen, locale]);
  useEffect(() => {
    const needle = query.trim();
    setPeople([]); setFailed(false);
    if (needle.length < 2 || value) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      platform.people.list({ q: needle, limit: 8 }, { signal: controller.signal }).then(response => { if (!controller.signal.aborted) setPeople(response.people); }).catch(() => { if (!controller.signal.aborted) setFailed(true); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [platform, query, value, attempt]);
  const chosenParts = selectedPerson
    ? personNameParts(selectedPerson, locale, L("Selected person", "فرد انتخاب‌شده"))
    : { primary: L("Selected person", "فرد انتخاب‌شده"), secondary: "", scriptTag: "", primaryDir: "auto" as const, secondaryDir: "ltr" as const };
  return <fieldset className="submission-person-lookup"><legend>{label}</legend>
    {value ? <div className="submission-lookup-chosen">
      <div className="submission-lookup-chosen-main">
        <div className="submission-lookup-chosen-line">
          <strong dir={chosenParts.primaryDir}>{chosenParts.primary}</strong>
          {chosenParts.scriptTag && <span className="person-script-tag" title={chosenParts.scriptTag === "EN" ? L("Only Latin name recorded in registry", "فقط نام لاتین در سامانه ثبت شده است") : L("Only Persian name recorded in registry", "فقط نام فارسی در سامانه ثبت شده است")}>{chosenParts.scriptTag}</span>}
          <span className="submission-lookup-id" dir="ltr">#{year(chosen)}</span>
        </div>
        {chosenParts.secondary && <small className="submission-lookup-alt" dir={chosenParts.secondaryDir}>{chosenParts.secondary}</small>}
        {isCompoundOwnerName(chosenParts.primary) && (
          <small className="curation-script-warn" role="note">
            {L(
              "Note: This legacy record combines multiple names (e.g. 'A & B'). Prefer adding each person separately in Owners & Shares above.",
              "توجه: این رکورد قدیمی چند نام را ترکیب کرده است (مثلاً 'A & B'). بهتر است هر فرد را جداگانه در بخش مالکان و درصد سهام بالا ثبت کنید.",
            )}
          </small>
        )}
      </div>
      <button type="button" className="submission-lookup-change" onClick={() => { onChange(""); setQuery(""); setSelectedPerson(null); }}>{L("Change", "تغییر")}</button>
    </div> : <>
      <label>{L("Search by name", "جست‌وجو بر اساس نام")}<input type="search" dir="auto" aria-label={`${label} · ${L("search by name", "جست‌وجوی نام")}`} value={query} maxLength={120} onChange={event => setQuery(event.target.value)} /></label>
      {loading && <small role="status">{L("Searching people…", "در حال جست‌وجوی افراد…")}</small>}
      {failed && (
        <small role="alert">
          {L("People could not be loaded.", "فهرست افراد بارگذاری نشد.")}{" "}
          <button type="button" className="curation-draft-btn" onClick={() => setAttempt(n => n + 1)}>
            {L("Retry", "تلاش دوباره")}
          </button>
        </small>
      )}
      {!loading && !failed && people.length > 0 && <ul className="submission-lookup-results">{people.map(person => {
        const parts = personNameParts(person, locale, L("Unnamed person", "فرد بدون نام"));
        return <li key={person.id}><button type="button" onClick={() => { setSelectedPerson(person); onResolvedName?.(String(person.id), parts.primary); onChange(String(person.id)); setPeople([]); setQuery(""); }}>
          <span className="person-result-names">
            <b dir={parts.primaryDir}>{parts.primary}</b>
            {parts.secondary && <em className="person-result-alt" dir={parts.secondaryDir}>{parts.secondary}</em>}
          </span>
          <span className="person-result-meta">
            {person.roles && person.roles.length > 0 && <span className="person-script-tag">{person.roles.slice(0, 2).join(" · ")}</span>}
            {parts.scriptTag && <span className="person-script-tag">{parts.scriptTag}</span>}
            <small dir="ltr">#{year(person.id)}</small>
          </span>
        </button></li>;
      })}</ul>}
      {!loading && !failed && query.trim().length >= 2 && !people.length && <small>{L("No person found. Leave the link unknown and explain the relationship in your private reviewer notes.", "فردی پیدا نشد. پیوند را خالی بگذارید و رابطه را در یادداشت خصوصی بررسی‌کننده توضیح دهید.")}</small>}
      <details><summary>{L("Enter a known internal person ID", "ورود شناسه داخلی فرد شناخته‌شده")}</summary><label>{L("Internal person ID", "شناسه داخلی فرد")}<input inputMode="numeric" dir="ltr" value={manualId} onChange={event => setManualId(digitsOnly(event.target.value))} /></label><button type="button" disabled={!Number.isSafeInteger(Number(manualId)) || Number(manualId) <= 0} onClick={() => { onChange(manualId); setManualId(""); }}>{L("Use this ID", "انتخاب این شناسه")}</button></details>
    </>}
  </fieldset>;
}

function workflowStatus(status: string, locale: string): string {
  if (locale !== "fa") return status;
  return ({
    draft: "پیش‌نویس", pending: "در انتظار بررسی", approved: "تأییدشده", rejected: "ردشده",
    withdrawn: "پس‌گرفته‌شده", needs_changes: "نیازمند اصلاح",
  } as Record<string, string>)[status] ?? status;
}

/** R143-C02: in-place registry search for a parent pick — a real component
 * (hooks live here, not inside the parent's conditional render tree). */
function ParentHorseLookup({ platform, locale, n, fmtId, L, navigate, label, pick, setPick, candidateBirth, onResolvedName }: {
  platform: PlatformClient;
  locale: string;
  n: (value: number) => string;
  fmtId: (value: number) => string;
  L: (en: string, fa: string) => string;
  navigate: (path: string) => void;
  label: "father" | "mother";
  pick: ParentPick;
  setPick: React.Dispatch<React.SetStateAction<ParentPick>>;
  candidateBirth?: { birth_year: number | null; birth_date_value: string | null; birth_date_precision: string | null; birth_date_calendar: string | null };
  onResolvedName?: (id: number, name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<HorseRecord[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [includeUnknownSex, setIncludeUnknownSex] = useState(false);
  const [manualId, setManualId] = useState("");
  const [chosenSummary, setChosenSummary] = useState<{ id: number; name: string; meta: string; sex?: string | null } | null>(null);
  const [foalingConflicts, setFoalingConflicts] = useState<DamFoalingConflictItem[]>([]);
  const [foalingChecking, setFoalingChecking] = useState(false);
  const chosen = pick.horse_id ? Number(pick.horse_id) : null;
  const searchSex = label === "father" ? "male" : "female";
  useEffect(() => {
    if (chosen == null || !Number.isSafeInteger(chosen) || chosen <= 0) { setChosenSummary(null); return; }
    if (chosenSummary?.id === chosen) return;
    const getHorse = (platform as Partial<PlatformClient>).horses?.get;
    if (!getHorse) return;
    const controller = new AbortController();
    getHorse(chosen, { signal: controller.signal })
      .then(res => {
        if (controller.signal.aborted || !res?.horse) return;
        const h = res.horse;
        const name = locale === "fa" && h.name_native ? h.name_native : (h.name_latin ?? h.name_native ?? `#${h.id}`);
        const meta = [h.breed_desc, h.birth_year ? fmtId(h.birth_year) : null].filter(Boolean).join(" · ");
        setChosenSummary({ id: h.id, name, meta, sex: h.sex_desc });
        onResolvedName?.(h.id, name);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [chosen, platform, locale]);
  useEffect(() => {
    const trimmed = query.trim();
    setResults(null); setSearchError(false);
    if (trimmed.length < 2) { setSearching(false); return; }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      setSearching(true);
      platform.search.horses(trimmed, { limit: 12, sex: searchSex, includeUnknownSex, signal: controller.signal })
        .then((value) => {
          if (!controller.signal.aborted) {
            setResults(value.results.filter((horse) => isEligibleParentSex(horse.sex_desc, label, includeUnknownSex)));
          }
        })
        .catch(() => { if (!controller.signal.aborted) setSearchError(true); })
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 260);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, platform, searchSex, label, includeUnknownSex]);
  useEffect(() => {
    setFoalingConflicts([]);
    if (label !== "mother" || chosen == null || !Number.isSafeInteger(chosen) || chosen <= 0) {
      setFoalingChecking(false);
      return;
    }
    const hasBirth = Boolean(candidateBirth?.birth_year || candidateBirth?.birth_date_value);
    const checkFn = (platform as Partial<PlatformClient>).horses?.foalingCheck;
    if (!hasBirth || !checkFn) { setFoalingChecking(false); return; }
    const controller = new AbortController();
    setFoalingChecking(true);
    const timer = setTimeout(() => {
      checkFn(chosen, {
        birth_year: candidateBirth?.birth_year ?? undefined,
        birth_date_value: candidateBirth?.birth_date_value ?? undefined,
        birth_date_precision: candidateBirth?.birth_date_precision ?? undefined,
        birth_date_calendar: candidateBirth?.birth_date_calendar ?? undefined,
      }, { signal: controller.signal })
        .then((res) => { if (!controller.signal.aborted) setFoalingConflicts(res.conflicts ?? []); })
        .catch(() => { if (!controller.signal.aborted) setFoalingConflicts([]); })
        .finally(() => { if (!controller.signal.aborted) setFoalingChecking(false); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [label, chosen, platform, candidateBirth?.birth_year, candidateBirth?.birth_date_value, candidateBirth?.birth_date_precision, candidateBirth?.birth_date_calendar]);

  const chosenSexClass = chosenSummary ? classifyHorseSex(chosenSummary.sex) : null;
  const sexWarning = chosenSummary && chosenSexClass != null && chosenSexClass !== "unknown" && !isEligibleParentSex(chosenSummary.sex, label, false)
    ? label === "father"
      ? chosenSexClass === "gelding"
        ? L("Selected horse is recorded as a gelding and cannot normally be a sire.", "اسب انتخاب‌شده به‌عنوان اخته ثبت شده و معمولاً نمی‌تواند پدر باشد.")
        : L("Selected horse is recorded as female for a sire slot.", "اسب انتخاب‌شده برای جایگاه پدر، مادیان ثبت شده است.")
      : chosenSexClass === "gelding"
        ? L("Selected horse is recorded as a gelding for a dam slot.", "اسب انتخاب‌شده برای جایگاه مادر، اخته ثبت شده است.")
        : L("Selected horse is recorded as male for a dam slot.", "اسب انتخاب‌شده برای جایگاه مادر، نریان / سیلمی ثبت شده است.")
    : "";

  const formatConflictDate = (c: DamFoalingConflictItem) => {
    if (c.birth_date_value && (c.birth_date_precision === "day" || c.birth_date_precision === "month")) {
      return c.birth_date_value + (c.birth_date_calendar === "solar_hijri" ? L(" (SH)", " (شمسی)") : "");
    }
    return c.birth_year ? fmtId(c.birth_year) : L("unknown date", "تاریخ نامشخص");
  };

  return <div className="submission-parent-id">
    {chosen != null && <div className="submission-lookup-chosen">
      <div className="submission-lookup-chosen-main">
        {chosenSummary ? <>
          <div className="submission-lookup-chosen-line">
            <strong dir="auto">{chosenSummary.name}</strong>
            <span className={`parent-sex-badge is-${chosenSexClass ?? "unknown"}`}>{localizedSexLabel(chosenSummary.sex, locale)}</span>
          </div>
          <small className="submission-lookup-alt" dir="ltr">#{fmtId(chosen)}{chosenSummary.meta ? ` · ${chosenSummary.meta}` : ""}</small>
        </> : <span className="submission-lookup-chosen-line">{L("Chosen registry horse", "اسب انتخاب‌شده")}: <b dir="ltr">#{fmtId(chosen)}</b></span>}
      </div>
      <button type="button" className="submission-lookup-change" onClick={() => { setPick({ ...pick, horse_id: "" }); setChosenSummary(null); setFoalingConflicts([]); }}>{L("Change", "تغییر")}</button>
    </div>}
    {sexWarning && <div className="parent-inline-alert is-sex" role="alert"><strong>{L("Sex mismatch warning", "هشدار مغایرت جنسیت")}</strong><span>{sexWarning}</span></div>}
    {label === "mother" && foalingChecking && <small className="submission-lookup-status" role="status">{L("Checking dam's foaling interval…", "در حال بررسی فاصله زایش‌های مادیان…")}</small>}
    {label === "mother" && foalingConflicts.length > 0 && <div className="parent-inline-alert is-foaling" role="note">
      <strong>{L("Foaling interval warning (under 11 months)", "هشدار فاصله زایش (کمتر از ۱۱ ماه)")}</strong>
      <p>{L("Equine gestation is about 11 months. This dam already has another foal recorded too close to this birth date (twins or embryo transfer are rare exceptions):", "دوره آبستنی مادیان حدود ۱۱ ماه است. برای این مادیان کره دیگری نزدیک به این تاریخ تولد ثبت شده است (دوقلوزایی یا انتقال جنین استثنای نادر است):")}</p>
      <ul>
        {foalingConflicts.slice(0, 5).map((c) => {
          const foalName = locale === "fa" && c.name_native ? c.name_native : (c.name_latin ?? c.name_native ?? `#${c.foal_id}`);
          const gapText = c.reason === "interval_days" && c.gap_days != null
            ? L(`${c.gap_days} days apart`, `فاصله ${n(c.gap_days)} روز`)
            : c.reason === "interval_months" && c.gap_months != null
              ? L(`~${c.gap_months} mo apart`, `فاصله حدود ${n(c.gap_months)} ماه`)
              : L("same birth year — verify exact dates", "هم‌سال تولد — تاریخ دقیق را بررسی کنید");
          return <li key={c.foal_id}><strong dir="auto">{foalName}</strong> · #{fmtId(c.foal_id)} · <b dir="ltr">{formatConflictDate(c)}</b> — <em>{gapText}</em></li>;
        })}
      </ul>
    </div>}
    {chosen == null && <>
      <input dir="auto" aria-label={label === "father" ? L("Search for the sire", "جست‌وجوی پدر") : L("Search for the dam", "جست‌وجوی مادر")} placeholder={label === "father" ? L("Search stallions/colts by name…", "جست‌وجوی نام نریان / سیلمی در سامانه…") : L("Search mares/fillies by name…", "جست‌وجوی نام مادیان در سامانه…")} value={query} onChange={(event) => setQuery(event.target.value)} />
      <label className="parent-unknown-sex-toggle">
        <input type="checkbox" checked={includeUnknownSex} onChange={(event) => setIncludeUnknownSex(event.target.checked)} />
        <span>{label === "father" ? L("Include horses with unknown sex (stallions/colts only by default)", "نمایش موارد با جنسیت نامشخص (پیش‌فرض: فقط نریان / سیلمی)") : L("Include horses with unknown sex (mares/fillies only by default)", "نمایش موارد با جنسیت نامشخص (پیش‌فرض: فقط مادیان)")}</span>
      </label>
      {searching && <small className="submission-lookup-status" role="status">{L("Searching…", "در حال جست‌وجو…")}</small>}
      {searchError && <small className="submission-lookup-status" role="alert">{L("The registry search could not be completed. Change the query to retry.", "جست‌وجوی سامانه کامل نشد. برای تلاش دوباره عبارت جست‌وجو را تغییر دهید.")}</small>}
      {results != null && results.length > 0 && <ul className="submission-lookup-results">
        {results.map((horse) => {
          const sxClass = classifyHorseSex(horse.sex_desc);
          return <li key={horse.id}>
            <button type="button" onClick={() => { const nm = locale === "fa" && horse.name_native ? horse.name_native : (horse.name_latin ?? horse.name_native ?? `#${horse.id}`); const mt = [horse.breed_desc, horse.birth_year ? fmtId(horse.birth_year) : null].filter(Boolean).join(" · "); setChosenSummary({ id: horse.id, name: nm, meta: mt, sex: horse.sex_desc }); onResolvedName?.(horse.id, nm); setPick({ ...pick, horse_id: String(horse.id) }); setQuery(""); setResults(null); }}>
              <b dir="auto">{locale === "fa" && horse.name_native ? horse.name_native : horse.name_latin ?? horse.name_native}</b>
              <span className="parent-result-meta">
                <span className={`parent-sex-badge is-${sxClass}`}>{localizedSexLabel(horse.sex_desc, locale)}</span>
                <small dir="ltr">#{fmtId(horse.id)}{horse.birth_year ? ` · ${fmtId(horse.birth_year)}` : ""}</small>
              </span>
            </button>
          </li>;
        })}
      </ul>}
      {results != null && results.length === 0 && !searching && <small className="submission-lookup-status">{includeUnknownSex ? L("No registry horse matches — you can record the parent as an unresolved source assertion instead.", "هیچ اسبی در سامانه مطابقت ندارد — می‌توانید والد را به‌عنوان استناد منبع نامشخص ثبت کنید.") : L("No eligible match found. If the horse's sex is missing in legacy records, enable 'Include horses with unknown sex' above.", "مورد منطبق با جنسیت یافت نشد. اگر جنسیت اسب در اطلاعات قدیمی ثبت نشده، گزینه «نمایش موارد با جنسیت نامشخص» را فعال کنید.")}</small>}
      <label className="submission-native-toggle">{L("Or enter the registry number directly", "یا شماره ثبت را مستقیم وارد کنید")}</label>
      <input inputMode="numeric" dir="ltr" aria-label={label === "father" ? L("Sire internal horse ID", "شناسه داخلی پدر") : L("Dam internal horse ID", "شناسه داخلی مادر")} placeholder={L("Internal horse ID", "شناسه داخلی اسب")} value={manualId} onChange={event => setManualId(digitsOnly(event.target.value))} />
      <button type="button" disabled={!Number.isSafeInteger(Number(manualId)) || Number(manualId) <= 0} onClick={() => { setPick({ ...pick, horse_id: manualId }); setManualId(""); }}>{L("Use this ID", "انتخاب این شناسه")}</button>
      <WorkbenchLink href="/browse" onClick={(event) => { event.preventDefault(); navigate("/browse"); }}>{L("Explore the registry", "مشاهده فهرست اسب‌ها")}</WorkbenchLink>
    </>}
  </div>;
}
