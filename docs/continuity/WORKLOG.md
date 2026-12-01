# Worklog

## 2026-12-01 — audit checkpoint 1
- User requested recovery of horse-registry project state from GitHub and Drive, reconciliation of scraped datasets across D1/Supabase/Turso, and free-tier efficiency improvements.
- Fresh-cloned current public source and archive at SHAs in MEMORY.md, read previous census/decision/work reports, inspected private vault for credential discovery without copying tokens into Git.
- Actual production mode is `d1_full`; Supabase accepts real SQL; Turso control plane shows read block removed. These contradict old reports and must be freshly verified rather than repeated.
- Read-only D1 schema query cost 1,220 rows; core counts cost approximately 389,481 reads and zero writes. One too-large UNION count query was rejected; split SQL statements worked. No production data changes yet.
- Found Nov 27 Drive exports newer than many Nov 25 audit notes. Beginning content/hash and ingestion checks.
- Raw credentials remain in temporary excluded .cache files; no secrets are included in this checkpoint.


## 2026-12-01 — checkpoint 2: reconciliation and quota fix
- Compared keyset-exported identity state for 95,652 D1 / 95,652 Supabase / 96,677 Turso records. Exported projections are private evidence, not public raw dumps.
- Read sister-source November 21 reports, exact current Supabase source counts and queue state, and all four latest Drive CSVs. Verified byte equality with archived GitHub CSVs after BOM normalization.
- Found real primary-key-disabling cast in racing visibility. Implemented guarded source-side lookup preserving exact links; measured 90,880 -> 2 billed D1 rows on one unchanged result, and checked D1/Turso plans plus real PostgreSQL parity.
- Restored missing test configuration; full local tests exposed two old regressions (expired fixed-date test grant, aggregate cache policy). Fixed both; 36 relevant tests passed. Full initial run: 2,302 passed, 2 failed, 10 skipped. Typecheck passed with 1.5 GB heap; production build/minification and frontend asset validation passed.
- Added offline export audit + four Python tests. No production data writes or paid resources.
- Configured missing encrypted Cloudflare Actions secrets. Code push will exercise full automatic deployment gate; final status belongs in a separate verified receipt.

## 2026-12-01 — verified deploy and independent CI follow-up
- Runtime revision f6a9a04 deployed successfully by Actions run 46617417622. Full runtime: 2,304 pass / 10 skip; Python audit: 4 pass; typecheck and build passed. Worker fcec3fec-cb02-4c3e-ab63-ae9945974ef2 serves 100%, d1_full. Live health, one-horse registry page and one-race page returned 200/private,no-store.
- Selected private identity/stat/schema evidence backed up to horse-registry-vault with SHA-256/blob/size verification (partial snapshots, NOT full backups).
- Separate historical CI workflow exposed two more harness problems: Node22 instead of the tested Node24 runtime, and dossier live-world fixture expiry fixed at midnight Dec 1. Updating CI runtime/worker cap and fixture lifetime; strengthened F4 to require both authorized claims and counter=2 instead of letting two denied claims pass. No product permission logic changed.
- Health summary reports 78,089 horses/searchRows while current registry page reports 90,995 active/nondeleted. snapshotStale=false does not establish fresh parity; do not present the health cached count as live total. Follow-up snapshot provenance/refresh review needed; no summary data changed here.


## 2026-12-01 — final verified outcome
- Follow-up 28a2edd deployed via successful Actions run 46618526727. Exact live version ad9ac120-726f-444a-8097-a05c52408432, 100%, annotation matches source SHA; d1_full/no failover. Three live endpoints returned 200/private,no-store. Final deployment again passed 2,304 runtime tests /10 skipped, four audit tests, typecheck and build.
- Separate CI run 46618527669: PostgreSQL migration/execution/concurrency/rehearsal job green; concurrency 9/9. Typecheck and all runtime tests green; older native-review suite 792 pass/9 fail. Overall CI remains red. Later source/boundary, broad Python and build steps in that separate job skipped. Deployment's own build passed independently.
- Recorded exact native failures in independent-ci-receipt.json and TODO. Not expanded into a payment/refund product rewrite during a read-only data audit; no assertion skips or permission weakening. Missing seed/text/provider assumptions and five refund/access-review outcomes need follow-up.
- Final report records measured provider divergence, preserved exports, import collisions, scan-cost fix, live receipt, partial private evidence backup and stale health-summary mismatch. No production database/schema writes, provider switch, source rescrape, paid resource or R2.
- Final documentation-only continuity commit is intended to follow deployed runtime without redeployment; remote SHA checked after push.

## 2026-12-01 — readiness follow-up started
- Fresh-fetched/fast-forward checked origin/main at 8319236; read agent entrypoint and continuity. Reverified actual Worker binding d1_full using Cloudflare management API.
- Highest-priority safe plan: restore all CI gates; correct cheap health/read-model freshness reporting; preserve every saved rating event in collision-safe, resumable D1 evidence storage without changing horse identities/parents/availability or guessing raw distances.
- Investigated all nine native-suite failures. Restored historical synthetic-only seed/demo.sql from private legacy source; updated the listener test to execute current typed handler and verify same capture cleanup plus inside/outside scroll behavior; pinned both actual deploy configs to D1 rather than stale Supabase-primary expectation. Fixed only live-clock payment/refund test scenarios to use still-valid grants, preserving deterministic policy tests and all production permission predicates.
- Focused real-SQLite/native rerun: 183/183 pass, zero skips. No product payment/refund code changed. No production writes yet in this follow-up.
- Live preflight confirms runtime counter and analytics snapshots date from September; counter 78,089 is not live total. No D1 triggers currently maintain it. Avoid merely rewriting the old counter while it can drift again.

## 2026-12-01 — readiness database batch verified
- Candidate 3964dfe pushed to readiness-2026-12-01 for durable source and non-deploying CI. Candidate CI 46625839801 finished fully GREEN, including both jobs. Full local native suite: 801/801. Broad Python suite: 281/281. Typecheck/build passed. Source syntax gate was accidentally parsing nested donor node_modules/declarations; corrected vendor/declaration exclusions, then all five source/boundary gates passed.
- Backed up selected prewrite schema/legacy rating state plus immutable plan to private vault before writes (0206c785...). Confirmed target live provider remains d1_full.
- Applied optional D1 serving-count row + six tested transactional lifecycle/search triggers. Exact verification: 90,995 available horses and 90,995 visible search-source rows. Hot counter query uses integer PK and bills ONE row read. Old September counter/snapshots left untouched; new Worker will no longer treat them as live counts.
- Applied additive portable evidence schema 0126 and imported the complete saved rating export: 3,391 distinct full-content events and all 3,394 row occurrences. Verified every raw payload SHA-256 and exact occurrence mapping; only then marked import complete. All 1,400 legacy rating payloads unchanged. No registry identities, parents, visibility flags, career totals, Supabase or Turso records altered.
- Actual total operation cost (schema/counter/import/verification): 16,983 billed row writes and 586,833 reads, below 30,000 write stop and conservative import budget. D1 size after: 452,915,200 bytes. No paid service/R2.
- Verified private postwrite readback/operator-source archive e7de9529...; selected backups only, not full DB snapshots.
- Added metadata-path correction alongside health: /platform/meta now uses maintained current horse/search counts and flags its remaining September-derived summary stale, rather than contradicting /health. Focused real-DB regression passes; final main CI/deploy receipt still pending.


## 2026-12-01 — final readiness release verified
- Main runtime `6eec3f6e6cbd9d5d9726b0cfd489e4163e99f95c` passed BOTH complete CI jobs in run 46627638480. No remaining red check: runtime2,309 pass/10skip, native801/801, Python281/281, source/boundary gates, typecheck/build, disposable PG parity/execution/concurrency9/9/rehearsal all green.
- Strengthened deployment run 46627638297 succeeded only after runtime/native/source/Python/build gates; Worker `a9391486-4154-47d4-99e8-e0029f9c2141` serves100%. Deployment annotation equals sourceSHA, actual DB binding/mode stillD1/no failover.
- Live200 health/platform-meta/racing/registry withprivate,no-store. Both public count paths now90,995, maintained source; old analytics correctlystale/notready. Existing full-analytics audience guard409 preserved. No PII or permission decision added to shared cache.
- Saved final report and safe CI/deployment/data/private-backup receipts. Refetched archive (unchanged89b7dfa). Final docs-only continuity commit/push will verify origin/main equality; it does not redeploy code.
- Outstanding identity/withdrawal decisions, raw-to-accepted rating promotion and audience-safe derived-content rebuild remain in TODO, without pretending a blanket merge is finished.

### 2026-12-01 — completeness/storage checkpoint
Fetched main45bc1be. Archived and remotely verified private cleanup recovery before deleting local duplicates; verified Drive MD5s and archive remote HEAD, no remote deletions. Sparse checkout and all-file budget check bring local allocated size below93MB. Added/tested budget checker and conservative source annotation planner (8 Python checks pass). Fixed network-order-dependent search candidate admission and required a matching recognized basis for public source notes; remote runtime suite pending. No new production data writes at checkpoint. See completeness report for remaining disagreements and partial extraction scope.

### Completed annotation batch / candidate gate
Candidate5d92f7b fullCI46633640584SUCCESS (both jobs); runtime deployment pending. Refreshed both-provider visibility and exact source payload/basis; preserved/reverified private prewrite plan+rollback commit5a045830ee1439714d5e6ef89487d681111a89db. Imported8,000historical attributed use/country/provincefacts for4,043horses,241statements; exactreadback verified. Ledger3complete;20,046D1writes (<24,116budget),24,091writephasereads,28,043readbackreads,8,086identitypreflightreads. Postwrite privatebackup12d3deb7954c5a815352bdb6d07239173252ee6b. No canonical/lifecycle/provider changes. PartialLIMIT8000batch, not all47,648sourcefields; do not replay completed operator. Publicreceipts and runbook in completeness audit/operations docs.

### 2026-12-01 — final completeness release verification
MainCI46635082330 and automaticdeploy46635082268 completedSUCCESS for runtime5d92f7b2243692d2f61fa9f0f50c9c8d6c120af1. Logs confirm runtime2311pass/10skip, native801pass/0skip, Python289pass, typecheck/sourcegates/minifiedbuild/PGparity/concurrency/rehearsal green. Worker7938515b-43c5-49a7-a4e9-1e18ae0e83f6 at100%,524.87KiBgzip. Independent API check matched deployment commit and d1_full; health90,995/no failover, browse/search,3exactsource-note samples, hiddennotesempty and no-store passed; oldanalytics409guard preserved. Storage recorded94,474,240allocatedbytes (91,000,321apparent/1487files), below120,000,000usermaximum and110MBwarning. No new scraping, paid services, canonical/lifecycle changes or blanket completeness claim. Final public report/receipts/continuity prepared for docs-only push; unresolved review tasks remain explicit.

### 2026-12-01 — coworker atlas / conflict investigation checkpoint
Fetched/ffmain03eff49; all-file budget94.6MBallocated. User requests conflict research and hidden professional schema link. Located private sheyhe-scraper turn26/28/29 merge logs: ALL1123availabilitydifferences trace to historical loser IDs (96/1019/8); old worklog explicitly says D1 mirror quota-exhausted. Historical merge logs also document mis-keyed chips, so do NOT replay them blindly. Current pair-state classifier yields14dual-identifier reviews/1028historical reviews/81targetvisibility-chain reviews, zero canonical decisions. New row-free unlisted atlas at/research/database-atlas implemented from live-DDL snapshot,186tables/2128columns/253FKcolumnlinks, pending remote runtime/browser verification. FEIRI website reports account suspended; WAHO fetch500; no snippet-only edits or restrictedAPI scraping. Private inputs stay in cache/vault; no new production writes at checkpoint.

### Conflict review queue safely populated; initial CI harness fixes
Preserved/reverified private evidence/empty-matching-queue baseline/operator/plan at vault4320a98c7ee54c2c3f97d7420e6ef9299a825347. After real-DDL rehearsal and zero-change replay, added1123openwarningfindings plus1123detected events to existing permission-gated qualityqueue. Exactdetails/eventreadback verified,7919D1writes<10000budget;25455writephasereads. Private verifiedreadback1934ce20b445777bbcd4ec7624843cb433dc0efc. No canonical horse, lifecycle, consent or merge changed. Historical rawlogs pinned private sheyhe-scraper b767068f75c60ee07242af316e4ee041e597df4d; detailed IDs/identifiers remain private.
Candidate297e2f6 CI caught a repository DOM type incompatibility in the new test and browser runner ubuntu-latest26.04 unsupported by pinned Playwright; fixed via local select assertion and ubuntu24.04 (no product-security change). Browser checks at d9861b3 passed desktop/mobile/nooverflow/strictCSP/CSV/noJSerrors; screenshots inspected. Corrected initial HTML fallback subject-domain count10->9 (actual snapshot/render already9). Runtime main release still pending.

### 2026-12-01 — evidence deepening / green candidate
Classified saved parent differences precisely (mostly missing fields,184historical-parent redirects, only2othernonemptydamdifferences). Inspected current Sheyhe child+mother pages after permissive robots check; names/source links and maternal identifiers corroborate retained D1 values, but one child lacks stored identifier. No guessed mother/date edits;2openreviewfindings preserve limited evidence,18writes/exactreadback/backed before writes. Private structuredproofdac881e2; rawHTML TLS failure honestly recorded. All1025Turso-only rows source-originSheyhe, not reinserted. Finalcandidate73f1854CI46643315146 andbrowser46643315074green; pushedmainwithfullautomaticdeploygate, mainCI46643875092/deploy46643875123 pending. Report/receipts update prepared for durable docs-only checkpoint.

### Release integration caught before upload: direct Wrangler vs Vite
MainCI46643875092SUCCESS and all deploy checks passed, but Wrangler's independent direct-source bundler does not implement Vite `?raw` HTML imports; deploy46643875123 failed at bundling BEFORE upload. Existing live runtime remains5d92f7b; never claim atlas live from the green Vite build alone. Fixed by generated plain-TS string exports shared by unit/DOM tests and the Worker, plus exact-source freshness assertions/check. Reverted temporary global CSS-test configuration because production assets no longer rely on loader behavior. Full deploy gate reruns; no permissions or provider settings weakened.
