import type { RacingRaceRecord, RacingResultRecord } from "../contracts/platform";
import { toSolarHijri } from "../registry/dates";
import {
  formatPrizeToman,
  formatSportDigits,
  normalizeRaceLocation,
  parseRacePrizes,
  parseWeekNameFallback,
  racingAgeClassLabel,
  racingBloodLabel,
  racingBreedLabel,
  racingConditionTypeLabel,
  racingGoingLabel,
  racingSeasonLabel,
  racingSexLabel,
  racingStatusLabel,
  racingSurfaceLabel,
} from "./racingLabels";

export type RacingLocale = "en" | "fa" | "ar" | "fr";
export type RacingCalendar = "jalali" | "greg";

export const raceDigits = (text: string | number, locale: RacingLocale) => formatSportDigits(text, locale);

// D1 returns NUMERIC as a number; the PostgreSQL reader can return a decimal
// string. Do not coerce blanks/booleans to zero, and never infer a time unit
// from the size of a value.
export function raceNumber(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value.trim()))) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function raceInteger(value: unknown): number | null {
  const n = raceNumber(value);
  return n !== null && Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function startStatus(row: Pick<RacingResultRecord, "is_run">) {
  const flag = raceNumber(row.is_run);
  return flag === 1 ? "started" : flag === 0 ? "non_runner" : "unconfirmed";
}

/** True when an is_run=1 archive entry belongs to a pending/unfinalized race card
 *  (no finish rank, zero/missing time, and zero/missing carried weight). */
export function isPendingResult(row: Pick<RacingResultRecord, "is_run" | "rank" | "time_s" | "carried_weight" | "race_status">): boolean {
  if (startStatus(row) !== "started") return false;
  if (row.race_status && row.race_status.trim().toUpperCase() === "PUBLISHING") {
    return finishPosition(row) === null && raceInteger(row.time_s) === null;
  }
  const hasRank = finishPosition(row) !== null;
  const hasTime = raceInteger(row.time_s) !== null;
  const hasCarried = (raceNumber(row.carried_weight) ?? 0) > 0;
  return !hasRank && !hasTime && !hasCarried;
}

export function finishPosition(row: Pick<RacingResultRecord, "is_run" | "rank">): number | null {
  return startStatus(row) === "started" ? raceInteger(row.rank) : null;
}

const ASBDAVANI_MS_ORIGIN_RE = /^(?:scrape:asbdavani\.app\/\d{4}-\d{2}|asbdavani:\d{4}-\d{2}-\d{2})$/;

export function formatFinishTime(row: Pick<RacingResultRecord, "is_run" | "time_s" | "data_origin">, locale: RacingLocale): string | null {
  if (startStatus(row) !== "started" || !ASBDAVANI_MS_ORIGIN_RE.test(row.data_origin ?? "")) return null;
  // Both Asbdavani archive imports (scrape:asbdavani.app/YYYY-MM and
  // asbdavani:YYYY-MM-DD) store integer milliseconds in legacy time_s
  // (e.g. 87764 = 1:27.764, 75519 = 1:15.519). Other origins need an explicit unit contract.
  const ms = raceInteger(row.time_s);
  if (ms === null) return null;
  return raceDigits(`${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`, locale);
}

/** This is the archive's meeting date, not a re-derived racecard local date.
 * Convert the stored date portion without a guessed offset or weekday. */
export function raceMeetingDate(value: string | null, locale: RacingLocale, calendar: RacingCalendar = locale === "fa" ? "jalali" : "greg"): { iso: string; text: string } | null {
  const iso = value?.slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number(iso.slice(0, 4)) < 1800 || Number(iso.slice(0, 4)) > 2200) return null;
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== iso) return null;
  if (calendar === "greg") return { iso, text: raceDigits(iso, locale) };
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const { jy, jm, jd } = toSolarHijri(y, m, d);
  return { iso, text: raceDigits(`${jy}/${String(jm).padStart(2, "0")}/${String(jd).padStart(2, "0")}`, locale) };
}

export type RaceContext = Pick<RacingResultRecord, "location" | "season" | "week_date" | "round_no" | "plan_name" | "distance_m"> &
  Partial<Pick<RacingRaceRecord, "week_number" | "week_name" | "race_name" | "condition_name" | "status" | "age_class" | "blood" | "breed" | "condition_type" | "prize_name" | "prizes" | "surface" | "going" | "start_time">> &
  { race_status?: string | null };

export function raceContext(row: RaceContext, locale: RacingLocale, calendar?: RacingCalendar) {
  const weekWord = locale === "fa" ? "هفته" : locale === "ar" ? "الأسبوع" : locale === "fr" ? "Semaine" : "Week";
  const roundWord = locale === "fa" ? "دور" : locale === "ar" ? "الشوط" : locale === "fr" ? "Course" : "Round";
  const maidenWord = locale === "fa" ? "مبتدی / نبرده" : locale === "ar" ? "ميدن (لم يفز)" : locale === "fr" ? "Maiden" : "Maiden";
  const meterUnit = locale === "fa" ? "متر" : locale === "ar" ? "م" : "m";
  const label = (value?: string | null) => {
    const s = value?.trim() ?? "";
    return /[\p{L}]/u.test(s) && !/^[A-Z\d_]+$/.test(s) ? raceDigits(s, locale) : "";
  };
  const fallback = (!row.location || raceInteger(row.week_number) === null) ? parseWeekNameFallback(row.week_name) : { weekNumber: null, location: null, year: null };
  const season = racingSeasonLabel(row.season, locale) || label(row.season);
  const week = raceInteger(row.week_number) ?? fallback.weekNumber;
  const round = raceInteger(row.round_no);
  const rawLocation = label(row.location) || label(fallback.location);
  const location = rawLocation ? normalizeRaceLocation(rawLocation, locale) : "";
  const meeting = week === null ? label(row.week_name) : `${weekWord} ${raceDigits(week, locale)}`;
  const roundLabel = round === null ? "" : `${roundWord} ${raceDigits(round, locale)}`;
  const distance = raceInteger(row.distance_m);
  // Prefer the named class/conditions from the source, not an internal enum.
  const title = label(row.race_name);
  const plan = label(row.plan_name);
  const conditionFallback = racingConditionTypeLabel(row.condition_type, locale)
    || (/^MAIDEN(?:_|$)/.test(row.condition_name ?? "") ? maidenWord : "");
  const className = [title, plan].filter((s, i, a) => s && a.indexOf(s) === i).join(" · ") || conditionFallback;
  return {
    meeting: [location, meeting, roundLabel, season].filter(Boolean).join(" · "),
    className,
    distance: distance === null ? null : `${raceDigits(distance, locale)} ${meterUnit}`,
    date: raceMeetingDate(row.week_date, locale, calendar),
  };
}

export interface RaceBadge {
  key: string;
  label: string;
  tone?: "neutral" | "status-done" | "status-pending" | "status-cancelled";
}

/** Translated classification badges (never raw English archive enums). */
export function raceBadges(row: RaceContext, locale: RacingLocale): RaceBadge[] {
  const badges: RaceBadge[] = [];
  const rawStatus = (row.status ?? row.race_status ?? "").trim().toUpperCase();
  const statusText = racingStatusLabel(rawStatus, locale);
  if (statusText) {
    const tone = rawStatus === "DONE" || rawStatus === "FINAL" || rawStatus === "FINISHED"
      ? "status-done"
      : rawStatus === "CANCELLED" || rawStatus === "CANCELED"
        ? "status-cancelled"
        : "status-pending";
    badges.push({ key: "status", label: statusText, tone });
  }
  const blood = racingBloodLabel(row.blood, locale);
  if (blood) badges.push({ key: "blood", label: blood });
  const breed = racingBreedLabel(row.breed, locale);
  if (breed) badges.push({ key: "breed", label: breed });
  const age = racingAgeClassLabel(row.age_class, locale);
  if (age) badges.push({ key: "age", label: age });
  const condition = racingConditionTypeLabel(row.condition_type, locale);
  if (condition) badges.push({ key: "condition", label: condition });
  const surface = racingSurfaceLabel(row.surface, locale);
  if (surface) badges.push({ key: "surface", label: surface });
  const going = racingGoingLabel(row.going, locale);
  if (going) badges.push({ key: "going", label: going });
  if (row.start_time && /^\d{1,2}:\d{2}/.test(row.start_time.trim())) {
    badges.push({ key: "start_time", label: raceDigits(row.start_time.trim().slice(0, 5), locale) });
  }
  return badges;
}

/** Clean formatted prize summary (Tomans) for race cards when available. */
export function racePrizeSummary(prizesJson: string | null | undefined, locale: RacingLocale): string | null {
  const entries = parseRacePrizes(prizesJson);
  if (!entries.length) return null;
  const first = entries.find(e => e.rank === 1);
  if (!first) return null;
  const formatted = formatPrizeToman(first.amount, locale);
  if (locale === "fa") return `جایزه نفر اول: ${formatted}`;
  if (locale === "ar") return `جائزة المركز الأول: ${formatted}`;
  if (locale === "fr") return `1er prix : ${formatted}`;
  return `1st prize: ${formatted}`;
}

/** Compact pedigree line from source-reported sire/dam names (never fabricated links). */
export function runnerPedigreeSummary(row: Pick<RacingResultRecord, "sire_name" | "dam_name">): string | null {
  const sire = row.sire_name?.trim() || "";
  const dam = row.dam_name?.trim() || "";
  if (!sire && !dam) return null;
  if (sire && dam) return `${sire} × ${dam}`;
  return sire || dam;
}

/** Compact runner sex + birth-year line (e.g. "Colt · 2023" / "کره نر · ۱۴۰۲"). */
export function runnerProfileMeta(row: Pick<RacingResultRecord, "horse_sex" | "horse_birthdate">, locale: RacingLocale, calendar?: RacingCalendar): string | null {
  const sex = racingSexLabel(row.horse_sex, locale);
  const rawDate = row.horse_birthdate?.trim() ?? "";
  let year: string | null = null;
  const fullDate = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? raceMeetingDate(rawDate, locale, calendar) : null;
  if (fullDate) {
    year = fullDate.text.slice(0, 4);
  } else if (/^(1[34]\d{2}|[12]\d{3})$/.test(rawDate)) {
    year = raceDigits(rawDate, locale);
  }
  const parts = [sex, year].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Compact career form line from source snapshot (`starts: W-2nd-3rd`, e.g. `12: 3-2-1`). */
export function runnerCareerSummary(row: Pick<RacingResultRecord, "horse_starts" | "horse_p1" | "horse_p2" | "horse_p3">, locale: RacingLocale): string | null {
  const starts = raceNumber(row.horse_starts);
  if (starts === null || starts <= 0) return null;
  const p1 = raceNumber(row.horse_p1) ?? 0;
  const p2 = raceNumber(row.horse_p2) ?? 0;
  const p3 = raceNumber(row.horse_p3) ?? 0;
  const stats = `${raceDigits(p1, locale)}-${raceDigits(p2, locale)}-${raceDigits(p3, locale)}`;
  return `${raceDigits(starts, locale)}: ${stats}`;
}

/** Only allow explicit https:// replay URLs (never javascript:, data:, or plain http:). */
export function safeExternalMediaUrl(url: string | null | undefined): string | null {
  const raw = (url ?? "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}
