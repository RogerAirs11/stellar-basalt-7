import { toGregorian, type CalendarSystem, type DatePrecision } from "./dates";

export type HorseSexClass = "male" | "female" | "gelding" | "unknown";
export type ParentSearchSex = "male" | "female";

export const FOALING_MIN_DAYS = 330; // ~11 months (equine gestation ≈ 330–345 days)
export const FOALING_MIN_MONTHS = 11;

export function classifyHorseSex(sexDesc?: string | null): HorseSexClass {
  const s = (sexDesc ?? "").trim().toLowerCase();
  if (!s) return "unknown";
  if (s.includes("geld") || s.includes("اخته")) return "gelding";
  // Check female markers BEFORE "male" because "female" contains "male".
  if (
    s.includes("female") ||
    s.includes("filly") ||
    s.includes("mare") ||
    s.includes("مادیان") ||
    s.includes("ماده")
  ) {
    return "female";
  }
  if (
    s.includes("stallion") ||
    s.includes("colt") ||
    s.includes("male") ||
    s.includes("نریان") ||
    s.includes("سیلمی") ||
    s === "نر"
  ) {
    return "male";
  }
  return "unknown";
}

export function isEligibleParentSex(
  sexDesc: string | null | undefined,
  role: "father" | "mother",
  includeUnknown = false,
): boolean {
  const cls = classifyHorseSex(sexDesc);
  if (role === "father") return cls === "male" || (includeUnknown && cls === "unknown");
  return cls === "female" || (includeUnknown && cls === "unknown");
}

export function localizedSexLabel(sexDesc: string | null | undefined, locale: string): string {
  const cls = classifyHorseSex(sexDesc);
  const fa = locale === "fa";
  if (cls === "male") {
    const raw = (sexDesc ?? "").trim().toLowerCase();
    if (raw.includes("stallion") || raw.includes("سیلمی")) return fa ? "سیلمی" : "Stallion";
    if (raw.includes("colt")) return fa ? "نریان" : "Colt";
    return fa ? "نریان / سیلمی" : "Male";
  }
  if (cls === "female") {
    const raw = (sexDesc ?? "").trim().toLowerCase();
    if (raw.includes("mare")) return fa ? "مادیان" : "Mare";
    if (raw.includes("filly")) return fa ? "مادیان" : "Filly";
    return fa ? "مادیان" : "Female";
  }
  if (cls === "gelding") return fa ? "اخته" : "Gelding";
  const trimmed = (sexDesc ?? "").trim();
  return trimmed || (fa ? "نامشخص" : "Unknown");
}

/**
 * Returns a portable SQL predicate (works identically on Postgres & SQLite/D1)
 * filtering rows by breeding parent sex eligibility.
 */
export function parentSexSqlPredicate(
  columnExpr: string,
  sex: ParentSearchSex,
  includeUnknown = false,
): string {
  const lower = `lower(COALESCE(${columnExpr}, ''))`;
  const notGelding = `${lower} NOT LIKE '%geld%' AND ${lower} NOT LIKE '%اخته%'`;
  const notFemale = `${lower} NOT LIKE '%female%' AND ${lower} NOT LIKE '%filly%' AND ${lower} NOT LIKE '%mare%' AND ${lower} NOT LIKE '%مادیان%' AND ${lower} NOT LIKE '%ماده%'`;
  const maleCore = `((${lower} LIKE '%colt%' OR ${lower} LIKE '%stallion%' OR ${lower} LIKE '%نریان%' OR ${lower} LIKE '%سیلمی%' OR (${lower} LIKE '%male%' AND ${lower} NOT LIKE '%female%') OR trim(COALESCE(${columnExpr}, '')) = 'نر') AND ${notGelding} AND ${notFemale})`;
  const femaleCore = `((${lower} LIKE '%filly%' OR ${lower} LIKE '%mare%' OR ${lower} LIKE '%female%' OR ${lower} LIKE '%مادیان%' OR ${lower} LIKE '%ماده%') AND ${notGelding})`;
  const core = sex === "male" ? maleCore : femaleCore;
  if (!includeUnknown) return core;
  return `(${core} OR trim(COALESCE(${columnExpr}, '')) = '')`;
}

export interface FoalingDateInput {
  birth_year?: number | null;
  birth_date_value?: string | null;
  birth_date_precision?: DatePrecision | string | null;
  birth_date_calendar?: CalendarSystem | string | null;
}

export interface DamFoalSummary extends FoalingDateInput {
  id: number;
  name_latin: string | null;
  name_native: string | null;
  sex_desc?: string | null;
}

export interface DamFoalingConflict {
  foal_id: number;
  name_latin: string | null;
  name_native: string | null;
  sex_desc: string | null;
  birth_year: number | null;
  birth_date_value: string | null;
  birth_date_precision: string | null;
  birth_date_calendar: string | null;
  reason: "interval_days" | "interval_months" | "same_year";
  gap_days: number | null;
  gap_months: number | null;
}

interface NormalizedDate {
  precision: "day" | "month" | "year" | "none";
  gy: number | null;
  gm: number | null;
  gd: number | null;
  epochDay: number | null;
  monthIndex: number | null;
}

function normalizeFoalingDate(input: FoalingDateInput): NormalizedDate {
  const cal = input.birth_date_calendar === "solar_hijri" ? "solar_hijri" : "gregorian";
  const rawVal = (input.birth_date_value ?? "").trim();
  const prec = input.birth_date_precision === "day" || input.birth_date_precision === "month" || input.birth_date_precision === "year"
    ? input.birth_date_precision
    : null;

  const ymd = rawVal.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd && (!prec || prec === "day")) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (y >= 1000 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const g = cal === "solar_hijri" ? toGregorian(y, m, d) : { gy: y, gm: m, gd: d };
      const utc = Date.UTC(g.gy, g.gm - 1, g.gd);
      if (Number.isFinite(utc)) {
        return {
          precision: "day",
          gy: g.gy,
          gm: g.gm,
          gd: g.gd,
          epochDay: Math.round(utc / 86_400_000),
          monthIndex: g.gy * 12 + (g.gm - 1),
        };
      }
    }
  }

  const ym = rawVal.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ym && (!prec || prec === "month" || prec === "day")) {
    const y = Number(ym[1]);
    const m = Number(ym[2]);
    if (y >= 1000 && m >= 1 && m <= 12) {
      const g = cal === "solar_hijri" ? toGregorian(y, m, 15) : { gy: y, gm: m, gd: 15 };
      return {
        precision: "month",
        gy: g.gy,
        gm: g.gm,
        gd: null,
        epochDay: null,
        monthIndex: g.gy * 12 + (g.gm - 1),
      };
    }
  }

  const yOnly = rawVal.match(/^(\d{4})$/);
  if (yOnly) {
    const y = Number(yOnly[1]);
    if (y >= 1000) {
      const gy = cal === "solar_hijri" ? toGregorian(y, 6, 15).gy : y;
      return { precision: "year", gy, gm: null, gd: null, epochDay: null, monthIndex: null };
    }
  }

  if (typeof input.birth_year === "number" && Number.isFinite(input.birth_year) && input.birth_year >= 1000) {
    return { precision: "year", gy: Math.trunc(input.birth_year), gm: null, gd: null, epochDay: null, monthIndex: null };
  }

  return { precision: "none", gy: null, gm: null, gd: null, epochDay: null, monthIndex: null };
}

export function evaluateDamFoalingInterval(
  candidate: FoalingDateInput,
  existingFoals: DamFoalSummary[],
  excludeHorseId?: number | null,
): DamFoalingConflict[] {
  const cand = normalizeFoalingDate(candidate);
  if (cand.precision === "none") return [];

  const conflicts: DamFoalingConflict[] = [];
  for (const foal of existingFoals) {
    if (excludeHorseId != null && foal.id === excludeHorseId) continue;
    const other = normalizeFoalingDate(foal);
    if (other.precision === "none") continue;

    if (cand.precision === "day" && other.precision === "day" && cand.epochDay != null && other.epochDay != null) {
      const gapDays = Math.abs(cand.epochDay - other.epochDay);
      if (gapDays < FOALING_MIN_DAYS) {
        conflicts.push({
          foal_id: foal.id,
          name_latin: foal.name_latin ?? null,
          name_native: foal.name_native ?? null,
          sex_desc: foal.sex_desc ?? null,
          birth_year: foal.birth_year ?? other.gy,
          birth_date_value: foal.birth_date_value ?? null,
          birth_date_precision: foal.birth_date_precision ?? null,
          birth_date_calendar: foal.birth_date_calendar ?? null,
          reason: "interval_days",
          gap_days: gapDays,
          gap_months: Math.round((gapDays / 30.4375) * 10) / 10,
        });
      }
      continue;
    }

    if (
      (cand.precision === "day" || cand.precision === "month") &&
      (other.precision === "day" || other.precision === "month") &&
      cand.monthIndex != null &&
      other.monthIndex != null
    ) {
      const gapMonths = Math.abs(cand.monthIndex - other.monthIndex);
      if (gapMonths < FOALING_MIN_MONTHS) {
        conflicts.push({
          foal_id: foal.id,
          name_latin: foal.name_latin ?? null,
          name_native: foal.name_native ?? null,
          sex_desc: foal.sex_desc ?? null,
          birth_year: foal.birth_year ?? other.gy,
          birth_date_value: foal.birth_date_value ?? null,
          birth_date_precision: foal.birth_date_precision ?? null,
          birth_date_calendar: foal.birth_date_calendar ?? null,
          reason: "interval_months",
          gap_days: null,
          gap_months: gapMonths,
        });
      }
      continue;
    }

    if (cand.gy != null && other.gy != null && cand.gy === other.gy) {
      conflicts.push({
        foal_id: foal.id,
        name_latin: foal.name_latin ?? null,
        name_native: foal.name_native ?? null,
        sex_desc: foal.sex_desc ?? null,
        birth_year: foal.birth_year ?? other.gy,
        birth_date_value: foal.birth_date_value ?? null,
        birth_date_precision: foal.birth_date_precision ?? null,
        birth_date_calendar: foal.birth_date_calendar ?? null,
        reason: "same_year",
        gap_days: null,
        gap_months: null,
      });
    }
  }

  return conflicts.sort((a, b) => {
    const rank = (c: DamFoalingConflict) => (c.reason === "interval_days" ? 0 : c.reason === "interval_months" ? 1 : 2);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return (a.gap_days ?? a.gap_months ?? 9999) - (b.gap_days ?? b.gap_months ?? 9999) || a.foal_id - b.foal_id;
  });
}
