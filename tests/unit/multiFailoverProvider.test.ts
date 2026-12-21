import { describe, expect, it } from "vitest";
import { resolveDatabaseForRequest, resolveReadFallbackAfterFailure } from "../../src/db/provider";
import { enforceRateLimit } from "../../src/security/rateLimit";
import type { D1Database } from "@cloudflare/workers-types";

function makeD1Stub(opts: { failProbe?: boolean; failQuery?: boolean; horseCount?: number; canonicalRevision?: number; analyticsStale?: number } = {}): D1Database {
  const probeRow = {
    horse_count: opts.horseCount ?? 91883,
    source_sha256: "36fea1dcc2e5bee3b406a153f71e54b752417b6754820259aa4a6ad93ac02a68",
    import_status: "complete",
    filter_counts: 412,
    canonical_revision: opts.canonicalRevision ?? 0,
    analytics_stale: opts.analyticsStale ?? 0,
    analytics_source_revision: "sha256:6127041eb5b9ce53e0965d2d027819cccb3af83bd54cadcba9af626a674adde6",
    registry_snapshot_revision: "sha256:6127041eb5b9ce53e0965d2d027819cccb3af83bd54cadcba9af626a674adde6",
    filter_revision_min: "sha256:6127041eb5b9ce53e0965d2d027819cccb3af83bd54cadcba9af626a674adde6",
    filter_revision_max: "sha256:6127041eb5b9ce53e0965d2d027819cccb3af83bd54cadcba9af626a674adde6",
  };
  const makeBuilder = (sql: string) => ({
    bind: () => makeBuilder(sql),
    first: async () => {
      if (sql.includes("registry_runtime_counters")) {
        if (opts.failProbe) throw new Error("d1 probe unavailable");
        return probeRow;
      }
      if (opts.failQuery) throw new Error("D1_ERROR: exceeded daily read quota");
      return { count: 1 };
    },
    all: async () => ({ results: [] }),
    run: async () => ({ meta: { changes: 1 } }),
  });
  return {
    prepare: (sql: string) => makeBuilder(sql),
    batch: async () => [],
  } as unknown as D1Database;
}

function baseEnv(d1: D1Database, overrides: Record<string, unknown> = {}): Env {
  const limiter = { limit: async () => ({ success: true }) };
  return {
    APP_ENV: "production",
    DB_PROVIDER_MODE: "d1_primary_with_read_failover",
    SESSION_COOKIE_NAME: "hr_session",
    DB: d1,
    PUBLIC_RATE_LIMITER: limiter,
    AUTH_RATE_LIMITER: limiter,
    EXPENSIVE_RATE_LIMITER: limiter,
    WRITE_RATE_LIMITER: limiter,
    ACCOUNT_RATE_LIMITER: limiter,
    ...overrides,
  } as unknown as Env;
}

describe("d1_primary_with_read_failover policy & multi-tier routing", () => {
  it("routes anonymous public reads to D1 primary when healthy and allows failover", async () => {
    const env = baseEnv(makeD1Stub());
    for (const path of ["/api/horses", "/api/horses/123", "/api/horses/123/racing", "/api/people", "/api/racing/races", "/api/platform/meta", "/api/content/posts"]) {
      const resolved = await resolveDatabaseForRequest(new Request(`https://registry.example${path}`), env);
      expect(resolved.DB_RUNTIME?.active, path).toBe("d1");
      expect(resolved.DB_RUNTIME?.failoverEligible, path).toBe(true);
      expect(resolved.DB_RUNTIME?.failoverUsed, path).toBe(false);
    }
  });

  it("keeps authenticated reads and canonical writes strictly on D1 primary without failover", async () => {
    const env = baseEnv(makeD1Stub({ failProbe: true }));
    const authed = await resolveDatabaseForRequest(
      new Request("https://registry.example/api/horses", { headers: { cookie: "hr_session=abc" } }),
      env,
    );
    expect(authed.DB_RUNTIME?.active).toBe("d1");
    expect(authed.DB_RUNTIME?.failoverEligible).toBe(false);

    const write = await resolveDatabaseForRequest(
      new Request("https://registry.example/api/horses", { method: "POST", body: "{}" }),
      env,
    );
    expect(write.DB_RUNTIME?.active).toBe("d1");
    expect(write.DB_RUNTIME?.failoverEligible).toBe(false);
  });

  it("fails closed with 503 if D1 primary fails and neither Supabase nor Turso is healthy", async () => {
    const env = baseEnv(makeD1Stub({ failProbe: true }));
    await expect(
      resolveDatabaseForRequest(new Request("https://registry.example/api/horses"), env),
    ).rejects.toMatchObject({ status: 503, code: "database_unavailable" });
  });

  it("same-request fallback rejects when no fallback provider is configured", async () => {
    const env = baseEnv(makeD1Stub());
    const selected = await resolveDatabaseForRequest(new Request("https://registry.example/api/horses"), env);
    await expect(
      resolveReadFallbackAfterFailure(new Request("https://registry.example/api/horses"), env, selected),
    ).rejects.toMatchObject({ status: 503, code: "database_unavailable" });
  });

  it("allows anonymous failover on Iran geo reference endpoints", async () => {
    const env = baseEnv(makeD1Stub());
    for (const path of ["/api/geo/provinces", "/api/geo/cities"]) {
      const resolved = await resolveDatabaseForRequest(new Request(`https://registry.example${path}`), env);
      expect(resolved.DB_RUNTIME?.active, path).toBe("d1");
      expect(resolved.DB_RUNTIME?.failoverEligible, path).toBe(true);
    }
  });

  it("unifies AUTH_DB and AI_DB with primary authority in multi-failover mode", async () => {
    const legacyD1 = makeD1Stub({ failProbe: true });
    const primaryD1 = makeD1Stub();
    const env = baseEnv(primaryD1, { AUTH_DB: legacyD1, AI_DB: legacyD1 });
    const resolved = await resolveDatabaseForRequest(
      new Request("https://registry.example/api/horses", { method: "POST", body: "{}" }),
      env,
    );
    expect(resolved.DB_RUNTIME?.active).toBe("d1");
    expect(resolved.AUTH_DB).toBe(resolved.DB);
    expect(resolved.AI_DB).toBe(resolved.DB);
  });

  it("keeps live write primary healthy after real writes advance canonical_revision, horse_count, and analytics_stale", async () => {
    const postWritePrimary = makeD1Stub({ horseCount: 91885, canonicalRevision: 2, analyticsStale: 1 });
    const env = baseEnv(postWritePrimary);
    const resolved = await resolveDatabaseForRequest(new Request("https://registry.example/api/horses"), env);
    expect(resolved.DB_RUNTIME?.active).toBe("d1");
    expect(resolved.DB_RUNTIME?.failoverUsed).toBe(false);
  });

  it("still fails closed when a live write primary drops far below its horse-count safety floor", async () => {
    const wipedPrimary = makeD1Stub({ horseCount: 10, canonicalRevision: 2, analyticsStale: 1 });
    const env = baseEnv(wipedPrimary);
    await expect(
      resolveDatabaseForRequest(new Request("https://registry.example/api/horses"), env),
    ).rejects.toMatchObject({ status: 503, code: "database_unavailable" });
  });

  it("admits expensive read limiter when D1 counter fails under d1_primary_with_read_failover while keeping auth/write fail-closed", async () => {
    const brokenD1 = makeD1Stub({ failQuery: true });
    const env = baseEnv(brokenD1);
    await expect(enforceRateLimit(new Request("https://registry.example/api/search?q=test"), env, "expensive")).resolves.toBeUndefined();
    await expect(enforceRateLimit(new Request("https://registry.example/api/auth/login", { method: "POST" }), env, "auth")).rejects.toMatchObject({ status: 503, code: "rate_limiter_unavailable" });
    await expect(enforceRateLimit(new Request("https://registry.example/api/horses", { method: "POST" }), env, "write")).rejects.toMatchObject({ status: 503, code: "rate_limiter_unavailable" });
  });
});
