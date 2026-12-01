# Database atlas and conflict investigation

**Verified 1 December 2026.** The shareable schema reference is deployed. Conflict evidence is now substantially clearer and preserved in the admin review queue. **The underlying identity/provider disagreements have not all been resolved; no canonical horse records were guessed, merged or overwritten in this batch.**

## Share with a coworker

### [Open the Database Atlas](https://equine-registry-live.rogerfires10.workers.dev/research/database-atlas)

The unlisted reference includes:
- **186 application tables, 2,128 columns, 253 declared foreign-key column links and 9 subject domains.**
- Table/column search, domain filters, declared types and nullability, primary keys, outgoing/incoming relationships and indexes.
- A selected relationship diagram, downloadable schema JSON/data-dictionary CSV, print/PDF styling, and a dated structural fingerprint.
- Clear separation of accepted canonical fields, attributed observations, raw evidence and derived search/analytics models.

No main-menu link; noindex/nofollow/noarchive headers. **Unlisted is not private or password-protected.** The page contains reviewed structural metadata only—not horse, owner, account, medical or credential values. There is no SQL console, arbitrary introspection, or database query per visit.

This is a dated structural dictionary, not a restorable full DDL dump. Provider/test artifacts and FTS shadow objects are explicitly excluded. Views, trigger bodies, CHECK expressions, virtual-engine configuration and application-level validation rules are not reproduced; non-structural defaults are omitted. Declared SQL types do not imply strict SQLite typing, and NOT NULL is reported independently from primary-key semantics.

## What the conflict investigation found

### All 1,123 availability differences have a historical trace

Every D1-public/Supabase-unavailable ID appears as a loser in preserved historical merge logs: **96 from turn 26, 1,019 from turn 28 and 8 from turn 29**. The old worklog explicitly documents a quota-stopped D1 mirror while other providers advanced. This explains the drift; it does **not** establish that every historical merge was correct. The same history records chip mis-entry and subsequent repairs.

The exact logs are pinned to private `sheyhe-scraper` commit `b767068f75c60ee07242af316e4ee041e597df4d`. A conservative offline comparison of current pair states produces:

| Review class | Cases | Meaning |
|---|---:|---|
| Dual-identifier review | 14 | Matching chip and UELN, supporting names/year/sex and no known nonempty parent/registration conflict across the compared pair states; still requires fresh guarded merge/reference review |
| Historical-merge review | 1,028 | Historical trace without all stronger corroboration checks |
| Target visibility/chaining review | 81 | Target is unavailable or a chained/ambiguous reconciliation needs further review |

**No historical merge script was replayed.** Legitimate merges must use the application's current permission, consent/protected-reference, fresh manifest, anti-cycle and reversible-receipt checks. The anonymous merge-preview boundary still returns 403; no administrative session was fabricated.

### Most parent differences are missing values, not opposing claims

From the saved D1/Supabase comparison:

| Difference type | Sire | Dam |
|---|---:|---:|
| Secondary has a value, D1 missing | 4,372 | 4,407 |
| D1 has a value, secondary missing | 203 | 204 |
| Same terminal target in historical merge logs | 26 | 158 |
| Other differing nonempty values | 0 | **2** |

Historical-target equivalence is explanatory, not approval of an old identity decision. Many proposed fills came from older name-based parent/stub enrichment, so absence alone is not authority to promote them. Birth years still have 112 D1-only values and 99 differing nonempty values; calendar, precision and source provenance require review. All 1,025 Turso-only IDs report origin `sheyhe`, which is not permission to reinsert them into both other providers.

[Detailed parent/date classification](parent-date-drift-classification.json) · [Turso-only origin summary](turso-only-origin-summary.json)

### Two maternal source comparisons favor retaining D1

Current linked Sheyhe child pages name D1's existing mothers rather than the secondary alternatives:
- [Lion Bangali](https://www.sheyhe.com/horses/pedigree/lion-bangali) → [Romina](https://www.sheyhe.com/horses/pedigree/romina-2).
- [Asvadeh](https://www.sheyhe.com/horses/pedigree/asvadeh) → [Dahmeh](https://www.sheyhe.com/horses/pedigree/dahmeh).

The maternal profiles match stored identifiers. Only one child has a matching stored identifier; the other relies on an existing reviewed source-reference link. This is **limited source corroboration, not DNA proof or independent identity confirmation for both children**. Therefore D1 was retained, no secondary provider was silently edited and neither finding was falsely marked resolved.

The four page fetches succeeded. Direct sandbox raw-HTML archival failed TLS; the private evidence preserves a structured factual transcription and explicitly does **not** claim an original-byte source hash. [Source comparison receipt](live-maternal-retention-receipt.json).

Official-source discovery also found the WAHO country report and FEIRI/SBAIR studbook PDFs. The WAHO report is useful background about registration practice, not proof for a disputed individual. [1](http://www.waho.org/iran/) The FEIRI PDF host returned a suspension page. No restricted API scraper was restarted and no search snippet was used as an identity join.

## Concrete database improvement: actionable evidence, not false resolution

Added **1,125 open warning findings and 1,125 detected events** to the existing permission-gated admin quality queue: 1,123 availability cases plus the two maternal discrepancies. Each has dated supporting references, comparison flags and explicit limitations.

- Historical review batch: **7,919 D1 rows written**, below its 10,000 budget; 25,455 write-phase rows read.
- Two maternal findings: **18 rows written**.
- Private immutable prewrite plans/baselines and exact postwrite readbacks were verified remotely before declaring success.
- Canonical horse, parent, lifecycle, consent and provider-mode changes: **zero**. All findings remain open for legitimate review; no blanket completeness claim.

[Historical queue receipt](quality-review-receipt.json) · [Maternal queue receipt](maternal-review-queue-receipt.json) · [Admin boundary check](admin-boundary-check.json)

## Release verification

- Runtime source: `a783217d044e8a643dbb5c4acdc718224d7caa39`.
- Cloudflare Worker: `f65d07b4-91ba-4f47-b764-ebc3f1bad7a4` at **100%**.
- Main CI **46645135105**, automatic deployment **46645134828**, and dedicated browser checks **46645134751**: **success**.
- Runtime **2,316 passed / 10 skipped**; native **801 passed / 0 failed / 0 skipped**; Python **297 passed**. Typecheck, source/boundary gates, minified build and disposable PostgreSQL parity/concurrency/rehearsal passed.
- Desktop/mobile browser evidence: strict same-origin CSP, filtering/navigation, CSV download, no horizontal overflow and zero browser errors. Screenshots inspected.
- Independently verified the deployed commit/version, exact HTML/CSS/JS source equality, exact schema JSON/hash, GET/HEAD, unknown-resource 404 and write-method 405, noindex/privacy headers and main-app health.
- D1 remains primary without failover; 90,995 maintained public horses. Stale analytics remain correctly flagged and guarded with 409. Compressed Worker: **556.97 KiB**.

The first deploy exposed a real integration difference: direct Wrangler bundling does not implement Vite `?raw` imports. It failed before upload. Generated plain-TypeScript asset strings, exact-source freshness assertions and a complete rerun fixed this; the final live checks verify actual deployed bytes, not only a static preview. Earlier test-harness failures are superseded by the final green receipts.

[Live deployment receipt](deployment-receipt.json) · [Main CI](main-ci-receipt.json) · [Final browser workflow](final-browser-workflow-receipt.json)

## Storage and remaining work

Recorded all-file sandbox use: **102,031,360 allocated bytes**, safely below the 110 MB warning and strict 120,000,000-byte user limit. No local dependency installation, large clone, paid service or R2 was used. Builds/browser checks ran remotely; GitHub/Drive remain durable sources. The storage checker is not an OS-enforced quota.

Further work remains evidence-based review of the queued identity cases, missing parent fills, date precision/calendars, Turso-only identities, and audience-safe analytics/search-content freshness. More scraping is useful only when permitted and when existing archives cannot answer the specific question. “As perfect as possible” must not become invented certainty.
