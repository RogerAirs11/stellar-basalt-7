const ARABIC_TO_PERSIAN: Record<string, string> = {
  "ي": "ی",
  "ى": "ی",
  "ئ": "ی",
  "ك": "ک",
  "ة": "ه",
  "ۀ": "ه",
  "أ": "ا",
  "إ": "ا",
  "ٱ": "ا",
  "ؤ": "و",
};

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/**
 * Normalize Persian, Arabic, and Latin text for search and matching:
 * - NFKC + lowercase + trim
 * - strip diacritics, tatweel (U+0640), zero-width joiners/bidi marks
 * - fold ZWNJ (U+200C / نیم‌فاصله) to space so 'چاه‌بهار' matches 'چاه بهار'
 * - fold Arabic variants (ي/ى/ئ -> ی, ك -> ک, ة/ۀ -> ه, أ/إ/ٱ -> ا, ؤ -> و)
 * - fold Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII (0-9)
 * - collapse punctuation separators to a single space
 */
export function normalizeText(input: unknown): string {
  if (input == null) return "";
  let value = String(input).normalize("NFKC").trim().toLowerCase();
  value = value.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B\u200D-\u200F\uFEFF]/g, "");
  value = value.replace(/\u200C/g, " ");
  value = value.replace(/[يكىئأةإٱؤۀ]/g, (char) => ARABIC_TO_PERSIAN[char] ?? char);
  value = value.replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)));
  value = value.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  value = value.replace(/[-‐‑‒–—―_./\\|,:;()[\]{}'"`~!@#$%^&*+=<>?]+/g, " ");
  value = value.replace(/\s+/g, " ").trim();
  return value;
}

/** Canonical Persian display cleanup (fixes Arabic kaf/yeh/hamza/tatweel, preserves casing/punctuation/ZWNJ). */
export function normalizePersianScript(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u0640]/g, "")
    .replace(/[يكىئأةإٱؤۀ]/g, (char) => ARABIC_TO_PERSIAN[char] ?? char)
    .replace(/\s+/g, " ")
    .trim();
}

export function compactText(input: unknown): string {
  return normalizeText(input).replace(/\s+/g, "");
}

export function tokens(input: unknown): string[] {
  return normalizeText(input).split(" ").filter(Boolean);
}

export function hasPersianScript(input: unknown): boolean {
  if (input == null) return false;
  return /[\u0600-\u06FF]/.test(String(input));
}

export function hasLatinLetters(input: unknown): boolean {
  if (input == null) return false;
  return /[A-Za-z]/.test(String(input));
}

/** Quote a phrase safely for FTS5 MATCH so reserved keywords (OR/AND/NOT/NEAR) never cause syntax errors. */
export function quoteFtsPhrase(input: string): string {
  const clean = normalizeText(input);
  if (!clean) return "";
  return `"${clean.replaceAll('"', '""')}"`;
}
