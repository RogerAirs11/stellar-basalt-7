# Worklog

## 2026-12-01 — audit checkpoint 1
- User requested recovery of horse-registry project state from GitHub and Drive, reconciliation of scraped datasets across D1/Supabase/Turso, and free-tier efficiency improvements.
- Fresh-cloned current public source and archive at SHAs in MEMORY.md, read previous census/decision/work reports, inspected private vault for credential discovery without copying tokens into Git.
- Actual production mode is `d1_full`; Supabase accepts real SQL; Turso control plane shows read block removed. These contradict old reports and must be freshly verified rather than repeated.
- Read-only D1 schema query cost 1,220 rows; core counts cost approximately 389,481 reads and zero writes. One too-large UNION count query was rejected; split SQL statements worked. No production data changes yet.
- Found Nov 27 Drive exports newer than many Nov 25 audit notes. Beginning content/hash and ingestion checks.
- Raw credentials remain in temporary excluded .cache files; no secrets are included in this checkpoint.
