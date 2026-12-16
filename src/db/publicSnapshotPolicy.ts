/** Failover is an explicitly reviewed PUBLIC SNAPSHOT feature. A horse-data
 * revision does not establish freshness of sessions, consent, payments, grants,
 * leads or private workspaces. Those requests must use the authoritative DB.
 * New routes are denied until their read surface and replication are reviewed. */
const PUBLIC_SNAPSHOT_PATHS = new Set([
    "/api/search", "/api/search/meta", "/api/registry/facets",
    "/api/analytics/registry", "/api/quality/summary", "/api/relationship",
    "/api/relationship/coefficients",
]);
export function publicSnapshotReadEligible(request: Request, intent: string): boolean {
    if (intent !== "canonical_read" || !["GET", "HEAD"].includes(request.method.toUpperCase()))
        return false;
    if (["authorization", "cookie", "x-api-key"].some((name) => request.headers.has(name)))
        return false;
    const url = new URL(request.url);
    if (["token", "signature", "access_token"].some((key) => url.searchParams.has(key)))
        return false;
    return PUBLIC_SNAPSHOT_PATHS.has(url.pathname) || /^\/api\/horses\/[1-9]\d*\/pedigree$/.test(url.pathname);
}

/** Reviewed anonymous public read surface for synchronized multi-tier failover
 *  modes (*_primary_with_read_failover). Strictly GET/HEAD, zero credentials,
 *  zero signed query params; authenticated, private, and mutating traffic
 *  always stays on the canonical write authority. */
const MULTI_FAILOVER_PUBLIC_PATHS = new Set([
    "/api/health",
    "/api/platform/meta",
    "/api/horses",
    "/api/people",
    "/api/competitions",
    "/api/racing/races",
    "/api/content/posts",
    "/api/search",
    "/api/search/meta",
    "/api/registry/facets",
    "/api/analytics/registry",
    "/api/quality/summary",
    "/api/relationship",
    "/api/relationship/coefficients",
    "/api/breeding/pairing-analysis",
]);
export function publicMultiFailoverReadEligible(request: Request, intent: string): boolean {
    if (intent !== "canonical_read" || !["GET", "HEAD"].includes(request.method.toUpperCase()))
        return false;
    if (["authorization", "cookie", "x-api-key"].some((name) => request.headers.has(name)))
        return false;
    const url = new URL(request.url);
    if (["token", "signature", "access_token"].some((key) => url.searchParams.has(key)))
        return false;
    const p = url.pathname;
    // Preview-v1 is a D1-authoritative contract, not a qualified replica surface.
    if (p === "/api/horses" && url.searchParams.getAll("pageMode").includes("preview-v1"))
        return false;
    if (MULTI_FAILOVER_PUBLIC_PATHS.has(p))
        return true;
    return /^\/api\/horses\/[1-9]\d*(?:\/(?:pedigree|pedigree\/(?:metrics|descendant-metrics|coefficients|paths)|descendants|racing|competitions|genetics|attestations|source-details))?$/.test(p)
        || /^\/api\/people\/[1-9]\d*$/.test(p)
        || /^\/api\/competitions\/[1-9]\d*$/.test(p)
        || /^\/api\/racing\/races\/[^/]+$/.test(p)
        || /^\/api\/content\/posts\/[^/]+(?:\/comments)?$/.test(p);
}
