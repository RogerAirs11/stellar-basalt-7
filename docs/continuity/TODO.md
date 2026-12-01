# Todo — 2026-12-01

## This audit / release
- [x] Fresh-fetch source, archive, both sister-source histories and Drive project folder.
- [x] Verify actual production binding: D1; all three providers accept real SQL.
- [x] Measure core/additional table counts, relevant columns, Turso billing state and Supabase recovery.
- [x] Compare complete saved ID/visibility/parent/year projections offline; identify exact divergence.
- [x] Hash/compare all four latest Drive/GitHub exports; audit rating collisions and counter regression risk.
- [x] Check collection state: source coverage is not complete; old queue stalled since Nov 21.
- [x] Fix racing per-result full-book scan with exact-identity guards; prove row-read reduction and three-dialect parity.
- [x] Restore missing test config and fix two discovered regressions; scoped tests/build/typecheck pass.
- [x] Add offline audit tool and four Python tests.
- [x] Configure encrypted deploy secrets and regression-gated minified automatic deploy.
- [ ] Preserve selected private audit snapshots in private recovery vault (not a full DB backup).
- [ ] Verify final automatic full-suite/deployment gate and live health/racing reads; record exact version/revision.
- [ ] Push final report/memory/todo/worklog and verify remote SHA.

## Next data work — not silently performed during audit
- [ ] Urgent: decide intended visibility state for 1,123 common IDs available in D1 but unavailable in Supabase, using mutation/import history.
- [ ] Review 1,025 Turso-only IDs and thousands of disagreeing parent/date fields against evidence before any promotion.
- [ ] Add a reversible, collision-safe rating-event evidence schema, preserving original distance codes/time/note/digest. Do not INSERT OR REPLACE the six conflicting keys.
- [ ] Add career_as_of/career_basis compatibility and review 1,985 absent rating keys / 39 absent stats IDs. Do not lower verified career totals from stale scrape snapshots.
- [ ] Plan eligible linked source-detail serving projection from Supabase to D1, after visibility reconciliation. Budget index-inclusive writes and checkpoint every batch.
- [ ] Keep raw HTML/news/archive copies in GitHub/Drive rather than every small free-tier database.
- [ ] Reconcile source_catalog queue against already archived pages before restarting a single permitted collector.
- [ ] Add receipt/stamp-based scheduled drift detection; avoid full-book OFFSET scans and duplicate scrapers.

**No blanket synchronization or full partner-data completeness is claimed.**
