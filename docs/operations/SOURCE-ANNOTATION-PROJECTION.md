# Reviewed source annotations: bounded D1 projection

These are attributed historical source statements, **not accepted master data**. The import date does not refresh their observation date. Do not use them to change identity, pedigree, birth date, lifecycle or career totals.

## Current batch

- Partial saved Supabase extraction: 8,000 use/country/province observations, 4,043 linked horses. NOT all eligible source rows or all profiles.
- Excludes name-only linkage. Planner allowlists explicit source-reference / reviewed identifier-based linkage categories.
- Re-read source payload+link basis and both providers' current visibility before planning; require exact unchanged source payload. Exclude unavailable horses rather than guessing intended visibility.
- Before production writes, preserve a private immutable package: source plan, both visibility projections, affected-table baseline/schema, operator, conditional rollback SQL and payload hash. Verify private repository, remote blob hash and byte size. Never publish raw linkage/identity snapshots.
- Rehearse the actual production DDL and generated SQL on SQLite; require exact value/date/slug/basis readback and zero-change replay.
- Existing target tables must be empty for this first-batch operator. Never reuse this assumption for a second batch.

## Applying / checking

Public offline planner: `tools/plan-source-projection.py`. Requires private inputs; emits a private plan only, no network or writes. The batch operator and receipts are preserved in the private vault at `audits/2026-12-01-source-projection/`.

Each statement is capped at 50 rows and 90KB. The immutable first-batch plan budgets at most 24,116 index-inclusive writes. Existing facts are never overwritten. Both basis and detail SQL check live D1 active/nondeleted state; details additionally require the exact admitted basis. Secondary visibility is refreshed at the write boundary. There is no distributed transaction between providers: do not claim cross-provider atomicity.

A `source_imports` ledger records running/complete, payload hash, partial scope and private backup commit. Local progress is recorded after every statement. Existing progress or nonempty targets STOP a new apply; reconcile completed statements rather than rerunning blindly. A failed verification is not success and must not mark the ledger complete.

After writes, compare every field, value, source slug, observation/recheck date and basis against the immutable plan; verify total target counts. Preserve complete readback and per-statement row-read/write metrics privately before publishing aggregate receipts. Do not infer exact payload equality from counts alone.

## Rollback

Recover the verified prewrite package by exact private commit/path from the public receipt. Its rollback deletes ONLY rows whose entire stored field/value/slug/date payload still matches the imported observation; changed rows must be reviewed, not destroyed. Then delete only matching inserted basis rows with no remaining details. This first-batch baseline was empty; no existing facts need restoring. Mark the ledger rolled back using a supported status plus explanatory notes (schema statuses are running/complete/failed; use failed, not an invented enum).

Stop concurrent source-annotation writers while executing rollback. Back up current affected rows first, rehearse and verify zero residual plan-owned rows and unchanged canonical horses. No horse-level REPLACE, ID rewrite, count-accelerator rebuild or old rating-evidence replay is involved.

## Public visibility

The route rechecks live D1 visibility and requires a recognized matching source basis on every read. It exposes only narrow public source facts and a basis category, never the identifier used to establish a link. Withdrawing/deleting the source basis also withdraws its notes. Cross-provider lifecycle disagreements still require a reviewed decision; this batch does not resolve the existing 1,123 cases.

## Local storage

Run `python tools/workspace-budget.py` before/after bounded batches. It includes hidden files, Git objects and caches, warns at 110,000,000 bytes and refuses budgets above 120,000,000. It is not a kernel quota. Keep compressed private packages small, use GitHub/Drive for durable recovery, and run Node dependencies/builds on GitHub Actions, not this sandbox.
