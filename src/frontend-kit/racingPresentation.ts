import type { RacingRaceRecord, RacingResultRecord } from "../contracts/platform";
import { toSolarHijri } from "../registry/dates";

export type RacingLocale = "en" | "fa";
export type RacingCalendar = "jalali" | "greg";
export const raceDigits = (text: string | number, locale: RacingLocale) =>
  locale === "fa" ? String(text).replace(/\d/g, digit => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]!) : String(text);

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
export function finishPosition(row: Pick<RacingResultRecord, "is_run" | "rank">): number | null {
  return startStatus(row) === "started" ? raceInteger(row.rank) : null;
}
export function formatFinishTime(row: Pick<RacingResultRecord, "is_run" | "time_s" | "data_origin">, locale: RacingLocale): string | null {
  if (startStatus(row) !== "started" || !/^scrape:asbdavani\.app\/\d{4}-\d{2}$/.test(row.data_origin ?? "")) return null;
  // The Asbdavani archive import stores integer milliseconds in legacy time_s
  // (e.g. 87764 = 1:27.764). Other origins need an explicit unit contract.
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
  Partial<Pick<RacingRaceRecord, "week_number" | "week_name" | "race_name" | "condition_name">>;

export function raceContext(row: RaceContext, locale: RacingLocale, calendar?: RacingCalendar) {
  const fa = locale === "fa";
  const label = (value?: string | null) => {
    const s = value?.trim() ?? "";
    return /[\p{L}]/u.test(s) && !/^[A-Z\d_]+$/.test(s) ? raceDigits(s, locale) : "";
  };
  const seasonKey = (row.season ?? "").trim().toUpperCase();
  const seasons: Record<string, [string, string]> = { SPRING: ["Spring", "بهار"], SUMMER: ["Summer", "تابستان"], FALL: ["Autumn", "پاییز"], AUTUMN: ["Autumn", "پاییز"], WINTER: ["Winter", "زمستان"] };
  const season = seasons[seasonKey]?.[fa ? 1 : 0] || label(row.season);
  const week = raceInteger(row.week_number), round = raceInteger(row.round_no);
  const location = label(row.location);
  const meeting = week === null ? label(row.week_name) : `${fa ? "هفته" : "Week"} ${raceDigits(week, locale)}`;
  const roundLabel = round === null ? "" : `${fa ? "دور" : "Round"} ${raceDigits(round, locale)}`;
  const distance = raceInteger(row.distance_m);
  // Prefer the named class/conditions from the source, not an internal enum.
  const title = label(row.race_name);
  const plan = label(row.plan_name);
  const className = [title, plan].filter((s, i, a) => s && a.indexOf(s) === i).join(" · ") ||
    (/^MAIDEN(?:_|$)/.test(row.condition_name ?? "") ? (fa ? "مبتدی / نبرده" : "Maiden") : "");
  return {
    meeting: [location, meeting, roundLabel, season].filter(Boolean).join(" · "),
    className,
    distance: distance === null ? null : `${raceDigits(distance, locale)} ${fa ? "متر" : "m"}`,
    date: raceMeetingDate(row.week_date, locale, calendar),
  };
}
