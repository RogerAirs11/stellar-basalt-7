import { describe, expect, it } from "vitest";
import {
  REGISTRY_REV_CACHE_TTL_SECONDS,
  buildRegistryRevCacheKey,
  readRegistryRevision,
  registryRevCacheEligible,
  registryRevCacheTtl,
} from "../../src/db/registryRevisionCache";
import type { D1Database } from "@cloudflare/workers-types";

describe("registryRevCacheTtl", () => {
  it("covers exactly the hot anonymous registry paths", () => {
    expect(registryRevCacheTtl("/api/horses")).toBe(REGISTRY_REV_CACHE_TTL_SECONDS);
    expect(registryRevCacheTtl("/api/horses/")).toBe(REGISTRY_REV_CACHE_TTL_SECONDS);
    expect(registryRevCacheTtl("/api/search")).toBe(REGISTRY_REV_CACHE_TTL_SECONDS);
    expect(registryRevCacheTtl("/api/registry/facets")).toBe(REGISTRY_REV_CACHE_TTL_SECONDS);
  });
  it("does not cover detail, admin, ai or look-alike paths", () => {
    for (const p of ["/api/horses/123", "/api/horsesfoo", "/api/searchquery", "/api/analytics/registry",
      "/api/platform/meta", "/api/content/posts", "/api/search/meta", "/api/admin/horses", "/"]) {
      expect(registryRevCacheTtl(p), p).toBeNull();
    }
  });
});

function req(path: string, init: RequestInit = {}, headers: Record<string, string> = {}): Request {
  return new Request(`https://equine-registry-live.rogerfires10.workers.dev${path}`, { ...init, headers });
}

describe("registryRevCacheEligible", () => {
  it("accepts anonymous GETs", () => {
    expect(registryRevCacheEligible(req("/api/horses?sort=importance&limit=8"))).toBe(true);
  });
  it("rejects anything carrying credentials", () => {
    expect(registryRevCacheEligible(req("/api/horses", {}, { cookie: "horse_registry_session=abc" }))).toBe(false);
    expect(registryRevCacheEligible(req("/api/horses", {}, { authorization: "Bearer x" }))).toBe(false);
    expect(registryRevCacheEligible(req("/api/horses", {}, { "x-api-key": "k" }))).toBe(false);
  });
  it("rejects non-GET methods and explicit no-store requests", () => {
    expect(registryRevCacheEligible(req("/api/horses", { method: "POST" }))).toBe(false);
    expect(registryRevCacheEligible(req("/api/horses", {}, { "cache-control": "no-store" }))).toBe(false);
    expect(registryRevCacheEligible(req("/api/horses", {}, { "cache-control": "no-cache" }))).toBe(false);
    expect(registryRevCacheEligible(req("/api/horses", {}, { pragma: "no-cache" }))).toBe(false);
  });
});

describe("buildRegistryRevCacheKey", () => {
  const r = req("/api/horses?sort=importance&limit=8&page=2");
  it("pins key to revision and build, preserving query", () => {
    const k = buildRegistryRevCacheKey(r, 10860, "0.101.0");
    const u = new URL(k.url);
    expect(u.searchParams.get("sort")).toBe("importance");
    expect(u.searchParams.get("page")).toBe("2");
    expect(u.searchParams.get("__registry_rev")).toBe("10860");
    expect(u.searchParams.get("__registry_build")).toBe("0.101.0");
  });
  it("changes key whenever revision changes (the invalidation mechanism)", () => {
    expect(buildRegistryRevCacheKey(r, 10860, "0.101.0").url)
      .not.toBe(buildRegistryRevCacheKey(r, 10861, "0.101.0").url);
  });
});

function fakeDb(first: () => Promise<unknown>): D1Database {
  return { prepare: () => ({ first }) } as unknown as D1Database;
}

describe("readRegistryRevision", () => {
  it("accepts integer and integer-like string revisions", async () => {
    expect(await readRegistryRevision(fakeDb(async () => ({ revision: 10860 })))).toBe(10860);
    expect(await readRegistryRevision(fakeDb(async () => ({ revision: "10860" })))).toBe(10860);
    expect(await readRegistryRevision(fakeDb(async () => ({ revision: 0 })))).toBe(0);
  });
  it("rejects malformed, missing, or hostile rows — cache must fail open", async () => {
    expect(await readRegistryRevision(fakeDb(async () => null))).toBeNull();
    expect(await readRegistryRevision(fakeDb(async () => ({})))).toBeNull();
    expect(await readRegistryRevision(fakeDb(async () => ({ revision: "abc" })))).toBeNull();
    expect(await readRegistryRevision(fakeDb(async () => ({ revision: "1; DROP TABLE horses" })))).toBeNull();
    expect(await readRegistryRevision(fakeDb(async () => ({ revision: 2 ** 53 })))).toBeNull();
    expect(await readRegistryRevision(fakeDb(async () => ({ revision: -1 })))).toBeNull();
    expect(await readRegistryRevision(fakeDb(async () => { throw new Error("relation does not exist"); }))).toBeNull();
  });
});
