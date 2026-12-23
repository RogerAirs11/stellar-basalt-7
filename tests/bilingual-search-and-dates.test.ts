import { describe, expect, it } from "vitest";
import { hasLatinLetters, hasPersianScript, normalizePersianScript, normalizeText, quoteFtsPhrase } from "../src/search/normalize";
import { draftTransliteratePersian, isLikelyScriptMismatch, phoneticSkeletonMatch, phoneticSkeletonText, phoneticSkeletonToken } from "../src/search/phonetic";
import { parseSearchQuery, toPhoneticFtsExpression, toSafeTrigramPhrase } from "../src/search/query";
import { isGregorianLeapYear, isSolarHijriLeapYear, parseRegistryDate, toGregorian, toSolarHijri } from "../src/registry/dates";

describe("normalize.ts — Arabic/Persian folding & safe FTS quoting", () => {
  it("folds Arabic variants, diacritics, tatweel, ZWNJ, and digits", () => {
    expect(normalizePersianScript("چابك")).toBe("چابک");
    expect(normalizeText("محمّدي")).toBe("محمدی");
    expect(normalizeText("خــرم‌آباد")).toBe("خرم آباد");
    expect(normalizeText("۱۴۰۲/۰۵/۱۴")).toBe("1402 05 14");
    expect(hasPersianScript("چابک")).toBe(true);
    expect(hasPersianScript("CHABOCK")).toBe(false);
    expect(hasLatinLetters("CHABOCK")).toBe(true);
    expect(hasLatinLetters("چابک")).toBe(false);
  });
  it("safely quotes FTS5 phrases", () => {
    expect(quoteFtsPhrase('chabok "fast" OR NEAR')).toBe('"chabok fast or near"');
    expect(toSafeTrigramPhrase("آزاد")).toBe('"آزاد"');
  });
});

describe("phonetic.ts — cross-script English / Finglish / Persian matching", () => {
  const pairs: Array<[string, string]> = [
    ["CHABOCK","chabok"],["chabok","چابک"],["چابک","چابك"],["Ahwaz","Ahvaz"],["Ahvaz","اهواز"],
    ["Gonbad","گنبد"],["Shiraz","شیراز"],["Esfahan","Isfahan"],["Isfahan","اصفهان"],["Mohammadi","محمدی"],
    ["Firouz","Firuz"],["Firuz","فیروز"],["Khorramabad","خرم آباد"],["Yorit","یوریت"],["Saeed","سعید"],
    ["Varamin","ورامین"],["Yazd","یزد"],["Kerman","کرمان"],["Mashhad","مشهد"],["Tehran","تهران"],
  ];
  it("matches all 20 golden pairs identically", () => {
    for (const [a, b] of pairs) {
      expect(phoneticSkeletonToken(a), `${a} vs ${b}`).toBe(phoneticSkeletonToken(b));
      expect(phoneticSkeletonMatch(a, b)).toBe(1);
    }
  });
  it("generates joined bigrams and ph FTS expressions", () => {
    expect(phoneticSkeletonText("خرم آباد")).toContain(phoneticSkeletonToken("Khorramabad"));
    expect(toPhoneticFtsExpression(parseSearchQuery("chabok ahvaz"))).toContain('all_text:"ph cbk"');
  });
  it("catches mismatched people native names while allowing true pairs", () => {
    expect(isLikelyScriptMismatch("Mohammad Mohammadi", "خانم لوییز فیروز")).toBe(true);
    expect(isLikelyScriptMismatch("Hadi Mehraban", "مصطفی خلیقی سید")).toBe(true);
    expect(isLikelyScriptMismatch("Abolfazl Vakili", "زهرا وکیلی")).toBe(true);
    expect(isLikelyScriptMismatch("Mohammad Mohammadi", "محمد محمدی")).toBe(false);
    expect(isLikelyScriptMismatch("Komeil Jaafari", "کمیل جعفری")).toBe(false);
  });
  it("draft-transliterates Persian to Latin Title Case", () => {
    expect(draftTransliteratePersian("چابک").toLowerCase()).toBe("chabk");
  });
});

describe("dates.ts — Shamsi <-> Miladi conversion & leap years", () => {
  it("round-trips exact days including leap days", () => {
    for (const s of [{ gy: 2024, gm: 2, gd: 29 }, { gy: 2025, gm: 3, gd: 20 }, { gy: 2000, gm: 1, gd: 1 }, { gy: 2023, gm: 8, gd: 5 }, { gy: 2026, gm: 12, gd: 22 }]) {
      const sh = toSolarHijri(s.gy, s.gm, s.gd);
      expect(toGregorian(sh.jy, sh.jm, sh.jd)).toEqual(s);
    }
    expect(isGregorianLeapYear(2024)).toBe(true);
    expect(isGregorianLeapYear(2025)).toBe(false);
    expect(isSolarHijriLeapYear(1403)).toBe(true);
    expect(isSolarHijriLeapYear(1404)).toBe(false);
  });
  it("validates partial year/month/day registry dates cleanly", () => {
    expect(parseRegistryDate({ value: "1402", precision: "year", calendar: "solar_hijri" }, 2027).ok).toBe(true);
    expect(parseRegistryDate({ value: "1404-12-30", precision: "day", calendar: "solar_hijri" }, 2027).ok).toBe(false);
    expect(parseRegistryDate({ value: "1403-12-30", precision: "day", calendar: "solar_hijri" }, 2027).ok).toBe(true);
  });
});
