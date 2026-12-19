/**
 * Shared bilingual terminology for Iranian equestrian competitions and horse
 * racing, aligned with FEIRI (فدراسیون سوارکاری جمهوری اسلامی ایران) and
 * Iranian racing archive conventions (asbdavani.app / sheyhe.com).
 *
 * Single source of truth for Heritage, Modern Horse, EquiData Elite,
 * Federation Classic, Retro Astra and shared racing record views.
 */

export type SportLocale = "en" | "fa";
type LabelPair = readonly [en: string, fa: string];

function pick(pair: LabelPair | undefined, locale: SportLocale): string | null {
  if (!pair) return null;
  return locale === "fa" ? pair[1] : pair[0];
}

function keyOf(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

export function normalizePersianText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKC")
    .replace(/\u064A/g, "\u06CC") // ي -> ی
    .replace(/\u0643/g, "\u06A9") // ك -> ک
    .replace(/\u200c\s+/g, "\u200c") // "آق‌ قلا" -> "آق‌قلا"
    .replace(/\s+\u200c/g, "\u200c")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatSportDigits(value: string | number, locale: SportLocale): string {
  return locale === "fa"
    ? String(value).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!)
    : String(value);
}

/** Standard FEIRI / Iranian equestrian discipline labels. */
export const COMPETITION_DISCIPLINE_LABELS: Record<string, LabelPair> = {
  show_jumping: ["Show jumping", "پرش با اسب"],
  jumping: ["Show jumping", "پرش با اسب"],
  dressage: ["Dressage", "درساژ"],
  endurance: ["Endurance", "استقامت"],
  racing: ["Horse racing", "اسب‌دوانی (کورس)"],
  eventing: ["Eventing", "سه‌روزه (اونتینگ)"],
  halter: ["Beauty show (halter)", "جشنواره زیبایی (هالتر)"],
  showing: ["Beauty show (halter)", "جشنواره زیبایی (هالتر)"],
  freestyle: ["Freestyle", "نمایش آزاد"],
  polo: ["Polo", "چوگان"],
};

export function competitionDisciplineLabel(value: string | null | undefined, locale: SportLocale): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  return pick(COMPETITION_DISCIPLINE_LABELS[raw.toLowerCase()], locale) ?? raw;
}

/** Standard event tier labels. */
export const COMPETITION_TIER_LABELS: Record<string, LabelPair> = {
  local: ["Local", "محلی"],
  regional: ["Regional", "استانی"],
  national: ["National", "کشوری"],
  international: ["International", "بین‌المللی"],
};

export function competitionTierLabel(value: string | null | undefined, locale: SportLocale): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  return pick(COMPETITION_TIER_LABELS[raw.toLowerCase()], locale) ?? raw;
}

/** Racing status labels (asbdavani archive enums). */
export const RACING_STATUS_LABELS: Record<string, LabelPair> = {
  DONE: ["Finalized", "نهایی"],
  FINAL: ["Finalized", "نهایی"],
  FINISHED: ["Finalized", "نهایی"],
  PUBLISHING: ["Publishing / pending results", "در حال انتشار / منتظر نتیجه"],
  SCHEDULED: ["Scheduled", "برنامه‌ریزی‌شده"],
  UPCOMING: ["Upcoming", "پیش رو"],
  PENDING: ["Pending", "در انتظار تأیید"],
  DRAFT: ["Draft", "پیش‌نویس"],
  LIVE: ["In progress", "در حال برگزاری"],
  CANCELLED: ["Cancelled", "لغوشده"],
  CANCELED: ["Cancelled", "لغوشده"],
};

export function racingStatusLabel(value: string | null | undefined, locale: SportLocale): string | null {
  return pick(RACING_STATUS_LABELS[keyOf(value)], locale);
}

/** Racing seasons. */
export const RACING_SEASON_LABELS: Record<string, LabelPair> = {
  SPRING: ["Spring", "بهار"],
  SUMMER: ["Summer", "تابستان"],
  FALL: ["Autumn", "پاییز"],
  AUTUMN: ["Autumn", "پاییز"],
  WINTER: ["Winter", "زمستان"],
};

export function racingSeasonLabel(value: string | null | undefined, locale: SportLocale): string | null {
  return pick(RACING_SEASON_LABELS[keyOf(value)], locale);
}

/** Racing bloodline group labels (note upstream typo THORUGHBREAD). */
export const RACING_BLOOD_LABELS: Record<string, LabelPair> = {
  ARAB: ["Arabian", "عرب"],
  ARABIAN: ["Arabian", "عرب"],
  TURKMEN: ["Turkoman", "ترکمن"],
  TURKOMAN: ["Turkoman", "ترکمن"],
  DOKHOON: ["Dokhoon (crossbred)", "دوخون"],
  THOROUGHBRED: ["Thoroughbred", "تروبرد"],
  THOROUGHBREAD: ["Thoroughbred", "تروبرد"],
  THORUGHBREAD: ["Thoroughbred", "تروبرد"],
};

export function racingBloodLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const k = keyOf(value);
  if (!k || k === "UNKNOWN") return null;
  return pick(RACING_BLOOD_LABELS[k], locale);
}

/** Arabian sub-breed / lineage categories used in Iranian racing. */
export const RACING_BREED_LABELS: Record<string, LabelPair> = {
  KHALES: ["Pure Iranian", "خالص ایرانی"],
  PURE_IRANIAN: ["Pure Iranian", "خالص ایرانی"],
  YEK_SAR: ["Half-imported (Yek-Sar)", "یک‌سر (خون وارداتی)"],
  DO_SAR: ["Imported-line (Do-Sar)", "دوسر (خون وارداتی)"],
};

export function racingBreedLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const k = keyOf(value);
  if (!k || k === "UNKNOWN") return null;
  return pick(RACING_BREED_LABELS[k], locale);
}

/** Age classes in Iranian horse racing. */
export const RACING_AGE_CLASS_LABELS: Record<string, LabelPair> = {
  ONLY_2YO: ["2-year-olds", "۲ ساله"],
  ONLY_3YO: ["3-year-olds", "۳ ساله"],
  ONLY_4YO: ["4-year-olds", "۴ ساله"],
  FREE_UPPER_3YO: ["3 years & older", "۳ سال به بالا"],
  FREE_UPPER_4YO: ["4 years & older", "۴ سال به بالا"],
};

export function racingAgeClassLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const k = keyOf(value);
  if (!k || k === "UNKNOWN") return null;
  return pick(RACING_AGE_CLASS_LABELS[k], locale);
}

/** Race condition / class types (note upstream typo RESTRIKATED). */
export const RACING_CONDITION_TYPE_LABELS: Record<string, LabelPair> = {
  HANDICAP: ["Handicap", "هندیکپ (امتیازی)"],
  RATED_CONDITION: ["Rated conditions", "ریتد کاندیشن"],
  CONDITION_STAKES: ["Condition stakes", "کاندیشن استیک (شرطی ویژه)"],
  MAIDEN: ["Maiden", "میدن / نبرده"],
  SCORE_BASE_0: ["Maiden / novice (0 pts)", "مبتدی / نبرده (صفر امتیاز)"],
  SCORE_BASE_0_6: ["Novice (0–6 pts)", "مبتدی (۰ تا ۶ امتیاز)"],
  SCORE_BASE_0_RUNNER: ["Maiden runner", "نبرده / مبتدی"],
  WINNER: ["Winners", "برنده"],
  RESTRICTED: ["Restricted", "محدود (مشروط)"],
  RESTRIKATED: ["Restricted", "محدود (مشروط)"],
};

export function racingConditionTypeLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const k = keyOf(value);
  if (!k || k === "UNKNOWN") return null;
  return pick(RACING_CONDITION_TYPE_LABELS[k], locale);
}

/** Normalize well-known venue/location quirks from imported race names. */
export function normalizeRaceLocation(value: string | null | undefined, locale: SportLocale): string {
  const normalized = normalizePersianText(value);
  if (!normalized) return "";
  if (locale === "en") {
    const map: Record<string, string> = {
      "گنبدکاووس": "Gonbad-e Kavus",
      "گنبد کاووس": "Gonbad-e Kavus",
      "گنبد": "Gonbad-e Kavus",
      "آق‌قلا": "Aq Qala",
      "آق قلا": "Aq Qala",
      "بندرترکمن": "Bandar Torkaman",
      "بندر ترکمن": "Bandar Torkaman",
      "یزد": "Yazd",
      "تهران": "Tehran",
    };
    return map[normalized] ?? normalized;
  }
  return normalized.replace("گنبد کاووس", "گنبدکاووس").replace("بندر ترکمن", "بندرترکمن").replace("آق قلا", "آق‌قلا");
}

/**
 * Fallback parser for imported rows where location / week_number are NULL
 * and embedded inside week_name (e.g. "هفته 2 گنبدکاووس 1405").
 */
export function parseWeekNameFallback(weekName: string | null | undefined): {
  weekNumber: number | null;
  location: string | null;
  year: number | null;
} {
  const raw = normalizePersianText(weekName)
    .replace(/[۰-۹]/g, ch => String("۰۱۲۳۴۵۶۷۸۹".indexOf(ch)))
    .replace(/[٠-٩]/g, ch => String("٠١٢٣٤٥٦٧٨٩".indexOf(ch)));
  const match = raw.match(/^هفته\s*(\d{1,2})\s+(.+?)\s+(1[34]\d{2})$/);
  if (!match) return { weekNumber: null, location: null, year: null };
  return {
    weekNumber: Number(match[1]),
    location: match[2]!.trim() || null,
    year: Number(match[3]),
  };
}

/** Known Iranian race tracks for filter dropdowns. */
export const KNOWN_RACING_LOCATIONS: ReadonlyArray<{ value: string; en: string; fa: string }> = [
  { value: "گنبدکاووس", en: "Gonbad-e Kavus", fa: "گنبدکاووس" },
  { value: "آق‌ قلا", en: "Aq Qala", fa: "آق‌قلا" },
  { value: "بندرترکمن", en: "Bandar Torkaman", fa: "بندرترکمن" },
  { value: "یزد", en: "Yazd", fa: "یزد" },
  { value: "تهران", en: "Tehran", fa: "تهران" },
];

export interface ParsedPrizeEntry {
  rank: number;
  amount: number;
}

/** Parse the JSON prizes column (stored in Tomans in Iranian asbdavani cards). */
export function parseRacePrizes(prizesJson: string | null | undefined): ParsedPrizeEntry[] {
  if (!prizesJson) return [];
  try {
    const parsed = JSON.parse(prizesJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(item => ({
        rank: Number(item?.rank),
        amount: Number(item?.prize),
      }))
      .filter(entry => Number.isInteger(entry.rank) && entry.rank > 0 && Number.isFinite(entry.amount) && entry.amount > 0)
      .sort((a, b) => a.rank - b.rank);
  } catch {
    return [];
  }
}

export function formatPrizeToman(amount: number, locale: SportLocale): string {
  const formatted = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US").format(Math.round(amount));
  return locale === "fa" ? `${formatted} تومان` : `${formatted} Tomans`;
}
