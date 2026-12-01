# Readiness batch — 1 December 2026

Current goal: tested, free-tier-safe improvements to the D1 serving primary. Not a claim of perfect upstream source coverage or a three-way canonical merge.

## Scope
- Restore all nine failing native checks without weakening real product permissions. Full local suite now 801/801; focused repair suite 183/183.
- Add an optional D1/SQLite maintained serving-count table and six lifecycle/search triggers. One-time initialization scans canonical indexes; requests thereafter read one primary-key row. No shared cache of horse identities or permission decisions. Other databases fall back to exact, DB-scoped, coalesced measurements.
- Make live health counts independent of September analytics/import counters, and declare a mismatched analytic summary stale rather than reporting it current.
- Preserve the entire saved rating export as attributed, raw evidence: 3,391 content-distinct events and all 3,394 source-row occurrences, including duplicates and conflicting notes. No raw distance-code conversion, registry-horse creation, parent overwrite or career-total replacement.

## Safety and receipts
- Run actual SQLite trigger tests, randomized mutation parity, transaction rollback, importer conflict/Unicode/BOM/resume/tamper tests, source-size/quota guards and full-source offline trial.
- Before D1 writes, recheck deployed provider, preserve current schema/counter/legacy-rating evidence and prepared-plan hashes in the private recovery vault.
- The prepared source import estimates <=23,766 billed row writes, including conservative index overhead. Executor must stop before 30,000; actual billed cost is recorded, not assumed.
- New evidence tables are additive and have no public serving route. Existing 1,400-row legacy rating history is untouched.
- D1-specific trigger installation is in ops/d1/serving-counts.sql, deliberately outside portable migrations. Portable additive evidence schema is migration 0126. Do not replay D1 triggers against PostgreSQL/Turso or force-run every old migration on production.
- Backups here are selected audit baselines, NOT complete database backups. Final receipts and exact source/Worker revisions will be recorded after deployment and readback.

## Deliberately unresolved
- 1,123 D1/Supabase availability disagreements, 1,025 Turso-only IDs and conflicting parents need attributable field-level decisions. No blanket provider replacement or name-only linking.
- Old detailed analytics/facets are a separate derived dataset. Detecting a count mismatch does not rebuild them or establish their correctness. Health must advertise the mismatch; a reviewed analytics rebuild remains follow-up work.
- The serving-count triggers cover normal INSERT/UPDATE/DELETE/UPSERT and FK cascade used by the app. Administrative INSERT OR REPLACE or primary-key rewrites are not supported: stop traffic and rebuild/verify the accelerator after any bulk restore, rather than trusting old counts.
