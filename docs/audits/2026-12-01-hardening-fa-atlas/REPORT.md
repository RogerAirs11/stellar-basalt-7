# Corrective work + Persian-first dark atlas — LOCAL CANDIDATE, NOT DEPLOYED

**Date:** 1 December 2026. **Base:** `e74be7b2f39cbfb0849d0e1fef29deac936634b5` (fetched public main). **Branch:** `work/hardening-fa-dark-atlas-20261201`.

## Status and access boundary

Implemented source changes, local tests and a working row-free preview. **No authenticated push, remote candidate CI, production deployment, schema/data write or import replay has occurred in this batch.**

The restored workspace has no managed GitHub/Cloudflare credentials or private access cache. The public repository can be fetched but authenticated shipping cannot be performed. Do not bypass the release gates or ask the user to place credentials in public source, a ZIP or a shared preview.

Last verified production release remains runtime `185ac853…` / Worker `b670a3fe…`, from the prior release receipt. The production atlas is not changed by running this preview. The broader [meticulous review](../2026-12-01-perfection-review/REPORT.md) remains the backlog, not a claim that all twelve findings are now resolved.

## Atlas redesign

### Interface and language

- Dark navy/teal theme, high-contrast text and subdued borders; no image assets, external services, CDN scripts or third-party font requests.
- **Persian is the default**, including initial HTML, loading/failure states, controls, explanations, table-domain labels and the supported table-specific descriptions. A real English switch changes `lang`/`dir`, text and number formatting.
- Language is an explicit shareable URL parameter (`?lang=en` / `?lang=fa`). No cookies or localStorage are needed; switching does not re-fetch the schema. A fresh URL without a language choice is Persian regardless of browser language.
- Technical SQL identifiers, declared types, PK/FK tokens, hashes and relationship targets remain literal, isolated left-to-right text. They are not mistranslated or made ambiguous in RTL.
- Dates remain explicitly Gregorian/UTC. CSV headers and structural values remain stable machine-readable English/SQL in either UI language; a UTF-8 BOM supports Persian-capable spreadsheet workflows.

### Phone usability

- Compact top bar and locally scrolling section navigation rather than a full-height desktop sidebar.
- Two-by-two compact statistics on phones; stacked evidence/method sections.
- Native table jump selector plus searchable/domain-filtered **bounded-height** table list. Choosing a table on a narrow screen collapses the list and focuses the detail pane; searching reopens it.
- Long identifiers can wrap; column tables and the selective relationship diagram scroll within their own containers rather than widening the whole page.
- Inputs/selects use a 16 px mobile font to avoid iOS focus zoom; primary controls have touch-sized hit areas. Focus indicators, skip link, reduced-motion handling and light print output remain.
- JSON/CSV export controls are in the main content, not hidden with the mobile sidebar.
- Added browser coverage for 320/360/390/768 px, desktop 1440 px, Persian RTL and English LTR, selection/filter preservation, deep links, CSV, loading failure/retry and page overflow. **These Chromium checks are prepared, not executed locally.**

### Scientific and disclosure language

Persian terminology uses **طرح‌واره**, **کلید اصلی**, **کلید خارجی**, **نمایه**, **قید**, **فراداده**, **منشأ** and **تبارنامه** consistently, with original SQL terms retained where precision requires them.

The page explicitly distinguishes:

- Schema from live row contents and operational feature completeness.
- Declared foreign-key structure from actual enforcement and biological parentage.
- **253 foreign-key column links** from the potentially different number of independent constraints/relationships, including composite keys.
- Declared NOT NULL flags from SQLite's separate primary-key/rowid/WITHOUT ROWID nullability rules.
- Missing defaults from deliberately omitted literals/expressions.
- Index declaration from actual query-planner usage; omitted expression/partial-index details are disclosed.
- Dated evidence observations from live counters; 1,125 review findings are explicitly not the total count of all quality issues.
- Unlisted/public access from authentication. No SQL console, credential/medical/account/horse row values or arbitrary introspection endpoint has been added.

Specific reviewed descriptions are translated; remaining tables receive an explicitly **domain-level**, non-authoritative explanation rather than an invented description of their implementation.

**No structural snapshot refresh was performed.** Tables 187 / columns 2,134 / FK column links 253 / domains 9 and structural SHA-256 `3651dff5ce9e164d4def07ef44e1810b8c8e293f1f625be808df6a7600f380d3` are unchanged. “Interface 03” identifies the presentation update, not a claim that new live schema metadata was captured.

`atlas.ts` now serializes the immutable schema once instead of repeating serialization when preparing each atlas response. Strict production CSP and row-free routing remain; inline assets exist **only in the separately labeled offline preview export**.

## Corrective work prepared

### 1. Quality/metadata freshness trust

Removed the public quality and platform metadata shortcuts that trusted the broad legacy runtime summary's global stale bit. Both use their existing exact public SQL paths rather than relabeling an old aggregate fresh. Quality returns `summarySource: live-public-sql`; metadata returns `statsSource: live-public-sql` and keeps the independent broader analytics snapshot marked stale. Optional source fields are documented in the public TypeScript contracts.

Added actual route tests covering old matching/mismatching population totals, quality-only changes with unchanged horse counts, withdrawal, private issue exclusion and metadata legacy-count rejection. Added dependency-free SQLite tests executing the actual quality SQL.

**Material cost trade-off / release blocker:** removing the metadata shortcut activates its existing eleven-statement aggregate batch on normal metadata requests. Correctness improves, but full-request row-read cost may increase substantially. A quota/capacity review and acceptable budget or a separately certified public metadata read model are required **before production approval**. This batch does not disguise that increase as a performance optimization, cache unrevocable bodies, or perform production scans to estimate it.

### 2. Release coordination

- CI now includes the reusable real atlas browser job in addition to quality and PostgreSQL gates.
- Auto-deploy starts from successful main CI, not an independent push race. Manual dispatch must use main and supply an exact SHA.
- Before checking out dispatch input, trusted inline workflow code checks a lowercase 40-character SHA against current main. The exact-main gate then verifies the CI workflow path, source repository, SHA, branch, event, newest attempt and all required successful job names.
- One canonical runtime shipper, one production concurrency group. The obsolete duplicate shipping/migration workflow now refuses and directs operators to the canonical path.
- Production environment and exact source approval via `R95_PRODUCTION_RELEASE_APPROVED_SHA` are required. The current-main gate is repeated before shipping to reject obsolete queued releases.
- A clean approved checkout is required before building. Post-build checks permit only the known generated `public/f/modern-horse/` output to differ; source/manifests/workflows/atlas edits or arbitrary untracked files stop release. This is not a blanket dirty-tree exemption.
- No unattended D1 migrations or automatic repair were introduced. Schema maintenance needs a separate backed-up reviewed plan.
- Deployment stamps `SOURCE_FINGERPRINT`; bounded read-only postflight checks source identity, no-store, quality provenance, the analytics guard, admin denial and exact atlas assets/schema/hash.

**Still requires authenticated validation:** GitHub branch/environment restrictions, approval variable setup, actual reusable-job display names/Actions behavior, all exact-revision remote gates and Cloudflare deployment attestation. YAML parsing and mocked gate tests do not establish those external settings.

### 3. Dependency advisories

Updated locked Vite/Vitest/Terser/Happy DOM/Cloudflare tooling and nested frontend Vite. Targeted overrides pin patched `ws` 8.23.1 in the root graph and `esbuild` 0.28.2 in the nested build graph. This was a deliberate lockfile-only update, not `audit fix --force` or an application dependency installation.

Registry-backed audits now report **zero known advisories in both root and nested lockfiles**, across all severities at the time checked. Added high/critical advisory policy checks for both lockfiles in CI.

**Compatibility is not yet certified.** Happy DOM crosses a major version; newer Cloudflare tooling resolves a beta-named Miniflare dependency and requires the supported Node toolchain. Full Node 24 typecheck/runtime/native/Python/PostgreSQL/build/Chromium gates must pass before shipping. Zero audit findings is not proof of runtime security or compatibility.

Network-tool npm cache was explicitly directed outside `/home/user` for this batch. No local application dependency tree or browser binaries were installed; no lockfile audit cache overflow recurred in the workspace.

### 4. Provider-aware limiter failure behavior and facet diagnostics

Authentication remains fail-closed. In production, D1-primary and unknown provider modes now also fail closed if the expensive/write counter fails; only explicitly configured Supabase/Turso primary modes retain the secondary limiter-store availability exception. Added tests for D1/unknown modes while preserving the explicit-secondary-mode tests.

This does **not** prove that public binding-only limiter enforcement works today. That still needs the isolated authorized probe identified in the review. Public reads were not indiscriminately moved into a write-heavy counter class.

Facet responses gain a constant-valued `x-registry-facet-source: published | live-public-sql` diagnostic for cheap external monitoring. No record body is TTL-cached and no automatic full-book refresh/scanner is added. The after-edit fallback cost and refresh strategy remain a separate budgeted task.

## Validation actually completed

- **64 dependency-free offline Python checks passed**, including 18 new localization/summary/gate checks and 46 existing focused tests.
- Real SQLite execution of the three public quality queries verifies public/private/deleted/resolved/global issue handling, withdrawal and quality-only edits.
- Bilingual-copy completeness, unique HTML IDs, absence of inline active code in production HTML, local font, default Persian/RTL/dark flags, mobile picker/export structure, unchanged schema hash and base text-color contrast checks passed. These are structural checks, not rendered accessibility certification.
- JavaScript syntax checks, exact generated atlas-source equality and Heritage public-read boundary validation passed.
- All workflow files parse as YAML. Exact-main gate tests reject missing/failed/skipped/cancelled checks, wrong branch/repository/workflow/event, newer failed attempts, stale main and unapproved source/build-tree changes.
- Root/nested dependency audits: **0 known advisories / 0 known advisories**.
- Row-free preview serves atlas assets/schema/local font; a probe for `/.git/config` returns 404. The preview has an explicit resource allowlist, not a directory file server.

### Explicitly pending

No fresh complete Vitest/native/build/PostgreSQL/Chromium run on this candidate; no production mutation tests; no full restore rehearsal; no private-vault/Cloudflare management/quota re-attestation. Local Node is 20.20.2, below the supported CI toolchain; do not install a large local dependency/browser tree to hide that boundary.

The browser harness and route tests were expanded for remote execution. They must pass on the **final exact candidate**, including the dependency upgrades, before any release claim.

## Deliverables and continuation

- Source, tests, workflows and report are checkpointed locally on the branch above; the offline archive identifies the exact candidate SHA.
- Live **local preview**, not the production site: run `python tools/preview-schema-atlas.py --port 4173` and open `/research/database-atlas` in its preview.
- Self-contained preview: `python tools/export-atlas-preview.py --out /home/user/database-atlas-fa-dark-preview.html --overwrite`. It embeds only the reviewed row-free structural snapshot and local font, and visibly says it is not deployed.
- Aggregate receipts: [local tests](evidence/local-tests.json), [root audit](evidence/root-advisory-audit.json), [nested audit](evidence/donor-advisory-audit.json).

Next operator: restore managed authenticated access; fetch/reconcile remote main; run the full candidate CI/browser/build/provider gates; review the explicit metadata-cost blocker; configure exact-SHA approval/environment protections; only then promote/deploy and preserve independent management/live readback. Do not replay the completed facet installer/export/publication or any earlier evidence/source imports.

**Unchanged:** canonical horse/parent/visibility data, 1,125 open review findings, legacy analytics publication, provider configuration, existing installed facet cache and its privacy/trigger fence. No promise of perfection or blanket data completeness is made.
