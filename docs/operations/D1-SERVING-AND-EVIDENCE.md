# D1 serving counters and attributed rating evidence

Installed 2026-12-01. See `docs/audits/2026-12-01-readiness/data-receipt.json` and the final deployment receipt. This is NOT a provider switch or a three-way canonical merge.

## Serving counts: optional SQLite accelerator

`ops/d1/serving-counts.sql` creates one derived row and six SQLite triggers. Initialization counts the actual active/nondeleted horses and search rows joined to that same audience. Every ordinary horse INSERT, visibility UPDATE, DELETE, search-row INSERT/DELETE/move, UPSERT and foreign-key cascade updates the counters in the same transaction. A failed transaction rolls its counter changes back too. No old application-maintained counter is repurposed or double-incremented.

The production app reads this row by integer primary key. It never caches horse visibility or access rights to save quotas. On a provider without this optional accelerator, it runs exact queries through a five-minute per-DB-object, single-flight memo. An unavailable/malformed counter is NOT converted to zero; rejected reads are not retained. The active-user *statistic* uses the same DB-scoped memo; real permission checks remain live and independent.

This accelerator is deliberately outside the portable numbered migration chain. Do not feed SQLite triggers into PostgreSQL's migration translator. D1 installation was tested and verified directly; PostgreSQL and Turso retain the safe query fallback.

### Operational limits
- Do not edit horse primary keys or use `INSERT OR REPLACE` as a bulk restore shortcut. SQLite REPLACE has special delete-trigger semantics. Normal application UPSERTs are covered; arbitrary administrative restores are not.
- Before a restore, stop writes, remove/recreate the accelerator after the restore, and verify exact count parity before resuming. Re-running the install script alone does NOT reset an existing counter.
- Do not assume equal counts prove every search document or analytics field is current. The health endpoint now flags a known analytics-count mismatch. A full audience-safe analytics/search-content rebuild is separate work.
- Installation + readback used one-time scans. Hot count queries read one row; this is not a claim that the entire health or website request costs one row.

### Verification and rollback

```sql
SELECT c.horses,c.search_rows,
  (SELECT COUNT(*) FROM horses WHERE deleted_at IS NULL AND is_active=1) actual_horses,
  (SELECT COUNT(*) FROM horse_search_source s JOIN horses h ON h.id=s.horse_id
    WHERE h.deleted_at IS NULL AND h.is_active=1) actual_search_rows
FROM registry_serving_counts c WHERE c.id=1;
```

The exact verification scans are for bounded operational checks, NOT every HTTP request. To roll back only this optional accelerator, stop writes briefly and drop the six named triggers and derived table:

```sql
DROP TRIGGER IF EXISTS serving_counts_horse_insert;
DROP TRIGGER IF EXISTS serving_counts_horse_delete;
DROP TRIGGER IF EXISTS serving_counts_horse_visibility;
DROP TRIGGER IF EXISTS serving_counts_search_insert;
DROP TRIGGER IF EXISTS serving_counts_search_delete;
DROP TRIGGER IF EXISTS serving_counts_search_move;
DROP TABLE IF EXISTS registry_serving_counts;
```

The Worker falls back safely. Do not modify the old `registry_runtime_counters`, analytics payloads, canonical horses or search source during this rollback.

## Rating-event evidence: lossless, additive and not publicly served

Portable migration **0126** adds three tables:
- `source_evidence_imports`: immutable source fingerprint, attributed URI, expected counts, staging/complete receipt.
- `asb_rating_event_evidence`: full-content-addressed exact six source strings. Codes `1/2/3`, both date forms, rating text and notes stay untouched.
- `asb_rating_event_occurrences`: every source-record ordinal and content digest. Identical duplicate lines remain attributable without storing the payload twice.

There is no registry horse FK/name match or public API here. These rows are **unreviewed source observations**, not accepted career ratings. Six conflicting old-table keys retain both notes/date variants instead of `INSERT OR REPLACE` silently picking a winner.

`tools/prepare-rating-evidence.py` works offline. The plan includes raw rows: keep it private, never commit it here. Example:

```sh
python tools/prepare-rating-evidence.py \
  --csv /private/path/rating_history.csv \
  --source-uri github://RogerAirs11/basalt-data-vault/scrape-2026-11-25/extracted/rating_history.csv \
  --out /private/path/rating-plan.json
```

Before applying any prepared plan:
1. Recheck the deployed binding and exact target DB; back up the affected state and plan in the private recovery vault.
2. Apply only the reviewed additive schema, not every historical migration.
3. Enforce the measured write budget including index overhead. Batches are bounded to <=100 source rows and <=90 KB SQL. Generated values are quoted; identifiers are constants.
4. Execute batches in order. All inserts are conflict-do-nothing, allowing identical interrupted plans to resume. Never treat a skipped SQL error as success.
5. Read back payloads and source ordinals. Run `verify_readback` from the preparation module: it recomputes every content digest and compares the entire event/occurrence mapping, not only counts.
6. Only after exact verification, mark the import complete with expected-count checks. Preserve the receipt and readback privately. Never promote the data to master horses/accepted ratings just because transport succeeded.

The first plan estimated <=23,766 row writes and used **16,983 actual billed writes for the whole schema/counter/import/readback operation**. It preserved 3,391 events / 3,394 occurrences; all 1,400 legacy history rows remained byte-equivalent at the JSON-payload level. That budget is not permission to repeat full imports indefinitely.

Prewrite baseline, immutable plan, operator source and verified readback are in private `horse-registry-vault/audits/2026-12-01-readiness/`; public hash/blob receipts are beside the readiness report. These are selected recovery snapshots, NOT complete DB backups. Tokens remain in managed secrets/private recovery, never in this public source.

For rollback of a source batch, leave canonical/legacy records untouched. Remove only its occurrence/import rows after backing them up; retain shared content events referenced by other imports. Do not drop a shared evidence table to undo one later batch. The first schema was additive, so retaining it while disabling future import/serving is also safe.
