# Completeness follow-up — 1 December 2026

**D1 is not a complete or reconciled copy of all available evidence.** The earlier rating-evidence release is complete for that saved export, not for the whole registry.

## Storage protection
- Preserved private operator/audit state in the verified private vault before removing duplicate local files; see cleanup receipt.
- Removed only remotely verified archive/Drive duplicates and reproducible caches. No remote Drive/archive data deleted.
- All-file check covers hidden files, Git objects, dependencies and caches. Warning ceiling 110,000,000 bytes, strict user maximum 120,000,000 bytes; no local dependency installs/builds. Use GitHub CI instead.
- `tools/workspace-budget.py` is a measurement/check, NOT an OS-enforced quota. Run before and after every bounded batch, leave headroom; do not claim it can prevent unrelated future writes.

## Safe improvement under test
- Parallel search discovery now merges completed sources in declared priority order before applying the existing 260-candidate cap. Previously network timing could evict exact candidates. Parallelism, bounded query counts and scoring remain unchanged; equal-name/equal-score results use ID as a final tie-break.
- Public source details now require a matching, recognized linkage record; missing/mismatched/withdrawn basis cannot expose an orphan observation.
- Offline source-annotation planner accepts only already-reviewed, attributed use/country/province facts for horses visible in BOTH provider snapshots. No canonical names, parents, dates, lifecycle or private identifiers are imported. Conflicts fail closed, inserts never replace existing rows, current D1 visibility is rechecked by each SQL statement.
- Current source extraction is a **partial LIMIT 8000 batch**, not all source metadata. The source observation dates remain the actual saved dates, not today's import date. No new scrape has run.

## Remaining work / constraints
- Resolve 1,123 D1-public/Supabase-unavailable identity states from actual lifecycle history; shared October 23 deletion dates do not authorize reinstatement or deletion.
- Review thousands of parent/date disagreements and 1,025 Turso-only IDs against evidence.
- Audience-safe analytics/facet/search-content rebuild remains separate. Maintained horse counts are not freshness proof. Old registry_state revision 0 / stale 0 is not a valid freshness certificate.
- Reconcile archived pages against the old scrape queue before new permitted collection. Respect Asbdavani's `/api` robots restriction.

At this checkpoint: new Python safety tests 8/8 pass locally, remote runtime/CI pending. No new production data writes yet. Final receipts will supersede this checkpoint.
