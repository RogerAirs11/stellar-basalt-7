# Coworker atlas confirmed; public-facet preparation completed offline

**1 December 2026 — status: useful offline work completed; GitHub push, live integration and deployment BLOCKED by missing credentials.**

## Your coworker's page

https://equine-registry-live.rogerfires10.workers.dev/research/database-atlas

The page was successfully retrieved again through the page-fetch tool this turn. It describes 186 application tables, 2,128 columns, 253 declared foreign-key column links and nine subject domains, with interactive table/column search, keys, relations, diagrams and metadata exports.

It is a schema explanation/demo, **not a live SQL console or a browser for private database records**. It is unlisted but public. Declared foreign keys do not prove biological parentage; the diagram is selective, not a complete physical schema. Existing detailed operating instructions remain in `docs/operations/DATABASE-ATLAS.md`. Atlas source assets were not changed; the asset freshness check passed.

A direct sandbox urllib request was rejected with 403, while the page-fetch tool retrieved the page normally. This is not being reported as a production outage. Deployment-management access was unavailable, so the exact live Worker revision was not independently re-read this turn; the last authenticated release receipt remains the browse-efficiency report.

## Work continued: the safe first part of the analytics/facet rebuild

Added `tools/prepare_public_facets.py`, a standard-library-only offline candidate builder and verifier. It:

- opens an existing local SQLite source read-only;
- uses one read snapshot for the source revision and public rows;
- processes one horse projection for all supported facet counts rather than rescanning per facet;
- includes only active, nondeleted horses;
- matches the existing SQLite facet placeholder, ASCII collation and imported-country rules;
- records audience policy, source revision, a public-input fingerprint and a separate content hash;
- detects changed public content even if the horse total and revision number were not changed;
- refuses missing/invalid revision state, exceeded row/output budgets and output overwrite;
- never fetches cloud data, writes the source, installs a snapshot, changes `analytics_stale`, or marks search current.

The candidate has a new, deliberately separate kind and explicitly says **`prepared-not-installed`**. No existing production loader was changed to accept it. No artifact from real production data was built this turn. Full/premium/pedigree analytics, people/quality summaries, search rebuild and safe publication remain separate work.

## Tests and quota safety

**41 focused local Python tests passed, zero failures/errors/skips**, including **16 new tests**. New coverage includes full numbered-migration schema compatibility, real SQLite facet parity, no source-byte changes, no network use, one horse scan, privacy, empty cohorts, missing schema/revision, file/row/byte guards, tamper detection, lifecycle changes, same-count content drift, and a concurrent WAL writer proving revision/row snapshot consistency.

The 16 new tests also passed separately with ResourceWarnings treated as errors. A first test-harness resource-close warning was fixed by explicitly closing fixture connections; it is not suppressed. Existing analytics, counter, browse-count, schema-atlas, conflict and source-projection regressions passed in the focused run. See `local-test-receipt.json`.

These are **not** full remote Node 24/typecheck/build/provider/browser release gates. Those were not rerun or claimed. No dependencies were installed locally.

This turn made **zero D1, Turso or Supabase data queries or writes**, no source re-imports, no identity merges, no source scraping and no provider changes. Public Git/Drive metadata and static page checks are not database-content requests. The 1,125 existing review findings were not modified. Workspace remains approximately 88–89 MB, below the 110 MB warning and 120 MB user maximum; see the measured budget receipt. This is an observation, not an OS-enforced quota.

## Real blocker and durable continuation

The workspace reset removed `.git/config`, private `.cache` access state and environment credentials. The restored Git objects and source survived. Recreating the public origin URL allowed a fresh fetch and confirmed remote main at `9b1f7ffd97a91f7e1e09ab2af52772bd76ad91f3`.

An authenticated Git push dry-run failed: **could not read Username; terminal prompts disabled**. No GitHub or Cloudflare secret exists in this session's environment. The GitHub connector reports unsupported. The connected Drive remains usable. The private recovery vault is documented, but it itself needs a bootstrap GitHub credential. Limited authorized project-recovery checks did not recover one; no credential values were published or added to this work.

Accordingly, this work is committed on a **local candidate branch only**, not advertised as pushed or deployed. A credential-free continuation bundle is saved to Drive to survive another sandbox reset. It contains the exact Git bundle, readable patch, source, tests, operating contract and this report; its manifest pins the candidate and base revisions. There are no credentials, production row exports, dependency trees or full databases in that bundle.

Restore GitHub write access and Cloudflare management/deployment credentials through a secure secret channel to continue publication. Do not put raw or encoded secrets into public repository files.

## Next concrete steps

1. Recover this candidate from the Drive bundle and fresh-fetch current GitHub main; reconcile any new work instead of overwriting it.
2. Push the candidate and run the complete remote release gates.
3. Audit revision/invalidation coverage before treating the canonical revision as a publication fence.
4. Budget and back up a minimal, consistently captured public projection; build and verify it offline.
5. Add a separate audience/revision-checked public-facet installation and loader, with atomic publication/rollback/privacy tests and bounded readback.
6. Only then publish facets. Keep the analytics audience/staleness guard until the **complete** analytics rebuild has separately passed review. Do not clear it just because counts match.
7. Continue evidence-based review of the existing findings; never blindly mirror providers or merge by name.

Detailed contract and installation checklist: `docs/operations/PUBLIC-FACET-STAGING.md`.
