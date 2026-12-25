import { z } from "zod";

export const CANONICAL_PERSON_ROLES = [
  "owner",
  "breeder",
  "rider",
  "jockey",
  "coach",
  "trainer",
  "referee",
  "judge",
  "vet",
  "farrier",
  "handler",
  "groom",
  "agent",
  "importer",
  "passport_receiver",
  "club",
  "farm",
  "organization",
] as const;

export type CanonicalPersonRole = (typeof CANONICAL_PERSON_ROLES)[number];

export const CANONICAL_PERSON_ROLE_SET: ReadonlySet<string> = new Set(CANONICAL_PERSON_ROLES);

export const ENTITY_TYPES = ["person", "farm", "club", "organization"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const SHARE_STATUSES = [
  "confirmed",
  "estimated",
  "unknown_unreported",
] as const;

export type CoOwnerShareStatus = (typeof SHARE_STATUSES)[number];

export const CoOwnerItemSchema = z.object({
  id: z.number().int().positive().optional(),
  person_id: z.number().int().positive().nullable().optional(),
  legacy_person_id: z.number().int().positive().nullable().optional(),
  owner_name_native: z.string().trim().max(200).nullable().optional(),
  owner_name_latin: z.string().trim().max(200).nullable().optional(),
  share_percent: z
    .number()
    .finite()
    .min(0, "Share percentage cannot be negative")
    .max(100, "Share percentage cannot exceed 100")
    .nullable()
    .optional(),
  share_status: z.enum(SHARE_STATUSES).optional(),
  observed_date: z.string().trim().max(32).nullable().optional(),
  source: z.string().trim().max(120).nullable().optional(),
  is_current: z.boolean().optional(),
});

export const ReplaceCoOwnersSchema = z.object({
  co_owners: z.array(CoOwnerItemSchema).max(40, "Maximum 40 co-owners per horse"),
});

export type CoOwnerItemInput = z.infer<typeof CoOwnerItemSchema>;

export interface NormalizedCoOwnerItem extends CoOwnerItemInput {
  person_id: number | null;
  legacy_person_id: number | null;
  owner_name_native: string | null;
  owner_name_latin: string | null;
  share_percent: number | null;
  share_status: CoOwnerShareStatus;
  is_current: boolean;
}

export interface CoOwnerShareSummary {
  total_share_percent: number;
  remaining_share_percent: number;
  has_known_shares: boolean;
  exceeds_100: boolean;
  is_complete_100: boolean;
  unreported_count: number;
}

const EPSILON = 0.001;

/**
 * Detects legacy combined joint-owner strings like "Shahrzad Amir Aslani & Saman Moradi Fard"
 * or "Ali / Reza" so the UI can warn admins to split them into separate linked owner rows.
 */
/**
 * Normalizes person display names: collapses extra whitespace, repairs spacing typos
 * like "S .Abbas" -> "S. Abbas", and canonicalizes Arabic ي/ك to Persian ی/ک in native text.
 */
export function normalizePersonDisplayName(
  raw: string | null | undefined,
  script: "native" | "latin" | "auto" = "auto",
): string | null {
  let s = (raw ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
  if (!s) return null;
  s = s.replace(/^\u200C+|\u200C+$/g, "").replace(/\s+\u200C|\u200C\s+/g, " ").trim();
  s = s.replace(/\b([A-Za-z])\s+\.([A-Za-z])/g, "$1. $2").replace(/\b([A-Za-z])\s+\.(?=\s|$)/g, "$1.");
  if (script === "native" || (script === "auto" && /[\u0600-\u06FF]/.test(s))) {
    s = s.replace(/\u064A/g, "\u06CC").replace(/\u0643/g, "\u06A9");
  }
  return s || null;
}

export function isCompoundOwnerName(name: string | null | undefined): boolean {
  const s = (name ?? "").trim();
  if (!s) return false;
  if (/\s(&|و|\+|\/)\s/.test(s)) return true;
  if (/[\p{L}]{2,}\s*(?:&|\+|\/)\s*[\p{L}]{2,}/u.test(s)) return true;
  if (/[\p{L}]{2,}\s*،\s*[\p{L}]{2,}/u.test(s)) return true;
  if (/\band\b/i.test(s) && s.split(/\band\b/i).every((part) => part.trim().length >= 3)) return true;
  return false;
}

export function normalizeSharePercent(raw: number | null | undefined): number | null {
  if (raw == null || !Number.isFinite(raw)) return null;
  return Math.round(raw * 100) / 100;
}

/**
 * Splits 100% evenly across `count` owners with rounding remainder assigned to the first row
 * so the sum is always exactly 100.00%.
 */
export function splitSharesEqually(count: number): number[] {
  if (!Number.isInteger(count) || count <= 0) return [];
  const baseCents = Math.floor(10000 / count);
  const remainder = 10000 - baseCents * count;
  return Array.from({ length: count }, (_, idx) => (baseCents + (idx === 0 ? remainder : 0)) / 100);
}

export function summarizeCoOwnerShares(
  items: Array<{ share_percent?: number | null }>,
): CoOwnerShareSummary {
  let total = 0;
  let hasKnown = false;
  let unreported = 0;
  for (const item of items) {
    if (item.share_percent != null && Number.isFinite(item.share_percent)) {
      total += item.share_percent;
      hasKnown = true;
    } else {
      unreported += 1;
    }
  }
  const rounded = Math.round(total * 100) / 100;
  const remaining = Math.round(Math.max(0, 100 - rounded) * 100) / 100;
  return {
    total_share_percent: rounded,
    remaining_share_percent: remaining,
    has_known_shares: hasKnown,
    exceeds_100: rounded > 100 + EPSILON,
    is_complete_100: hasKnown && Math.abs(rounded - 100) <= EPSILON && unreported === 0,
    unreported_count: unreported,
  };
}

export function validateCoOwners(
  items: CoOwnerItemInput[],
):
  | { ok: true; summary: CoOwnerShareSummary; normalized: NormalizedCoOwnerItem[] }
  | { ok: false; code: string; message: string } {
  const normalized: NormalizedCoOwnerItem[] = [];
  const seenPersonIds = new Set<number>();
  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    const native = (row.owner_name_native ?? "").trim() || null;
    const latin = (row.owner_name_latin ?? "").trim() || null;
    if (!native && !latin) {
      return {
        ok: false,
        code: "owner_name_required",
        message: `Owner row #${i + 1} must include at least a Persian or English name.`,
      };
    }
    const share = normalizeSharePercent(row.share_percent);
    if (share != null && (share < 0 || share > 100)) {
      return {
        ok: false,
        code: "invalid_share_percent",
        message: `Owner row #${i + 1} share must be between 0 and 100.`,
      };
    }
    const linkedPersonId =
      typeof row.person_id === "number" && row.person_id > 0
        ? row.person_id
        : typeof row.legacy_person_id === "number" && row.legacy_person_id > 0
          ? row.legacy_person_id
          : null;
    if (linkedPersonId != null) {
      if (seenPersonIds.has(linkedPersonId)) {
        return {
          ok: false,
          code: "duplicate_owner_person",
          message: `Owner row #${i + 1} links to person #${linkedPersonId}, which is already listed above.`,
        };
      }
      seenPersonIds.add(linkedPersonId);
    }
    const status: CoOwnerShareStatus =
      row.share_status ?? (share != null ? "confirmed" : "unknown_unreported");
    normalized.push({
      ...row,
      person_id: linkedPersonId,
      legacy_person_id:
        typeof row.legacy_person_id === "number" && row.legacy_person_id > 0
          ? row.legacy_person_id
          : linkedPersonId,
      owner_name_native: native,
      owner_name_latin: latin,
      share_percent: share,
      share_status: share == null && status === "confirmed" ? "unknown_unreported" : status,
      is_current: row.is_current ?? true,
    });
  }
  const summary = summarizeCoOwnerShares(normalized);
  if (summary.exceeds_100) {
    return {
      ok: false,
      code: "ownership_share_sum_exceeded",
      message: `Total ownership shares (${summary.total_share_percent}%) cannot exceed 100%.`,
    };
  }
  return { ok: true, summary, normalized };
}
