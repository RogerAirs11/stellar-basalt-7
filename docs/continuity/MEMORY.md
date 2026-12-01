# Horse Registry — working memory

Updated: 2026-12-01. Read this and TODO.md / WORKLOG.md at the start of every session, after fetching GitHub. GitHub is the source of truth; never trust a surviving sandbox checkout without comparing its revision.

## Repositories and deployment
- Current deployed-source repository: RogerAirs11/stellar-basalt-7 (public). At audit start: `1cd0d9b37db12b481a511a4bae239a91efd81576`.
- Recent scrape archive: RogerAirs11/basalt-data-vault (public). At audit start: `89b7dfa4272c4e69dd1016132c2866347f2d64de`.
- Older source / history: RogerAirs11/horse-registry (private).
- Private recovery vault: RogerAirs11/horse-registry-vault. Credential locations only belong in public notes; never paste or encode tokens into commits.
- Source projects: RogerAirs11/sheyhe-scraper and RogerAirs11/asbdavani-scraper (private).
- Drive project folder: `1BKAokluKBrWsiXM-fImL6bhXgCYyoD-m` (Horse DB — Nov 2026).
- Live Worker: `equine-registry-live`. Also `horse-registry-nextgen` exists: do not mistake it for the live deployment.
- Actual production settings inspected 2026-12-01: `DB_PROVIDER_MODE=d1_full`. Older Nov 25 reports say turso_full; those are NOT current.
- D1: horse-registry, `f527d88f-c274-4a11-8d17-37dc43ba9027`.
- Supabase Horse-DB: `gqzglbknkodyasqfrqfv`. On Dec 1 real SQL works and DB health is healthy. Older crash-loop reports are historical, not current.
- Turso canonical: `horse-registry-canonical-20261122`, organization `rogerairs11`. Dec 1 organization and all listed DBs show reads unblocked. Verify real SQL separately.

## Work rules
- User wants concise plain English; free tiers only. No R2, no paid upgrades or overages.
- Fetch/pull first, read continuity, work, test, commit, push, verify remote SHA. Push intermediate checkpoints to survive rollback.
- Keep database writes explicit, backed up, resumable, idempotent, and within a measured read/write budget. Never merge horses using name alone.
- One authoritative writer; do not silently switch provider or overwrite richer secondary data.
- Registry endpoints are deliberately excluded from shared edge caching because visibility withdrawal and consent must take effect immediately. Do not follow the old blanket-cache suggestion without an invalidation design.
- Existing auto-deploy workflow triggers on all main pushes. Use `[skip ci]` for documentation-only checkpoints. Runtime changes need tests and an explicit deployment receipt, not a docs-triggered deploy.
- Never assume historical documentation proves a job completed. Check actual table contents and receipts.

## Dec 1 findings so far (read-only)
- D1 has 95,652 horses, 122,807 racing_results, 14,757 horse_racing_stats, 4,254 horse_profiles_archive, 119 doping verdicts, 65 drug observations, 1,400 rating-history rows.
- D1 archive reduced to 256 rows (not 17,659); cleanup therefore partially happened since the old report. Do not blindly rerun destructive cleanup.
- D1 source detail/basis and rating_observations tables are empty.
- Supabase contains substantial additional source datasets (public source details, news, rankings, source_catalog) absent from D1. Estimated table statistics are not exact counts.
- Drive contains newer Nov 27 v2 exports: 5,647 horse summaries, 34,253 race rows, 490 doping rows, 3,394 rating-history rows. Verify file hashes/content and ingestion status before claiming they are merged.
- The GitHub connector is unsupported here; authenticated Git/REST works. Drive connector works. Tokens must stay in environment/temporary excluded credential paths and managed secrets, not public repos.


## Dec 1 completed investigation and tested fixes
- Exact ID projection comparison: D1 and Supabase share all 95,652 IDs, but differ on 4,601 sires, 4,771 dams, 211 birth years, 1,204 deletion values and 8 activity flags. 1,123 common IDs are active/nondeleted in D1 but unavailable in Supabase; none in reverse. Do not overwrite either ledger blindly.
- Turso contains all D1 IDs plus 1,025 additional IDs; totals are 96,677 (all), 96,138 nondeleted, 92,020 active. Historical reports confused active/all horse counts. Actual reads work, period Dec 1 05:00 UTC–Jan 1 05:00 UTC, overages disabled.
- Supabase holds 47,648 public source-detail fields, 24,185 basis rows, 22,755 legacy rating observations and 33 public tables missing in D1. 159 structured sanctions there are not directly additive with D1's 119 archive verdicts. DB size ~1.38 GB. A normal SELECT without the API read_only flag reports default and transaction read_only OFF; do not mistake inspection-only transaction flags for a service write lock. No writes tested.
- Source catalog: 35,483 Sheyhe profiles, 24,714 linked and 10,769 unlinked. Old page queue: 14,709 pending, 297 done, 6 held; last attempt Nov 21. New archive scrape is separate; reconcile receipts before starting duplicate collection.
- All four latest Drive v2 exports exactly equal GitHub extracted CSVs after stripping the 3-byte BOM. They are duplicate backups, not another batch.
- Rating export: 3,394 rows / 3,385 old-schema keys; D1 has 1,400 exactly matching keys, missing 1,985. Six key collisions contain different payloads. 2,858 rows use raw source distance codes 1/2/3, confirmed in archived HTML; DO NOT invent metres mappings. Only 512 source horses in those rating events.
- Summary export: 39 source IDs absent from D1 stats; 2,252 matched source starts counters are LOWER than D1. Do not overwrite all career counters or call these 39 new animals. Preserve source dates/basis.
- New offline audit: tools/audit-asb-exports.py, tested by tests/python/test_asb_export_audit.py. Reads saved snapshots only; no network or writes. Report includes raw and BOM-normalized SHA-256 digests.
- Proven quota bug: CAST(visible_horse.id AS TEXT) in racing visibility caused a horse-book scan per result. Fixed in racingVisibility.ts using guarded source-side signed-int64 conversion plus original exact text equality. One real D1 check dropped from 90,880 to 2 rows read. D1/Turso plans use INTEGER PRIMARY KEY. Live PostgreSQL malformed/overflow fixture gives identical visibility. Do not replace this with an unguarded numeric cast.
- Restored public snapshot HTTP no-store policy (privacy regression); do NOT blanket-cache registry data for quotas. Stored DB snapshots are separate from shared HTTP caches.
- Restored missing root vitest.config.ts from private historical source. Active-entitlement test needed current timestamp, not October helper default. Initial all-suite test: 2,302 pass / 2 fail / 10 skipped; focused retest fixed both failures. Final Actions gate/receipt must be checked before stating final suite/deployment status.
- GitHub Actions previously had NO Cloudflare secrets and every deploy failed. Configured encrypted CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID (names only in Git). deploy.yml now gates full Vitest + offline audit tests, then build and --minify deploy. Docs-only paths ignored. No new provider credential was committed.
- Baseline deployed Worker version before this work: 4392c452-eae3-44fd-9d5f-52681c7d0c67. Final version is recorded in dated deployment receipt, not guessed from package version.
- NO production database/schema writes, horse creation, parent replacement or mass sync in this audit. This avoids destroying richer secondary data while actual field precedence is unresolved.
