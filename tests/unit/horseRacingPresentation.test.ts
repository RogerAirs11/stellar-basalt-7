import { describe, expect, it } from "vitest";
import type { HorsePersonLink } from "../../src/contracts/platform";
import { registryRole } from "../../src/frontend-kit/horsePeople";
import { checkedHorseHistory } from "../../src/frontend-kit/publicHorseReads";
import { finishPosition, formatFinishTime, raceContext, raceMeetingDate, raceNumber, startStatus } from "../../src/frontend-kit/racingPresentation";

const source = "scrape:asbdavani.app/2026-10";
const link = (id: number, label: string, role = "owner", is_current = 1): HorsePersonLink =>
  ({ id, role, is_current, name_native: label, name_latin: null });

describe("racing presentation uses archive semantics and not JavaScript truthiness", () => {
  it("formats the legacy milliseconds for both D1 and PostgreSQL without guessing other origins", () => {
    const row = { is_run: 1, data_origin: source, time_s: "87764.000" };
    expect(formatFinishTime(row, "en")).toBe("1:27.764");
    expect(formatFinishTime({ ...row, time_s: 64948 }, "fa")).toBe("۱:۰۴.۹۴۸");
    for (const time_s of [null, "", 0, "0", 87.764, "NaN", "0:00.000"]) {
      expect(formatFinishTime({ ...row, time_s }, "en")).toBeNull();
    }
    expect(formatFinishTime({ ...row, data_origin: null }, "en")).toBeNull();
    expect(raceNumber("55.8")).toBe(55.8);
    expect(raceNumber(" ")).toBeNull();
    expect(raceNumber(null)).toBeNull();
  });
  it("does not show a placing or seconds for an unconfirmed entry or non-runner", () => {
    const row = { is_run: null, data_origin: source, time_s: "64948", rank: 3 };
    expect(startStatus(row)).toBe("unconfirmed");
    expect(startStatus({ is_run: 0 })).toBe("non_runner");
    expect(finishPosition(row)).toBeNull();
    expect(finishPosition({ ...row, is_run: 0 })).toBeNull();
    expect(finishPosition({ ...row, is_run: 1, rank: 0 })).toBeNull();
    expect(finishPosition({ ...row, is_run: 1 })).toBe(3);
    expect(formatFinishTime(row, "fa")).toBeNull();
  });
  it("uses Iranian meeting/class vocabulary, metres and the archive day rather than an offset", () => {
    expect(raceContext({ location: "آق‌قلا", week_name: null, week_number: 11, round_no: 2, season: "FALL", plan_name: "دوخون +3 سال", race_name: "مبتدی/نبرده", distance_m: 1000, week_date: "2026-12-18T00:00:00.000Z" }, "fa")).toEqual({
      meeting: "آق‌قلا · هفته ۱۱ · دور ۲ · پاییز", className: "مبتدی/نبرده · دوخون +۳ سال",
      distance: "۱۰۰۰ متر", date: { iso: "2026-12-18", text: "۱۴۰۵/۰۹/۲۷" },
    });
    expect(raceMeetingDate("2026-02-30", "fa")).toBeNull();
    expect(raceMeetingDate("2026-10-15T00:00:00.000Z", "en")?.text).toBe("2026-10-15");
    expect(raceMeetingDate("2026-12-18", "fa", "greg")?.text).toBe("۲۰۲۶-۱۲-۱۸");
  });
  it("rejects a mismatched response as an error rather than as empty history", () => {
    const response = { horse: { id: 82, name_latin: "Fixture", name_native: null }, summary: { starts: 0, wins: 0, podium: 0, eliminations: 0 }, results: [] };
    expect(() => checkedHorseHistory(81, response)).toThrow(/mismatched/);
    expect(checkedHorseHistory(82, response)).toBe(response);
  });
});

describe("profile people are registry links, not inferred current title", () => {
  it("displays a current registry link even with null inline owner and breeder", () => {
    const labels = [link(9, "شخص نمونه"), link(9, "شخص نمونه", "breeder"), link(6, "سابق", "owner", 0)];
    expect(registryRole(labels, "owner")).toEqual({ names: [{ en: "شخص نمونه", fa: "شخص نمونه" }], ambiguous: false, fromLinks: true });
    expect(registryRole(labels, "breeder").names[0]?.fa).toBe("شخص نمونه");
    expect(registryRole([link(1, "سابق", "owner", 0)], "owner").names).toEqual([]);
    expect(registryRole([link(1, "نمونه", "racing_owner")], "owner").names).toEqual([]);
  });
  it("lists ambiguity instead of choosing the latest race owner or one of several registry people", () => {
    const links = [link(1, "یک"), link(2, "دو")];
    expect(registryRole(links, "owner", null, "سه")).toMatchObject({
      names: [{ fa: "یک" }, { fa: "دو" }, { fa: "سه" }], ambiguous: true,
    });
    expect(registryRole([link(1, "يك")], "owner", null, "یک").ambiguous).toBe(false);
    expect(registryRole([], "owner", null, "—", true)).toMatchObject({ names: [], ambiguous: true });
    expect(registryRole([link(1, "")], "owner").ambiguous).toBe(true);
  });
});
