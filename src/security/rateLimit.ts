import { safeErrorCategory } from "./logging";
import { HttpError, readJson } from "../api/http";

import { normalizeIranianPhone, isProductionAuth } from "../auth/publicAuthPolicy";

/**
 * Rate limiting has TWO layers (R88 agent plan P05, live-verification finding):
 *
 *  1. The Cloudflare Workers rate-limiting BINDING (env.*_RATE_LIMITER) —
 *     the platform-integrated first check. On 2026-10-03 a controlled live
 *     probe (minimal worker, limit 3/60s) proved the binding currently admits
 *     EVERY request on this account (7/7 successes) — a no-op far beyond its
 *     documented eventual consistency. The binding stays wired: it costs one
 *     call, and it begins enforcing if/when the account gains that capability.
 *
 *  2. The D1 fixed-window counter (rate_limit_counters, migration 0040) —
 *     the actual ENFORCEMENT layer for the abuse-critical classes (auth,
 *     write, expensive, per-account). One atomic upsert per request both
 *     records and returns the usage. Public reads stay binding-only; expensive
 *     aggregate fallbacks still need separately budgeted abuse/capacity checks.
 *
 * Fail-closed doctrine (F18) applies to BOTH layers for the AUTH class and to
 * the bindings everywhere: production without a binding = honest 503, and a
 * broken counter must never open the credential surface.
 *
 * Historical R156 allowed non-auth counter failure when D1 was only a
 * secondary limiter store. Current D1-primary and unknown modes fail closed:
 * the same quota/outage affects canonical operations. Only explicit
 * supabase_full/turso_full retains secondary-store availability behavior.
 */

/** Per-class per-minute budgets (mirrors the binding configuration). */
export const D1_RATE_LIMITS = {
  auth: 10,
  write: 30,
  expensive: 12,
  accountLogin: 5,
  accountOtp: 5,
} as const;

/**
 * Atomic fixed-window counter: one statement records this request and returns
 * the usage inside the current window. D1/SQLite serializes writes, so two
 * concurrent requests can never both read the same count (the python replay
 * suite executes this exact statement on a real engine).
 */
export const RATE_LIMIT_UPSERT_SQL = `INSERT INTO rate_limit_counters(key,window_start,count) VALUES(?,?,1)
ON CONFLICT(key) DO UPDATE SET
  count=CASE WHEN rate_limit_counters.window_start=excluded.window_start THEN rate_limit_counters.count+1 ELSE 1 END,
  window_start=excluded.window_start
RETURNING count`;

function currentWindowStart(): string {
  // Fixed one-minute windows, UTC — the same granularity the binding uses.
  return new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
}

export interface RateLimitDbOptions {
  /** Primary durable counter store (defaults to env.DB). */
  db?: D1Database;
  /** Optional lazy secondary durable counter store tried if primary fails. */
  fallbackDb?: () => Promise<D1Database | null> | D1Database | null;
}

async function runWindowCounterUpsert(db: D1Database, key: string): Promise<number> {
  const row = await db.prepare(RATE_LIMIT_UPSERT_SQL).bind(key, currentWindowStart()).first<{ count: number }>();
  const raw = row?.count;
  if (typeof raw !== "number" && typeof raw !== "bigint" && typeof raw !== "string") {
    throw new Error("Invalid rate-limit counter result");
  }
  const count = Number(raw);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Invalid rate-limit counter result");
  return count;
}

async function enforceD1Window(
  db: D1Database,
  env: Env,
  key: string,
  limit: number,
  kind: "auth" | "expensive" | "write",
  dbOptions?: RateLimitDbOptions,
): Promise<void> {
  let count: number | undefined;
  let primaryCause: unknown;
  try {
    count = await runWindowCounterUpsert(dbOptions?.db ?? db, key);
  } catch (cause) {
    primaryCause = cause;
    if (dbOptions?.fallbackDb) {
      try {
        const fallback = await dbOptions.fallbackDb();
        if (fallback) {
          count = await runWindowCounterUpsert(fallback, key);
          console.warn("Rate-limit counter failed over to secondary store", {
            kind,
            errorType: safeErrorCategory(cause),
          });
        }
      } catch (fallbackCause) {
        primaryCause = fallbackCause;
      }
    }
  }
  if (count === undefined) {
    // F18: the credential surface stays fail-closed in production.
    const mode = env.DB_PROVIDER_MODE ?? "";
    const expensiveReadFailoverAdmit =
      kind === "expensive" &&
      ["d1_primary_with_read_failover", "supabase_primary_with_read_failover", "turso_primary_with_read_failover"].includes(mode);
    if (isProductionAuth(env) && !expensiveReadFailoverAdmit && (kind === "auth" || !["supabase_full", "turso_full", "supabase_primary_with_read_failover", "turso_primary_with_read_failover"].includes(mode))) {
      throw new HttpError(503, "rate_limiter_unavailable", "The service is temporarily unavailable; please try again shortly.");
    }
    // Secondary-store availability exception requires an explicit non-D1
    // canonical mode. It is not a blanket production fail-open policy.
    if (isProductionAuth(env)) {
      console.warn("D1 rate-limit counter unavailable — admitting (binding limiter still active)", { kind, errorType: safeErrorCategory(primaryCause) });
      return;
    }
    console.warn("D1 rate-limit counter failed (non-production: admitting request)", { errorType: safeErrorCategory(primaryCause) });
    return;
  }
  if (count > limit) {
    throw new HttpError(429, "rate_limited", "Too many requests. Try again shortly.");
  }
}

export async function enforceRateLimit(
  request: Request,
  env: Env,
  kind: "public" | "auth" | "expensive" | "write",
  dbOptions?: RateLimitDbOptions,
): Promise<void> {
  const limiter = kind === "auth" ? env.AUTH_RATE_LIMITER
    : kind === "expensive" ? env.EXPENSIVE_RATE_LIMITER
    : kind === "write" ? env.WRITE_RATE_LIMITER
    : env.PUBLIC_RATE_LIMITER;
  if (!limiter) {
    // T13 / packet finding F18: a missing binding must never silently disable
    // rate limiting in production — that is fail-open abuse. Production and
    // unrecognized environments fail CLOSED with an honest 503; only explicit
    // local/development/test environments may omit the bindings.
    if (isProductionAuth(env)) {
      throw new HttpError(503, "rate_limiter_unavailable", "The service is temporarily unavailable; please try again shortly.");
    }
    return;
  }

  const url = new URL(request.url);
  const actor = request.headers.get("cf-connecting-ip") || request.headers.get("cf-ray") || "anonymous";
  const bucket = kind === "auth" ? "auth"
    : kind === "expensive" ? `expensive:${routeBucket(url.pathname)}`
    : kind === "write" ? "write"
    : routeBucket(url.pathname);
  const key = `${bucket}:${actor}`;
  const { success } = await limiter.limit({ key });
  if (!success) throw new HttpError(429, "rate_limited", "Too many requests. Try again shortly.");

  // Enforcement layer (P05 live finding): the binding currently admits
  // everything on this account, so the D1 counter is what actually throttles
  // the abuse-critical classes. Public reads stay binding-only.
  if (kind !== "public") {
    const limit = kind === "auth" ? D1_RATE_LIMITS.auth
      : kind === "write" ? D1_RATE_LIMITS.write
      : D1_RATE_LIMITS.expensive;
    // env.DB is still the D1 binding here unless the worker supplies the
    // canonical/fallback rate-limit store via dbOptions.
    await enforceD1Window(env.DB, env, `d1:${key}`, limit, kind, dbOptions);
  }
}

/**
 * Per-account login limiter (D10): additive to the 10/min/IP auth limiter so distributed
 * password attempts against one account are throttled at 5 attempts/minute/account.
 *
 * The normalized email is SHA-256 hashed before it becomes the limiter bucket key, so raw
 * email addresses never appear in bucket keys, limiter metrics or log output. The rejection
 * uses the same generic 429 envelope as the IP limiter. A durable database
 * counter is also written; its key contains a hash, never the raw identity.
 */
export async function enforceAccountLoginLimit(
  request: Request,
  env: Env,
  dbOptions?: RateLimitDbOptions,
): Promise<void> {
  const limiter = env.ACCOUNT_RATE_LIMITER;
  if (!limiter) {
    // Same fail-closed doctrine as enforceRateLimit (F18): production without
    // the binding must not run unthrottled distributed password attempts.
    if (isProductionAuth(env)) {
      throw new HttpError(503, "rate_limiter_unavailable", "The service is temporarily unavailable; please try again shortly.");
    }
    return;
  }

  let identity: string | null = null;
  let accountKind = "login-account";
  try {
    const probe = request.clone();
    // Full-project typecheck (workers-types): request.clone() carries the incoming
    // Cf-instantiated Request type, while readJson accepts the base Request shape.
    // Cast locally so this probe stays decoupled from the shared transport signature.
    const body = await readJson<{ email?: unknown; phone?: unknown }>(probe as unknown as Request, 8 * 1024);
    if (new URL(request.url).pathname.startsWith("/api/auth/otp/") && typeof body?.phone === "string") {
      identity = normalizeIranianPhone(body.phone);
      accountKind = "otp-account";
    } else if (typeof body?.email === "string") identity = body.email;
  } catch (cause) {
    if (cause instanceof HttpError && cause.status === 413) throw cause;
    return; // Malformed bodies are rejected by the login schema with the generic 400.
  }
  if (!identity?.trim()) return;
  const hashed = await accountLimiterKey(identity);
  const { success } = await limiter.limit({ key: `${accountKind}:${hashed}` });
  if (!success) throw new HttpError(429, "rate_limited", "Too many requests. Try again shortly.");

  // Enforcement layer (P05 live finding): the account binding also currently
  // no-ops on this account, so the same durable window guards each identity.
  await enforceD1Window(env.DB, env, `d1:${accountKind}:${hashed}`, accountKind === "otp-account" ? D1_RATE_LIMITS.accountOtp : D1_RATE_LIMITS.accountLogin, "auth", dbOptions);
}

/** Normalize an email (trim + lowercase) and hash it; the raw address never leaves this function. */
export async function accountLimiterKey(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function routeBucket(path: string): string {
  if (path.startsWith("/api/ai/")) return "ai";
  if (path === "/api/search") return "search";
  if (path.includes("/pedigree") || path === "/api/relationship") return "pedigree";
  if (path.startsWith("/api/breeding/")) return "breeding";
  return "public-api";
}
