import { describe, expect, it } from "vitest";
import {
  competitionDisciplineLabel,
  competitionTierLabel,
  formatPrizeToman,
  normalizeRaceLocation,
  parseRacePrizes,
  parseWeekNameFallback,
  racingAgeClassLabel,
  racingBloodLabel,
  racingBreedLabel,
  racingConditionTypeLabel,
  racingSeasonLabel,
  racingStatusLabel,
} from "../../src/frontend-kit/racingLabels";
import { formatFinishTime, isPendingResult, raceBadges, raceContext, racePrizeSummary } from "../../src/frontend-kit/racingPresentation";

describe("racingLabels & archive bug regressions", () => {
  it("formats finish times for BOTH scrape:asbdavani.app/YYYY-MM and asbdavani:YYYY-MM-DD", () => {
    expect(formatFinishTime({ is_run: 1, data_origin: "scrape:asbdavani.app/2026-10", time_s: "87764.000" }, "en")).toBe("1:27.764");
    expect(formatFinishTime({ is_run: 1, data_origin: "asbdavani:2026-12-03", time_s: "75519" }, "en")).toBe("1:15.519");
    expect(formatFinishTime({ is_run: 1, data_origin: "asbdavani:2026-12-03", time_s: 61299 }, "fa")).toBe("۱:۰۱.۲۹۹");
    expect(formatFinishTime({ is_run: 1, data_origin: "asbdavani:2026-12-03", time_s: "0" }, "en")).toBeNull();
    expect(formatFinishTime({ is_run: 1, data_origin: "other:2026-12-03", time_s: 61299 }, "en")).toBeNull();
  });

  it("identifies PUBLISHING / unfinalized race entries as pending instead of confirmed starts", () => {
    expect(isPendingResult({ is_run: 1, rank: null, time_s: "0", carried_weight: "0", race_status: "PUBLISHING" })).toBe(true);
    expect(isPendingResult({ is_run: 1, rank: null, time_s: 0, carried_weight: 0 })).toBe(true);
    expect(isPendingResult({ is_run: 1, rank: 3, time_s: "75519", carried_weight: "57.5", race_status: "DONE" })).toBe(false);
    expect(isPendingResult({ is_run: 0, rank: null, time_s: null, carried_weight: 0 })).toBe(false);
  });

  it("handles upstream typos THORUGHBREAD and RESTRIKATED and translates all enums", () => {
    expect(racingBloodLabel("THORUGHBREAD", "fa")).toBe("تروبرد");
    expect(racingBloodLabel("THOROUGHBREAD", "en")).toBe("Thoroughbred");
    expect(racingBloodLabel("DOKHOON", "fa")).toBe("دوخون");
    expect(racingBloodLabel("UNKNOWN", "fa")).toBeNull();

    expect(racingBreedLabel("KHALES", "fa")).toBe("خالص ایرانی");
    expect(racingBreedLabel("YEK_SAR", "fa")).toBe("یک‌سر (خون وارداتی)");
    expect(racingBreedLabel("DO_SAR", "fa")).toBe("دوسر (خون وارداتی)");

    expect(racingConditionTypeLabel("RESTRIKATED", "fa")).toBe("محدود (مشروط)");
    expect(racingConditionTypeLabel("RESTRICTED", "en")).toBe("Restricted");
    expect(racingConditionTypeLabel("CONDITION_STAKES", "fa")).toBe("کاندیشن استیک (شرطی ویژه)");
    expect(racingConditionTypeLabel("RATED_CONDITION", "fa")).toBe("ریتد کاندیشن");
    expect(racingConditionTypeLabel("HANDICAP", "fa")).toBe("هندیکپ (امتیازی)");

    expect(racingAgeClassLabel("FREE_UPPER_4YO", "fa")).toBe("۴ سال به بالا");
    expect(racingAgeClassLabel("ONLY_2YO", "en")).toBe("2-year-olds");
    expect(racingSeasonLabel("FALL", "fa")).toBe("پاییز");
    expect(racingStatusLabel("PUBLISHING", "fa")).toBe("در حال انتشار / منتظر نتیجه");
    expect(racingStatusLabel("DONE", "en")).toBe("Finalized");
  });

  it("normalizes locations and parses week_name fallback when columns are NULL", () => {
    expect(normalizeRaceLocation("آق‌ قلا", "fa")).toBe("آق‌قلا");
    expect(normalizeRaceLocation("آق‌ قلا", "en")).toBe("Aq Qala");
    expect(parseWeekNameFallback("هفته 2 گنبدکاووس 1405")).toEqual({ weekNumber: 2, location: "گنبدکاووس", year: 1405 });
    const ctx = raceContext({
      location: null,
      week_name: "هفته 2 گنبدکاووس 1405",
      week_number: null,
      season: null,
      week_date: "2026-12-05T00:00:00.000Z",
      round_no: null,
      plan_name: null,
      race_name: "کلاس6(65-51)",
      distance_m: null,
      status: "PUBLISHING",
    }, "fa");
    expect(ctx.meeting).toBe("گنبدکاووس · هفته ۲");
    expect(ctx.className).toBe("کلاس۶(۶۵-۵۱)");
    expect(raceBadges({ location: null, season: null, week_date: null, round_no: null, plan_name: null, distance_m: null, status: "PUBLISHING", blood: "THORUGHBREAD", breed: "YEK_SAR" }, "fa").map(b => b.label))
      .toEqual(["در حال انتشار / منتظر نتیجه", "تروبرد", "یک‌سر (خون وارداتی)"]);
  });

  it("parses JSON prizes in Tomans cleanly", () => {
    const json = JSON.stringify([{ rank: 2, prize: 94000000 }, { rank: 1, prize: 211000000 }]);
    expect(parseRacePrizes(json)).toEqual([{ rank: 1, amount: 211000000 }, { rank: 2, amount: 94000000 }]);
    expect(formatPrizeToman(211000000, "en")).toBe("211,000,000 Tomans");
    expect(racePrizeSummary(json, "en")).toBe("1st prize: 211,000,000 Tomans");
    expect(parseRacePrizes("not-json")).toEqual([]);
  });

  it("provides consistent FEIRI competition discipline and tier labels including freestyle and polo", () => {
    expect(competitionDisciplineLabel("show_jumping", "fa")).toBe("پرش با اسب");
    expect(competitionDisciplineLabel("freestyle", "fa")).toBe("نمایش آزاد");
    expect(competitionDisciplineLabel("eventing", "fa")).toBe("سه‌روزه (اونتینگ)");
    expect(competitionDisciplineLabel("polo", "fa")).toBe("چوگان");
    expect(competitionTierLabel("national", "fa")).toBe("کشوری");
  });
});
