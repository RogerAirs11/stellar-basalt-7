# Horse Registry — working memory

Updated: 2026-12-01. Read this and TODO.md / WORKLOG.md at the start of every session, after fetching GitHub. GitHub is the source of truth; never trust a surviving sandbox checkout without comparing its revision.

## Latest verified state — completeness/storage batch finished
- Current deployed runtime `5d92f7b2243692d2f61fa9f0f50c9c8d6c120af1`, Worker `7938515b-43c5-49a7-a4e9-1e18ae0e83f6` at100%. MainCI46635082330/deploy46635082268SUCCESS. Runtime2311pass/10skip;native801pass/0skip;Python289pass;all gates/build/PGparity/concurrency green. Later docs-only commits intentionally do not deploy.
- D1 source tables now8,000facts/4,043basis rows, ledger3complete; exact payload/basis readback privately saved. Historical source-table-zero notes below are superseded. Only source-reported use/country/province annotations, no canonical/lifecycle edits. Partial batch, October18–19observations (13recheckedNov21), NOT newly scraped or all-source coverage.
- Private prewrite plan/schema/bothvisibilitystates/operator/conditionalrollback: horse-registry-vault commit5a045830ee1439714d5e6ef89487d681111a89db, path audits/2026-12-01-source-projection/prewrite-plan-and-rollback.json.gz. Exactreadback commit12d3deb7954c5a815352bdb6d07239173252ee6b, samefolder/verified-readback.json.gz. Public receipts/runbook linked in completeness report. Never replay completed first-batch operator; it deliberately stops on nonempty targets/progress.
- Live health/metadata/browse/search/source-note payloads verified, D1 primary/no failover,90,995publichorses. Unavailable notes empty; no-store and guarded stale analytics409 retained. No all-source completeness or search-content freshness claim.
- ALL sandbox files recorded at94,474,240allocatedbytes/91,000,321apparentbytes,1,487files, safely<120,000,000maximum. Checker warns110MB; no OS quota guarantee. Keep remote CI/no local npm or data-repo clone rule. GitHub/Drive durable, sandbox temporary.
- Remaining: evidence-based1123visibility decisions,1025Turso-only IDs, parent/date conflicts, remaining source facts, audience-safe derived-content rebuild, archive/queue reconciliation before permitted scraping. Do not treat unresolved history as authority to overwrite either provider.
- Full latest report: docs/audits/2026-12-01-completeness/REPORT.md. Earlier checkpoint-pending statuses below are historical, superseded by this block.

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
- Auto-deploy now triggers on main pushes except docs/** and **/*.md-only changes. Use `[skip ci]` for documentation-only checkpoints. Runtime changes need tests and an explicit deployment receipt, not a docs-triggered deploy.
- Never assume historical documentation proves a job completed. Check actual table contents and receipts.

## Dec 1 findings so far (read-only)
- D1 has 95,652 horses, 122,807 racing_results, 14,757 horse_racing_stats, 4,254 horse_profiles_archive, 119 doping verdicts, 65 drug observations, 1,400 rating-history rows.
- D1 archive reduced to 256 rows (not 17,659); cleanup therefore partially happened since the old report. Do not blindly rerun destructive cleanup.
- D1 source detail/basis and rating_observations tables are empty.
- Supabase contains substantial additional source datasets (public source details, news, rankings, source_catalog) absent from D1. Exact targeted counts and full relevant table/column inventory are in the dated audit.
- Drive contains newer Nov 27 v2 exports: 5,647 horse summaries, 34,253 race rows, 490 doping rows, 3,394 rating-history rows. Hashes are now verified: all four equal the GitHub exports ignoring BOM; ingestion is partial, not complete.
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


## Verified release and follow-up validation
- Runtime revision f6a9a04 deployed successfully with 2,304 runtime tests passed / 10 skipped, 4 Python audit tests passed, typecheck/build/asset validation passed. Follow-up revision 28a2edd only aligns independent CI/runtime fixtures; use docs/audits/2026-12-01/deployment-receipt.json for the final deployed version/SHA.
- Private audit projection archive is now durably stored in horse-registry-vault/audits/2026-12-01/selected-audit-snapshots.tar.gz. Remote blob and size verified; SHA-256 receipt in public audit. This is a partial audit backup, not all records/tables.
- Independent CI initially failed on --mode cloudflare bundling node:sqlite in frontend tests, plus expired fixed December 1 PostgreSQL concurrency fixture. Follow-up uses tested Node24/plain Vitest and current-clock link expiry; strengthens F4 two-claim invariant. Final independent-CI outcome is recorded in dated validation evidence, not assumed from deployment success.
- Live health counts remain based on a stored 78,089-horse summary; registry page and SQL show 90,995 active/nondeleted. Health snapshotStale=false is not proof of count parity. Investigate provenance/invalidation before refreshing with quota-expensive scans or treating it as new data loss.


## Final Dec 1 release receipt
- Latest deployed source revision: 28a2edd060c88a89ae4f60dbd4af171532c31ada; Worker version ad9ac120-726f-444a-8097-a05c52408432 at 100%, d1_full. Successful deploy run 46618526727; exact deployment annotation and live three-endpoint 200 checks verified.
- Independent CI run 46618527669: PostgreSQL migration/execution/concurrency/rehearsal job PASS (9/9 concurrency). Quality job passed typecheck and all 2,304 runtime tests /10 skipped, then native-review suite 792 PASS /9 FAIL. Later source gates/broad Python/build there were skipped; deployment workflow built successfully separately. Overall CI remains RED; never claim all CI passed.
- Native failures: missing seed/demo.sql; obsolete source-text listener matcher; hard-coded supabase_full-primary expectation versus d1_full; demo/production entitlement null fixture; five refund/access-review tests returning null/wrong outcome. Payment/refund cases need investigation, not silent test weakening or permissions changes. See independent-ci-receipt.json for exact test names.
- Final documentation-only commit follows deployed source; no runtime divergence or additional deploy is intended for documentation-only changes.


## Readiness follow-up (supersedes earlier red-CI/read-only state)
- Source candidate 3964dfe durably pushed to readiness-2026-12-01; full candidate CI 46625839801 GREEN (both quality and disposable PostgreSQL jobs). All nine native failures were harness/input assumptions: missing synthetic seed restored, actual current scroll handler exercised, configs pinned to verified D1, only live entitlement/refund fixtures moved off expired dates. Product permission/payment/refund code unchanged. Local native 801/801, Python281/281; typecheck/build and five source gates pass.
- This follow-up DOES make reviewed additive D1 writes: new source-evidence tables and serving counters/triggers. No horse identity/parent/lifecycle/career changes. Exact data operation receipt under docs/audits/2026-12-01-readiness/. Earlier audit's no-write statement remains true for that earlier audit only.
- D1 now contains all saved 3,394 source row occurrences /3,391 full-content rating events; import complete after per-payload digest and ordinal readback. Old legacy history remains 1,400 unchanged. Raw code1/2/3 unresolved; no identity/name join or accepted rating promotion.
- Optional SQLite-only counter accelerator in ops/d1/serving-counts.sql installed: 90,995 horses/search rows, primary-key count read bills1 row. Six triggers maintain normal lifecycle/search changes atomically. No shared permission cache. Unsupported providers use exact, per-DB, coalesced five-minute fallback. Counter covers counts, NOT all search/analytic content. Do not use INSERT OR REPLACE/horse-PK rewrites or restore bulk data without rebuilding/verifying accelerator. See docs/operations/D1-SERVING-AND-EVIDENCE.md.
- Actual reviewed batch:16,983 row writes/586,833 reads; D1 size452,915,200 bytes. Private prewrite+postwrite selected backups verified in vault/audits/2026-12-01-readiness/. Raw plans/readback never public.
- Health and platform metadata use maintained live horse/search counts and mark count-mismatched analytic summaries stale; remaining detailed summaries still need audience-safe rebuild. Final source revision/Worker version belong in dated readiness deployment receipt after main push.


## FINAL readiness release (supersedes all earlier pending/red statuses)
- Deployed runtime `6eec3f6e6cbd9d5d9726b0cfd489e4163e99f95c`; Worker `a9391486-4154-47d4-99e8-e0029f9c2141` at100%, annotation matches SHA. D1 binding f527d88f-c274-4a11-8d17-37dc43ba9027 and d1_full verified again after release, no failover.
- Full main CI `46627638480` SUCCESS, BOTH jobs; automatic strengthened deploy `46627638297` SUCCESS. Runtime2,309 pass/10skip; native801/801; Python281/281; all source/boundary, typecheck/build and disposable PG migration/execution/concurrency/rehearsal gates green. Exact receipts: docs/audits/2026-12-01-readiness/.
- Live health, metadata, horse and race lists all200/private,no-store. Health and metadata agree90,995 available horses/search rows; countsSource maintained. snapshotStale=true/analyticsReady=false now honestly flag old analytic summary. Full analytics409 audience guard preserved, not a new outage or failed deployment; do not bypass to make dashboard green.
- Remaining detailed facets/admin/analytic/search-content summaries are NOT certified by count parity. Review/rebuild separately after availability rules; do not simply relabel old snapshots current.
- Latest archive re-fetched/fast-forward checked at89b7dfa4272c4e69dd1016132c2866347f2d64de; imported saved-source digest remains5cf3529b4484e929712f1b982c462d0daff22ff814bcbc81ce1a96bc0bed1dcf.
- Final docs-only commit follows deployed source; no runtime divergence intended. Working source, ops limits, raw-evidence completion and remaining canonical decisions are all recorded remotely. Never call this full three-provider parity or upstream completeness.

## Dec 1 completeness continuation — checkpoint, not a completion claim
- User requires ALL sandbox files below 120,000,000 bytes. Verified private cleanup backup at horse-registry-vault commit e5c0c22d426aaf424b44b3aa1612430eb9bcb20c; archive `recovery/2026-12-01-workspace-cleanup/private-agent-state.tar.gz` (9,919,098 bytes /128files). Contains private access state; never publish. Cleanup receipt in completeness audit folder.
- Removed archive checkout only after verifying clean remote HEAD 89b7dfa; removed four Drive CSV duplicates only after current remote MD5 verification; pruned reproducible caches, sparse app checkout. No remote deletions. All-files allocated size ~92.7MB, apparent89.4MB. No local npm installs; CI runs remotely. Budget checker warns at110MB but is not a hard filesystem quota.
- Added deterministic parallel search candidate admission (same query/260 cap), source-details matching-basis gate, private-source projection planner and safety tests. 8 new Python tests pass. Remote runtime/CI pending; do not call code deployed yet.
- Read-only extraction: 8000 source fields /4043 horses, partial bounded batch, use/country/province only, reviewed identifier/source-reference basis, current Supabase visibility. Not imported at checkpoint. Must refresh both provider visibility, privately preserve immutable plan+baseline, verify exact readback and record quota before promoting anything.
- D1 mutation log is empty and registry_state revision0/stale0 has old Sep22 stamp; not evidence of present freshness. The1123visibility conflicts' Supabase deletion stamps cluster Oct23; do not infer permission from timestamps.

### Completed annotation batch / candidate gate
Candidate5d92f7b fullCI46633640584SUCCESS (both jobs); runtime deployment pending. Refreshed both-provider visibility and exact source payload/basis; preserved/reverified private prewrite plan+rollback commit5a045830ee1439714d5e6ef89487d681111a89db. Imported8,000historical attributed use/country/provincefacts for4,043horses,241statements; exactreadback verified. Ledger3complete;20,046D1writes (<24,116budget),24,091writephasereads,28,043readbackreads,8,086identitypreflightreads. Postwrite privatebackup12d3deb7954c5a815352bdb6d07239173252ee6b. No canonical/lifecycle/provider changes. PartialLIMIT8000batch, not all47,648sourcefields; do not replay completed operator. Publicreceipts and runbook in completeness audit/operations docs.

## Coworker atlas / conflict investigation — checkpoint
User asks online/evidence-based conflict fixing plus hidden professional schema share link. Built /research/database-atlas, unlisted/public-safe static structural reference,186tables/2128columns/253FKcolumnlinks/9domains, filters, relations/indexes, graph, JSON/CSV, print, methodological caveats. No live DB/rows/credential values or arbitrary introspection. Worker-first paths configured in BOTH wrangler configs; normal securityheaders/CSP preserved. Runtime73f185423bb47d7dfa2c6754784f55b65fab35fd on main, finalcandidateCI46643315146SUCCESS/browser46643315074SUCCESS; mainCI46643875092/deploy46643875123 pending at checkpoint.
ALL1123availabilitydrift IDs traced to pinned sheyhe-scraper b767068f75c60ee07242af316e4ee041e597df4d turn26/28/29 merge logs (96/1019/8). Old worklog explicitly documents quota-stopped D1 mirror. DO NOT replay historical merges: same logs admit mis-keyed chips. Conservative current-pair classifier14dual-IDreview/1028historicalreview/81targetvisibility-or-chain reviews. Zero canonical decisions. Imported1123openwarnings+1123detected events to permission-gated qualityqueue,7919writes<10000budget/exactreadback; privateprewrite4320a98c7ee54c2c3f97d7420e6ef9299a825347/post1934ce20b445777bbcd4ec7624843cb433dc0efc. No canonical/consent/provider edits. Two additional open maternal findings/events cost18writes, backups026a79e689838043e8b61f2dc5337f0524e622f8 /98c038fefa260c0a09b1b0480c3aafa569005a0f.
New parent taxonomy: fathers4372SBfills/203D1fills/26historical-equivalent; mothers4407SBfills/204D1fills/158historical-equivalent/2differentnonempty; years112D1only/99differentnonempty. One-level/terminal historical equivalence is explanatory, not an approved identity merge. Turso-only1025all source-origin sheyhe; don't insert blindly.
Current Sheyhe child/mother pages for the two nonempty maternal conflicts name D1's existing mothers. Maternal identifiers match; only1child has a stored matching ID, other existing source_reference-only. Retain D1 pending canonical review, not DNA certainty or resolved provider equality. Structured fetched-fact proof private commitdac881e2e06383784a8b26765d7c241f0e22149c; rawHTML archival failedTLS, no original-byte digest claimed. WAHO HTTP report accessible (HTTPS500); FEIRI PDFhost suspended. No restricted APIs scraped. Unauthenticated mergepreview403 preserved, no admin session forged or permission bypass.
Workspace ~100.8MBallocated, below110MBwarning/120MBmaximum. No local dependency installs; all builds/browser checks remote. Public receipts in docs/audits/2026-12-01-atlas-conflicts/. Detailed snapshots/identifiers remain private. Final release receipt/memory supersedes pending state when done.
