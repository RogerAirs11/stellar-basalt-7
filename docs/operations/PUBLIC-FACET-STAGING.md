# Public facet rebuild — offline preparation contract

**State: preparer implemented and tested locally, NOT installed or deployed.**

This tool is the first small part of the audience-safe analytics project. It does not rebuild premium/pedigree analytics, search indexes, people summaries, quality summaries or the live API. Do not set `registry_state.analytics_stale=0` after running it.

## Why a separate candidate

The existing broad analytics builder uses several `deleted_at IS NULL` queries without the public `is_active=1` condition. Rebuilding it unchanged and lifting the audience guard would not establish public-only content. A public count match is also not a content fingerprint.

The new tool reads only the public horse fields needed for the existing facet lists. Its artifact kind is `registry-public-facets-candidate`, not either of the production analytics snapshot keys. Current loaders cannot mistake this file for an installed snapshot.

## Inputs and commands

Use an **existing local SQLite export** with the required `horses` fields and a valid `registry_state.canonical_revision` singleton. A minimal projected export is enough; do not download a full 450+ MB database into the size-limited workspace. Capturing that export consistently from production is a separate, not-yet-executed operation requiring credentials, an approved read budget and revision fencing.

```sh
python tools/prepare_public_facets.py /secure/path/projected-source.sqlite --out /secure/path/public-facets-candidate.json
python tools/prepare_public_facets.py /secure/path/projected-source.sqlite --verify /secure/path/public-facets-candidate.json
python -W error::ResourceWarning -m unittest discover -s tests/python -p 'test_prepare_public_facets.py' -v
```

- Input opens with SQLite `mode=ro`, `query_only=ON` and an explicit read transaction. Source revision and rows share one SQLite snapshot, including concurrent WAL writes.
- One ordered horse projection feeds all counters. There is no per-facet full-table scan, no cloud connection and no network dependency.
- Cohort: exactly `deleted_at IS NULL AND is_active=1`. Active deceased horses remain in the public deceased category, matching the current endpoint.
- Lists: breeds, sexes, places, colors, main strains, imported countries, decades, lifecycle, imported/sport/stallion/sport-card flags.
- Non-imported horses do not contribute imported-country values. Text normalization follows SQLite's ASCII `trim`, `upper`, and `NOCASE`, not Python Unicode casefold. A final binary tie-break makes equal NOCASE keys deterministic.
- No person, private evidence, identifier, quality-finding, source-import filename or raw horse-record arrays are emitted. Facet labels come only from currently public horse attributes.
- Revision metadata and a SHA-256 of the policy, projection SQL and contributing public rows accompany a separate exact content hash. Verification recomputes both content and source metadata; equal totals alone cannot pass a changed candidate.
- Defaults stop after 200,000 public rows and cap output at 1,000,000 bytes. These are offline processing/output bounds, **not** a statement of cloud rows billed or an OS memory quota. Source/export size must be separately budgeted.
- Output uses exclusive creation. It never overwrites an export, earlier candidate or database. Missing inputs/schema/revision and exceeded budgets fail without writing a candidate.
- Verification proves equality against the supplied **local** source only. It explicitly reports `productionFreshnessVerified: false` and `prepared-not-installed`.

## Remaining installation work — not executed

1. Restore authenticated GitHub and Cloudflare access; pull current remote main and reconcile this candidate branch before publishing. No dependency install or production data fetch is required merely to inspect the patch.
2. Run full remote Node 24 CI, typecheck, provider gates and browser checks as appropriate. Local Python tests are not a replacement for release gates.
3. Audit live revision/invalidation triggers for every facet input and visibility change. A revision number is a valid publication fence only if all contributing mutations actually advance/invalidate it. Reconcile any paths that bypass it before enabling reads.
4. Budget one minimal public projection export, preserve the affected prior derived state privately, and build/verify the candidate offline. Do not replay the old completed source/quality import operators.
5. Design a **separate public-facet** installed key/receipt and loader. Check audience policy and matching current revision transactionally; refuse stale or unknown-policy content. Do not mark the unrelated analytics/search datasets fresh.
6. Add real SQLite and disposable PostgreSQL publication/read tests: inactive/deleted records, same-count content changes, activation/withdrawal during export and publication, rollback and invalid policy. Reject unverified old broad snapshots.
7. Estimate index-inclusive install writes and ongoing invalidation costs before applying. Preserve a rollback/readback receipt and deploy only after all gates pass.
8. Keep the existing public analytics 409 guard until the complete analytics cohort, not only these facets, has been rebuilt and verified.

## Session recovery limitation discovered on 1 December

The restored workspace retained source and Git objects but omitted `.git/config`, private cache credentials and environment secrets. Recreating the public `origin` URL restored **read-only fetch**. Authenticated push and private recovery-vault access still need a bootstrap GitHub credential; the vault cannot bootstrap its own authentication. Cloudflare management/deployment credentials are also absent.

No credentials are included in the code, patch or Drive continuation bundle. Restore them using a secure secret channel or managed environment. Do not paste or encode them into public Git/Markdown, and do not assume `.cache` will survive another workspace reset. The user-connected Drive is used only to preserve the credential-free continuation work while authenticated GitHub push is blocked.
