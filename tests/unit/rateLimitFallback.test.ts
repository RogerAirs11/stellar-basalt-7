import { describe, expect, it, vi } from "vitest";
import { enforceAccountLoginLimit, enforceRateLimit } from "../../src/security/rateLimit";
import { isDatabaseQuotaError } from "../../src/worker";

function makeCounterDb(options: { fail?: boolean; counts?: Record<string, number> } = {}): D1Database & { calls: string[] } {
  const calls: string[] = [];
  const counts = options.counts ?? {};
  return {
    calls,
    prepare(sql: string) {
      calls.push(sql);
      return {
        bind(key: string) {
          return {
            async first<T>() {
              if (options.fail) throw new Error("D1_ERROR: exceeded free tier daily row read limit");
              counts[key] = (counts[key] ?? 0) + 1;
              return { count: counts[key] } as T;
            },
          };
        },
      };
    },
  } as unknown as D1Database & { calls: string[] };
}

function makeEnv(db: D1Database, mode = "d1_primary_with_read_failover"): Env {
  const allow = { async limit() { return { success: true }; } };
  return {
    APP_ENV: "production",
    DB_PROVIDER_MODE: mode,
    DB: db,
    PUBLIC_RATE_LIMITER: allow,
    AUTH_RATE_LIMITER: allow,
    EXPENSIVE_RATE_LIMITER: allow,
    WRITE_RATE_LIMITER: allow,
    ACCOUNT_RATE_LIMITER: allow,
  } as unknown as Env;
}

describe("rate-limit durable store failover & canonical routing", () => {
  it("fails over auth & write rate limits to secondary store when D1 fails, and still enforces 429", async () => {
    const brokenD1 = makeCounterDb({ fail: true });
    const supabaseFallback = makeCounterDb();
    const env = makeEnv(brokenD1, "d1_primary_with_read_failover");
    const req = () =>
      new Request("https://registry.example/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "1.2.3.4" },
        body: JSON.stringify({ email: "owner@horse-db.app", password: "wrong" }),
      });

    for (let i = 0; i < 10; i++) {
      await expect(
        enforceRateLimit(req(), env, "auth", { db: brokenD1, fallbackDb: () => supabaseFallback }),
      ).resolves.toBeUndefined();
    }
    await expect(
      enforceRateLimit(req(), env, "auth", { db: brokenD1, fallbackDb: () => supabaseFallback }),
    ).rejects.toMatchObject({ status: 429, code: "rate_limited" });

    // Per-account limiter also fails over cleanly and enforces 5/min
    for (let i = 0; i < 5; i++) {
      await expect(
        enforceAccountLoginLimit(req(), env, { db: brokenD1, fallbackDb: () => supabaseFallback }),
      ).resolves.toBeUndefined();
    }
    await expect(
      enforceAccountLoginLimit(req(), env, { db: brokenD1, fallbackDb: () => supabaseFallback }),
    ).rejects.toMatchObject({ status: 429, code: "rate_limited" });
  });

  it("stays fail-closed (503) for auth when both primary and fallback stores fail", async () => {
    const brokenD1 = makeCounterDb({ fail: true });
    const brokenFallback = makeCounterDb({ fail: true });
    const env = makeEnv(brokenD1, "d1_primary_with_read_failover");
    const req = new Request("https://registry.example/api/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": "5.6.7.8" },
    });
    await expect(
      enforceRateLimit(req, env, "auth", { db: brokenD1, fallbackDb: () => brokenFallback }),
    ).rejects.toMatchObject({ status: 503, code: "rate_limiter_unavailable" });
  });

  it("never touches env.DB when an explicit canonical store is provided", async () => {
    const d1 = makeCounterDb();
    const supabasePrimary = makeCounterDb();
    const env = makeEnv(d1, "supabase_full");
    const fallbackDb = vi.fn(() => d1);
    const req = new Request("https://registry.example/api/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": "9.9.9.9" },
    });

    await expect(enforceRateLimit(req, env, "auth", { db: supabasePrimary, fallbackDb })).resolves.toBeUndefined();
    expect(supabasePrimary.calls.length).toBe(1);
    expect(d1.calls.length).toBe(0);
    expect(fallbackDb).not.toHaveBeenCalled();
  });
});

describe("database quota error classification", () => {
  it("recognizes D1 free-tier quota errors and ignores unrelated failures", () => {
    expect(isDatabaseQuotaError(new Error("D1_ERROR: Your account has exceeded D1's free tier daily row read limit"))).toBe(true);
    expect(isDatabaseQuotaError(new Error("Cloudflare D1 error code: 7500"))).toBe(true);
    expect(isDatabaseQuotaError(new Error("connection reset by peer"))).toBe(false);
  });
});
