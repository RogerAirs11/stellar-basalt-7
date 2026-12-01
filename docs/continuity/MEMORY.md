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
