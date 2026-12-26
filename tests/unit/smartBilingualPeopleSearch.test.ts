import { describe, expect, it } from "vitest";
import { phoneticSkeletonMatch, phoneticSkeletonToken } from "../../src/search/phonetic";
import { parseSearchQuery, toPhoneticFtsExpression, toPhoneticPostgresTsQuery } from "../../src/search/query";
import {
  expandShortBilingualToken,
  phoneticLatinRegex,
  phoneticPersianRegex,
  scorePersonCandidate,
  sqlPersianFoldExpr,
} from "../../src/search/peopleSearch";

describe("smart bilingual / Finglish / Persian / Arabic phonetic matching", () => {
  const iranianPairs: Array<[string, string]> = [
    ["Seyed", "سید"],
    ["Sayed", "سید"],
    ["Seyyed", "سید"],
    ["Heydari", "حیدری"],
    ["Heidari", "حیدری"],
    ["Haidari", "حیدری"],
    ["Davoud", "داوود"],
    ["Davood", "داود"],
    ["Shahriar", "شهریار"],
    ["Shahryar", "شهریار"],
    ["Teymour", "تیمور"],
    ["Keivan", "کیوان"],
    ["Keyvan", "کیوان"],
    ["Meysam", "میثم"],
    ["Meisam", "میثم"],
    ["Hossein", "حسین"],
    ["Hosein", "حسين"],
    ["Hussein", "حسین"],
    ["Mohammad", "محمد"],
    ["Mohamad", "محمد"],
    ["Alireza", "علیرضا"],
    ["Reza", "رضا"],
    ["Morteza", "مرتضی"],
    ["Mostafa", "مصطفی"],
    ["Gholam", "غلام"],
    ["Qolam", "غلام"],
    ["Kaveh", "کاوه"],
    ["Siavash", "سیاوش"],
    ["Kavous", "کاووس"],
    ["Yousefi", "یوسفی"],
    ["Yazd", "یزد"],
    ["Yorit", "یوریت"],
  ];

  it("matches common Iranian English/Finglish/Persian/Arabic names identically", () => {
    for (const [en, fa] of iranianPairs) {
      expect(phoneticSkeletonToken(en), `${en} vs ${fa}`).toBe(phoneticSkeletonToken(fa));
      expect(phoneticSkeletonMatch(en, fa), `${en} vs ${fa}`).toBe(1);
    }
  });

  it("adds joined 2-word phonetic skeletons for compound names like 'ali reza'", () => {
    const parsed = parseSearchQuery("ali reza");
    expect(toPhoneticPostgresTsQuery(parsed)).toContain("ph_lrz");
    expect(toPhoneticFtsExpression(parsed)).toContain('ph lrz');
  });

  it("builds safe phonetic regexes matching cross-script spelling variants", () => {
    const latRe = new RegExp(phoneticLatinRegex("حسين")!, "i");
    expect(latRe.test("Hossein")).toBe(true);
    expect(latRe.test("Hosein")).toBe(true);
    expect(latRe.test("Hussein")).toBe(true);

    const faRe = new RegExp(phoneticPersianRegex("hosein")!);
    expect(faRe.test("حسین")).toBe(true);
    expect(faRe.test("حسینی")).toBe(true);
  });

  it("expands ultra-short bilingual tokens like ali <-> علی", () => {
    expect(expandShortBilingualToken("ali")).toContain("علی");
    expect(expandShortBilingualToken("علی")).toContain("ali");
  });

  it("builds aligned Arabic/Persian folding SQL for both Postgres and SQLite", () => {
    const pg = sqlPersianFoldExpr("ps.name_native", true);
    expect(pg).toContain("chr(8204)");
    expect(pg).toContain("chr(1600)");
    expect(pg).toContain("translate(");
    const sq = sqlPersianFoldExpr("p.name_native", false);
    expect(sq).toContain("replace(");
    expect(sq).toContain("ي");
    expect(sq).toContain("ك");
  });

  it("ranks exact, compact, reordered, cross-script phonetic, and alias hits accurately", () => {
    const exact = scorePersonCandidate({ id: 1, name_latin: "Reza Zamani", name_native: "رضا زمانی" }, "reza zamani");
    const reversed = scorePersonCandidate({ id: 2, name_latin: "Zamani Reza", name_native: "زمانی رضا" }, "reza zamani");
    const phoneticCross = scorePersonCandidate({ id: 3, name_latin: "Hosein Heydari", name_native: "حسین حیدری" }, "hussein heidari");
    const persianToLatin = scorePersonCandidate({ id: 4, name_latin: "Reza Zamani", name_native: null }, "رضا زمانی");
    const aliasOnly = scorePersonCandidate({ id: 5, name_latin: "Canonical Owner", name_native: "مالک اصلی" }, "old name", new Set([5]));
    const collapsed = scorePersonCandidate({ id: 6, name_latin: "Alireza Ahmadi", name_native: "علیرضا احمدی" }, "ali reza");

    expect(exact).toBeGreaterThan(reversed);
    expect(reversed).toBeGreaterThan(0);
    expect(phoneticCross).toBeGreaterThan(50);
    expect(persianToLatin).toBeGreaterThan(50);
    expect(aliasOnly).toBeGreaterThan(0);
    expect(collapsed).toBeGreaterThan(50);
  });
});
