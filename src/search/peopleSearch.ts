import { compactText, normalizeText, tokens } from "./normalize";
import { fuzzySimilarity } from "./fuzzy";
import { phoneticSkeletonMatch, phoneticSkeletonToken } from "./phonetic";

/**
 * Full Arabic/Persian folding SQL expression portable across PostgreSQL and SQLite:
 * - ZWNJ (U+200C) -> space so 'علی‌رضا' matches 'علی رضا'
 * - tatweel (U+0640) -> removed
 * - Arabic variants (ي/ى/ئ -> ی, ك -> ک, ة/ۀ -> ه, أ/إ/ٱ -> ا, ؤ -> و)
 * - Persian (۰-۹) and Arabic-Indic (٠-٩) digits -> ASCII (0-9)
 */
export function sqlPersianFoldExpr(columnSql: string, isPg: boolean): string {
  if (isPg) {
    const from = "يكىئةۀأإٱؤ۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩";
    const to   = "یکییههاااو01234567890123456789";
    return `lower(translate(replace(replace(coalesce(${columnSql}, ''), chr(8204), ' '), chr(1600), ''), '${from}', '${to}'))`;
  }
  const pairs: Array<[string, string]> = [
    ["\u200C", " "],
    ["\u0640", ""],
    ["ي", "ی"],
    ["ى", "ی"],
    ["ئ", "ی"],
    ["ك", "ک"],
    ["ة", "ه"],
    ["ۀ", "ه"],
    ["أ", "ا"],
    ["إ", "ا"],
    ["ٱ", "ا"],
    ["ؤ", "و"],
  ];
  let expr = `coalesce(${columnSql}, '')`;
  for (const [src, dst] of pairs) {
    expr = `replace(${expr}, '${src}', '${dst}')`;
  }
  return `lower(${expr})`;
}

/** Exact bilingual equivalents for ultra-short Iranian name parts whose skeleton length is 1. */
const SHORT_BILINGUAL_EQUIVALENTS: Record<string, string[]> = {
  ali: ["علی", "ali"],
  "علی": ["علی", "ali"],
  eli: ["الی", "eli"],
  "الی": ["الی", "eli"],
  ava: ["آوا", "اوا", "ava"],
  "آوا": ["آوا", "اوا", "ava"],
  "اوا": ["آوا", "اوا", "ava"],
  agha: ["آقا", "اقا", "agha", "aqa"],
  aqa: ["آقا", "اقا", "agha", "aqa"],
  "آقا": ["آقا", "اقا", "agha", "aqa"],
  "اقا": ["آقا", "اقا", "agha", "aqa"],
  abu: ["ابو", "abu", "abo"],
  abo: ["ابو", "abu", "abo"],
  "ابو": ["ابو", "abu", "abo"],
  mr: ["آقای", "اقای", "mr"],
  mrs: ["خانم", "mrs"],
};

export function expandShortBilingualToken(token: string): string[] {
  const norm = normalizeText(token);
  if (!norm) return [];
  return SHORT_BILINGUAL_EQUIVALENTS[norm] ?? [norm];
}

const SKEL_TO_LATIN_CLASS: Record<string, string> = {
  b: "b+",
  c: "(?:ch|tsh|tch)+",
  d: "d+",
  f: "(?:f|ph)+",
  g: "(?:g|gh|qh|q)+",
  h: "h+",
  j: "(?:j|zh|dj)+",
  k: "(?:k|kh|ck|c)+",
  l: "l+",
  m: "m+",
  n: "n+",
  p: "p+",
  r: "r+",
  s: "(?:s|sh|c)+",
  t: "t+",
  v: "(?:v|w)+",
  y: "y+",
  z: "z+",
};

const SKEL_TO_PERSIAN_CLASS: Record<string, string> = {
  b: "ب+",
  c: "چ+",
  d: "د+",
  f: "ف+",
  g: "[غقگ]+",
  h: "[حه]+",
  j: "[جژ]+",
  k: "[کخ]+",
  l: "ل+",
  m: "م+",
  n: "ن+",
  p: "پ+",
  r: "ر+",
  s: "[سشصث]+",
  t: "[تط]+",
  v: "و+",
  y: "ی+",
  z: "[زضذظ]+",
};

const LATIN_VOWEL_GAP = "[aeiouwy\s\-]*";
const PERSIAN_VOWEL_GAP = "[اآعوی\s\u200c]*";

/**
 * Build a safe, ReDoS-free regex matching a phonetic skeleton in Latin/Finglish text.
 * Requires skeleton length >= 3 (or 2 with careful anchoring) so candidate sets stay bounded.
 */
export function phoneticLatinRegex(rawToken: string): string | null {
  const sk = phoneticSkeletonToken(rawToken).replace(/[^a-z]/g, "");
  if (sk.length < 2 || sk.length > 10) return null;
  const parts: string[] = [];
  for (const ch of sk) {
    const cls = SKEL_TO_LATIN_CLASS[ch];
    if (!cls) return null;
    parts.push(cls);
  }
  const core = parts.join(LATIN_VOWEL_GAP);
  // Word-boundary-ish anchor for 2-char skeletons to avoid exploding candidate sets (e.g. "rz" matching everywhere).
  if (sk.length === 2) return `(?:^|[^a-z])[aeiou]*${core}[aeiouwy]*(?:[^a-z]|$)`;
  return `[aeiou]*${core}`;
}

/** Build a safe, ReDoS-free regex matching a phonetic skeleton in Persian text. */
export function phoneticPersianRegex(rawToken: string): string | null {
  const sk = phoneticSkeletonToken(rawToken).replace(/[^a-z]/g, "");
  if (sk.length < 2 || sk.length > 10) return null;
  const parts: string[] = [];
  for (const ch of sk) {
    const cls = SKEL_TO_PERSIAN_CLASS[ch];
    if (!cls) return null;
    parts.push(cls);
  }
  const core = parts.join(PERSIAN_VOWEL_GAP);
  if (sk.length === 2) return `(?:^|[\s\u200c])[اآع]?${core}[اآیهو]*(?:[\s\u200c]|$)`;
  return `[اآع]?${core}`;
}

export interface PersonSearchCandidate {
  id: number;
  name_latin: string | null;
  name_native: string | null;
  owner_count?: number;
  breeder_count?: number;
  importer_count?: number;
  passport_receiver_count?: number;
  horse_count?: number;
  has_name?: number;
}

export function scorePersonCandidate(
  row: PersonSearchCandidate,
  queryNorm: string,
  aliasHitIds?: ReadonlySet<number>,
): number {
  const latNorm = normalizeText(row.name_latin);
  const natNorm = normalizeText(row.name_native);
  const combined = `${latNorm} ${natNorm}`.trim();
  const latCompact = compactText(latNorm);
  const natCompact = compactText(natNorm);
  const qCompact = compactText(queryNorm);
  const qTokens = tokens(queryNorm);
  if (!queryNorm || !qTokens.length) return 0;

  let score = 0;
  // Exact full name matches (Latin, Persian, or space-collapsed)
  if ((latNorm && latNorm === queryNorm) || (natNorm && natNorm === queryNorm)) score += 200;
  else if (qCompact.length >= 2 && (latCompact === qCompact || natCompact === qCompact)) score += 185;
  // Prefix matches
  else if ((latNorm && latNorm.startsWith(queryNorm)) || (natNorm && natNorm.startsWith(queryNorm))) score += 120;
  else if (qCompact.length >= 3 && (latCompact.startsWith(qCompact) || natCompact.startsWith(qCompact))) score += 110;
  // Substring phrase match
  else if ((latNorm && latNorm.includes(queryNorm)) || (natNorm && natNorm.includes(queryNorm))) score += 85;
  else if (qCompact.length >= 3 && (latCompact.includes(qCompact) || natCompact.includes(qCompact))) score += 75;

  // Token-level matching (order-independent, cross-script phonetic, short bilingual map, fuzzy)
  const hayTokens = [...new Set([...tokens(latNorm), ...tokens(natNorm)])];
  let matchedCount = 0;
  for (const qt of qTokens) {
    const eqs = expandShortBilingualToken(qt);
    if (hayTokens.some((ht) => eqs.includes(ht))) {
      score += 42;
      matchedCount += 1;
      continue;
    }
    if (hayTokens.some((ht) => eqs.some((eq) => eq.length >= 2 && ht.startsWith(eq)))) {
      score += 30;
      matchedCount += 1;
      continue;
    }
    if (qt.length >= 3 && (latCompact.includes(qt) || natCompact.includes(qt))) {
      score += 24;
      matchedCount += 1;
      continue;
    }
    // Cross-script phonetic skeleton match (handles English/Finglish <-> Persian/Arabic!)
    const bestPh = Math.max(0, ...hayTokens.map((ht) => phoneticSkeletonMatch(qt, ht)));
    if (bestPh >= 0.85) {
      score += 34 * bestPh;
      matchedCount += 1;
      continue;
    }
    // Fuzzy typo tolerance (Damerau-Levenshtein)
    if (qt.length >= 3) {
      const bestFz = Math.max(0, ...hayTokens.map((ht) => fuzzySimilarity(qt, ht)));
      if (bestFz >= 0.68) {
        score += 26 * bestFz;
        matchedCount += 1;
        continue;
      }
    }
    if (combined.includes(qt)) {
      score += 10;
      matchedCount += 1;
    }
  }

  // Bonus when ALL query words matched (regardless of order/script/spacing)
  if (qTokens.length >= 2 && matchedCount === qTokens.length) {
    score += 55;
  } else if (qTokens.length >= 2 && phoneticSkeletonMatch(qCompact, latCompact) === 1) {
    score += 70;
    matchedCount = qTokens.length;
  } else if (qTokens.length >= 2 && phoneticSkeletonMatch(qCompact, natCompact) === 1) {
    score += 70;
    matchedCount = qTokens.length;
  }

  // Alias match (merged duplicate / original spelling preserved in person_aliases)
  if (aliasHitIds?.has(Number(row.id))) {
    score += 48;
    if (matchedCount === 0) matchedCount = 1;
  }

  if (score === 0) return 0;
  // Require at least one genuine match; penalize partial multi-word hits slightly.
  if (matchedCount < qTokens.length && qTokens.length >= 2) {
    score = Math.round(score * (0.55 + 0.35 * (matchedCount / qTokens.length)));
  }
  return Math.round(score * 100) / 100;
}
