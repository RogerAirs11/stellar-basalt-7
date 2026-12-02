# Database Atlas: safe publication and maintenance

Share URL: https://equine-registry-live.rogerfires10.workers.dev/research/database-atlas

## Boundary

Unlisted structural reference, not an authenticated database browser. No navigation link, noindex/nofollow/noarchive and no-referrer; these do not make a URL secret. Never add table rows, account/credential values, private identifiers, arbitrary SQL or request-driven introspection. The worker handles these static resources before database resolution, so browsing the atlas does not read D1.

`src/research/schema-snapshot.json` is a reviewed, dated, offline snapshot. It is a structural dictionary, not full restorable DDL: view/trigger/CHECK bodies, provider/test internals, FTS shadow objects, engine configuration and application-level validation are out of scope. Defaults other than structural constants are omitted. Source metadata must be reviewed before publication; not every string in an operational database is safe merely because it occurs in sqlite_master.

## Refreshing the schema

1. Fetch/pull GitHub, read continuity and run `python tools/workspace-budget.py`. All files must remain below120,000,000bytes; stop at110MBwarning. No local npm install or data-repo clone.
2. Verify production provider/binding. Export **only** `name,type,tbl_name,sql` from sqlite_master for tables/views/indexes into a private temporary receipt using authorized credentials. Do not export rows or raw secrets. Preserve the exact successful capture time.
3. Reconstruct and introspect offline:

   ```sh
   python tools/build-schema-atlas.py --inventory PRIVATE-inventory.json \
     --captured-at ACTUAL-UTC-CAPTURE-TIME --out src/research/schema-snapshot.json
   ```

4. Review inclusions, exclusions, types, default redaction, keys and relationships. The generator fails on unsupported DDL. Do not silently drop failed objects. Review against production PRAGMA definitions if engine/version semantics differ. Check primary-key/nullability semantics; do not infer NOT NULL just because PRAGMA reports a primary-key order.
5. Update dated labels, fallback counts, scope/caveats and intentional snapshot-count tests from the verified result, not estimated totals. The structural hash identifies the included metadata only, not horse data or live freshness. A diagram is a selected FK subset, not every application relationship or proof of biological parentage.
6. If editing HTML/CSS/client JS, regenerate the bundler-independent string module:

   ```sh
   node tools/build-atlas-assets.mjs
   node tools/build-atlas-assets.mjs --check
   ```

   Direct Wrangler deploy does not implement Vite `?raw` HTML imports. Production must use `atlas-assets.ts`. Unit tests compare generated strings with source files exactly; DOM tests exercise those same strings.

7. Run complete remote CI, dedicated atlas browser/route/DOM checks, then automatic deployment. Keep both wrangler configs' worker-first paths for the atlas root and children; otherwise SPA asset fallback may return the wrong application with a misleading200.
8. Independently verify the real deployed Worker version/commit and exact HTML/CSS/JS/schema content, CSP/noindex/privacy headers, HEAD, unknown-resource404 and write-method405. Check main-app D1 health and existing audience/analytics guards. Preserve receipts and update/push continuity.

## Browser evidence

`Database atlas browser checks` runs on supported Ubuntu24.04 with an isolated pinned Playwright install. It first runs route/DOM tests and generated-asset freshness checks, then desktop/mobile browser tests under a stricter same-origin/no-inline CSP. It checks filtering, relationship navigation, CSV export, no horizontal overflow and browser errors, and uploads screenshots/receipts. Build dependencies and screenshots belong on GitHub Actions; retrieve only bounded evidence locally.

## Conflict evidence is not an automatic merge

The Dec1 investigation traced1,123availability differences to historical merge logs but did not validate every old merge. Existing historical scripts admitted chip mis-entry and name-based parent enrichment. The offline classifier emits review proposals only. Exact private evidence/backups and aggregate public receipts are linked in `docs/audits/2026-12-01-atlas-conflicts/REPORT.md`.

The completed quality import added1,123availability and2maternal findings, with detected events. Do not replay the first-import operator. Preserve append-only review history; supersede bad findings through legitimate resolution/reopen/note events rather than deleting another reviewer's work. No case was falsely marked resolved and no canonical horse row was changed.

Merges must use the application's fresh authenticated preview, approved manifest digest, protected-reference/consent policy, graph invariants and reversible receipts. Do not manufacture an application session from infrastructure access. Current-source agreement is not DNA proof; one maternal child link still lacks an independent stored identifier. Do not lower source-quality standards to make provider counts match.


## Pending interface03: Persian-first dark/compact presentation

The local hardening branch prepares dark Persian-default RTL with an English URL switch (`?lang=en`), isolated LTR identifiers, a local font, bounded phone table lists/native table selection, JSON/CSV exports and explicit scope/terminology. This is a UI change, not a new schema capture; structural hash/counts stay unchanged. It is not deployed merely because a preview exists.

Run `python tools/preview-schema-atlas.py --port 4173` for an explicitly allowlisted row-free local preview, or export a self-contained candidate file with `python tools/export-atlas-preview.py --out /home/user/database-atlas-fa-dark-preview.html`. The exporter refuses accidental overwrite unless `--overwrite` is supplied. Offline inline assets are preview-only; production retains external same-origin assets and CSP.

Run the real browser matrix through full CI: Persian/English, desktop and320/360/390/768px, keyboard/native selection, filtering, deep links, error/retry, downloads, strict CSP and no page overflow. Static contrast/markup checks are not a substitute for rendered mobile or assistive-technology review. Preserve schema identifier spellings and ISO/Gregorian UTC timestamps; translate explanations, not SQL identifiers or exported machine-readable column names. See the latest hardening candidate report for release/access/budget blockers.
