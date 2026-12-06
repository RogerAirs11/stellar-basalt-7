# Registry revision-keyed edge cache & asset immutability (2026-12-06)

Status: **proposed / implemented in this PR (draft), not deployed, not merged.**
Audience: release owner. Related: R132 (browser `private` on edge hits), R142-B02
(awaited cache writes), R156/R159 (visibility contract; `/api/platform/meta` stays
`no-store`), R131 (hashed-asset immutability), R98 (public snapshot reads).

## 1. Problem (measured live, 2026-12-06)

- Every `/api/*` response ships `Cache-Control: private, no-store` — verified with
  `curl -sD-` on `/api/horses?sort=importance&limit=5`, `/api/analytics/registry`
  (409, by contract), `/api/health`, `/api/search/meta`.
- The zone-level Cache Rule bypasses `/api/*` (good), and the worker's
  `caches.default` edge layer exists but only covers four anonymous editorial
  paths (`/api/content/posts` 300s, comments 20s, `/api/ai/status` 60s,
  `/api/search/meta` 120s), with stale-while-revalidate.
- Registry browse/search reads — the hot path — are therefore always
  recomputed. On D1 a single importance-ordered browse page cost ~0.7–1.5M
  `rows_read` (`SCAN + USE TEMP B-TREE FOR ORDER BY`), which exhausted D1's
  free-tier 5M rows/day (`code 7500`) and forced the Supabase failover.
- Static, content-hashed modern-horse assets (`/f/modern-horse/assets/*`) were
  served `max-age=0, must-revalidate` (measured), forcing ~15 revalidation
  round trips per repeat visit despite R131 covering only `/assets/*`.
- Hyperdrive (`horse-registry-supabase`, `4edcb0cca1584744ad004b38c740ef6b`) runs
  with `caching.disabled: true` — only connection pooling, no query cache.

## 2. Fix A — immutable hashed assets (`public/_headers`)

Adds `/f/modern-horse/assets/*` → `Cache-Control: public, max-age=31536000,
immutable`, mirroring R131. Zero behavioral risk: filenames are content-hashed,
and the block stacks with the global security-headers block. `index.html`
keeps `max-age=0, must-revalidate`.

## 3. Fix B — revision-keyed edge cache (`src/db/registryRevisionCache.ts` + `src/worker.ts`)

New anonymous read cache for **exactly** `/api/horses`, `/api/search`,
`/api/registry/facets` (document-trailing-slash tolerant).

**Invalidation is the cache key, not the TTL.** The key is
`<original URL> + __registry_rev=<registry_public_meta_state.revision>
+ __registry_build=<PLATFORM_APPLICATION_VERSION>`. Every horse/people mutation
bumps `registry_public_meta_state.revision` inside the mutating transaction
(18 `public_meta_*` triggers + `public_facets_*` triggers, verified on Turso —
the 273-row color normalization alone advanced `revision` 10587 → 10860).
After any mutation, the current key never matches again, so a cached copy can
never resurrect a withdrawn record. The TTL (60s) only bounds cache-storage
hygiene; the build stamp prevents cross-deploy body-shape reuse.

Safety properties (fail-open everywhere):

- Anonymous GET only; any `cookie` / `authorization` / `x-api-key`, any non-GET
  method, or `Cache-Control: no-cache|no-store` / `Pragma: no-cache` on the
  request bypasses the cache entirely.
- The revision probe is ONE single-row PK read
  (`SELECT revision … WHERE id=1 AND audience_policy='public-active-v1'`).
  Missing row, malformed value, non-safe-integer, or any error → cache treated
  as absent → request flows through byte-identically to today.
- Supabase has no `registry_public_*_state` tables (they are D1/Turso ops
  artifacts), so **while production serves Supabase the cache never engages** —
  zero behavior change today. It engages on D1 (after the 2026-12-07 00:00 UTC
  quota reset and the staged catch-up run) and on Turso.
- Only HTTP 200 responses without `Set-Cookie` are stored; stored copies carry
  `Vary: Cookie` (R132) and are served to the browser as `private, max-age=60`
  (R132/zone-rewrite rationale).
- Colo hit → the request-scoped database is released before responding
  (no dangling adapters); no stale twin is stored, because stale-by-revision
  is unreachable (the old key can never be produced again).
- Not in the editorial allowlist and vice versa; the visibility contract for
  withdrawal ("next request") is preserved by construction on D1/Turso, and
  today's behavior on Supabase is unchanged.

## 4. Deliberately NOT done (needs release-owner sign-off)

- **Hyperdrive split binding.** Hyperdrive query caching (default 60s/SWR 15s,
  max 1h) never invalidates on writes and caches ALL cacheable read queries of
  the binding — flipping the existing binding on would serve stale registry
  rows and break the withdrawal contract. Correct pattern: create a second
  binding with caching enabled **only for publish-stamped reads**
  (facets/meta/counts — data that only changes on publish or mutation-adjacent
  publish) and keep the current `--caching-disabled` binding for row reads,
  auth, and the read-your-writes paths. Requires `wrangler hyperdrive create`
  + routing, plus contract review.
- **TTL-based caching of `/api/horses` without the revision key.** Rejected —
  that is precisely the R156 violation the current code avoids.
- **`/api/platform/meta` and `/api/analytics/registry`** — untouched; 409 and
  `no-store` invariants preserved.
- **Donor SPA stale-time/SWR.** The modern-horse app fetches via hand-rolled
  hooks (no React Query); adding a 30–60s module-level GET cache is a follow-up
  needing its own build + Playwright pass.
- **D1 paid plan vs. reads→Turso.** Still the pending architecture decision;
  Fix B reduces D1 `rows_read` by orders of magnitude for repeat anonymous
  traffic, but does not repeal the 5M/day cap for unique uncached traffic.

## 5. Rollout

1. Merge (after CI green) → deploy with the usual approved pipeline. Until the
   D1 catch-up completes after 2026-12-07 00:00 UTC, serving stays on Supabase
   and the registry cache is inert by construction (verified fail-open).
2. After the catch-up, D1 serves again; anonymous browse/search traffic shifts
   to colo cache hits (probe = 1-row read). Verify: `/api/health` shows
   `active: d1`, browse `rows_read` drops in the D1 dashboard, and
   `verify-public-release.py` passes.
3. Monitor withdrawal behavior for one publish cycle; roll back by reverting
   this PR (fail-open design makes even partial deploys safe).

## 6. Verification done in this PR

- `tests/unit/registryRevisionCache.test.ts` — path allowlist, anonymous-GET
  eligibility, no-cache/credential bypass, revision pinning, fail-open probing.
- `tsc` + CI (typecheck, unit tests, build) on the PR.
