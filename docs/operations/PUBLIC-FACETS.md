# Independently fenced public facet cache

This optional D1/SQLite accelerator serves **only** `/api/registry/facets`. It does not certify general analytics, search content, people summaries, quality summaries or provider parity.

## Trust boundary

- `ops/d1/public-facets.sql` creates one small derived-state row and three selective triggers on `horses`. It does not modify horse records or legacy analytics state.
- The row has a random installation **epoch**, a monotonic **revision**, and a separately stamped published JSON envelope. Dropping/reinstalling generates a different epoch, preventing an old revision-zero candidate from matching a new installation.
- Ordinary public horse insertion/deletion, activation/withdrawal/soft-delete/restore and changes to every facet input advance this revision in the **same transaction** as the mutation. Rolled-back changes roll back the invalidation too.
- Private-only edits and exact no-op updates do not advance it. Fields not used by facets do not cause extra revision writes. Some changes to public fields that normalize to the same facet may conservatively invalidate the cache.
- One matching public mutation adds one derived-row write. Budget this extra write before bulk imports. The counter has a safe-integer bound; overflow fails closed rather than silently reusing a revision.
- `registry_state.canonical_revision` is NOT used as a publication fence: live investigation found it at zero without horse revision triggers. Equal totals or an old analytics stale bit cannot establish facet freshness.

## Reads and fallback

`src/db/publicFacets.ts` reads one primary-key row. It requires matching payload/current revision, the known audience policy, matching epoch, the published-envelope kind, supported versions and bounded/valid facet arrays. It reconstructs an allowlisted response rather than returning arbitrary envelope properties.

No successful payload is TTL-cached in the Worker or browser. The response stays `private, no-store`. A withdrawal therefore makes the old payload ineligible on the next read after commit; fallback uses current public predicates.

Missing/stale/invalid payloads use the original exact public SQL. Only absence of the optional SQLite table is negatively cached for five minutes per DB object. PostgreSQL skips the optional SQLite read entirely. Other database failures propagate rather than masquerading as cache hits. A stale cache is not automatically rebuilt on each request.

The route no longer trusts the broad legacy runtime-summary shortcut for facets, even when its global stale bit is zero. This avoids accidentally serving a pre-public-policy cohort. The separate analytics endpoint's audience guard remains unchanged.

## Preparation and publication

1. Confirm actual live provider and quota metrics; use a bounded read/write budget. Preserve the affected pre-install/pre-publication derived state and operator privately before changes.
2. Install the optional table/three triggers once. `IF NOT EXISTS` never resets an existing epoch, revision or payload. Inspect/reconcile existing installations rather than blindly reinstalling.
3. Validate all three actual `sqlite_master` trigger bodies against the checked-in installer using `tools/public_facet_protocol.py`.
4. Read epoch/revision before export. Keyset-export only the minimal active/nondeleted facet fields once, retaining the minimal projection privately. Do not download a full database or use repeated full-book OFFSET scans.
5. Assemble a disposable in-memory SQLite projection and call `prepare_public_facets.prepare_connection`. The path-based preparer remains read-only for existing local exports. Independently check every facet list and public total using `verify_sqlite_content` on that **offline** projection.
6. Read epoch/revision again and validate triggers again. If either fence changed, discard/review the candidate; do not relabel a mixed export as current. Count comparison with the existing maintained public counter is an additional check, never a substitute for the revision/content checks.
7. Preserve the candidate, exact publication parameters, projection fingerprint, prior state and conditional rollback privately.
8. `ops/d1/public-facets-publish.sql` publishes with a guarded update. It checks epoch, revision **and all three exact trigger bodies in the same SQL statement**. Zero affected rows means stale/ABA/schema drift: STOP. Never force, REPLACE or relabel it.
9. Read back the exact envelope and fence by PK, preserve the receipt, then deploy only after the exact-revision remote release gates pass. Independently verify API output and cache/privacy behavior.

The operator for the initial publication is retained with private backups in `RogerAirs11/horse-registry-vault`, under `audits/2026-12-01-public-facets/`. Public aggregate receipts belong in `docs/audits/2026-12-01-public-facets-release/`. No credentials or row exports belong in the public application repository.

## Unsupported maintenance and rollback

This depends on intact triggers and ordinary supported SQL mutations. Direct manual state edits, disabling/dropping triggers, `INSERT OR REPLACE`/bulk restores and other out-of-band maintenance are **not certified**. A privileged administrator can bypass any database-local invariant. Stop writes, invalidate/rebuild and independently verify the derived state around such maintenance. Existing serving-count bulk-restore restrictions still apply.

- To revoke this publication without touching horses: conditionally clear `payload_json`, `payload_revision` and `audience_policy` only if epoch and exact prior payload still match the backed-up plan. Do not overwrite a newer publication.
- To remove the accelerator: stop maintenance writes, drop only `public_facets_insert`, `public_facets_delete`, `public_facets_update` and `registry_public_facet_state`. The application falls back to exact public SQL. Do not drop the existing serving counters or alter legacy analytics state.
- An application rollback to a previous Worker does not undo schema installation. Prefer revoking/removing this new derived cache deliberately if a full rollback is needed.
- After the next relevant mutation, a rebuild may be needed to regain low read cost. No new unbounded cron, background scraper or scheduled full-book verification scan is installed.

## Scope of the coworker atlas

The unlisted atlas was refreshed from live structural metadata for edition02:187tables/2134columns/253FKcolumnlinks/ninedomains. Its sole new table is this optional facet cache; every prior table metadata object is unchanged. It remains a dated, row-free snapshot, not live introspection. Regenerate assets and run route/DOM/Chromium gates after changes. Never add live rows or credentials to demonstrate the accelerator.
