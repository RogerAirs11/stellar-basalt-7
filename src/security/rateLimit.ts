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
 * Strict demo containment supersedes the historical R156 secondary-store
 * exception. Production auth/write/expensive admission requires the durable
 * counter in every provider mode until an independent ledger is qualified.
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
 * admitted usage; once saturated the statement denies without another update.
 * D1/SQLite serializes writes, so two
 * concurrent requests can never both read the same count (the python replay
 * suite executes this exact statement on a real engine).
 */
export const RATE_LIMIT_UPSERT_SQL = `INSERT INTO rate_limit_counters(key,window_start,count) VALUES(?,?,1)
ON CONFLICT(key) DO UPDATE SET
  count=CASE WHEN rate_limit_counters.window_start=excluded.window_start THEN rate_limit_counters.count+1 ELSE 1 END,
  window_start=excluded.window_start
WHERE rate_limit_counters.window_start < excluded.window_start
   OR (rate_limit_counters.window_start = excluded.window_start AND rate_limit_counters.count < ?)
RETURNING count`;

function currentWindowStart(): string {
  // Fixed one-minute windows, UTC — the same granularity the binding uses.
  return new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
}

// Denial-only, bounded and binding-local. Never cache a positive grant. A
// cold isolate or eviction still goes through the atomic durable guard.
const saturated = new WeakMap<D1Database, {window:string; keys:Set<string>}>();
const maxDenials = 512;
async function enforceD1Window(db: D1Database, env: Env, key: string, limit: number, kind: "auth" | "expensive" | "write"): Promise<void> {
  let count: number;
  const window = currentWindowStart();
  const previous = db && saturated.get(db);
  if (previous?.window === window && previous.keys.has(key)) {
    throw new HttpError(429, 'rate_limited', 'Too many requests. Try again shortly.');
  }
  try {
    const row = await db.prepare(RATE_LIMIT_UPSERT_SQL).bind(key, window, limit).first<{ count: number }>();
    // A no-op returns no row. On a cold isolate confirm that the counter
    // exists and is saturated (or newer) before caching a rejection. Missing
    // or malformed driver results must stay distinguishable from HTTP 429.
    let raw: unknown = row?.count;
    if (row === null) {
      const denied = await db.prepare(`SELECT count,window_start FROM rate_limit_counters
        WHERE key=? AND (window_start>? OR (window_start=? AND count>=?))`)
        .bind(key, window, window, limit).first<{count:number;window_start:string}>();
      if (!denied || !Number.isSafeInteger(denied.count) || denied.count < 1 ||
          typeof denied.window_start !== 'string' || denied.window_start < window ||
          (denied.window_start === window && denied.count < limit)) {
        throw new Error('Missing rate-limit denial evidence');
      }
      raw = limit + 1;
    }
    if (typeof raw !== "number" && typeof raw !== "bigint" && typeof raw !== "string") {
      throw new Error("Invalid rate-limit counter result");
    }
    count = Number(raw);
    if (!Number.isSafeInteger(count) || count < 1) throw new Error("Invalid rate-limit counter result");
  } catch (cause) {
    // Production has no proven independent global admission ledger when
    // D1's durable counter fails. Edge limits alone are not that ledger.
    // Allow only the ordinary public class (which never enters this function);
    // all costly reads, mutations and authentication fail closed in every mode.
    if (isProductionAuth(env)) {
      console.warn("Durable rate-limit counter unavailable", { kind, errorType: safeErrorCategory(cause) });
      throw new HttpError(503, "rate_limiter_unavailable", "The service is temporarily unavailable; please try again shortly.");
    }
    console.warn("D1 rate-limit counter failed (non-production: admitting request)", { errorType: safeErrorCategory(cause) });
    return;
  }
  if (count >= limit && currentWindowStart() === window) {
    let cache = saturated.get(db);
    if (!cache || cache.window !== window) {
      cache = {window,keys:new Set()};
      saturated.set(db,cache);
    }
    if (cache.keys.size < maxDenials) cache.keys.add(key);
  }
  if (count > limit) {
    throw new HttpError(429, "rate_limited", "Too many requests. Try again shortly.");
  }
}

// Take only an ingress-supplied literal address. URL's IPv6 parser also
// collapses alternate spellings; do not use its permissive IPv4 shorthand.
export function ingressActor(raw: string | null): string {
  const value = raw?.trim() ?? '';
  if (!value || value.length > 45) return 'anonymous';
  if (!value.includes(':')) {
    const parts = value.split('.');
    return parts.length === 4 && parts.every(n => /^(0|[1-9]\d{0,2})$/.test(n) && Number(n) <= 255)
      ? value : 'anonymous';
  }
  if (!/^[0-9a-fA-F:.]+$/.test(value)) return 'anonymous';
  try {
    const host = new URL(`https://[${value}]/`).hostname.slice(1,-1);
    const mapped = /^::ffff:([a-f0-9]{1,4}):([a-f0-9]{1,4})$/.exec(host);
    if (mapped) {
      const hi = parseInt(mapped[1],16), lo = parseInt(mapped[2],16);
      return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
    }
    return host || 'anonymous';
  } catch { return 'anonymous'; }
}

export async function enforceRateLimit(request: Request, env: Env, kind: "public" | "auth" | "expensive" | "write"): Promise<void> {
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
  // CF-Ray identifies a single request, not an actor. A missing client IP
  // must not create a fresh durable counter (and spend a write) per request.
  // The Worker ingress owns CF-Connecting-IP; never accept forwarded-for here.
  const actor = ingressActor(request.headers.get('cf-connecting-ip'));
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
    // env.DB is still the D1 binding here: the worker enforces rate limits
    // BEFORE resolveDatabaseForRequest swaps DB for the request's provider.
    await enforceD1Window(env.DB, env, `d1:${key}`, limit, kind);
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
export async function enforceAccountLoginLimit(request: Request, env: Env): Promise<void> {
  const limiter = env.ACCOUNT_RATE_LIMITER;
  if (!limiter) {
    // Same fail-closed doctrine as enforceRateLimit (F18): production without
    // the binding must not run unthrottled distributed password attempts.
    if (isProductionAuth(env)) {
      throw new HttpError(503, "rate_limiter_unavailable", "The service is temporarily unavailable; please try again shortly.");
    }
    return;
  }

  // A reset confirmation authenticates a single-use token, not an email.
  // Keep its IP auth counter, but do not tee or JSON-probe the password form.
  if (new URL(request.url).pathname === "/api/auth/recover/confirm") return;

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
    if (cause instanceof HttpError && (cause.status === 413 || cause.status === 408)) throw cause;
    return; // Malformed bodies are rejected by the login schema with the generic 400.
  }
  if (!identity?.trim()) return;
  const hashed = await accountLimiterKey(identity);
  const { success } = await limiter.limit({ key: `${accountKind}:${hashed}` });
  if (!success) throw new HttpError(429, "rate_limited", "Too many requests. Try again shortly.");

  // Enforcement layer (P05 live finding): the account binding also currently
  // no-ops on this account, so the same D1 window guards each identity.
  await enforceD1Window(env.DB, env, `d1:${accountKind}:${hashed}`, accountKind === "otp-account" ? D1_RATE_LIMITS.accountOtp : D1_RATE_LIMITS.accountLogin, "auth");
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
