import { normalizePersianText } from "./importStaging";

/**
 * Pure, deterministic normalization, compound-owner classification, and
 * conservative deduplication helpers for `people` and `horse_co_owners`.
 *
 * Design invariants:
 * - Never destroys raw original strings (always stored separately in aliases /
 *   raw_combined_text / backup manifests).
 * - Never invents ownership shares (unstated shares stay null / unknown_unreported).
 * - Never merges blank placeholder records or fuzzy lookalikes automatically.
 * - Never splits org/club names or "Person, Farm" pairs without explicit review.
 */

const ORG_PATTERN_LATIN =
  /\b(stud|farm|club|stable|stables|ranch|center|centre|company|corp|inc|ltd|llc|nv|bv|group|bloodstock|arabians|thoroughbreds|association|federation|society|community|estate|family|breeding|foundation|academy|ministry|university|co\.?|& co)\b/i;

const ORG_PATTERN_NATIVE =
  /(باشگاه|مزرعه|شرکت|انجمن|هیأت|هیات|فدراسیون|سازمان|گروه|مرکز|مجموعه|کشاورزی|پرورش|دامداری|تعاونی|بنیاد|خانواده|صنعت|بازرگانی|توسعه)/;

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF]/;
const LATIN_SCRIPT_RE = /[A-Za-z]/;
const TRUNCATION_RE = /(\.\.\.|…|\u2026)/;

const SHARE_TOKEN_RE = /\(?\s*([0-9۰-۹٠-٩]+(?:[.,][0-9۰-۹٠-٩]+)?)\s*(?:%|٪)\s*\)?$/;

/** Cleans display text without lowercasing or losing script integrity. */
export function cleanDisplayName(value: string | null | undefined): string | null {
  if (value == null) return null;
  const cleaned = String(value)
    .replace(/\u064A/g, "\u06CC") // Arabic Yeh -> Persian Yeh
    .replace(/\u0649/g, "\u06CC") // Alef Maksura -> Persian Yeh
    .replace(/\u0643/g, "\u06A9") // Arabic Kaf -> Persian Kaf
    .replace(/\u0640/g, "")       // Tatweel
    .replace(/\u00A0/g, " ")
    .replace(/[\t\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

/** Exact case-folded / Persian-canonicalized lookup key (empty string if blank). */
export function normalizePersonKey(value: string | null | undefined): string {
  const cleaned = cleanDisplayName(value);
  if (!cleaned) return "";
  return normalizePersianText(cleaned);
}

/** True when the text contains at least one Persian/Arabic script character. */
export function hasPersianScript(value: string | null | undefined): boolean {
  return Boolean(value && ARABIC_SCRIPT_RE.test(value));
}

/** True when the text contains at least one Latin letter. */
export function hasLatinScript(value: string | null | undefined): boolean {
  return Boolean(value && LATIN_SCRIPT_RE.test(value));
}

/** True when the name looks like a stud, farm, club, company, or equestrian org. */
export function isOrganizationOrFarmName(value: string | null | undefined): boolean {
  const s = (value ?? "").trim();
  if (!s) return false;
  return ORG_PATTERN_LATIN.test(s) || ORG_PATTERN_NATIVE.test(s);
}

export interface ParsedOwnerPart {
  name: string;
  sharePercent: number | null;
  isOrg: boolean;
}

export type CompoundClassification =
  | "single"
  | "co_owners_safe"
  | "person_and_org"
  | "co_owners_ambiguous";

export interface CompoundOwnerAnalysis {
  classification: CompoundClassification;
  parts: ParsedOwnerPart[];
  reason: string;
}

function toAsciiDigits(s: string): string {
  return s
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
}

function extractTrailingShare(raw: string): { name: string; sharePercent: number | null } {
  const trimmed = raw.trim();
  const match = trimmed.match(SHARE_TOKEN_RE);
  if (!match) return { name: trimmed, sharePercent: null };
  const num = Number(toAsciiDigits(match[1]).replace(",", "."));
  if (!Number.isFinite(num) || num <= 0 || num > 100) {
    return { name: trimmed, sharePercent: null };
  }
  const name = trimmed.slice(0, match.index).trim().replace(/[-–—:,]+$/, "").trim();
  if (!name) return { name: trimmed, sharePercent: null };
  return { name, sharePercent: Math.round(num * 100) / 100 };
}

function isLikelyPersonName(part: string): boolean {
  const s = part.trim();
  if (s.length < 3) return false;
  if (TRUNCATION_RE.test(s)) return false;
  if (/\d/.test(s)) return false;
  if (/[&,;؛،/+]/.test(s)) return false;
  if (isOrganizationOrFarmName(s)) return false;
  return true;
}

/**
 * Classifies a legacy owner string and extracts safe co-owner parts when
 * unambiguous. Handles:
 * - Joint people separated by `&`, `+`, `/`, spaced `و`, or ` and `
 * - Shared surname propagation for patterns like `"Mohammad & Hossein Hanai"`
 *   or `"Annette & Erwin Escher"` -> `["Mohammad Hanai", "Hossein Hanai"]`
 * - Explicit `%`/`٪` share extraction without ever inventing unstated shares
 *
 * Intentionally routes to review instead of auto-splitting when:
 * - The string is truncated (`...` / `…`)
 * - It contains a comma/semicolon (frequently `"Person, Farm"` or mixed lists)
 * - It mixes scripts across `/` (often a single person's bilingual Farsi/English name)
 * - Any part looks like an organization/stud/club name or bare initial
 */
export function classifyCompoundOwner(
  nameLatin: string | null | undefined,
  nameNative: string | null | undefined,
): CompoundOwnerAnalysis {
  const latin = cleanDisplayName(nameLatin) ?? "";
  const native = cleanDisplayName(nameNative) ?? "";
  const primary = hasPersianScript(native) ? native : latin || native;

  if (!primary) {
    return { classification: "single", parts: [], reason: "blank" };
  }

  if (TRUNCATION_RE.test(primary)) {
    return {
      classification: "co_owners_ambiguous",
      parts: [{ name: primary, sharePercent: null, isOrg: isOrganizationOrFarmName(primary) }],
      reason: "truncated_source_text",
    };
  }

  const hasComma = /[,;،؛]/.test(primary);
  const hasJointDelim = /\s(&|\+|\/|و)\s/.test(primary) || /\s+and\s+/i.test(primary);

  if (!hasComma && !hasJointDelim) {
    return { classification: "single", parts: [], reason: "no_delimiter" };
  }

  // Comma-separated entries are often "Person, Farm" or multi-person truncated lists.
  if (hasComma) {
    const rawParts = primary
      .split(/[,;،؛]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const parsed: ParsedOwnerPart[] = rawParts.map((p) => {
      const { name, sharePercent } = extractTrailingShare(p);
      return { name, sharePercent, isOrg: isOrganizationOrFarmName(name) };
    });
    const orgCount = parsed.filter((p) => p.isOrg).length;
    if (parsed.length === 2 && orgCount === 1) {
      return { classification: "person_and_org", parts: parsed, reason: "comma_person_and_org" };
    }
    return {
      classification: "co_owners_ambiguous",
      parts: parsed,
      reason: "comma_delimited_requires_review",
    };
  }

  // Split on explicit joint delimiters: &, +, /, spaced و, or spaced "and".
  const rawParts = primary
    .split(/\s+(?:&|\+|\/|و|and)\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawParts.length < 2) {
    return { classification: "single", parts: [], reason: "single_after_split" };
  }

  // Bilingual pair guard: "علی رضایی / Ali Rezaei" is likely 1 person, not 2 owners.
  if (rawParts.length === 2 && /\s\/\s/.test(primary)) {
    const aFa = hasPersianScript(rawParts[0]);
    const bFa = hasPersianScript(rawParts[1]);
    const aLa = hasLatinScript(rawParts[0]);
    const bLa = hasLatinScript(rawParts[1]);
    if ((aFa && !aLa && bLa && !bFa) || (aLa && !aFa && bFa && !bLa)) {
      return {
        classification: "co_owners_ambiguous",
        parts: rawParts.map((p) => ({ name: p, sharePercent: null, isOrg: false })),
        reason: "possible_bilingual_single_person",
      };
    }
  }

  // Check if any part is an org/club/community name (e.g. "Chaharmahal And Bakhtiari Equestrian Community").
  if (isOrganizationOrFarmName(primary) || rawParts.some((p) => isOrganizationOrFarmName(p))) {
    return {
      classification: "co_owners_ambiguous",
      parts: rawParts.map((p) => {
        const { name, sharePercent } = extractTrailingShare(p);
        return { name, sharePercent, isOrg: isOrganizationOrFarmName(name) };
      }),
      reason: "contains_organization_keyword",
    };
  }

  const parsed = rawParts.map((p) => {
    const { name, sharePercent } = extractTrailingShare(p);
    return { name, sharePercent, isOrg: false };
  });

  // Shared surname propagation for unambiguous 2-person patterns joined by & or و:
  // e.g. "Mohammad & Hossein Hanai" -> ["Mohammad Hanai", "Hossein Hanai"]
  // e.g. "Annette & Erwin Escher" -> ["Annette Escher", "Erwin Escher"]
  // Skip ambiguous "Surname and First Last" patterns (e.g. "Nourollahi and Nour Khoshe").
  const HONORIFIC_RE = /^(mr|mrs|ms|miss|dr|prof|eng|sir|lady|sheikh|haj|haji)\.?$/i;
  if (parsed.length === 2 && /\s(&|و)\s/.test(primary)) {
    const firstTokens = parsed[0].name.split(/\s+/).filter(Boolean);
    const secondTokens = parsed[1].name.split(/\s+/).filter(Boolean);
    if (
      firstTokens.length === 1 &&
      firstTokens[0].length >= 2 &&
      !firstTokens[0].endsWith(".") &&
      !HONORIFIC_RE.test(firstTokens[0]) &&
      secondTokens.length === 2 &&
      secondTokens[0].length >= 2 &&
      secondTokens[1].length >= 2 &&
      !secondTokens[0].endsWith(".") &&
      !secondTokens[1].endsWith(".") &&
      !HONORIFIC_RE.test(secondTokens[0])
    ) {
      const surname = secondTokens[1];
      parsed[0] = { ...parsed[0], name: `${firstTokens[0]} ${surname}` };
    }
  }

  // Every part must look like a real multi-word person name (no bare initials,
  // single-letter tokens, or honorific fragments like "Mrs. J a").
  const allFullNames = parsed.every((p) => {
    if (!isLikelyPersonName(p.name)) return false;
    const tokens = p.name.split(/\s+/).filter(Boolean);
    if (tokens.length < 2) return false;
    if (tokens.some((t) => t.endsWith(".") && (t.length <= 2 || HONORIFIC_RE.test(t)))) return false;
    if (tokens.some((t) => t.length === 1)) return false;
    return true;
  });

  // Check explicit share sum does not exceed 100%
  const knownShares = parsed.map((p) => p.sharePercent).filter((v): v is number => v != null);
  const shareSum = knownShares.reduce((a, b) => a + b, 0);
  if (shareSum > 100.001) {
    return {
      classification: "co_owners_ambiguous",
      parts: parsed,
      reason: "share_sum_exceeds_100",
    };
  }

  if (!allFullNames) {
    return {
      classification: "co_owners_ambiguous",
      parts: parsed,
      reason: "incomplete_or_initial_token",
    };
  }

  // Reject duplicate parts inside the same string (needs human check)
  const keys = parsed.map((p) => normalizePersonKey(p.name));
  if (new Set(keys).size !== keys.length) {
    return {
      classification: "co_owners_ambiguous",
      parts: parsed,
      reason: "duplicate_part_in_source",
    };
  }

  return {
    classification: "co_owners_safe",
    parts: parsed,
    reason: "joint_people_verified",
  };
}

export interface PersonDedupeCandidate {
  id: number;
  name_latin: string | null;
  name_native: string | null;
  data_origin?: string | null;
  entity_type?: string | null;
  link_count: number;
}

export interface PersonDedupeCluster {
  latinKey: string;
  nativeKey: string;
  survivorId: number;
  duplicateIds: number[];
}

/**
 * Groups `people` strictly by exact canonicalized `(latinKey, nativeKey)`
 * (never merges blank placeholder rows and never performs fuzzy matching).
 */
export function planPersonDedupe(rows: PersonDedupeCandidate[]): PersonDedupeCluster[] {
  const buckets = new Map<string, PersonDedupeCandidate[]>();
  for (const row of rows) {
    const latinKey = normalizePersonKey(row.name_latin);
    const nativeKey = normalizePersonKey(row.name_native);
    if (!latinKey && !nativeKey) continue; // Protect blank placeholder records
    const bucketKey = `${latinKey}\0${nativeKey}`;
    const list = buckets.get(bucketKey);
    if (list) list.push(row);
    else buckets.set(bucketKey, [row]);
  }

  const rank = (r: PersonDedupeCandidate) => [
    hasPersianScript(r.name_native) ? 0 : 1,
    r.data_origin === "registry" ? 0 : 1,
    -r.link_count,
    r.id,
  ];

  const clusters: PersonDedupeCluster[] = [];
  for (const [bucketKey, list] of buckets) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      for (let i = 0; i < ra.length; i++) {
        if (ra[i] !== rb[i]) return ra[i] - rb[i];
      }
      return 0;
    });
    const [latinKey, nativeKey] = bucketKey.split("\0");
    clusters.push({
      latinKey,
      nativeKey,
      survivorId: sorted[0].id,
      duplicateIds: sorted.slice(1).map((r) => r.id),
    });
  }
  return clusters.sort((a, b) => a.survivorId - b.survivorId);
}
