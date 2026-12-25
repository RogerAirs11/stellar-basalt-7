import { describe, expect, it } from "vitest";
import {
  cleanDisplayName,
  classifyCompoundOwner,
  normalizePersonKey,
  planPersonDedupe,
} from "../../src/registry/personNormalization";

describe("personNormalization", () => {
  it("folds Arabic Yeh/Kaf, Tatweel, and whitespace without losing case in display", () => {
    expect(cleanDisplayName("  علي\u0640  \u0643ریم  ")).toBe("علی کریم");
    expect(cleanDisplayName("  Ali\u00A0  Rezaei  ")).toBe("Ali Rezaei");
    expect(normalizePersonKey("علي كريم")).toBe(normalizePersonKey("علی کریم"));
    expect(normalizePersonKey("  Ali   Rezaei ")).toBe("ali rezaei");
  });

  it("splits unambiguous joint people and propagates shared surnames safely", () => {
    expect(classifyCompoundOwner("Pantea Yamin & Parham Yamin", null)).toEqual({
      classification: "co_owners_safe",
      reason: "joint_people_verified",
      parts: [
        { name: "Pantea Yamin", sharePercent: null, isOrg: false },
        { name: "Parham Yamin", sharePercent: null, isOrg: false },
      ],
    });

    expect(classifyCompoundOwner("Mohammad & Hossein Hanai", null)).toEqual({
      classification: "co_owners_safe",
      reason: "joint_people_verified",
      parts: [
        { name: "Mohammad Hanai", sharePercent: null, isOrg: false },
        { name: "Hossein Hanai", sharePercent: null, isOrg: false },
      ],
    });

    expect(classifyCompoundOwner("Ali Rezaei 60% & Sara Mohammadi 40%", null)).toEqual({
      classification: "co_owners_safe",
      reason: "joint_people_verified",
      parts: [
        { name: "Ali Rezaei", sharePercent: 60, isOrg: false },
        { name: "Sara Mohammadi", sharePercent: 40, isOrg: false },
      ],
    });
  });

  it("routes person+farm, truncated, bilingual, org, and initial strings to review instead of corrupting them", () => {
    expect(classifyCompoundOwner("Alireza Rafi, Rafi Arabian Farm", null).classification).toBe("person_and_org");
    expect(classifyCompoundOwner("Chaharmahal And Bakhtiari Equestrian Community", null).classification).toBe("co_owners_ambiguous");
    expect(classifyCompoundOwner(null, "ثابت و سخی ا... نظری").classification).toBe("co_owners_ambiguous");
    expect(classifyCompoundOwner(null, "ملیسا،رومیسا و مرسانا ایگدری").classification).toBe("co_owners_ambiguous");
    expect(classifyCompoundOwner("Seif F. and Ghavidel", null).classification).toBe("co_owners_ambiguous");
    expect(classifyCompoundOwner("علی رضایی / Ali Rezaei", null).classification).toBe("co_owners_ambiguous");
    expect(classifyCompoundOwner("A. Kuijf & A. Bakkenes", null).classification).toBe("co_owners_ambiguous");
    expect(classifyCompoundOwner("Mrs. J a & P Hogan", null).classification).toBe("co_owners_ambiguous");
    expect(classifyCompoundOwner("Nourollahi and Nour Khoshe", null).classification).toBe("co_owners_ambiguous");
    expect(classifyCompoundOwner("Ali Rezaei 70% & Sara Mohammadi 50%", null).classification).toBe("co_owners_ambiguous");
  });

  it("deduplicates only exact canonical collisions and protects blank placeholders", () => {
    const clusters = planPersonDedupe([
      { id: 100, name_latin: null, name_native: null, data_origin: "registry", link_count: 500 },
      { id: 101, name_latin: "   ", name_native: "", data_origin: "registry", link_count: 200 },
      { id: 50, name_latin: "Abdol Ghafour Sharifi", name_native: "Abdol Ghafour Sharifi", data_origin: "asbdavani", link_count: 10 },
      { id: 20, name_latin: "Abdol  Ghafour Sharifi", name_native: "عبدالغفور شریفی", data_origin: "registry", link_count: 2 },
      { id: 80, name_latin: "abdol ghafour sharifi", name_native: "عبدالغفور شريفی", data_origin: "registry", link_count: 99 },
      { id: 1, name_latin: "Unique Person", name_native: "شخص یکتا", data_origin: "registry", link_count: 1 },
    ]);

    expect(clusters).toEqual([
      {
        latinKey: "abdol ghafour sharifi",
        nativeKey: "عبدالغفور شریفی",
        survivorId: 80, // Persian native + registry origin + highest link count
        duplicateIds: [20],
      },
    ]);
  });
});
