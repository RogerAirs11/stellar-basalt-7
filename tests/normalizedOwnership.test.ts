import { describe, expect, it } from "vitest";
import {
  CANONICAL_PERSON_ROLES,
  isCompoundOwnerName,
  normalizePersonDisplayName,
  splitSharesEqually,
  validateCoOwners,
} from "../src/registry/coOwners";

describe("normalized ownership & canonical roles", () => {
  it("exposes all 18 canonical equestrian & registry roles", () => {
    expect(CANONICAL_PERSON_ROLES.length).toBe(18);
    for (const r of ["owner", "breeder", "rider", "jockey", "coach", "trainer", "referee", "judge", "vet", "club", "farm", "organization"]) {
      expect(CANONICAL_PERSON_ROLES).toContain(r);
    }
  });

  it("splits shares equally and sums strictly to 100.00%", () => {
    expect(splitSharesEqually(0)).toEqual([]);
    expect(splitSharesEqually(2)).toEqual([50, 50]);
    const three = splitSharesEqually(3);
    expect(three).toEqual([33.34, 33.33, 33.33]);
    expect(Math.round(three.reduce((a, b) => a + b, 0) * 100) / 100).toBe(100);
  });

  it("flags compound joint-owner strings accurately", () => {
    expect(isCompoundOwnerName("Shahrzad Amir Aslani & Saman Moradi Fard")).toBe(true);
    expect(isCompoundOwnerName("علی رضایی و سارا محمدی")).toBe(true);
    expect(isCompoundOwnerName("Ali Rezaei / Sara Mohammadi")).toBe(true);
    expect(isCompoundOwnerName("Saman Moradi Fard")).toBe(false);
    expect(isCompoundOwnerName("Shohada Equestrian Club")).toBe(false);
  });

  it("accepts distinct linked person_id owners and normalizes legacy_person_id", () => {
    const res = validateCoOwners([
      { person_id: 5, owner_name_latin: "Shahrzad Amir Aslani", share_percent: 50 },
      { person_id: 15157, owner_name_latin: "Saman Moradi Fard", share_percent: 50 },
    ]);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.normalized[0].person_id).toBe(5);
      expect(res.normalized[0].legacy_person_id).toBe(5);
      expect(res.normalized[1].person_id).toBe(15157);
      expect(res.summary.is_complete_100).toBe(true);
    }
  });

  it("rejects duplicate linked person_id rows on the same horse", () => {
    const res = validateCoOwners([
      { person_id: 5, owner_name_latin: "Owner A", share_percent: 50 },
      { legacy_person_id: 5, owner_name_latin: "Owner A duplicate", share_percent: 50 },
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("duplicate_owner_person");
  });
  it("flags unspaced slash, plus, and Persian comma compounds while allowing initials and hyphens", () => {
    expect(isCompoundOwnerName("Ghalavand Katharina/Gottstein Heidi")).toBe(true);
    expect(isCompoundOwnerName("Ali Motejari+ Ali Amini")).toBe(true);
    expect(isCompoundOwnerName("دایان، آرتا")).toBe(true);
    expect(isCompoundOwnerName("S. Abbas Seyed Hosseini")).toBe(false);
    expect(isCompoundOwnerName("Al-Khor")).toBe(false);
  });

  it("normalizes spacing typos and Arabic/Persian characters cleanly", () => {
    expect(normalizePersonDisplayName("  S .Abbas   Seyed Hosseini ", "latin")).toBe("S. Abbas Seyed Hosseini");
    expect(normalizePersonDisplayName(" علي   رضايي ", "native")).toBe("علی رضایی");
    expect(normalizePersonDisplayName("   ", "latin")).toBeNull();
  });
});
