import { describe, expect, it } from "vitest";
import { normalizeSharePercent, summarizeCoOwnerShares, validateCoOwners } from "../src/registry/coOwners";

describe("coOwners validation", () => {
  it("normalizes percentages to 2 decimals and preserves null/invalid as null", () => {
    expect(normalizeSharePercent(50)).toBe(50);
    expect(normalizeSharePercent(33.336)).toBe(33.34);
    expect(normalizeSharePercent(null)).toBeNull();
    expect(normalizeSharePercent(undefined)).toBeNull();
    expect(normalizeSharePercent(Number.NaN)).toBeNull();
  });

  it("summarizes complete, partial, unknown, and exceeding shares", () => {
    expect(summarizeCoOwnerShares([]).has_known_shares).toBe(false);
    expect(summarizeCoOwnerShares([{ share_percent: 60 }, { share_percent: 40 }]).is_complete_100).toBe(true);
    expect(summarizeCoOwnerShares([{ share_percent: 40 }, { share_percent: null }]).unreported_count).toBe(1);
    expect(summarizeCoOwnerShares([{ share_percent: 40 }, { share_percent: null }]).remaining_share_percent).toBe(60);
    expect(summarizeCoOwnerShares([{ share_percent: 70 }, { share_percent: 40 }]).exceeds_100).toBe(true);
  });

  it("accepts valid co-owner rows totaling <= 100%", () => {
    const res = validateCoOwners([
      { owner_name_native: "علی رضایی", owner_name_latin: "Ali Rezaei", share_percent: 60, share_status: "confirmed" },
      { owner_name_native: "سارا محمدی", owner_name_latin: "Sara Mohammadi", share_percent: 40, share_status: "confirmed" },
    ]);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.summary.total_share_percent).toBe(100);
      expect(res.summary.is_complete_100).toBe(true);
      expect(res.normalized).toHaveLength(2);
    }
  });

  it("rejects co-owner lists exceeding 100%", () => {
    const res = validateCoOwners([
      { owner_name_latin: "Owner A", share_percent: 70, share_status: "confirmed" },
      { owner_name_latin: "Owner B", share_percent: 45, share_status: "confirmed" },
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("ownership_share_sum_exceeded");
  });

  it("rejects blank owner names and out-of-range percentages", () => {
    const blank = validateCoOwners([
      { owner_name_native: " ", owner_name_latin: "", share_percent: 50, share_status: "confirmed" },
    ]);
    expect(blank.ok).toBe(false);
    if (!blank.ok) expect(blank.code).toBe("owner_name_required");

    const over = validateCoOwners([
      { owner_name_latin: "Owner A", share_percent: 120, share_status: "confirmed" },
    ]);
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.code).toBe("invalid_share_percent");
  });
});
