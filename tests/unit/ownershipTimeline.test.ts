import { describe, expect, it } from "vitest";
import { OWNERSHIP_PERIOD_PATCH_SCHEMA, computePeakConcurrentShare, enrichOwnershipTimeline, evaluateOwnershipPeriodConflicts, isSameDayHandoff, ownershipPeriodInterval, type OwnershipPeriodRow } from "../../src/registry/relations";

const makePeriod = (overrides: Partial<OwnershipPeriodRow> = {}): OwnershipPeriodRow => ({
  id: 1, owner_person_id: 100, start_value: "2022-01-01", start_precision: "day", start_calendar: "gregorian",
  end_value: null, end_precision: null, end_calendar: null, share_percent: 50, transition_type: "acquisition", ...overrides,
});

describe("0135 ownership timeline domain logic", () => {
  it("computes exact single-day intervals for day-precision dates", () => {
    const iv = ownershipPeriodInterval(makePeriod({ start_value: "2024-06-15", end_value: "2024-06-15", end_precision: "day", end_calendar: "gregorian" }));
    expect(iv.earliestStartDay).toBe(iv.latestStartDay);
    expect(iv.earliestEndDay).toBe(iv.earliestStartDay);
  });
  it("allows exact same-day handoff without conflict", () => {
    const closed = makePeriod({ id: 1, owner_person_id: 100, start_value: "2021-01-01", end_value: "2024-06-15", end_precision: "day", end_calendar: "gregorian", share_percent: 100 });
    const next = makePeriod({ id: -1, owner_person_id: 200, start_value: "2024-06-15", share_percent: 100 });
    expect(isSameDayHandoff(closed, next)).toBe(true);
    expect(evaluateOwnershipPeriodConflicts([closed], next).ok).toBe(true);
  });
  it("allows concurrent co-owners <= 100% and rejects > 100%", () => {
    expect(evaluateOwnershipPeriodConflicts([makePeriod({ id: 1, share_percent: 50 })], makePeriod({ id: -1, owner_person_id: 200, share_percent: 50 })).ok).toBe(true);
    const over = evaluateOwnershipPeriodConflicts([makePeriod({ id: 1, share_percent: 60 })], makePeriod({ id: -1, owner_person_id: 200, share_percent: 50 }));
    expect(over.ok).toBe(false);
    expect(over.peakSharePercent).toBe(110);
  });
  it("rejects same-owner overlap and sole-owner overlap", () => {
    expect(evaluateOwnershipPeriodConflicts([makePeriod({ id: 1, share_percent: 40 })], makePeriod({ id: -1, owner_person_id: 100, share_percent: 20 })).code).toBe("ownership_overlap");
    expect(evaluateOwnershipPeriodConflicts([makePeriod({ id: 1, share_percent: 100 })], makePeriod({ id: -1, owner_person_id: 200, share_percent: 25 })).code).toBe("ownership_overlap");
  });
  it("uses sweep line for sequential co-owners", () => {
    const a = makePeriod({ id: 1, start_value: "2020-01-01", end_value: "2025-01-01", end_precision: "day", end_calendar: "gregorian", share_percent: 50 });
    const b = makePeriod({ id: 2, owner_person_id: 200, start_value: "2020-01-01", end_value: "2022-06-01", end_precision: "day", end_calendar: "gregorian", share_percent: 50 });
    const c = makePeriod({ id: 3, owner_person_id: 300, start_value: "2022-06-01", end_value: "2025-01-01", end_precision: "day", end_calendar: "gregorian", share_percent: 50 });
    expect(computePeakConcurrentShare([a, b, c])).toBe(100);
    expect(evaluateOwnershipPeriodConflicts([a, b], c).ok).toBe(true);
  });
  it("enriches timeline rows with current/former flags and share deltas", () => {
    const { periods, summary } = enrichOwnershipTimeline([
      makePeriod({ id: 2, owner_person_id: 100, start_value: "2024-01-01", end_value: null, share_percent: 75, transition_type: "share_change" }),
      makePeriod({ id: 1, owner_person_id: 100, start_value: "2021-01-01", end_value: "2024-01-01", end_precision: "day", end_calendar: "gregorian", share_percent: 50, transition_type: "initial", superseded_by_period_id: 2 }),
      makePeriod({ id: 3, owner_person_id: 200, start_value: "2024-01-01", end_value: null, share_percent: 25, transition_type: "acquisition" }),
    ]);
    expect(summary).toMatchObject({ total_periods: 3, current_count: 2, former_count: 1, declared_current_share_percent: 100, share_complete_100: true });
    expect(periods.find((p) => p.id === 2)).toMatchObject({ is_current: true, previous_share_percent: 50, share_delta_percent: 25 });
    expect(periods.find((p) => p.id === 1)?.is_current).toBe(false);
  });
  it("validates close, change_share, and edit PATCH payloads", () => {
    expect(OWNERSHIP_PERIOD_PATCH_SCHEMA.safeParse({ mode: "close", end: { value: "2024-08-01", precision: "day", calendar: "gregorian" } }).success).toBe(true);
    expect(OWNERSHIP_PERIOD_PATCH_SCHEMA.safeParse({ mode: "change_share", effective_date: { value: "1403-05-10", precision: "day", calendar: "solar_hijri" }, new_share_percent: 75 }).success).toBe(true);
    expect(OWNERSHIP_PERIOD_PATCH_SCHEMA.safeParse({ mode: "change_share", effective_date: { value: "2024-08-01", precision: "day", calendar: "gregorian" }, new_share_percent: 150 }).success).toBe(false);
  });
});
