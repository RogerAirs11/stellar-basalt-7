# Public filter summaries restored safely; coworker atlas edition 02

**1 December 2026.** This report covers a bounded public-facet cache publication, not a full analytics/search rebuild or identity reconciliation.

## Access restored and work recovered

The replacement GitHub and Cloudflare credentials authenticated successfully. Previously offline work was pushed to the project repository before further changes. Production management confirmed D1 primary (`d1_full`) and the prior verified Worker revision. No R2 service or S3 credential was used. No secret was added to the public application repository.

Private bootstrap access/operator recovery was preserved in the existing private recovery vault. This is not a promise that temporary sandbox credentials will survive future resets; a bootstrap GitHub credential is still needed to read a private vault.

## What changed

`/api/registry/facets` now has a separate, policy-stamped, revision-fenced public-only snapshot path, with the existing exact public SQL as fallback. The broad historical runtime-summary shortcut is no longer trusted for this endpoint.

The prepared content covers breeds, sexes, places, colors, main strains, imported countries, decades, lifecycle and four presence flags. Its cohort is exactly `deleted_at IS NULL AND is_active=1`.

A new optional table, `registry_public_facet_state`, stores one envelope and its installation epoch/current and published revisions. Three selective triggers invalidate it in the same transaction as relevant public horse mutations. Relevant withdrawals, deletions, restorations and same-total attribute edits cannot leave the old envelope eligible on the next read. No successful response body is TTL-cached; HTTP remains `private, no-store`.

Missing/stale/invalid content uses exact public queries. Missing installation is negatively cached per database object for five minutes, not a cached count or record body. PostgreSQL skips SQLite-specific installation SQL. Unexpected database errors are not hidden as successful cache hits. No scheduled full-book scanner or scraper was added.

## Why a new fence was needed

Live inspection found `registry_state.canonical_revision=0` and no horse revision triggers. It was not a safe publication fence. A stale flag or equal horse count also cannot establish content freshness.

The independent facet epoch prevents drop/reinstall ABA reuse; the independent revision captures relevant changes. Publication used one guarded update checking epoch, revision and the exact bodies of all three invalidation triggers **inside the publication statement**. A mismatch affects zero rows and must stop the operator, never force or relabel a candidate.

The reader also checks published-envelope kind, policy, versions, matching epoch/revision, bounded valid facet arrays and a coherent public population count. It reconstructs allowlisted output rather than serving arbitrary envelope fields.

## Production preparation and safeguards

1. Preserved prior derived/schema state, operator and conditional rollback privately before writes.
2. Installed only the optional cache row and three triggers; no horse records changed.
3. Keyset-exported **90,995 public horses' minimal facet fields once**, not a full database or duplicated source import. The private compressed projection is **573,479 bytes**.
4. Assembled an in-memory SQLite projection and built the candidate offline. Independently verified **every facet list and count** using SQL grouping on that offline projection—no extra production GROUP BY verification scans.
5. Confirmed the same epoch/revision before and after export and revalidated trigger definitions. Count parity with the maintained public counter was only an additional check.
6. Preserved exact publication parameters and conditional rollback privately, published with the guarded update, then read back the exact envelope.

Initial fence: epoch `70d74a637930db936bc2ca3430014c8d`, revision **0**. Published content SHA-256: `5a6237d0ca78fcd772526a14a1d2b1dd00252e896120308236059002fe3ae591`.

Receipts: [installation](installation-receipt.json), [preparation](preparation-receipt.json), [publication](publication-receipt.json).

## Quota and storage cost

- Account metrics preflight reported **2,157,366 rows read / 44,966 rows written** today. Metrics can lag and are not a guaranteed remaining balance.
- Installation: **1,260 rows read / 6 written**.
- One minimal export, fencing and metadata checks: **96,915 read / 0 written**.
- Guarded publication and exact readback checks: **2,516 read / 1 written**.
- Schema-only metadata refresh: **1,102 read / 0 written**.
- Earlier scoped trigger/state preflight: **625 read / 0 written**.
- One explicit hot-read measurement: **1 read / 0 written**.

Total for those controlled direct-SQL operations: **102,419 reads and 7 setup/derived writes**. Real HTTP release checks and normal traffic are outside that direct-SQL accounting scope. No production Supabase/Turso data requests, canonical horse/parent/visibility changes, legacy analytics/search freshness writes, quality-review writes or provider switches were performed.

The new hot facet SQL was measured at **one D1 row read**, with exact equality to the backed-up candidate. This is the SQL lookup, not a latency benchmark or a claim that every complete HTTP request costs exactly one read. The old fallback code contains multiple grouping/count scans; it was not repeatedly executed on production merely to generate a comparison. See [hot-read receipt](d1-hot-read-receipt.json).

Each future relevant public mutation adds one facet-state invalidation write. Budget that cost before bulk imports. A later relevant change makes the cached envelope stale; exact fallback remains correct, but another separately budgeted rebuild is needed to regain the low read cost. No automatic expensive refresh loop was installed.

## Coworker atlas refreshed

Share: https://equine-registry-live.rogerfires10.workers.dev/research/database-atlas

Edition **02** updates the structural snapshot to **187 tables, 2,134 columns, 253 declared FK column links and nine domains**. The only added table is the facet cache; every metadata object for the previous 186 tables is unchanged. The metadata capture is dated `2026-12-01T19:07:18.129477+00:00`.

Structural SHA-256: `3651dff5ce9e164d4def07ef44e1810b8c8e293f1f625be808df6a7600f380d3`.

The atlas is still unlisted **but public**, structural only, row-free and query-free per visit. It is not a private SQL console. Generated bundler-independent assets were regenerated and exact-source checked. The previously noisy Happy DOM fixture now removes CSS/script loader tags only from its inert unit markup; the original production HTML, external asset URLs and real Chromium/CSP/resource-loading checks remain intact.

See [schema refresh receipt](schema-refresh-receipt.json) and [atlas operating guide](../../operations/DATABASE-ATLAS.md).

## Release verification

**Released and independently verified.** Candidate and main both point to `185ac853af143da70ecfb6e7a58d8028afb6a4ea`; this exact source is deployed as Worker `b670a3fe-83d9-443b-9c98-260f075d3c02` at **100%**, with `d1_full` unchanged. Deployment ID: `d4cc239d-6117-40af-ab33-ffe484985115`.

- Candidate full CI **46722938880** and real desktop/mobile browser **46722938887**: success.
- Main full CI **46724427002**, deployment **46724426558** and browser **46724426724**: success. Quality includes typecheck, real-SQLite runtime tests, native review suites, source/boundary gates, Python tests and build; the separate disposable PostgreSQL migration/execution/concurrency gate also passed.
- Independent production checks at `2026-12-01T19:23:38.934866+00:00`: all nine facet groups exactly match the privately backed, offline SQL-verified candidate; source `public-facets`, revision 0, `public-active-v1`, `private, no-store`.
- Main health remains OK, D1 active, no failover; browse reports **90,995** public horses. General analytics still returns **409** (`public_snapshot_rebuild_required`), `analyticsReady=false`, `snapshotStale=true`. The facet-only success does not relabel the broader snapshot fresh.
- Live atlas HTML/CSS/JavaScript and schema exactly match local source; schema structural hash and all table/column/FK totals verified. HEAD=200 with no body, POST=405, unknown atlas resource=404; strict same-origin CSP, noindex and no-referrer retained. Actual unauthenticated admin merge-preview returns **401**, with no forged session or permission bypass.
- Chromium desktop **1440×1100** and mobile **390×844** passed, CSV download works, no horizontal overflow and no browser errors. Screenshots were inspected. Local preparation (16), publication (12), and exact generated-asset checks also passed.

Receipts: [candidate CI](final-candidate-ci-receipt.json), [candidate browser workflow](final-candidate-browser-workflow-receipt.json), [browser assertions](browser-receipt.json), [main CI](main-ci-receipt.json), [deployment workflow](main-deploy-workflow-receipt.json), [main browser workflow](main-browser-workflow-receipt.json), [independent live verification](deployment-receipt.json).

Production horse mutation behavior is tested in disposable databases, not by withdrawing real horses solely for a smoke test. The final documentation-only checkpoint follows this deployed source and intentionally does not redeploy.

## Remaining limits

- This publication does **not** rebuild or certify the full/premium/pedigree analytics, search documents, people or quality summaries. The separate analytics audience/staleness guard remains.
- The **1,125 open evidence/identity findings** were not closed or modified. No name-only merge or blind three-provider synchronization was performed.
- Trigger-based safety depends on supported ordinary mutations and intact triggers. Privileged out-of-band state edits, disabled triggers, bulk restores and `INSERT OR REPLACE` are not certified. Stop writes, invalidate/rebuild and verify around such maintenance; existing serving-count restrictions still apply.
- All local storage checks remain below the 110 MB warning and 120 MB maximum. Builds/dependencies/browser binaries stay on remote CI. The checker observes usage; it is not an OS hard quota.

Operations and rollback: [PUBLIC-FACETS.md](../../operations/PUBLIC-FACETS.md). The earlier [offline-stage report](../2026-12-01-public-facet-staging/REPORT.md) records a real but now-resolved credential blocker; it is historical, not the current release state.
