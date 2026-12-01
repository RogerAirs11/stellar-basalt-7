# Completeness and storage follow-up — 1 December 2026

**D1 is not fully complete, current or reconciled across all sources.** The earlier rating-evidence release covered its entire saved export, not the whole registry. This follow-up is a completed, verified improvement batch, not a claim of universal completeness.

## Completed

### Sandbox safely below the user's 120 MB limit

- Preserved and remotely verified private operator/audit recovery before cleanup; see [private backup receipt](cleanup-private-backup-receipt.json).
- Removed only remotely verified archive/Drive duplicates and reproducible caches. No remote Drive or archive files were deleted. GitHub and Drive remain durable recovery sources.
- Final recorded all-file measurement: **94,474,240 allocated bytes** / 91,000,321 apparent bytes, 1,487 files. About 25.5 MB of headroom below the strict **120,000,000-byte** maximum. Includes hidden files, Git objects, caches and dependencies, not just snapshot-eligible files.
- Added a tested checker with a **110 MB warning ceiling**. Builds and dependency installation ran remotely on GitHub Actions. The checker is not an operating-system quota: it cannot guarantee that unrelated future writes will never exceed the limit.

[Storage measurement](workspace-budget-receipt.json)

### Added 8,000 attributed facts for 4,043 horses

- Imported 3,946 source-reported country facts, 3,992 use facts and 62 province facts from already saved, reviewed source links.
- Refreshed source payload/link basis and both providers' current visibility before promotion. Excluded name-only linkage and unavailable horses. Each SQL statement also rechecked live D1 visibility.
- No canonical horse names, parents, birth dates, lifecycle states, private identifiers or provider settings changed.
- Privately preserved the immutable plan, affected-table baseline/schema, operator and conditional rollback **before writes**, then rehearsed the actual SQL on SQLite. Verified every imported value, source slug, observation/recheck date and linkage category afterward, not merely the counts.
- Completed in 241 bounded statements: **20,046 D1 rows written**, below the 24,116 budget. Selected measured phases: 24,091 write-phase reads, 28,043 readback reads and 8,086 identity-preflight reads. These are not account-day totals.
- Ledger entry 3 is complete. Private prewrite backup commit: `5a045830ee1439714d5e6ef89487d681111a89db`; verified readback commit: `12d3deb7954c5a815352bdb6d07239173252ee6b`. Do not replay this completed first-batch operator against now-nonempty tables.

**Scope:** this is a partial LIMIT 8,000 batch, not all 47,648 Supabase source fields. Source observations retain their real October 18–19 dates; 13 have November 21 recheck dates, and the rest have no recorded recheck. Importing them today does not make them newly scraped or current.

[Import receipt](source-projection-receipt.json) · [Scope counts](source-annotation-scope.json) · [Operating/rollback rules](../../operations/SOURCE-ANNOTATION-PROJECTION.md)

### More reliable search and safer source notes — deployed

- Parallel discovery now merges candidate sources in declared priority order before applying the existing 260-candidate cap. Previously network timing could evict exact candidates. Parallelism and bounded query counts remain; this is a reliability fix, not a claimed measured latency improvement.
- Equal-name/equal-score search results use ID as a final stable tie-break.
- Public source notes now require a matching, recognized linkage record. Missing, mismatched or withdrawn basis cannot expose orphan notes; unavailable horses remain withheld.

## Tests and live release

- Candidate CI **46633640584** passed; main CI **46635082330** and automatic deployment **46635082268** passed.
- Runtime: **2,311 passed / 10 skipped**; native: **801 passed / 0 failed / 0 skipped**; Python: **289 passed**. Typecheck, source/boundary gates, minified build and disposable PostgreSQL parity/concurrency/rehearsal passed.
- Deployed runtime: `5d92f7b2243692d2f61fa9f0f50c9c8d6c120af1`; Worker version `7938515b-43c5-49a7-a4e9-1e18ae0e83f6` at 100%. Compressed Worker upload: 524.87 KiB. Later documentation-only commits do not change the deployed runtime.
- Independently verified Cloudflare version/commit and `d1_full` settings. Live health, metadata, horse/racing browse, explicit-ID/free-text search and three exact source-note payload samples passed. Unavailable-horse notes stayed empty; responses remained private/no-store. D1 stayed primary, without failover.
- Maintained public horse count remains **90,995**. Stale analytics remain correctly flagged and blocked with 409 rather than silently serving an unverified cohort. Search row-count parity is not search-content freshness proof.

[Candidate CI](candidate-ci-receipt.json) · [Main CI](main-ci-receipt.json) · [Deployment and live checks](deployment-receipt.json)

## Still unresolved — not silently guessed

1. **1,123 D1-public/Supabase-unavailable IDs:** require actual lifecycle/import history. Shared October 23 deletion dates do not authorize reinstatement or deletion.
2. Thousands of parent/date disagreements and **1,025 Turso-only IDs:** need evidence-based identity review, not blanket merging.
3. Remaining eligible source facts and audience-safe analytics/facet/search-content rebuilds: require further bounded batches and independent content validation.
4. Source freshness: reconcile already archived pages against the old collection queue before starting any permitted collector. No new scraping ran in this batch; Asbdavani's `/api` robots restriction remains respected.
5. The old registry_state revision 0 / stale 0 stamp is not a valid current freshness certificate. Count parity alone cannot certify completeness.

No paid service, R2 storage, blanket provider synchronization or name-only identity merge was introduced.
