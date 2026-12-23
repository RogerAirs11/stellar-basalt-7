import { z } from "zod";

export const SHARE_STATUSES = [
  "confirmed",
  "estimated",
  "unknown_unreported",
] as const;

export type CoOwnerShareStatus = (typeof SHARE_STATUSES)[number];

export const CoOwnerItemSchema = z.object({
  id: z.number().int().positive().optional(),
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
});

export const ReplaceCoOwnersSchema = z.object({
  co_owners: z.array(CoOwnerItemSchema).max(40, "Maximum 40 co-owners per horse"),
});

export type CoOwnerItemInput = z.infer<typeof CoOwnerItemSchema>;

export interface CoOwnerShareSummary {
  total_share_percent: number;
  remaining_share_percent: number;
  has_known_shares: boolean;
  exceeds_100: boolean;
  is_complete_100: boolean;
  unreported_count: number;
}

const EPSILON = 0.001;

export function normalizeSharePercent(raw: number | null | undefined): number | null {
  if (raw == null || !Number.isFinite(raw)) return null;
  return Math.round(raw * 100) / 100;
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
): { ok: true; summary: CoOwnerShareSummary; normalized: Array<CoOwnerItemInput & { owner_name_native: string | null; owner_name_latin: string | null; share_percent: number | null; share_status: CoOwnerShareStatus }> } | { ok: false; code: string; message: string } {
  const normalized: Array<CoOwnerItemInput & { owner_name_native: string | null; owner_name_latin: string | null; share_percent: number | null; share_status: CoOwnerShareStatus }> = [];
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
    const status: CoOwnerShareStatus =
      row.share_status ?? (share != null ? "confirmed" : "unknown_unreported");
    normalized.push({
      ...row,
      owner_name_native: native,
      owner_name_latin: latin,
      share_percent: share,
      share_status: share == null && status === "confirmed" ? "unknown_unreported" : status,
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
