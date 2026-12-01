# Horse Registry: database and scrape audit — 1 December 2026

## Bottom line

**We do not yet have one complete, synchronized database.** The files are substantially preserved, but the databases contain different records, repairs, and supplementary fields. Copying one over another would lose data or undo decisions.

These are fresh API/SQL measurements, not a repetition of the November reports. No production horse, pedigree, racing, or source record was inserted, changed, or deleted during this audit.

## 1. What is live now

- Application source: [stellar-basalt-7](https://github.com/RogerAirs11/stellar-basalt-7).
- Recent scrape archive: [basalt-data-vault](https://github.com/RogerAirs11/basalt-data-vault).
- Production Worker: `equine-registry-live`.
- **Production mode is `d1_full`**. The site currently reads D1, not Turso or Supabase. Both production config files and the actual deployed bindings agree.
- The old `horse-registry` repository is useful history, not the latest deployed source tree.

| Measured item | D1 (live) | Supabase Horse-DB | Turso canonical |
|---|---:|---:|---:|
| Real SQL reads | Working | Working | Working |
| All horse rows | 95,652 | 95,652 | 96,677 |
| Nondeleted horses | 95,113 | 93,909 | 96,138 |
| Active, nondeleted horses | 90,995 | 89,872 | 92,020 |
| Race-result rows | 122,807 | 122,389 | 122,329 |
| Race rows | 12,950 | 12,950 | 12,950 |
| Horse racing-summary rows | 14,757 | 14,795 | 14,757 |
| Public source-detail fields | 0 | 47,648 | Table missing |
| Public source-basis rows | 0 | 24,185 | Table missing |
| Legacy rating observations | 0 | 22,755 | Table missing |
| New archive rating-history rows | 1,400 | Table missing | Table missing |

Different doping structures also exist: D1 has 119 archive verdicts and 65 canonical drug labels; Supabase has **159** `racing_doping_sanctions` rows in a different schema; Turso lacks both of those datasets. These counts cannot be added as distinct cases without deduplication.

### Supabase recovery and resource use

Supabase is no longer refusing connections. Actual PostgreSQL queries work; DB health is healthy and `pg_is_in_recovery()` is false. A SELECT run without requesting a read-only transaction reports `default_transaction_read_only=off` and `transaction_read_only=off`. We did **not** test writes or change that setting.

Its measured database size was about **1.38 GB**. Do not add redundant raw HTML or rebuild every index there blindly. A read-only inspection request itself reports read-only settings; that is not evidence the whole service is quota-locked.

### Turso quota

Reads and writes are no longer marked blocked. Its actual billing period is **1 December 2026 05:00 UTC to 1 January 2027 05:00 UTC**; the old prediction of a 29 December reset was wrong. Overages remain disabled. Usage was reported as zero at the opening check, before this audit's reads; do not treat that opening value as final usage.

D1's API reported 450,797,568 bytes; Turso canonical reported 470,982,656 bytes. This audit made no database writes and required no paid services or R2.

## 2. Actual identity and pedigree drift, not just count differences

Keyset-exported each provider's horse IDs and a small identity-state projection, then compared offline. No OFFSET scans, name-only merges, or raw public identity dump.

- D1 and Supabase contain **exactly the same 95,652 IDs**, but differ on **4,601 sire IDs**, **4,771 dam IDs**, **211 birth years**, **1,204 deletion values**, and eight activity flags. These are different fields/rows; do not add them as unique horses.
- **1,123 IDs are active/nondeleted in D1 but unavailable under Supabase's state.** There are zero in the reverse direction among common IDs. Establish the intended withdrawal state before mirroring public source fields.
- Turso contains every D1 ID **plus 1,025 additional IDs**. It also differs from D1 on 287 sire IDs, 367 dam IDs, and 3,626 birth years among common IDs.
- Common D1/Turso IDs have identical activity/deletion flags, but that is not proof the rest of their facts agree.

`identity-drift-summary.json` contains aggregate proof. The private vault holds compressed identity projections for a controlled follow-up, with remote blob/size/hash verification recorded in `private-backup-receipt.json`. This is a **partial audit snapshot, not a complete database backup**. Parent disagreements are not automatically resolved in either direction.

## 3. Are the saved scrapes complete and merged?

### Latest Asbdavani files are preserved twice

Downloaded the four November 27 Drive exports and compared all their bytes to the current GitHub `scrape-2026-11-25/extracted/` files. They are **identical after removing GitHub's three-byte UTF-8 BOM**. They are two copies of the same data, not independent new batches.

| Saved export | Rows | Distinct source-horse IDs |
|---|---:|---:|
| Horse summaries | 5,647 | 5,647 |
| Race evidence | 34,253 | 5,094 |
| Doping evidence | 490 | 413 |
| Rating events | 3,394 | 512 |

Exact file hashes and columns are in `export-reconciliation.json`. Source horse IDs are **not** additional registry animals; never add these counts together.

### Proven import gaps and quality limits

- Only **1,400** of the rating export's **3,385 distinct existing-table keys** are in D1. **1,985 keys are absent.** All 1,400 overlapping keys agree on exported note/date.
- The 3,394 rating lines have three exact duplicate lines and nine collisions on the current primary key; six keys carry conflicting payloads. A blind `INSERT OR REPLACE` would silently choose a note and discard evidence.
- **2,858 rating rows use source distance codes `1`, `2`, or `3`**, not metres. Inspection of the archived HTML confirmed the source itself displays those values. A metres mapping is **not established** here; this is not proof of an extractor bug.
- 5,608 of 5,647 summary IDs already have D1 stats; **39 do not**. That is not proof of 39 new master horses.
- 2,682 matching source IDs have different starts counters. **2,252 source counters are lower than the stored counters.** Do not call all new files a fresher career total and overwrite them.
- The race-row CSV has evidence cells but no canonical runner ID/race ID columns. It cannot safely be appended as 34,253 new canonical results.
- Equal distance ratings were suspicious (3,184 of 3,187 populated pairs), but an archived HTML sample displayed the same values. No mass correction is justified from equality alone.
- The remaining D1 archive has **256** rows, including retained evidence, not the 17,659 in the old report. Do not rerun the old destructive cleanup from old counts.

### Other sister sources

The private `sheyhe-scraper` and `asbdavani-scraper` reports and manifests were read, including the November 21 reconciliation releases. Supabase currently preserves:

- 35,483 Sheyhe source profiles in its review catalog: **24,714 linked, 10,769 unlinked**.
- 47,901 source parent assertions (observations, not an automatically accepted pedigree).
- 5,330 federation ranking rows; a different ranking archive has 1,105.
- 1,363 Sheyhe show scorecards; 6,663 federation-channel show results; 2,675 provincial-channel show results.
- 19,020 federation-channel messages, 18,219 provincial-channel messages, 7,573 racing-news rows.
- 6,152 market ads, 767 horse-site posts, 888 provincial-board posts, 31 board rows, 22 archived Caspian stallions.
- Racing snapshots (7,000 horses, 12,950 races, 122,389 runners) and smaller dated public card/profile/rating evidence tables.

**33 Supabase public tables are absent from D1.** Their full inventory and exact counts are attached. D1 therefore is not a complete mirror of the saved supplementary material.

The old Supabase public-page queue is **not finished or running continuously**: 14,709 pending pages, 297 done, six held; last recorded attempt 21 November. The newer GitHub scrape is a separate pipeline and has not been reconciled into that queue. Do not launch another scraper merely because the old queue is pending: first reconcile archived page receipts. No claim of current upstream database completeness or private-source access is made.

## 4. Column compatibility matters

- `horses`: all three reviewed source/live tables are not assumed interchangeable; D1 and Supabase each have 89 columns, but values differ as above.
- `racing_results`: D1 and Supabase each have 38 columns.
- Supabase `horse_racing_stats` has **`career_as_of` and `career_basis`**, missing from D1. Preserve these when planning the next schema migration.
- D1 `asb_rating_observations` expects `archive_date` and `verified_sha256`; Supabase uses `archived_by`. A positional copy is incorrect.
- The D1 archive-rating table and Supabase source-rating-event table are different evidence models.

`column-differences.json` documents the checked columns. No automatic schema replay was performed.

## 5. Efficiency improvement implemented and measured

A race-list/detail visibility check previously did this for each linked result:

```sql
CAST(visible_horse.id AS TEXT) = rr.registry_horse_id
```

The cast on the horse primary key caused a scan of the active horse book **for each result**, even though the race-result index itself existed.

The fix guards and converts the source-side text ID to a safe signed 64-bit integer for the primary-key lookup, while retaining the old exact string equality and active/deleted checks. Leading zeros, malformed IDs, overflow, deleted horses, and inactive horses do not gain access.

**Measured on one real D1 result, same returned row:**

| | Before | After |
|---|---:|---:|
| D1 billed rows read | **90,880** | **2** |
| SQL execution time in that measurement | 25.0318 ms | 0.498 ms |

That is **45,440× fewer rows for this visibility check**, not a claim of that reduction for every full page. D1 and Turso EXPLAIN now show an integer-primary-key lookup, not a scan. Actual PostgreSQL SQL proved visibility parity on malformed/overflow fixtures. No new index, extra table, provider switch, or data rewrite is needed.

The existing privacy test also caught aggregate HTTP-cache drift. Public snapshot responses are restored to `private, no-store`; the stored summary can still avoid recomputation without retaining a public HTTP copy after a withdrawal. Blanket caching of registry endpoints was **not** enabled.

## 6. What was fixed in the build/recovery path

- Restored the small missing `vitest.config.ts` from the older source repository; without it tests accidentally started the local development DB plugin and could not run on a fresh clone.
- Corrected one active-entitlement test to use the current clock, instead of a payment fixture from October whose monthly entitlement had expired. Product payment logic was not changed.
- Configured the previously missing Cloudflare GitHub Actions secrets through GitHub's encrypted secret API. No token was committed, even in encoded form.
- Automatic deploy now runs the full runtime test suite and the offline audit tests before building/deploying. Worker deployment explicitly minifies code. Documentation-only changes do not trigger that deploy.
- Minification is a size/reading-speed deterrent, not a promise that browser code cannot be copied. Extra runtime obfuscation was not added.

The first verified release (`f6a9a04`, Actions run `46617417622`) passed **2,304 runtime tests**, with ten skipped, plus **four offline audit tests**, typecheck and production build/asset validation. It deployed successfully with D1 still primary. Initial full-suite results (2,302 passed / two failed) are historical failure evidence, not the final gate.

The separate older CI workflow then exposed two additional test-harness issues: its `--mode cloudflare` tried to bundle `node:sqlite` in two frontend journey tests, and the real PostgreSQL concurrency fixture had a fixed dossier-link expiry at midnight on 1 December. The follow-up aligns CI with the verified Node 24/plain Vitest setup, removes that expired fixture date, and **strengthens** the two-authorized-claim check to require two increments, rather than permitting two zero-row claims to pass. Product dossier permissions were not changed. Final release/CI receipts below record the follow-up outcome.

### Final verified release and remaining QA limits

- **Deployed source:** `28a2edd060c88a89ae4f60dbd4af171532c31ada`.
- **Successful automatic deployment:** [Actions run 46618526727](https://github.com/RogerAirs11/stellar-basalt-7/actions/runs/46618526727).
- **Cloudflare Worker version:** `ad9ac120-726f-444a-8097-a05c52408432`, serving 100%; deployment annotation matches that exact GitHub SHA. Provider remains `d1_full` with no failover.
- **Release gate:** 2,304 runtime tests passed / ten skipped; four offline export-audit tests passed; typecheck, build, minification and frontend asset validation passed. Worker gzip upload: 524.56 KiB. This is not the total browser download size.
- **Independent PostgreSQL job:** migration-chain parity, execution parity, all nine concurrency scenarios and the blocked-migration rehearsal passed on disposable PostgreSQL 15. This does not certify a different production PostgreSQL major.
- **Independent CI overall is NOT green:** [run 46618527669](https://github.com/RogerAirs11/stellar-basalt-7/actions/runs/46618527669) passed the same 2,304 runtime tests, then its separate older native-review suite finished **792 passed / nine failed (801 total)**. Failures include missing `seed/demo.sql`, a source-text scroll-listener check, a hard-coded Supabase-primary assertion despite current D1 config, one demo/production-grant fixture, and five refund/access-review cases. The latter cases require focused investigation; they are not automatically dismissed as harmless fixture failures. No product payment/refund permissions were relaxed to make them pass.
- Consequently that CI job skipped its later source/boundary gates, broad Python suite and build. The **deployment workflow's** own typecheck/runtime/offline-audit/build gates passed independently. Deployment success is **not** blanket approval of every historical application feature.

Exact receipts: `deployment-receipt.json` and `independent-ci-receipt.json`. The remaining native-suite failures are preserved in TODO rather than hidden, skipped or reclassified as success.

### Health summary limitation found after deployment

All three live checks returned HTTP 200 and `private, no-store`: health, a one-row horse page and a one-row race page. However, the health endpoint's stored summary reports **78,089** horses/search rows while the registry page and fresh SQL report **90,995** active/nondeleted horses. Health also says `snapshotStale=false`. Therefore its summary freshness marker is **not proof of count parity**. Review summary provenance and invalidation before using health to prove import completeness. No snapshot refresh or database repair was attempted here.

## 7. Next work, in safe dependency order

1. **Reconcile the 1,123 visibility-state disagreements first**, using operation/import history. Do not publish source additions to a horse whose current availability is disputed.
2. Review the 1,025 Turso-only identities and the conflicting parent/date changes against their source evidence. Keep a field-level decision ledger and one write primary; never blanket-replace a provider from another.
3. Extend the serving schema for dated career basis and collision-safe raw rating events, with reversible migrations. Preserve original source codes, timestamps, digests and notes.
4. Stage the 1,985 missing rating keys and 39 absent stats IDs for exact-source-ID review, not name matching. Reconcile performance rows with verified source runner IDs; keep unresolved rows as attributed evidence.
5. Bring eligible, explicitly linked Supabase source details and necessary dictionaries to the D1 serving projection. Keep bulky raw archives/news in GitHub/Drive rather than copying them to every free-tier database. Calculate index-inclusive D1 write costs first, stop at the daily budget, and resume from committed batch receipts.
6. Reconcile both archive pipelines with the stale public-page queue before collecting more pages. Never assume a sandbox background task runs after a turn.
7. Investigate the 78,089 health-summary count versus the current 90,995 registry count; fix provenance/invalidation and review any refresh budget before writes.
8. Add an inexpensive scheduled drift check using per-table import/checksum/version receipts; perform full ID scans only when a small drift stamp changes. Verify the actual provider binding on every release.

**Not done:** no blanket three-way data sync, new horse creation, uncertain rating conversion, parent replacement, source rescrape, or paid upgrade. These are deliberate boundaries, not claims that the outstanding data work has already completed.
