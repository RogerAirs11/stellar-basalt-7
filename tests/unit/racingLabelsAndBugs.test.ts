import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
import { breedEncoding, coatColorEncoding } from "../../src/frontend-kit/registryEncoding";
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
  racingGoingLabel,
  racingSexLabel,
  racingStatusLabel,
  racingSurfaceLabel,
} from "../../src/frontend-kit/racingLabels";
import { formatFinishTime, isPendingResult, raceBadges, raceContext, racePrizeSummary, runnerCareerSummary, runnerPedigreeSummary, runnerProfileMeta, safeExternalMediaUrl } from "../../src/frontend-kit/racingPresentation";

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

  it("normalizes all Thoroughbred spellings (standard + upstream typos)", () => {
    expect(racingBloodLabel("THOROUGHBRED", "en")).toBe("Thoroughbred");
    expect(racingBloodLabel("THOROUGHBRED", "fa")).toBe("تروبرد");
    expect(racingBloodLabel("THOROUGHBREAD", "en")).toBe("Thoroughbred");
    expect(racingBloodLabel("THORUGHBREAD", "fa")).toBe("تروبرد");
  });

  it("uses standard equine coat and breed terms across EN/FA/AR/FR", () => {
    expect(coatColorEncoding("bay", "ar")?.label).toBe("كميت");
    expect(coatColorEncoding("dark bay", "ar")?.label).toBe("كميت داكن");
    expect(coatColorEncoding("chestnut", "ar")?.label).toBe("أشقر");
    expect(coatColorEncoding("roan", "ar")?.label).toBe("روان");
    expect(coatColorEncoding("roan", "ar")?.label).not.toBe("أبلق");
    expect(coatColorEncoding("skewbald", "ar")?.label).toBe("أبلق");
    expect(coatColorEncoding("skewbald", "en")?.label).toBe("Pinto / Skewbald");
    expect(coatColorEncoding("dun", "fr")?.label).toBe("Dun");
    expect(coatColorEncoding("buckskin", "fr")?.label).toBe("Isabelle");
    expect(coatColorEncoding("roan", "fr")?.label).toBe("Rouan");
    expect(breedEncoding("thoroughbred", "fr")?.label).toBe("Pur-sang");
    expect(breedEncoding("kurdish", "fa")?.label).toBe("کُرد");
    expect(breedEncoding("caspian", "fa")?.label).toBe("کاسپین (خزری)");
    expect(breedEncoding("legally imported", "ar")?.label).toBe("مستورد قانونيًا");
  });

  it("keeps all racing terminology keys present in Core FR and AR dictionaries", () => {
    const root = REPO_ROOT;
    const fr = JSON.parse(readFileSync(resolve(root, "src/shared/uiCopy.fr.json"), "utf8"));
    const ar = JSON.parse(readFileSync(resolve(root, "src/shared/uiCopy.ar.json"), "utf8"));
    const required = [
      "Horse racing", "Beauty show (halter)", "Polo", "Result detail", "Racing record",
      "Confirmed starts", "Pending / unresulted", "Pending results or non-runners", "Pending result",
      "Tack / tools weight", "Gap behind winner (dL)", "Winner", "Prize breakdown",
      "All tracks", "All bloodlines", "All distances", "All statuses",
      "Saddlecloth No.", "Entry rating (IOR)", "Assigned weight", "Carried weight",
      "Jockey", "Owner at the race", "Owner on the racecard", "Recorded time",
      "Did not start", "Result not confirmed", "No placing recorded",
      "Race meeting", "Class / conditions", "Race card", "Racing archive",
    ];
    for (const key of required) {
      expect(fr[key], `FR missing: ${key}`).toBeTruthy();
      expect(ar[key], `AR missing: ${key}`).toBeTruthy();
    }
    expect(ar["Main strain"]).toBe("الرسن الرئيسي");
  });

  it("uses accurate Arabian strain and non-human plural grammar in Arabic frontend dictionaries", () => {
    const root = REPO_ROOT;
    const edx = readFileSync(resolve(root, "src/web/frontends/equidata-elite/arabicCopy.json"), "utf8");
    const fei = readFileSync(resolve(root, "src/web/frontends/fei-classic/arabicCopy.json"), "utf8");
    const retro = readFileSync(resolve(root, "src/web/frontends/retro-astra/transplant/i18n/arabicInline.json"), "utf8");
    const retroMsgs = readFileSync(resolve(root, "src/web/frontends/retro-astra/transplant/i18n/arabicMessages.json"), "utf8");
    expect(edx).toContain("كل الأرسان الرئيسية");
    expect(edx).toContain("الرسن الفرعي");
    expect(edx).not.toContain("الشعب الرئيسية");
    expect(fei).toContain("أعلى الأرسان الرئيسية");
    expect(fei).toContain("النسل المسجّل");
    expect(fei).not.toContain("الشعب الرئيسية");
    expect(fei).not.toContain("المواليد المسجّلون");
    expect(retro).toContain("الأرسان الرئيسية");
    expect(retro).toContain("النسل المسجّل");
    expect(retroMsgs).not.toContain("لحصان كهر");
  });

  it("resolves racing labels natively in all 4 locales (en, fa, ar, fr)", () => {
    expect(competitionDisciplineLabel("show_jumping", "ar")).toBe("قفز الحواجز");
    expect(competitionDisciplineLabel("show_jumping", "fr")).toBe("Saut d’obstacles");
    expect(racingBloodLabel("THOROUGHBRED", "ar")).toBe("ثوروبريد");
    expect(racingBloodLabel("THOROUGHBRED", "fr")).toBe("Pur-sang");
    expect(racingConditionTypeLabel("HANDICAP", "ar")).toBe("هانديكاب (تكافؤ)");
    expect(racingConditionTypeLabel("MAIDEN", "fr")).toBe("Maiden");
    expect(racingSeasonLabel("FALL", "ar")).toBe("الخريف");
    expect(racingSeasonLabel("FALL", "fr")).toBe("Automne");
    expect(racingStatusLabel("DONE", "ar")).toBe("نهائي");
    expect(racingStatusLabel("DONE", "fr")).toBe("Définitif");
    expect(racingSurfaceLabel("DIRT", "fa")).toBe("خاکی");
    expect(racingGoingLabel("GOOD", "fr")).toBe("Bon");
    expect(racingSexLabel("نریان", "en")).toBe("Stallion");
    expect(racingSexLabel("STALLION", "ar")).toBe("فحل");
    expect(racingSexLabel("FILLY", "fr")).toBe("Pouliche");
    expect(normalizeRaceLocation("آق‌قلا", "ar")).toBe("آق قلا");
    expect(normalizeRaceLocation("تهران", "fr")).toBe("Téhéran");
    expect(formatPrizeToman(1000000, "fr")).toContain("tomans");
  });

  it("formats runner pedigree, career form, profile metadata, surface/going badges and validates replay URLs", () => {
    expect(runnerPedigreeSummary({ sire_name: "ريو", dam_name: "آهو" })).toBe("ريو × آهو");
    expect(runnerPedigreeSummary({ sire_name: null, dam_name: null })).toBeNull();
    expect(runnerCareerSummary({ horse_starts: 12, horse_p1: 3, horse_p2: 2, horse_p3: 1 }, "en")).toBe("12: 3-2-1");
    expect(runnerCareerSummary({ horse_starts: 0, horse_p1: 0, horse_p2: 0, horse_p3: 0 }, "en")).toBeNull();
    expect(runnerProfileMeta({ horse_sex: "COLT", horse_birthdate: "2023-04-10" }, "en", "greg")).toBe("Colt · 2023");
    expect(safeExternalMediaUrl("https://example.com/replay/1")).toBe("https://example.com/replay/1");
    expect(safeExternalMediaUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalMediaUrl("http://insecure.example.com/v.mp4")).toBeNull();
    const badges = raceBadges({
      location: "تهران",
      season: "FALL",
      week_date: "2026-12-05",
      round_no: 2,
      plan_name: null,
      distance_m: 1400,
      status: "DONE",
      surface: "DIRT",
      going: "FAST",
      start_time: "14:30",
    }, "en").map(b => b.label);
    expect(badges).toEqual(["Finalized", "Dirt", "Fast", "14:30"]);
  });
});
