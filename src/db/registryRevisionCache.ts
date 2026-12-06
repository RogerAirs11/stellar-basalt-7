import type { D1Database } from "@cloudflare/workers-types";

/**
 * Revision-keyed edge cache for the hot anonymous registry reads
 * (docs/decisions/registry-revision-edge-cache.md).
 *
 * Design invariants — do not weaken without a release-contract review:
 *  1. The cache KEY carries the current publish-state revision
 *     (`registry_public_meta_state.revision`). Invalidation is therefore the
 *     key itself, never the TTL: every horse/people mutation bumps that
 *     revision inside the mutating transaction (public_meta_* triggers), so a
 *     visibility withdrawal is visible on the next request on D1/Turso.
 *  2. Engages ONLY for anonymous GETs on the reviewed public read paths.
 *     Anything with credentials, a non-GET method, or a no-cache/no-store
 *     request always flows through to the live pipeline.
 *  3. Fails OPEN to live reads: if the state row is missing, mismatched, a
 *     non-integer, or the read errors (e.g. Supabase, which has no state
 *     tables), callers must treat the cache as absent — never a 500.
 *  4. Only HTTP 200 responses without Set-Cookie are stored. Stored copies
 *     are stamped `Vary: Cookie` so a signed-in visitor can never reuse an
 *     anonymous copy from their local HTTP cache.
 *  5. This module is pure protocol helpers + one single-row revision probe.
 *     It must never enumerate, count, or join registry rows.
 */

export const REGISTRY_REV_CACHE_TTL_SECONDS = 60;

const REGISTRY_REV_CACHE_PATHS = new Set([
  "/api/horses",
  "/api/horses/",
  "/api/search",
  "/api/search/",
  "/api/registry/facets",
  "/api/registry/facets/",
]);

export function registryRevCacheTtl(pathname: string): number | null {
  return REGISTRY_REV_CACHE_PATHS.has(pathname) ? REGISTRY_REV_CACHE_TTL_SECONDS : null;
}

/** Anonymous-only eligibility for both lookup and storing. */
export function registryRevCacheEligible(request: Request): boolean {
  if (request.method !== "GET") return false;
  const headers = request.headers;
  if (headers.has("cookie") || headers.has("authorization") || headers.has("x-api-key")) return false;
  const requestCacheControl = headers.get("cache-control") ?? "";
  if (/no-cache|no-store/i.test(requestCacheControl)) return false;
  if (/no-cache|no-store/i.test(headers.get("pragma") ?? "")) return false;
  return true;
}

/** Build the cache-key request. The revision pins the key to one exact
 *  registry state; the application version pins it to one exact build so a
 *  deploy with changed serialization can never serve a stale-shaped body. */
export function buildRegistryRevCacheKey(request: Request, revision: number, appVersion: string): Request {
  const url = new URL(request.url);
  url.searchParams.set("__registry_rev", String(revision));
  url.searchParams.set("__registry_build", appVersion);
  return new Request(url.toString(), request);
}

export const REGISTRY_REV_READ_SQL =
  "SELECT revision FROM registry_public_meta_state WHERE id=1 AND audience_policy='public-active-v1'";

/**
 * Single PK row, single indexed read. Returns null on anything unexpected —
 * callers must treat null as "cache disabled for this request", never an error.
 */
export async function readRegistryRevision(db: D1Database): Promise<number | null> {
  try {
    const row = await db.prepare(REGISTRY_REV_READ_SQL).first<Record<string, unknown> | null>();
    if (!row) return null;
    const raw = (row as Record<string, unknown>).revision ?? (row as Record<string, unknown>).Revision;
    const revision = typeof raw === "number" ? raw : typeof raw === "string" && /^\d{1,15}$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
    if (!Number.isSafeInteger(revision) || revision < 0) return null;
    return revision;
  } catch {
    return null;
  }
}
