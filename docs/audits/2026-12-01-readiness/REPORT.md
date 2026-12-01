# Horse Registry — verified readiness improvements, 1 December 2026

## Result

This follow-up repairs the previously failing QA checks, adds a cheap and accurate live serving-count path, and preserves the complete saved rating export in D1 without destroying conflicting evidence. It does **not** claim the three providers are identical, every upstream source is complete, or all historical analytics are current.

D1 remains the serving primary. No paid service, R2, automatic provider switch, horse creation, pedigree replacement or availability override was introduced.

## 1. All nine previously failing native checks repaired

The earlier native suite was 792 passed / nine failed. Investigation found:

- A missing synthetic demo seed, restored from the historical source. It only uses reserved fictional IDs and is not executed against production.
- A source-text test still expecting the old scroll-to-close implementation. The repaired test executes the current typed handler, checks inside/outside scroll behavior, and verifies the exact same capture listener is removed.
- A config assertion expecting Supabase despite both actual deployment configs using D1. The repaired test checks both configs and the same D1 binding.
- One demo/production-grant test and five refund/access-review cases whose paid-access fixtures had expired against the real SQLite clock. Only live-world fixtures now use a valid current interval; deterministic allocation-policy tests keep their fixed dates.

**No product payment/refund/access-permission code was changed or weakened.** The complete native suite passes **801/801**. Source syntax validation also no longer parses nested donor dependencies or declaration files with the wrong parser; all first-party source is still checked.

The deployment workflow now runs runtime tests, native checks, source/database boundary gates and the broad Python suite before building/deploying. Its post-deploy check parses actual health JSON and asserts production D1/no failover/populated counts, rather than truncating an unchecked response.

## 2. Accurate live counts without repeated book scans

The September `registry_runtime_counters` row still says 78,089, and the old analytic summary repeats that figure. These were not live counts. Simply rewriting the old row would leave it vulnerable to the same drift and application's manual increments.

A separate optional `registry_serving_counts` derived table and six SQLite triggers are now installed in D1. Normal horse INSERT/UPDATE/DELETE, visibility changes, search-row moves and foreign-key cascades maintain the counts inside the same write transaction. No existing manual counter is reused, so there is no double increment.

**Verified values: 90,995 active/nondeleted horses and 90,995 visible search-source rows.** Exact full-count verification agrees. A real D1 hot count query:

- Uses `INTEGER PRIMARY KEY (rowid=?)`.
- Bills **one row read**, zero writes.
- Measured SQL duration: **0.0928 ms** for that check, not an end-to-end latency promise.

Health and platform metadata use these current counts rather than treating an old snapshot as authoritative. They flag an analytic-count mismatch as stale/not-ready. Detailed September-derived summary fields are not silently rebuilt or certified by this count fix.

On a provider without this optional SQLite installation, the Worker uses exact queries through a DB-object-scoped five-minute fallback memo. Concurrent cache misses share one operation; different DBs cannot share cached statistics; rejected reads are evicted. Maintained D1 counts are never TTL-cached, so ordinary visibility changes are reflected immediately. No horse authorization, consent, session or private record is cached for this purpose.

Tests include immediate withdrawal, invalid/null counter fallback, 40 concurrent readers, DB isolation, retry after rejection, current health/metadata integration, 1,000 randomized real SQLite mutations, cascades and transaction rollback.

This is a one-row **count read**, not a claim that every health/page request only reads one row. Initializing and independently verifying counters incurs bounded one-time scans.

## 3. The entire saved rating export is now preserved in D1

The old history primary key cannot distinguish some notes/week dates. Importing with REPLACE would silently discard evidence. Additive migration **0126** instead creates attributed import, content-event and source-occurrence tables.

| Verification | Result |
|---|---:|
| Original export source records | 3,394 |
| Content-distinct raw events | 3,391 |
| Preserved source occurrences | 3,394 |
| Exact duplicate records retained as occurrences | 3 |
| Existing legacy history rows left unchanged | 1,400 |
| Canonical horse/parent/lifecycle/career records overwritten | **0** |

Every event's SHA-256 was recomputed from all six exact source strings. Every source-record ordinal/digest mapping was read back and compared. The import was marked **complete only after exact verification**. All legacy rating payloads still match their prewrite digest.

Raw distance codes `1/2/3`, source date strings, rating text, Unicode and conflicting notes remain unchanged. There is no name matching, invented metres mapping or new public evidence endpoint. These are **attributed source observations, not automatically accepted career ratings**. The earlier 1,985-key gap in the legacy table is not misrepresented as 1,985 reviewed canonical promotions.

The preparation tool is offline-only, emits bounded safely quoted batches, refuses malformed/unattributed/oversized inputs, and supports identical interrupted-plan replay. A full-export local trial verified readback and a second replay made **zero changes**.

## 4. Cost, backups and reversibility

The reviewed operation's actual D1 receipts total:

- **16,983 billed row writes** for schema/counter/import/readback work, including reported index overhead; below the 30,000 hard stop and conservative 23,766 import estimate.
- **586,833 billed rows read**, including preflight, initialization, complete source readback and independent exact-count checks. Do not repeat full verification on normal requests.
- Database size after the operation: **452,915,200 bytes**, about 2.02 MiB larger than the earlier audit.

Before writes, the selected schema/legacy state and immutable source plan were stored in the **private recovery vault** and remote blob/size verified. After writes, the exact readback and operator source were also preserved privately. Public receipts include their SHA-256 digests. These are selected recovery snapshots, **not complete database backups**. No tokens, encoded secrets or raw private identity projections were published.

See [operating and rollback instructions](../../operations/D1-SERVING-AND-EVIDENCE.md). The trigger installer is intentionally outside the portable migration chain. PostgreSQL/Turso are not fed SQLite trigger DDL. Bulk administrative REPLACE/primary-key rewrites require a stopped-write rebuild/verification of this accelerator; ordinary application UPSERTs are covered.

## 5. Validation and live release

Local verified results before release:

- Native regression suite: **801 passed**, zero failed/skipped.
- Broad Python regression suite: **281 passed**.
- Typecheck and production build/minification/asset validation: passed.
- All five source/database/navigation/style boundary gates: passed.
- Complete candidate GitHub CI: **green**, both quality and disposable PostgreSQL jobs, run [46625839801](https://github.com/RogerAirs11/stellar-basalt-7/actions/runs/46625839801).

### Final main release: fully green and live

- **Deployed runtime:** `6eec3f6e6cbd9d5d9726b0cfd489e4163e99f95c`.
- **Worker version:** `a9391486-4154-47d4-99e8-e0029f9c2141`, serving 100%; Cloudflare annotation matches that exact source revision. Still `d1_full`, no failover.
- **Full main CI:** [run 46627638480](https://github.com/RogerAirs11/stellar-basalt-7/actions/runs/46627638480) — both jobs **success**, including all later gates that previously could not run.
- **Automatic deployment:** [run 46627638297](https://github.com/RogerAirs11/stellar-basalt-7/actions/runs/46627638297) — **success**, after the strengthened tests/gates/build.
- **Final runtime tests:** **2,309 passed / ten skipped** across 221 passing files (one file skipped).
- **Final native suite:** **801 passed / zero failed**.
- **Final broad Python suite:** **281 passed**.
- **Disposable PostgreSQL:** migration/execution parity, all nine concurrency scenarios and blocked-migration rehearsal passed. This is PostgreSQL 15 compatibility evidence, not verification of every production PostgreSQL version.
- Typecheck, source/database/navigation/style boundaries, production build/minification and frontend asset validation all passed. Worker gzip upload: **524.82 KiB** (not total browser asset size).
- Live health, platform metadata, one-race list and one-horse list all returned **HTTP 200**, private/no-store. Health and metadata now agree on **90,995** current horses. The existing audience guard correctly keeps unverified full analytics at **409**; it was not bypassed to make health appear greener.

Exact [deployment receipt](deployment-receipt.json) and [full CI receipt](ci-receipt.json) preserve the source/Worker versions, step conclusions, count summaries and safe live-response metadata. The final documentation-only commit follows the deployed runtime without another deployment. A green release gate is not a guarantee that every historical feature or upstream fact is perfect.

## 6. Highest-priority remaining work

1. Establish the intended availability of the **1,123 D1/Supabase disagreements** from operation/import evidence. Do not resolve them by blindly preferring whichever database has more visible rows.
2. Review **1,025 Turso-only IDs** and the conflicting parent/date fields using strong identifiers and attributed decisions, not horse names alone.
3. Rebuild/review separate **audience-safe analytics, facets, search-content and admin summaries**. The new count accelerator establishes current population counts, not all derived content. Existing analytics audience guards remain intact.
4. Review raw rating observations for eligible promotion into accepted history and dated career summaries; add career basis/as-of compatibility without lowering verified totals from stale source counters.
5. Only then expand linked supplementary serving fields and resume collection after reconciling existing archive receipts.

No blanket three-way synchronization or full upstream completeness is claimed. This batch makes concrete, measured improvements while keeping unresolved identity and withdrawal decisions out of automatic imports.
