/**
 * Shared 4-locale (en / fa / ar / fr) terminology for Iranian equestrian
 * competitions and horse racing, aligned with FEIRI (فدراسیون سوارکاری
 * جمهوری اسلامی ایران), Iranian racing archive conventions (asbdavani.app /
 * sheyhe.com), FEI, ECAHO, Racing Post, and Equibase.
 *
 * Single source of truth for Heritage, Modern Horse, EquiData Elite,
 * Federation Classic, Retro Astra and shared racing record views.
 */

export type SportLocale = "en" | "fa" | "ar" | "fr";
type LabelQuad = readonly [en: string, fa: string, ar: string, fr: string];

function pick(quad: LabelQuad | undefined, locale: SportLocale): string | null {
  if (!quad) return null;
  if (locale === "fa") return quad[1];
  if (locale === "ar") return quad[2];
  if (locale === "fr") return quad[3];
  return quad[0];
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
  if (locale === "fa") {
    return String(value).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!);
  }
  return String(value);
}

/** Standard FEIRI / FEI / ECAHO equestrian discipline labels. */
export const COMPETITION_DISCIPLINE_LABELS: Record<string, LabelQuad> = {
  show_jumping: ["Show jumping", "پرش با اسب", "قفز الحواجز", "Saut d’obstacles"],
  jumping: ["Show jumping", "پرش با اسب", "قفز الحواجز", "Saut d’obstacles"],
  dressage: ["Dressage", "درساژ", "الترويض", "Dressage"],
  endurance: ["Endurance", "استقامت", "القدرة والتحمّل", "Endurance"],
  racing: ["Horse racing", "اسب‌دوانی (کورس)", "سباقات الخيل", "Courses hippiques"],
  eventing: ["Eventing", "سه‌روزه (اونتینگ)", "المسابقة المتكاملة", "Concours complet"],
  halter: ["Beauty show (halter)", "جشنواره زیبایی (هالتر)", "عروض جمال الخيل", "Concours de modèles et allures"],
  showing: ["Beauty show (halter)", "جشنواره زیبایی (هالتر)", "عروض جمال الخيل", "Concours de modèles et allures"],
  freestyle: ["Freestyle", "نمایش آزاد", "الأداء الحر", "Reprise libre"],
  polo: ["Polo", "چوگان", "البولو", "Polo"],
};

export function competitionDisciplineLabel(value: string | null | undefined, locale: SportLocale): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  return pick(COMPETITION_DISCIPLINE_LABELS[raw.toLowerCase()], locale) ?? raw;
}

/** Standard event tier labels. */
export const COMPETITION_TIER_LABELS: Record<string, LabelQuad> = {
  local: ["Local", "محلی", "محلي", "Local"],
  regional: ["Regional", "استانی", "إقليمي", "Régional"],
  national: ["National", "کشوری", "وطني", "National"],
  international: ["International", "بین‌المللی", "دولي", "International"],
};

export function competitionTierLabel(value: string | null | undefined, locale: SportLocale): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  return pick(COMPETITION_TIER_LABELS[raw.toLowerCase()], locale) ?? raw;
}

/** Racing status labels (asbdavani archive enums). */
export const RACING_STATUS_LABELS: Record<string, LabelQuad> = {
  DONE: ["Finalized", "نهایی", "نهائي", "Définitif"],
  FINAL: ["Finalized", "نهایی", "نهائي", "Définitif"],
  FINISHED: ["Finalized", "نهایی", "نهائي", "Définitif"],
  PUBLISHING: ["Publishing / pending results", "در حال انتشار / منتظر نتیجه", "قيد النشر / بانتظار النتيجة", "En cours de publication"],
  SCHEDULED: ["Scheduled", "برنامه‌ریزی‌شده", "مجدول", "Programmé"],
  UPCOMING: ["Upcoming", "پیش رو", "قادم", "À venir"],
  PENDING: ["Pending", "در انتظار تأیید", "قيد الانتظار", "En attente"],
  DRAFT: ["Draft", "پیش‌نویس", "مسودة", "Brouillon"],
  LIVE: ["In progress", "در حال برگزاری", "جارٍ", "En cours"],
  CANCELLED: ["Cancelled", "لغوشده", "ملغى", "Annulé"],
  CANCELED: ["Cancelled", "لغوشده", "ملغى", "Annulé"],
};

export function racingStatusLabel(value: string | null | undefined, locale: SportLocale): string | null {
  return pick(RACING_STATUS_LABELS[keyOf(value)], locale);
}

/** Racing seasons. */
export const RACING_SEASON_LABELS: Record<string, LabelQuad> = {
  SPRING: ["Spring", "بهار", "الربيع", "Printemps"],
  SUMMER: ["Summer", "تابستان", "الصيف", "Été"],
  FALL: ["Autumn", "پاییز", "الخريف", "Automne"],
  AUTUMN: ["Autumn", "پاییز", "الخريف", "Automne"],
  WINTER: ["Winter", "زمستان", "الشتاء", "Hiver"],
};

export function racingSeasonLabel(value: string | null | undefined, locale: SportLocale): string | null {
  return pick(RACING_SEASON_LABELS[keyOf(value)], locale);
}

/** Racing bloodline group labels (handles standard spelling + upstream typos). */
export const RACING_BLOOD_LABELS: Record<string, LabelQuad> = {
  ARAB: ["Arabian", "عرب", "عربي", "Arabe"],
  ARABIAN: ["Arabian", "عرب", "عربي", "Arabe"],
  TURKMEN: ["Turkoman", "ترکمن", "تركماني", "Turcoman"],
  TURKOMAN: ["Turkoman", "ترکمن", "تركماني", "Turcoman"],
  DOKHOON: ["Dokhoon (crossbred)", "دوخون", "دوخون (مهجّن)", "Dokhoon (croisé)"],
  THOROUGHBRED: ["Thoroughbred", "تروبرد", "ثوروبريد", "Pur-sang"],
  THOROUGHBREAD: ["Thoroughbred", "تروبرد", "ثوروبريد", "Pur-sang"],
  THORUGHBREAD: ["Thoroughbred", "تروبرد", "ثوروبريد", "Pur-sang"],
};

export function racingBloodLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const k = keyOf(value);
  if (!k || k === "UNKNOWN") return null;
  return pick(RACING_BLOOD_LABELS[k], locale);
}

/** Arabian sub-breed / lineage categories used in Iranian racing. */
export const RACING_BREED_LABELS: Record<string, LabelQuad> = {
  KHALES: ["Pure Iranian", "خالص ایرانی", "إيراني أصيل (خالص)", "Pur iranien"],
  PURE_IRANIAN: ["Pure Iranian", "خالص ایرانی", "إيراني أصيل (خالص)", "Pur iranien"],
  YEK_SAR: ["Half-imported (Yek-Sar)", "یک‌سر (خون وارداتی)", "نصف مستورد (يك‌سر)", "Demi-importé (Yek-Sar)"],
  DO_SAR: ["Imported-line (Do-Sar)", "دوسر (خون وارداتی)", "خط مستورد (دو‌سر)", "Lignée importée (Do-Sar)"],
};

export function racingBreedLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const k = keyOf(value);
  if (!k || k === "UNKNOWN") return null;
  return pick(RACING_BREED_LABELS[k], locale);
}

/** Age classes in Iranian horse racing. */
export const RACING_AGE_CLASS_LABELS: Record<string, LabelQuad> = {
  ONLY_2YO: ["2-year-olds", "۲ ساله", "عمر سنتين", "2 ans"],
  ONLY_3YO: ["3-year-olds", "۳ ساله", "عمر 3 سنوات", "3 ans"],
  ONLY_4YO: ["4-year-olds", "۴ ساله", "عمر 4 سنوات", "4 ans"],
  FREE_UPPER_3YO: ["3 years & older", "۳ سال به بالا", "3 سنوات فأكثر", "3 ans et plus"],
  FREE_UPPER_4YO: ["4 years & older", "۴ سال به بالا", "4 سنوات فأكثر", "4 ans et plus"],
};

export function racingAgeClassLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const k = keyOf(value);
  if (!k || k === "UNKNOWN") return null;
  return pick(RACING_AGE_CLASS_LABELS[k], locale);
}

/** Race condition / class types (handles upstream typo RESTRIKATED). */
export const RACING_CONDITION_TYPE_LABELS: Record<string, LabelQuad> = {
  HANDICAP: ["Handicap", "هندیکپ (امتیازی)", "هانديكاب (تكافؤ)", "Handicap"],
  RATED_CONDITION: ["Rated conditions", "ریتد کاندیشن", "شروط مصنّفة", "Conditions à valeur"],
  CONDITION_STAKES: ["Condition stakes", "کاندیشن استیک (شرطی ویژه)", "شروط خاصة (ستيكس)", "Stakes à conditions"],
  MAIDEN: ["Maiden", "میدن / نبرده", "ميدن (لم يفز)", "Maiden"],
  SCORE_BASE_0: ["Maiden / novice (0 pts)", "مبتدی / نبرده (صفر امتیاز)", "مبتدئ (0 نقطة)", "Débutant (0 pt)"],
  SCORE_BASE_0_6: ["Novice (0–6 pts)", "مبتدی (۰ تا ۶ امتیاز)", "مبتدئ (0–6 نقاط)", "Novice (0–6 pts)"],
  SCORE_BASE_0_RUNNER: ["Maiden runner", "نبرده / مبتدی", "مبتدئ مشارك", "Maiden engagé"],
  WINNER: ["Winners", "برنده", "الفائزون", "Gagnants"],
  RESTRICTED: ["Restricted", "محدود (مشروط)", "مقيّد (بشروط)", "Restreint"],
  RESTRIKATED: ["Restricted", "محدود (مشروط)", "مقيّد (بشروط)", "Restreint"],
};

export function racingConditionTypeLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const k = keyOf(value);
  if (!k || k === "UNKNOWN") return null;
  return pick(RACING_CONDITION_TYPE_LABELS[k], locale);
}

/** Track surface labels. */
export const RACING_SURFACE_LABELS: Record<string, LabelQuad> = {
  DIRT: ["Dirt", "خاکی", "ترابي", "Sable / terre"],
  SAND: ["Sand", "ماسه", "رملي", "Sable"],
  TURF: ["Turf", "چمن", "عشبي", "Gazon"],
  GRASS: ["Turf", "چمن", "عشبي", "Gazon"],
  ALL_WEATHER: ["All-weather", "مصنوعی / چهارفصل", "صناعي (كل الأجواء)", "PSF"],
  SYNTHETIC: ["Synthetic", "مصنوعی", "صناعي", "Synthétique"],
};

export function racingSurfaceLabel(value: string | null | undefined, locale: SportLocale): string | null {
  return pick(RACING_SURFACE_LABELS[keyOf(value)], locale);
}

/** Track going labels. */
export const RACING_GOING_LABELS: Record<string, LabelQuad> = {
  FAST: ["Fast", "سریع", "سريع", "Rapide"],
  GOOD: ["Good", "مناسب / خوب", "جيد", "Bon"],
  FIRM: ["Firm", "سفت", "صلب", "Ferme"],
  SOFT: ["Soft", "نرم", "طري", "Souple"],
  HEAVY: ["Heavy", "سنگین", "ثقيل", "Lourd"],
  MUDDY: ["Muddy", "گِلی", "موحل", "Collant"],
  SLOPPY: ["Sloppy", "مرطوب / لغزنده", "رطب", "Boueux"],
  WET: ["Wet", "خیس", "مبتل", "Humide"],
};

export function racingGoingLabel(value: string | null | undefined, locale: SportLocale): string | null {
  return pick(RACING_GOING_LABELS[keyOf(value)], locale);
}

/** Runner sex labels (handles EN enums & Persian source values). */
const RACING_SEX_LABELS: Record<string, LabelQuad> = {
  STALLION: ["Stallion", "نریان", "فحل", "Étalon"],
  MARE: ["Mare", "مادیان", "فرس", "Jument"],
  COLT: ["Colt", "کره نر", "مهر", "Poulain"],
  FILLY: ["Filly", "کره ماده", "مهرة", "Pouliche"],
  GELDING: ["Gelding", "اخته", "حصان مخصي", "Hongre"],
  MALE: ["Male", "نر", "ذكر", "Mâle"],
  FEMALE: ["Female", "ماده", "أنثى", "Femelle"],
  "نریان": ["Stallion", "نریان", "فحل", "Étalon"],
  "مادیان": ["Mare", "مادیان", "فرس", "Jument"],
  "کره نر": ["Colt", "کره نر", "مهر", "Poulain"],
  "کره ماده": ["Filly", "کره ماده", "مهرة", "Pouliche"],
  "اخته": ["Gelding", "اخته", "حصان مخصي", "Hongre"],
};

export function racingSexLabel(value: string | null | undefined, locale: SportLocale): string | null {
  const raw = normalizePersianText(value);
  if (!raw) return null;
  return pick(RACING_SEX_LABELS[raw.toUpperCase()] ?? RACING_SEX_LABELS[raw], locale);
}

/** Normalize well-known venue/location quirks from imported race names. */
export function normalizeRaceLocation(value: string | null | undefined, locale: SportLocale): string {
  const normalized = normalizePersianText(value);
  if (!normalized) return "";
  if (locale === "fa") {
    return normalized
      .replace("گنبد کاووس", "گنبدکاووس")
      .replace("بندر ترکمن", "بندرترکمن")
      .replace("آق قلا", "آق‌قلا");
  }
  const map: Record<string, LabelQuad> = {
    "گنبدکاووس": ["Gonbad-e Kavus", "گنبدکاووس", "كنبد كاووس", "Gonbad-e Kavus"],
    "گنبد کاووس": ["Gonbad-e Kavus", "گنبدکاووس", "كنبد كاووس", "Gonbad-e Kavus"],
    "گنبد": ["Gonbad-e Kavus", "گنبدکاووس", "كنبد كاووس", "Gonbad-e Kavus"],
    "آق‌قلا": ["Aq Qala", "آق‌قلا", "آق قلا", "Aq Qala"],
    "آق قلا": ["Aq Qala", "آق‌قلا", "آق قلا", "Aq Qala"],
    "بندرترکمن": ["Bandar Torkaman", "بندرترکمن", "بندر تركمان", "Bandar Torkaman"],
    "بندر ترکمن": ["Bandar Torkaman", "بندرترکمن", "بندر تركمان", "Bandar Torkaman"],
    "یزد": ["Yazd", "یزد", "يزد", "Yazd"],
    "تهران": ["Tehran", "تهران", "طهران", "Téhéran"],
  };
  return pick(map[normalized], locale) ?? normalized;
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
export const KNOWN_RACING_LOCATIONS: ReadonlyArray<{ value: string; en: string; fa: string; ar: string; fr: string }> = [
  { value: "گنبدکاووس", en: "Gonbad-e Kavus", fa: "گنبدکاووس", ar: "كنبد كاووس", fr: "Gonbad-e Kavus" },
  { value: "آق‌ قلا", en: "Aq Qala", fa: "آق‌قلا", ar: "آق قلا", fr: "Aq Qala" },
  { value: "بندرترکمن", en: "Bandar Torkaman", fa: "بندرترکمن", ar: "بندر تركمان", fr: "Bandar Torkaman" },
  { value: "یزد", en: "Yazd", fa: "یزد", ar: "يزد", fr: "Yazd" },
  { value: "تهران", en: "Tehran", fa: "تهران", ar: "طهران", fr: "Téhéran" },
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
  const tag = locale === "fa" ? "fa-IR" : locale === "fr" ? "fr-FR" : "en-US";
  const formatted = new Intl.NumberFormat(tag).format(Math.round(amount));
  if (locale === "fa") return `${formatted} تومان`;
  if (locale === "ar") return `${formatted} تومان`;
  if (locale === "fr") return `${formatted} tomans`;
  return `${formatted} Tomans`;
}
