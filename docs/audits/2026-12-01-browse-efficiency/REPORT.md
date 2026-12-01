# Browse efficiency follow-up — 1 December 2026

## What was selected, and why

The next bounded, low-risk improvement was to stop recounting the whole public horse cohort on every unfiltered browse request. An existing transactionally maintained public counter was already installed, but `/api/horses` was not using it.

This work does not import horses, approve identity merges, close the 1,125 open review findings, change visibility, or claim that the separate analytics/search content is current.

## Measured production improvement

One read-only D1 comparison ran both the previous count and the exact new count SQL. Both returned **90,995 public horses**:

| Count statement | D1 rows read | D1 rows written |
|---|---:|---:|
| Previous exact count | 95,113 | 0 |
| New maintained count with live fallback | 1 | 0 |

That is **95,112 fewer billed row reads per eligible count**, approximately 99.999% less count-read work. This is the count statement only, **not** the complete browse request: fetching rows, joins, ordering and deep offsets still cost reads. Timings in the receipt are single samples, not a latency benchmark.

Evidence: [D1 comparison receipt](d1-count-comparison.json).

The account analytics preflight reported 2,062,146 rows read and 44,966 rows written since 00:00 UTC. Metrics can lag; this was a safety check, not a guarantee of remaining daily allowance. Only one old/new count comparison was performed, costing 95,114 reads and zero writes. No production data/schema writes, Turso queries, Supabase queries, source scraping, or additional imports were needed for this follow-up. Test databases are disposable local/Actions fixtures, not production providers.

## Safety and provider behavior

- Only **unfiltered SQLite-family browse queries** use the optional accelerator. Sort, language and paging do not change the eligible cohort.
- Every real compiled filter keeps the previous exact filtered count. PostgreSQL explicitly retains the original path and does not receive SQLite-specific SQL.
- Page rows and their count remain in the **same database batch**. The route's current visibility predicate remains `deleted_at IS NULL AND is_active=1`.
- A valid zero is respected. A missing counter row, NULL, negative, non-integer, text, or unsafe integer falls back to a current exact count in that batch.
- SQL `COALESCE` short-circuits the fallback scan for a valid counter. Offline execution instrumentation verifies this; an EXPLAIN plan alone would misleadingly show the unused fallback branch.
- A missing optional table falls back to the original exact batch. Only table absence is remembered for five minutes, scoped to the DB object; no totals, page rows, credentials or permissions are cached. A new installation is retried after that interval.
- Other database/projection failures propagate instead of being hidden as successful fallback results.
- The existing maintained-counter trust boundary is unchanged: supported ordinary inserts, deletes and visibility changes are covered by triggers. Bulk restores, disabled triggers, primary-key rewrites or unsupported `INSERT OR REPLACE` operations require the existing stop/rebuild/verify procedure. Valid-looking manual counter corruption cannot be detected without independent measurement.
- Historical analytics counters and five-minute measured totals are **not** used for public browse pagination. No permission or private-parent masking rules changed.

## Verification

New tests cover paging, deep pages, filtered totals, private/deleted rows, next-request lifecycle changes, zero/invalid/missing counter rows, absent installations, DB-object isolation, capability retry, and unrelated-error propagation.

The exact shipped SQL was also executed against in-memory SQLite with 2,000 and 100,000 horses. After warming preparation, its maintained path took **27 VM steps at both sizes**; the old exact count took **600,011 steps at 100,000 horses**, with equal totals. These are offline SQLite instruction counts, not D1 billing estimates. Real trigger/rollback tests remain in place.

### Verified release

- Runtime: `221683973c807e519a1cc4d4546e0cea97a4901d`.
- Worker: `44c80c89-f29b-48c4-b8a4-041526e03c08`, serving **100%**; compressed bundle **557.18 KiB**.
- Candidate CI [46649519550](https://github.com/RogerAirs11/stellar-basalt-7/actions/runs/46649519550), main CI [46650841210](https://github.com/RogerAirs11/stellar-basalt-7/actions/runs/46650841210), and automatic deployment [46650840974](https://github.com/RogerAirs11/stellar-basalt-7/actions/runs/46650840974): **SUCCESS**.
- Runtime **2,343 passed / 10 skipped**; native review **801 passed / 0 failed / 0 skipped**; Python **300 passed**. Typecheck, source/boundary checks, minified build and disposable PostgreSQL migration/execution/concurrency/rehearsal gates passed. New coverage: 23 unit cases, four real-SQLite API cases and three Python cases.
- Seven bounded real HTTP checks independently verified the pinned deployed revision, D1 primary/no failover, total 90,995, adjacent distinct pages/navigation, an indexed filtered total of one, private/no-store responses, the unchanged audience-safe analytics 409 guard, and exact unchanged atlas HTML/schema. No repeated full-book count was needed for live checks.
- A fresh Cloudflare query-cost ranking independently showed the old count as the largest reported repeated query in the retrieved top ten for today's window (285,339 reads / three executions). This includes audit traffic, including the comparison above; it is not an organic-traffic benchmark. Raw SQL remains private; [redacted ranking](query-cost-ranking.json) publishes labels/hashes/metrics only.
- The existing Happy DOM test harness can print localhost CSS-fetch/teardown warnings. The same warning appeared in the prior atlas release; tests and all gates pass. This is recorded for separate low-priority harness cleanup, not hidden as a new production failure or represented as a warning-free log.

Receipts: [live release](deployment-receipt.json), [main CI](main-ci-receipt.json), [deployment workflow](deployment-workflow-receipt.json), [test summary](test-summary.json), [offline execution](offline-execution-receipt.json), [workspace budget](workspace-budget-receipt.json).

Builds and dependencies remained on GitHub Actions. The measured workspace remains approximately **103 MB**, below the 110 MB warning and 120 MB user maximum; no local dependency install or large archive clone was performed. Final documentation-only continuity pushes do not redeploy.

## Operations and next priorities

- Code: `src/db/publicBrowseBatch.ts` and `browseHorses` in `src/api/routes.ts`.
- No migration, counter reinstall, seed, provider switch, paid service or new scheduled job is needed.
- Rollback is a normal application rollback/revert; no database rollback is necessary for this change.
- Keep checks bounded. Prefer Cloudflare analytics for traffic/cost observation; do not repeatedly run the old full count to monitor the optimization. Cloudflare documents rows read as scanned rows and exposes per-query row metadata: [1](https://developers.cloudflare.com/d1/observability/metrics-analytics/).
- The next substantial derived-data project remains an audience-safe analytics/facet/search-content rebuild with explicit revision/audience provenance, privacy tests, a precomputed write/read budget and a verified private recovery plan. Do not remove the current stale/public-cohort guard merely because counts match. Live facet fallback queries also merit measured cost ranking before choosing that project's scope.
- Evidence-based availability/parent/date decisions remain separate. Preserve the current 1,125 open findings; never replace review with a blind three-provider mirror or name-only merge.
- Continue keeping bulky source archives in GitHub/Drive and builds/dependencies on remote CI. The workspace checker is observational, not an OS hard quota.
