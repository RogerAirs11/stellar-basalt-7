# Registry integration journal / handoff memory

## 2026-12-13 — R01, first integration checkpoint

* Production source branch: `main` at `4abd5e9e252fdf3cf4957369e60882f9cbddfc5a`. Work on `integration/v3-1-patch02` only. No merge, release, provider writes or DDL. Do not reapply the patch.
* `f978cbdf3ad96e06f0df0fdfb2fdffd18dd4451b`: Stellar-only cumulative Patch 02, SHA-256 `c99335f018de110c20f54fd3f513d6f29c3735261072b8f5e395ddf51b3a367a`. Verified 40 existing preimages + 5 additions, 45 postimages and 127 migration files. Used Git history with sparse source checkout, not an archive overlay; large media omitted locally. No private companion imports. Revert this commit on the branch to back out the patch; retain incumbent deployment.
* Read-only checks: current Worker fingerprint matches base, not sufficient to prove binary or asset identity. Primary binding and routing mode match configuration. Migration ledger differs from repository; presence of objects without corresponding ledger rows means no automatic replay. Keep detailed operational evidence private.
* Local Node 22.23.5 / TypeScript 5.9.3, synthetic fixtures, not full locked CI. Exit 0: `git apply --check` before application, `git diff --check`, `node --test tools/test-v3-local-hardening.cjs tools/test-v3-patch02.cjs tools/test-r108-auth.cjs` (43), `python -m unittest discover -s tests/python -p PATTERN` (test_public_*.py:20, test_efficiency_guards.py:3, test_p05_rate_limit_counters.py:6, test_pedigree_analysis.py:2), `node tools/validate-all-source-syntax.cjs` (1195). `node tools/validate-source-syntax.mjs` initially failed with missing compiler libraries; passed after restoring declarations (569). `node tools/test-audit-regressions.mjs` after restoring tsc: exit 1 at Retro profile marker. No browser, cost, hosted behavior or release qualification inferred.

## 2026-12-14 — R02 recovery checkpoint

* GitHub branch verified through `3ff0950` (configs and React Retro audit). With the sparse Node 22 toolchain: `npm run typecheck:backend-core`, `typecheck:pedigree`, `typecheck:r108-core` and `node tools/test-audit-regressions.mjs` (18 groups) exited 0. Not a locked install. CI run 49182667676 passed Atlas browser and PostgreSQL parity jobs; main job pending at checkpoint.
* In CI 49177403919 the integration tests expected the legacy edge cache and a successful missing-snapshot response. Compared with the Worker diff and facet API. Updated backend-hardening assertions for both audiences, a poisoned cache, and the specific retryable missing-facet contract. No production behavior changed. Recheck these assertions in hosted Vitest.
* Fixed provider scanner false positives from bundled mask-image utilities, preserving embedded-token checks. `npm run validate:ai` changed from exit 1 to 0. `node --test tools/test-v3-local-hardening.cjs tools/test-v3-patch02.cjs tools/test-r108-auth.cjs tools/test-provider-key-scan.mjs` 45/45; `node tools/validate-all-source-syntax.cjs` 1198 files; `python -m unittest discover -s tests/python -p test_r106_demo.py` 15/15. `npm run db:demo:create -- --output <fresh-synthetic-path>` then `npm run db:demo:check -- --output <same-path>` returned integrity ok. No hosted writes, deployment or estimates of live costs. Revert this test/tooling checkpoint separately if necessary.

## 2026-12-14 — R02 clean runner gate

* GitHub CI 49182935428 at `3ce9847` passed all three jobs, including the corrected backend integration tests, build, Atlas browser suite and PostgreSQL parity. Not six-skin or live qualification.
* Pin Node 24.24.0, use the package manager declared in package.json, install both locks explicitly, and share the toolchain between CI, browser and production. Pin checkout/setup actions by v4 tag resolution. Add demo creation/integrity, specialized checks and regression gates. Local release gate unit tests: 8 passed; verify the new runner separately. Revert this workflow change as one unit if necessary. No deployment or data changes.

## 2026-12-14 — R02 media and R03 deployment boundary

* On `a8c1724` the pinned runner passed the expanded typechecks, packet regressions, Atlas browser and PostgreSQL jobs. Full combined CI still required after this checkpoint. README now distinguishes the maintained synthetic preview path from archived notes.
* Track media identities without downloading blobs into the sparse tree. 949 tracked files, 940 omitted here; the strict inventory correctly exited 1 locally, as required. 645 entries lack a matching credit reference; attribution metadata alone is not a licensing determination. Re-run inventory on complete checkout before donor build. CI and deployment require byte-identical originals.
* `python tools/deployment_policy.py` exit 0: check normalized fallback against root plus the single asset-root override. Check before install and after build. Refuse unsafe provider mode, demo settings and binding drift. Added read-only Hyperdrive configuration gate to approved release path: require fresh visibility reads for a public replica without classifying it as write authority. Synthetic `node --test tools/test-r106-release.mjs` 24 passed; targeted Python discovery for test_release_gate, test_deployment_policy, test_asset_inventory: 12 passed. No production calls or DDL. Revert the tooling and workflow as a unit, never bypass a failed release check.

## TODO / resume

1. R01 open: reconcile actual Worker changes, assets, provider schemas and migration hashes, rollback and approved scope; never repurpose 0126 or assume 0128 free.
2. R02: review complete runner, credit gaps and demo browser. R03: verify actual binding topology, provider versions and freshness, six-skin evidence, exact artifact digests and rollback plan. Current checks do not establish production readiness.
3. Follow the 52-packet dependency graph, including privacy, truthful UI, search and publication fencing. All release statuses open. Run 276 browser cases, resource/restore checks and independent exact-candidate review before O06. Never include credentials, private code or data in public receipts.
