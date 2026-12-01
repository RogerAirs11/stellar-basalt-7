# Worklog

## 2026-12-01 — audit checkpoint 1
- User requested recovery of horse-registry project state from GitHub and Drive, reconciliation of scraped datasets across D1/Supabase/Turso, and free-tier efficiency improvements.
- Fresh-cloned current public source and archive at SHAs in MEMORY.md, read previous census/decision/work reports, inspected private vault for credential discovery without copying tokens into Git.
- Actual production mode is `d1_full`; Supabase accepts real SQL; Turso control plane shows read block removed. These contradict old reports and must be freshly verified rather than repeated.
- Read-only D1 schema query cost 1,220 rows; core counts cost approximately 389,481 reads and zero writes. One too-large UNION count query was rejected; split SQL statements worked. No production data changes yet.
- Found Nov 27 Drive exports newer than many Nov 25 audit notes. Beginning content/hash and ingestion checks.
- Raw credentials remain in temporary excluded .cache files; no secrets are included in this checkpoint.


## 2026-12-01 — checkpoint 2: reconciliation and quota fix
- Compared keyset-exported identity state for 95,652 D1 / 95,652 Supabase / 96,677 Turso records. Exported projections are private evidence, not public raw dumps.
- Read sister-source November 21 reports, exact current Supabase source counts and queue state, and all four latest Drive CSVs. Verified byte equality with archived GitHub CSVs after BOM normalization.
- Found real primary-key-disabling cast in racing visibility. Implemented guarded source-side lookup preserving exact links; measured 90,880 -> 2 billed D1 rows on one unchanged result, and checked D1/Turso plans plus real PostgreSQL parity.
- Restored missing test configuration; full local tests exposed two old regressions (expired fixed-date test grant, aggregate cache policy). Fixed both; 36 relevant tests passed. Full initial run: 2,302 passed, 2 failed, 10 skipped. Typecheck passed with 1.5 GB heap; production build/minification and frontend asset validation passed.
- Added offline export audit + four Python tests. No production data writes or paid resources.
- Configured missing encrypted Cloudflare Actions secrets. Code push will exercise full automatic deployment gate; final status belongs in a separate verified receipt.
