# Source coverage, frontend and runtime-cost checkpoint

**Checked 2026-12-02. Read-only production cross-check; no source import, canonical edit, merge, deployment or user contact.**

## Asbdavani and Sheyhe: already partially ingested, not complete

The repo contains evidence of prior ingests. `docs/CANONICAL_DERIVED_DATA_INVENTORY.md` records an Asbdavani race/history import; `docs/ux-2026-11/COMPLETENESS.md` and `SHEyHE-IDENTITY.md` document archived Sheyhe profiles and unresolved source-only identities. These were not complete scrapes: a previous crawl snapshot had a large Asbdavani detail queue remaining, and the Sheyhe review left thousands of profiles unlinked or with conflicting parent assertions.

A bounded read-only count comparison found current D1 and Supabase provider differences; these are not reconciled and neither count alone proves source completeness:

| Measure | Production D1 | Supabase | Finding |
|---|---:|---:|---|
| Racing race rows | 12,950 | 12,950 | Same count; latest stored date was 2026-11-03 in both. |
| Racing result rows | 122,807 | 122,389 | 418-row count difference. D1 count includes 122,329 distinct non-null `racehorse_id` values; do not infer which provider is right. |
| Horse-racing stats rows | 14,757 (14,752 linked; 5 unlinked) | 14,795 (14,752 linked; 43 unlinked) | 38-row count difference; linked totals happen to match. |
| Public Sheyhe source-basis horses | 4,043 | 24,185 | Material projection gap between providers. |
| Public Sheyhe source-detail fields | 8,000 on 4,043 horses | 47,648 on 24,185 horses | D1 import log identifies an 8,000-row **partial** annotation import on 2026-12-01. Supabase carries a much larger projection. |

The D1 import log had the 2026-10-20 combined `merge_sheyhe_asbdavani_2026-10-20` source but no logged 2026-10-29 Asbdavani delta. Supabase logs a completed 19,028-row `merge_asbdavani_delta_2026-10-29`. These import logs and the provider counts establish drift requiring reconciliation, not permission to bulk-copy one provider into the other. No IDs, names, owners, or detailed horse data were returned by these aggregate checks.

The current Asbdavani site is active and its `robots.txt` allows public pages while disallowing `/api/`, `/payment/`, `/mosharekat/`, `/depar/`, `/photofinish` and other paths. `robots.txt` is crawl guidance, not a data-reuse license. Sheyhe's `robots.txt` allows crawling, but its privacy page describes community-derived content and personal account information; robots permission is not redistribution permission. Do not ingest owner/contact/account data, copy entire page/database contents, or ignore its corrections warning. Prefer deduplicated, attributed public sporting facts with a lawful reuse basis, and resolve provider parity first.

Three current public Asbdavani racecard meeting IDs appeared on its public racecard index and were absent from both `racing_races` providers on exact-ID checks. They are upcoming/card data rather than completed race results; keep them distinct and do not write into the historical result table without an explicit supported staging/apply path and policy review. Targeted existence check read five D1 rows total, wrote zero.

## Query-cost caution from this audit

The six D1 aggregate inventory queries read **162,565 D1 rows** in total despite returning only summary rows; zero writes. This was an expensive audit technique and is recorded transparently. Do not repeat full-table counts for routine checks. The production runtime inventory already describes revision-fresh snapshot counters for health/facets and bounded request paths. For data QA, use indexed selective queries, import ledgers, revisioned snapshots, and small exact-ID samples. Do not add a shared TTL cache for profile/search bodies without proving visibility/consent invalidation and withdrawal behavior. The perfection review already calls for resource baselines and telemetry before capacity changes.

## Frontends other than Core and Modern

The requested scope is the four independent integrated skins: Classic Registry, EquiData Elite, FEI Classic and Retro Astra. Existing integration, design-system, CSS-architecture, mobile UX and registry-mobile validators passed in this checkout. These validators confirm contracts and guardrails; they do **not** constitute a full design review or demonstrate finished screen-reader, responsive journey, or real-device polish. No broad visual redesign has been applied in this checkpoint.

The checkout was missing the package-referenced `tsconfig.frontend-kit.json`; I restored a narrow config for `src/frontend-kit/**/*.ts(x)` and `npm run typecheck:frontend-kit` now passes. I also began the requested non-Core/non-Modern polish in four scoped `responsive-finish.css` layers: independent Classic amber, EquiData cyan, FEI plum and Retro Astra archive tones; visible keyboard focus; touch handling; reduced-motion behavior; small-screen/table controls; and a specific Retro Astra fix raising mobile secondary text from donor-era 6–10px styling to 12px with 44px controls. Added `validate:responsive-finish` to `npm run check`; its structural contract test, frontend integration, design-system, CSS architecture, mobile UX and registry-mobile validators pass. This is a first accessibility/responsive pass, not a completed visual overhaul. The source production-asset validator still fails in this checkout because multiple pre-existing required image/font assets are absent; that prevents a full production build validation here. Capture desktop/tablet/phone screenshots per skin, test the actual journeys and refine each identity next.

## Safe next sequence

1. Reconcile the import ledger and row-level deltas for racing stats/results and Sheyhe projections between Supabase and D1 using the existing source hashes/batch receipts; diagnose the 418 result-row / 38 stats-row differences and partial 8,000-detail import. No blind provider union or overwrite.
2. Inspect/validate the existing Asbdavani crawl queue and its held pages from the crawler's own status endpoint or saved receipts; continue only bounded public-page requests that the source guidance permits. Keep racecards separate from results and stage new records for review, not canonical horse-identity promotion.
3. Confirm source rights/purpose/retention before new broad Sheyhe harvesting; use the already archived profiles first to resolve identifiers and conflicts without a repeat scrape.
4. Complete per-skin visual and journey audit for the four non-Core/non-Modern frontends. Fix the missing frontend typecheck config, add screenshot/keyboard/screen-reader/reduced-motion assertions, then improve each skin in separate reviewable slices.
5. Establish request-level rows-read, DB operation, payload-byte and latency baselines from representative app journeys. Optimize indexed queries or fresh aggregate projections first; retain no-store behavior for private/permission-bearing data.
