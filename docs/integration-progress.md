# Registry integration journal / handoff memory

## 2026-12-13 — R01, first integration checkpoint

* Production source branch: `main` at `4abd5e9e252fdf3cf4957369e60882f9cbddfc5a`. Work on `integration/v3-1-patch02` only. No merge, release, provider writes or DDL. Do not reapply the patch.
* `f978cbdf3ad96e06f0df0fdfb2fdffd18dd4451b`: Stellar-only cumulative Patch 02, SHA-256 `c99335f018de110c20f54fd3f513d6f29c3735261072b8f5e395ddf51b3a367a`. Verified 40 existing preimages + 5 additions, 45 postimages and 127 migration files. Used Git history with sparse source checkout, not an archive overlay; large media omitted locally. No private companion imports. Revert this commit on the branch to back out the patch; retain incumbent deployment.
* Read-only checks: current Worker fingerprint matches base, not sufficient to prove binary or asset identity. Primary binding and routing mode match configuration. Migration ledger differs from repository; presence of objects without corresponding ledger rows means no automatic replay. Keep detailed operational evidence private.
* Local Node 22.23.5 / TypeScript 5.9.3, synthetic fixtures, not full locked CI. Exit 0: `git apply --check` before application, `git diff --check`, `node --test tools/test-v3-local-hardening.cjs tools/test-v3-patch02.cjs tools/test-r108-auth.cjs` (43), `python -m unittest discover -s tests/python -p PATTERN` (test_public_*.py:20, test_efficiency_guards.py:3, test_p05_rate_limit_counters.py:6, test_pedigree_analysis.py:2), `node tools/validate-all-source-syntax.cjs` (1195). `node tools/validate-source-syntax.mjs` initially failed with missing compiler libraries; passed after restoring declarations (569). `node tools/test-audit-regressions.mjs` after restoring tsc: exit 1 at Retro profile marker. No browser, cost, hosted behavior or release qualification inferred.

## TODO / resume

1. R01 open: reconcile actual Worker changes, assets, provider schemas and migration hashes, rollback and approved scope; never repurpose 0126 or assume 0128 free.
2. R02: restore specialized typechecks, run locked Node 24 CI, replace obsolete Retro assumption with actual behavior coverage. R03: verify release gates and provider settings.
3. Follow the 52-packet dependency graph, including privacy, truthful UI, search and publication fencing. All release statuses open. Run 276 browser cases, resource/restore checks and independent exact-candidate review before O06. Never include credentials, private code or data in public receipts.
