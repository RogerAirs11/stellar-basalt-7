# Meticulous post-release review: stable release, not perfection

**Review date:** 1 December 2026
**Repository reviewed:** `RogerAirs11/stellar-basalt-7`
**Local and fetched remote main:** `e74be7b2f39cbfb0849d0e1fef29deac936634b5`
**Last independently management-verified runtime:** `185ac853af143da70ecfb6e7a58d8028afb6a4ea`, Worker `b670a3fe-83d9-443b-9c98-260f075d3c02` at 100%, from the preceding release receipt. This review rechecked public behavior and exact atlas content, not authenticated Cloudflare deployment management.

## Executive judgment

**No: we are not at a defensible “peak of perfection.”** The public-facet release and schema atlas have strong bounded verification, but the wider product has a confirmed freshness-contract defect, dependency advisories, deployment coordination weaknesses, and unfinished operational/data assurance.

This does **not** mean the latest release failed or the database should be synchronized again. Its candidate/main tests genuinely passed. It means green tests and a healthy public endpoint are narrower evidence than whole-system correctness, security, recovery, or sustainable performance.

**Most important new finding:** `/api/quality/summary` currently labels the old summary `snapshotStale:false`, while health and platform metadata report the legacy analytics snapshot stale. The facet endpoint has its own valid fence and should not be confused with this older summary path.

No critical incident or confirmed exploit was established by this review. Equally, this was not an exhaustive penetration test, full data reconciliation, authenticated user-journey audit, or load/restore certification.

## What I actually checked

### Fresh evidence collected in this review

- Fetched public remote `main`; it equals local `e74be7b`.
- Inspected runtime/public-facet reader, SQL installer and publication CAS, legacy snapshot/quality/metadata paths, serving counts, rate-limit classification/enforcement, auth guards/session handling, security headers, atlas implementation/tests, package manifests/lockfiles and all five workflow files.
- Rechecked public health, facets, analytics guard, browse, admin denial, atlas HTML/schema and root document. Then checked quality-summary/metadata coherence. These were ten bounded resource/API GETs total.
- Checked six frontend entry documents and three same-origin script/style HEADs per entry. All checked documents and 18 assets returned 200 with the expected script/style content types. This is delivery evidence, **not proof that each app renders or every workflow works**.
- Retrieved public GitHub Actions results: candidate and main CI/browser, plus main deployment, are all successful for runtime SHA `185ac853…`.
- Ran **46 focused offline Python tests**, all passing, covering serving DB/counts, public browse, public-facet preparation/publication, schema atlas and source projection.
- Exact generated atlas asset check passed. Heritage public-read client-boundary validator passed after committed text sources were materialized from the sparse checkout.
- Ran registry-backed, lockfile-only dependency audits for the root project, root production dependency subset and nested modern-horse frontend. No dependencies were installed or lockfiles changed.
- Reproduced the summary freshness decision mismatch using synthetic SQLite tables, the exact production loader SQL, and the route's literal decision conditions. This was not execution of the TypeScript handler; the independent live responses establish the actual endpoint inconsistency.

### Important limits and environment failures

The restored workspace is deliberately sparse. Many committed source directories and binary assets were absent, and local Node is **20.20.2**, below the project's declared `>=22.12.0` and remote CI's Node 24. TypeScript and the application dependencies are not locally installed.

An initial broad Python attempt encountered omitted source. After recovering missing committed text sources without overwriting existing files, the broad rerun reported **307 tests, 20 failures, 6 errors**. Visible failures depend on the missing TypeScript bridge/toolchain; other errors involve omitted demo fixtures. It also emitted unclosed SQLite connection ResourceWarnings from older suites. These are **not a clean broad rerun and not evidence that 26 production features broke**. Source/SQL validators requiring TypeScript and asset validators requiring omitted binary assets could not be reproduced locally. Do not hide these as passes or replace the existing successful remote release receipts with an unsupported local conclusion.

Protected branch settings returned 401 without authentication. Cloudflare management/quota metrics, private-vault contents, backup retention, current limiter enforcement and account/environment protections were **not re-attested**. Temporary private access files from the earlier session are no longer present. Public read access cannot establish those protected settings.

Two pre-existing local changes were inspected: executable-bit differences only in `scripts/audit_completeness.py` and `docs/patches/R150-subtle-pattern-default.patch`. Their contents were unchanged; both were left untouched.

## Verified strengths worth preserving

| Area | Evidence | Assessment |
|---|---|---|
| Public facets | Live 200; nine groups; `public-facets`; revision 0; `public-active-v1`; `private, no-store` | Current bounded accelerator is functioning |
| Withdrawal correctness | Same-transaction selective triggers; epoch/revision fence; offline mutation/rollback/publication tests | Strong for supported ordinary mutations with intact triggers |
| Publication | Exact trigger-body CAS, independent offline SQL verification, backed-up projection/plan/readback in prior release | Much stronger than count parity or an unverified global stale bit |
| Public browse | Live total 90,995; dedicated maintained-counter path and fallback tests | Count optimization is valid within its documented scope |
| Main analytics | Still returns 409 `public_snapshot_rebuild_required` | Protective refusal is working; do not remove it to make a dashboard green |
| Admin boundary | Actual unauthenticated merge-preview returns 401 | This checked route still requires authentication; not a full authorization audit |
| HTTP security | Checked APIs retain no-store, HSTS, CSP, nosniff, no-referrer | Sound checked defaults; no universal security guarantee |
| Sessions/auth source | Hashed session tokens, active-user/live session lookup, HttpOnly/Secure/Strict cookies, CSRF token/origin checks, privileged permission/MFA gates | Good design elements, not a fresh end-to-end revocation certification |
| Atlas | Live HTML/schema exactly match reviewed source; schema hash valid; 187 tables/2,134 columns/253 FK links | Public, structural-only dated reference; not a data console |
| Build/test discipline | Exact runtime candidate/main workflow results green | Real release evidence, not all-feature or all-future-release proof |
| Evidence discipline | Prior imports/reconciliation preserve attribution and 1,125 open findings | Keep evidence separate from accepted canonical identity |

## Findings, ordered by practical priority

Priorities here mean: **P1** address before claiming broad readiness or making the next substantial release in the affected area; **P2** planned hardening/verification; **P3** polish. They do not imply an emergency incident has been proven.

### F01 — P1: Quality summary falsely presents the legacy snapshot as fresh

**Confirmed live and explained by code.**

Observed in the same review:

- `/api/health`: `snapshotStale:true`, `analyticsReady:false`, `analyticsCountParity:false`.
- `/api/platform/meta`: `snapshotStale:true`; corrected public horse total 90,995 but legacy summary-derived statistics remain in the response.
- `/api/quality/summary`: `openIssues:4677`, `snapshotStale:false`; only the old summary's issue-category distribution is returned.

`src/api/routes.ts:1134–1158` loads legacy summaries and derives freshness only from the global stale bit/revision equality. Health separately adds maintained-count mismatch (`206–218`), but `publicQualitySummary` (`1385–1394`) does not. It directly returns the older summary with `snapshotStale:false`. The loader does not require a verified public-audience envelope.

**Impact:** incompatible freshness promises and potentially outdated quality/metadata aggregates. This audit did not calculate the true current public issue total or establish a raw-record disclosure. The 1,125 newly opened review findings are a separate recorded batch, not the total number of all quality issues.

**Fix:** give quality and metadata their own audience/input-revision-certified read models, or reject/use verified exact public fallbacks when that certification is absent. A global stale bit and equal counts are insufficient. Do not “fix” this by setting the flag false or updating totals alone. Consider a bounded unavailable/stale response rather than unexpectedly turning every request into a broad scan.

**Acceptance:** real-SQLite route regressions where old global flags look fresh but public counts/content differ; private/withdrawn-horse issue changes; quality-only changes with equal horse counts; user-visible stale/unavailable states; PostgreSQL-path coverage. All routes must agree on what is certified, while preserving the independent valid facet snapshot.

### F02 — P1: Known dependency advisories need a tested patch batch

Registry audit of the **root lockfile** reports **10 affected package entries: 6 high, 4 moderate, 0 critical**. These are package-level audit findings, not ten independent proven exploits. The **production-only** subset reports **one high**, `ws`. The **nested modern-horse lockfile** separately reports **one high and one low**; do not add these totals as unique vulnerabilities across the whole repository.

Examples from the root lockfile:

| Package | Locked version | Relevant audit result |
|---|---|---|
| `ws` | 8.21.0 | High; automatic pong buffering memory-exhaustion advisory; affected range `<8.23.0` |
| `happy-dom` | 20.14.5 | High; host-execution/SSRF/cookie-scope advisories reported |
| `vite` | 7.3.6 | High; dev-server/editor/path advisories reported |
| `vitest` | 4.1.11 | Moderate dependency findings; audit suggests 4.1.12 |
| `terser` | 5.51.2 | Moderate sourcemap source-content advisory |
| Cloudflare toolchain | Transitive `undici` 7.29.1 and other packages | Additional high/moderate transitive findings |

Advisory links and exact affected paths are preserved in the JSON receipts. `ws` is in the production dependency graph through libsql's WebSocket layer, but **dependency classification is not proof it is reachable in the currently deployed D1 Worker**. Dev/test-server advisories likewise do not automatically apply to a production static frontend. Test runners still matter as trusted CI tooling.

**Fix:** patch root and nested lockfiles in a dedicated branch; determine actual runtime/bundle reachability; inspect toolchain compatibility and rerun exact-revision gates. Do **not** blindly run `npm audit fix --force`: the registry's suggested Cloudflare-plugin remediation includes a major/downgrade-looking change to 0.1.1, which needs human review.

**Acceptance:** patched or explicitly documented non-reachable/accepted advisories; no unreviewed high-severity exposure; all runtime/native/Python/PostgreSQL/browser/build gates pass. Add a deliberate dependency-advisory policy/job for both manifests; `npm ci` output alone is not a security gate.

### F03 — P1: Auto-deploy is not structurally dependent on all release gates

`.github/workflows/deploy.yml` runs a substantial repeated SQLite/typecheck/native/Python/build suite, which is good. But its deploy job has no dependency on the separate PostgreSQL CI job or atlas browser workflow, and does not invoke the exact-revision approval script/environment used by the older manual workflow.

**Impact:** a future revision could deploy after its local deploy-job checks pass while PostgreSQL/browser checks are failing or unfinished. The latest actual release passed those checks; this finding concerns the policy's enforcement for subsequent releases, not a claim that its tests failed.

**Fix:** one release orchestrator or reusable gate DAG, bound to the exact SHA, with explicit required dependencies/approval policy. Decide whether supported-but-inactive PostgreSQL is release-blocking; document and encode that decision rather than accidentally omitting it.

**Acceptance:** deliberately failing each required gate in a disposable branch/run must prevent deployment. Do not test this by breaking production. Verify branch/environment settings with authorized management access; this review could not read them.

### F04 — P1: Two deploy entrypoints use different production locks and policies

Auto-deploy uses concurrency group **`deploy-production`** (`deploy.yml:18–20`). Manual deployment uses **`production-deploy`** (`deploy-production.yml:29–33`). Those are different locks and do not serialize against each other.

The manual workflow additionally uses Node 22, migration/approval/environment behavior different from auto-deploy, and a production-mode allowlist containing `d1_only`/`supabase_full` but **not current `d1_full`** (`deploy-production.yml:115–121`). It currently fails that configuration check, which reduces immediate successful race likelihood, but also makes the documented alternative path unreliable. Fixing only the allowlist would expose the lock mismatch more directly.

**Fix:** consolidate or retire the stale entrypoint; use a single production concurrency group across every shipping path; align configuration/provider/schema approval rules. Keep failure-stop migration behavior and do not re-enable blind repair.

**Acceptance:** concurrent dispatches serialize; an older queued revision cannot silently replace a newer intended release; the supported D1 path validates without broadening permissions or blindly applying migrations.

### F05 — P2, capacity-critical: One relevant edit revokes cheap facets until rebuilt

This is **an intentional correctness trade-off, not a faulty invalidation trigger**. After a relevant horse mutation, the current envelope is rejected and `registryFacets` executes nine SQL statements, including six text GROUP BYs, decade/lifecycle aggregates and four flag counts (`routes.ts:1361–1382`). It does so on subsequent requests until a separately prepared publication is installed.

There is no positive body TTL, no automatic rebuild, and no application-level coalesced fallback in this route. Under normal traffic after an edit, repeated exact aggregation can dominate D1 row-read cost. Current one-row hot-read measurements do **not** certify post-invalidation cost or complete-request cost. I did not trigger invalidation or load-test production.

**Fix:** cheap cache-state/hit/fallback telemetry, owner alert/rebuild workflow, explicit quota budget and controlled refresh policy. Evaluate transactionally maintained aggregate counts or a certified incremental model if edit frequency warrants it. Any coalescing must preserve visibility/revision boundaries; do not serve an old body across a withdrawal just for speed.

**Acceptance:** synthetic large-fixture tests for fresh, invalidated, missing-table and concurrent-request cases; measured rows read/CPU/request; approved budget for the interval before rebuild; exact withdrawal behavior unchanged.

### F06 — P1 validation/hardening: Quota-abuse protection rests on unverified assumptions

`src/security/classify.ts:31–45` treats facets, platform metadata and ordinary search/browse as public rather than expensive. `rateLimit.ts:119–128` gives public reads only the platform binding. Its comments record that those bindings historically admitted every request in a controlled account probe. This review did **not** establish whether that historical platform limitation still exists.

For non-auth classes, D1 counter failure currently admits requests (`rateLimit.ts:72–85`). The justification describes Supabase primary/D1 failover, but the checked deployment is now D1 primary. Authentication remains fail-closed; this finding is **not an auth bypass**.

**Fix:** re-attest limiter behavior in an isolated harness/test Worker, not with an uncontrolled production burst; adapt counter-failure policy to actual provider mode and operation cost; protect expensive fallback paths without creating a worse row-write-denial-of-service. Consider independent edge controls appropriate to the account's plan.

**Acceptance:** deterministic tests of missing/failing/no-op limiter bindings, counter quota failure and current D1 primary mode; observed rejection above the agreed test budget; preserved generic errors and auth fail-closed behavior. Avoid relying on obsolete comments as current proof.

### F07 — P1 for feature completion: Broader derived data still lacks public-content certification

Confirmed `/api/analytics/registry` remains blocked. Health says `searchReady:true` because indexed/public counts meet a population check; that is **not document freshness, privacy, ranking, or source-completeness proof**. Health also exposes `datasetProvenance:"unspecified"` and no `sourceFingerprint` in the checked response.

The existing analytics builder operates on nondeleted horses and many linked inputs, not uniformly on the public facet policy. The analytics route currently blocks when unavailable horses exist rather than consuming a verified policy-stamped public snapshot. Simply rebuilding the existing artifact is therefore not a complete restoration design.

**Fix:** explicit audience contracts and input-revision coverage for analytics, quality, people and search; one budgeted consistent projection per approved task; independent offline content checks; protected publication and readback. Validate all relevant linked-table mutations, not just horse totals. Define what health readiness/provenance means and expose build identity separately from data identity.

**Acceptance:** current content parity and privacy under withdrawal, same-count edits, parent visibility, link/quality/source changes; deterministic public snapshots; explicit unsupported features. Keep the 409 guard until its replacement is actually certified.

### F08 — P1 before canonical reconciliation: Open findings remain unresolved evidence

The prior audited backlog contains **1,125 open evidence/identity findings**: 1,123 availability cases plus two maternal cases. Historical merge logs explain origins but do not prove identity correctness. Additional parent/date discrepancies and 1,025 Turso-only IDs remain outside a certified blanket sync.

**Fix:** authorized protected-reference/manifests review, conflict-by-conflict disposition, immutable reasons, conditional rollback and human decision on ambiguous identity. Use independent identifiers/evidence, not names. Do not replay completed source/rating/import batches.

**Acceptance:** each approved decision has provenance and scoped before/after readback; no unintended protected-reference changes. It is acceptable for unresolved cases to remain unresolved honestly.

### F09 — P2, required before a strong recovery claim: Restore capability is not freshly proven

The prior private vault records selected backups, projections, plans and readbacks. The operating guide explicitly distinguishes selected recovery snapshots from a full DB backup. Their presence is valuable but not equivalent to a rehearsed whole-service restore.

**Fix:** authorized check of backup coverage/retention and provider recovery capabilities; isolated restore rehearsal covering schema, FTS/search, triggers, counters, facet epoch/revision state, accounts/permissions, media references and a known recovery point. Establish RPO/RTO targets and a supported maintenance sequence.

**Acceptance:** a timestamped successful restore receipt from a disposable environment; verified trigger/count/content invariants; no `REPLACE`/bulk-restore assumption that silently corrupts accelerators. Keep large restore artifacts off this small sandbox.

**Unknown, not asserted absent:** external backups/Time Travel, existing organization-level recovery controls and vault integrity today.

### F10 — P2: Operational checks are narrower than long-term reliability

Auto-deploy's committed postflight checks `ok`, D1 active/no failover and a positive horse count. The richer exact-version/facet/atlas/guard verification in the preceding release was performed independently, not encoded as the default workflow postflight.

**Fix:** a credential-safe public verification tool plus separately privileged deployment attestation; low-cost alerting for facet fallback, analytics/quality freshness disagreement, provider change, quota approach and elevated 5xx; controlled schema-drift checks after migrations. Publish build SHA in a deliberate public field if appropriate.

**Acceptance:** postflight rejects wrong build/assets or wrong privacy/freshness behavior; alerts exercise successfully in staging; routine monitoring does not cause repeated full-book scans. Establish latency/error/rows-read SLOs from real baselines. Single samples are not p50/p95/p99, Core Web Vitals or a capacity limit.

### F11 — P2: Whole-product UI/accessibility and permissions coverage is not established

The atlas has real Chromium desktop/mobile checks and prior inspected screenshots. This review confirmed delivery of all six frontend entrypoints and selected assets, but did not execute their React apps or authenticate as user/owner/editor/admin.

The repository has many additional validators and historical workflow tests. The normal CI's explicit source/boundary list is much smaller than `npm run check`; existence of a test tool is not proof it runs for every release.

**Fix:** maintain an explicit release-critical matrix: all active frontends, core browse/search/record/pedigree flows, honest stale/error/empty states, keyboard/focus/screen-reader semantics, Persian RTL/English LTR, long labels, narrow screens, slow networks and real permission revocation. Prioritize actual product journeys over another decorative redesign.

**Acceptance:** bounded automated journeys plus manual assistive-technology checks, role/ownership denial tests and known skip inventory. Payment/provider/AI integrations need their own controlled sandbox acceptance; none were certified by this read-only review.

### F12 — P2 operations, P3 presentation: Review tooling and continuity need stricter controls

Two concrete issues:

1. Continuity/TODO accumulates superseded unchecked credential/release tasks alongside newer completion sections. The newest section explains them, but recovery is needlessly error-prone. Some provider comments/configuration describe an older primary. Keep immutable historical receipts, but provide one concise current status and actionable backlog.
2. During this review, lockfile-only `npm audit` unexpectedly cached roughly 30 MB of registry responses. Allocated workspace usage temporarily reached **131,223,552 bytes**, above the recorded 120 MB user limit. I immediately removed only the generated npm registry cache; usage returned to roughly **101.3 MB**. No source, records or remote artifacts were removed. The budget checker observes usage; it does not enforce a hard cap. This is a real tooling failure, not something to omit from a “perfection” review.

**Fix:** bounded/controlled network-tool cache locations, preflight headroom, frequent budget checks or enforceable storage limits; avoid package installation here. Preserve sparse-checkout bootstrap instructions and declare the supported Node/toolchain. Restore public Git origin explicitly when needed; credentials must come from managed access, not hardcoded files or public archives.

**Acceptance:** audit/check commands remain below the warning budget, reset recovery works with documented bootstrap access, current tasks are unambiguous, and no secrets appear in reports/archives.

**Optional atlas polish after higher priorities:** the atlas serializes the schema resource map during every atlas request, even HTML/CSS requests (`src/research/atlas.ts`). Hoisting immutable serialized data or selecting the requested resource lazily may save CPU. Conditional requests/ETags and mobile explorer density could also be measured. None justifies weakening its public row-free scope or spending production quota on a cosmetic rebuild.

## Recommended execution order

### Batch A — Correctness and release policy first

1. Reproduce F01 in the real TypeScript route test harness; fix legacy quality/metadata trust without touching the valid public-facet path.
2. Reconcile production entrypoints, shared deployment lock and exact-SHA required gates (F03/F04).
3. Patch and audit both dependency trees with bundle reachability notes (F02).
4. Re-attest rate-limit behavior and adapt provider-specific failure policy (F06).

Use separate small commits/branches if that improves rollback clarity. Run the full exact-revision remote suites and independent postflight before deployment. Missing authenticated push/management access is a blocker to those actions, not permission to bypass them.

### Batch B — Sustainable operation

5. Instrument fallback/rows-read/error signals and adopt a budgeted facet refresh process (F05/F10).
6. Validate isolated recovery and operational storage controls (F09/F12).
7. Expand release-critical UI/accessibility/authorization coverage (F11).

### Batch C — Product/data completeness

8. Design and publish each broader audience-safe derived dataset independently (F07), then clear the corresponding guard only when certified.
9. Resolve evidence findings through authorized case review, not blanket synchronization (F08).
10. Only then pursue low-value aesthetic/micro-CPU polish.

## Stop conditions / definition of a stronger release

Before calling the product broadly hardened, require:

- [ ] No contradictory freshness claims; independent audience/revision certification for each published derived dataset.
- [ ] Reviewed/remediated applicable dependency advisories in both manifests.
- [ ] One coherent production release policy and shared lock; every required gate proven release-blocking for the exact SHA.
- [ ] Measured fresh and invalidated-path resource budgets; tested abuse controls in the actual provider mode.
- [ ] Successful isolated recovery rehearsal and deliberate RPO/RTO.
- [ ] Agreed critical user-journey/accessibility/authorization matrix green, with explicit exclusions.
- [ ] Evidence-backed data decisions, clear unresolved-case status and no name-only promotion.
- [ ] Monitoring and workspace controls demonstrated, not merely documented.

Even after that, say **“meets the agreed acceptance criteria”**, not “perfect.” Threats, dependencies, usage and data change over time.

## Changes and non-changes made during this review

Created this report and aggregate review receipts; materialized existing committed text sources for inspection; fetched public main; removed only newly generated npm response cache. Existing filemode-only changes were preserved.

**No production database writes, no canonical decisions, no import replay, no production deployment, no dependency upgrade and no lockfile change.** Read-only requests can still incur provider read cost; no direct production GROUP BY/count audit or load test was performed. Scheduled/normal application activity is outside the review's direct actions.

The report is a **local review deliverable**, not a pushed/merged fix or a new certified release. No authenticated repository write was available or attempted in this review.

## Evidence index

- [Bounded live resource checks](evidence/live-checks.json)
- [Live quality/metadata inconsistency](evidence/summary-coherence.json)
- [Synthetic SQL/decision reproduction](evidence/freshness-reproduction.json)
- [Focused offline tests, 46 passed](evidence/focused-tests.json)
- [Public exact-runtime workflow results](evidence/workflow-runs.json)
- [Root dependency audit](evidence/root-dependency-audit.json)
- [Root production-subset audit](evidence/root-production-dependency-audit.json)
- [Nested modern-horse dependency audit](evidence/donor-dependency-audit.json)
- [Six frontend entrypoint / selected asset checks](evidence/frontend-entry-checks.json)
- [Prior full release report and receipts](../2026-12-01-public-facets-release/REPORT.md)

Raw broad local test output is retained as `/home/user/review-python-results.txt`; its environmental failures are described above. No private horse rows, passwords, tokens or recovery-vault contents are included in this report.
