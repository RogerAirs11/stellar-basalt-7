# Incremental source-annotation preflight — offline, not an importer

The original source projection imported 8,000 facts and completed ledger entry 3. Its empty-target operator must **not** be replayed against the now-populated tables.

`tools/plan_source_increment.py` prepares the review input for a later bounded batch. It has **no network client, database connection, SQL output or apply command**. It cannot certify current provider state, source accuracy or full-dataset freshness. Passing this preflight does not authorize a production write.

## Private inputs

Use an envelope with `kind: public-source-increment-input-v1`:

- `primary`: `provider: d1`, explicit UTC `capturedAt`, minimal `rows` containing `id`, `is_active`, `deleted_at`.
- `secondary`: `provider: supabase`, same receipt fields. These are the currently documented roles, not permission to switch providers; management must re-attest them first.
- `target`: `provider: d1`, explicit UTC `capturedAt`, `scopeHorseIds`, `scopeComplete: true`, `detailRows` from `horse_public_source_details`, and `basisRows` from `horse_public_source_basis`. The declared scope must be exactly the candidate horse IDs. Capture *all* target facts and bases for that scope; do not omit occupied slots.
- `source`: explicit UTC `capturedAt`, `recheckMethod: saved-source-payload | permitted-public-origin`, minimal `rows`, and `payloadSha256` over canonical UTF-8 JSON of those rows (sorted keys, compact separators, non-ASCII retained, no NaN).

Candidate rows use exactly the existing source planner fields: `horse_id`, `field`, `reported_value`, `source_slug`, `archive_date`, `checked_date`, `basis`.

Only `country_as_published`, `use_as_published`, `province_as_published` are in scope. Linkage categories use the existing reviewed allowlist. A basis string is a caller assertion: the operator must verify its protected supporting evidence, not fabricate the category.

All four receipt timestamps must be explicit UTC, nonfuture and no more than **15 minutes old** at execution. This is a conservative operational window for a bounded preparation step, **not** a domain-wide statement that a source is current. Recent database payload rechecking does not turn an October source observation into a December observation. Archive/recheck chronology is validated; dates are preserved, never relabeled.

Inputs are capped at five megabytes and 1,000 candidate observations. Stage smaller subsets when necessary; do not download all providers into the sandbox.

## Decisions

- Same existing field/value/source/archive/recheck data with the same admitted basis: **skip already present**.
- Existing different value, date or provenance: **hold for review**, not overwrite, refresh or choose the newer-looking value.
- Missing/mismatching basis or orphan history: **hold**, not repair identity implicitly.
- Missing/private/withdrawn horse in either input receipt: **hold**. No reinstatement, insertion or mirror repair is proposed.
- Nonallowlisted canonical field or name-only/unreviewed linkage: **hold**.
- Identical duplicate candidates: collapse and count. Conflicting candidates for the same field or source linkage: stop rather than choose a winner.
- Duplicate provider-state/baseline records, stale/future/malformed receipts, incomplete target scope, hash mismatch and unsafe IDs: stop.

The output contains proposed **annotations only**, aggregate dispositions, real dates, and mandatory pre-apply conditions. `latest_or_complete_dataset_certified`, `all_provider_sync_authorized` are always false; database writes, canonical mutations authorized and apply commands emitted are always zero.

## Running privately

```sh
python tools/plan_source_increment.py \
  --input /home/user/private-inputs/source-increment-input.json \
  --out /home/user/private-plans/source-increment-review.json
```

The CLI refuses outputs inside the public repository or overwrites of existing plans. New output files use mode 0600; a newly created leaf directory uses 0700. Stdout contains aggregate counts only. For `/home/user` output, an allocated/apparent workspace headroom check includes the encoded output and a reserve before writing. This is not an OS quota or a concurrency guarantee: measure storage before acquiring private inputs and after each bounded step.

Preserve actual private inputs/outputs in the approved private recovery vault, never the public repo or continuation ZIP. Synthetic fixtures belong in tests only.

## Required before any actual write

1. Restore minimum necessary managed access; verify authoritative provider and current read/write quota.
2. Reconcile saved archive/catalog/queue receipts before any permitted source fetching. Respect robots restrictions, source terms and human-data privacy. Do not duplicate old collectors or mistake a saved pending status for a new scrape obligation.
3. Re-read exact source payload/link evidence and current target/visibility state at the write boundary. These receipts do not provide a distributed provider transaction or an invalidation revision fence.
4. Preserve a private immutable baseline, plan, operator and conditional rollback; independently verify the remote backup.
5. Audit actual current schema/indexes/triggers and budget the statements. The preflight emits **no claimed index-inclusive write cap**.
6. Implement/rehearse an insert-only, compare-and-set guarded incremental operator appropriate to nonempty tables. Do not feed this plan into the completed first-batch operator.
7. Stop on concurrent target/basis/visibility changes. Verify every newly accepted value, source, date and basis after writing; preserve readback and ledger receipts. Do not certify success by counts alone.
8. Refresh/rebuild only affected certified derived models under their own budgets. No automatic broad scraper or full-book refresh is installed here.

A changed newer observation may require a versioned evidence model or an explicit reviewed replacement workflow. The one-row-per-horse/field public annotation table is not an immutable history of every provider claim.
