# Restored access: fresh database comparison and bounded review batch

**Authenticated read-only audit. No production data, schema, provider mode or deployment changes.**

Machine-issued receipts record execution at `2026-12-02T09:30–09:39Z`. Those timestamps are retained as evidence rather than relabeled. This report supersedes the earlier access-blocked status for this session.

## Access recovery requested by owner

Reusable credential copies were saved in the owner's private Google Drive and private GitHub vault. Both were verified by exact readback; the Drive item and folder were confirmed owner-only. The authorized Google Drive connection is the bootstrap path if this workspace disappears; GitHub alone requires prior GitHub authentication. Recovery locations and identifiers are intentionally kept out of this public repository. During an independent public-tree review, I found that an earlier draft had included a non-secret recovery locator (file ID and private paths, not credential values). I removed those details and the locator file from the public tree, then replaced the multi-commit branch with a cleaned single commit so those details are no longer in the PR's visible branch history. The latest code snapshot is being revalidated remotely. Local credentials reside only in the snapshot-excluded, mode-0600 audit cache. R2 was not needed or used. Tokens may expire, be revoked, or require reauthorization; these copies are not a permanent access guarantee or a dedicated secret manager. Never echo credential values; restore only the minimum necessary access and reverify identity and scope before use.

## Which databases were actually checked?

| Target | Fresh horse rows | Fresh people rows | Fresh horse–person links |
|---|---:|---:|---:|
| Production D1 `horse-registry` | 95,652 | 26,646 | 110,469 |
| Supabase `Horse-DB` | 95,652 | 26,897 | 110,292 |
| Turso **canonical-20261122** | 96,677 | 26,646 | 110,469 |
| Turso **v5-serving-optimized-20260909**, supplied URL | 95,639 | 26,646 | 104,869 |

**The supplied Turso URL points to the older v5 database, not the canonical database used in the earlier audit.** An authenticated management inventory identified both. A one-day read-only token was issued for the canonical database and it was checked separately. This is an authentication operation, not a database mutation.

Cloudflare management confirms production binding `DB` to `f527d88f-c274-4a11-8d17-37dc43ba9027`, mode `d1_full`; deployment `d4cc239d-6117-40af-ab33-ffe484985115`, Worker version `b670a3fe-83d9-443b-9c98-260f075d3c02` remains at 100%. No release occurred during this work.

## Horses: D1 is not the union of all records or values

Fresh selected-field, ID-keyed comparisons confirm:

- D1 and Supabase have exactly the same **95,652 horse IDs**.
- Canonical Turso contains every D1 horse ID plus **1,025 extra IDs**. Review historical merges, visibility and source evidence before treating these as genuine missing horses. No reinsertion was authorized.
- Supabase has nonempty values where D1 is empty for **4,372 sire IDs** and **4,407 dam IDs**. D1 also has values absent from Supabase: 203 sire IDs, 204 dam IDs and 112 birth years.
- D1/Supabase differ on 4,601 sire fields, 4,771 dam fields, 211 birth-year fields, 1,204 deletion values and eight activity flags. Counts overlap and must not be added as distinct horses.
- Canonical Turso differs from D1 on 287 sire fields, 367 dam fields and 3,626 birth-year fields. All 3,626 of these birth-year differences are **D1 nonempty / canonical Turso empty** in the captured projections, not evidence that Turso has newer birth years.
- `data_origin` is nonempty in Supabase but empty in D1 for 88,741 common horse rows. This is provenance coverage, not 88,741 newly verified horses or an approved canonical enrichment.

Selected horse fields were `id,is_active,deleted_at,father_id,mother_id,birth_year,row_version,data_origin`. This was **not** an all-89-column comparison or a source-truth audit.

## People: new concrete findings, with a critical provenance distinction

### Additional IDs and links

Supabase has **251 people IDs absent from D1**:

- 233 have recorded origin `feiorg-jumping-rankings:2026-10`.
- 18 have recorded origin `caspianhorse-stallion-owners:2026-10`.
- None of these 251 appears in the captured Supabase `horse_people` links. They are source-derived directory/review candidates, not proof of 251 missing owners of existing registry horses. No name-based identity merge was attempted.

Supabase has **734 relationship keys absent from D1**, all referencing people and horses already present in D1: 420 owner, 266 breeder, 21 importer and 27 passport-receiver links. D1 has **911 relationship keys absent from Supabase**: 513 owner, 344 breeder, 25 importer and 29 passport-receiver links.

The 109,558 shared relationship keys have equal selected `is_current` and normalized `created_at` values. Differences still need merge/lifecycle/source adjudication; automatically unioning the links could restore superseded or incorrect ownership assertions.

Canonical Turso and D1 match on all captured people fields and all 110,469 relationship keys/selected values. The older v5 database lacks 5,600 D1 relationship keys and 13 D1 horse IDs.

### Do not promote generated transliterations into verified native spellings

There are **26,604 common people IDs whose `name_native` differs between D1 and Supabase**. For every one:

1. D1's native-name slot is ASCII and exactly equals its Latin-name value.
2. Supabase's native-name slot contains Persian/Arabic-script characters.
3. **Supabase's value exactly reproduces the current `toFarsi(name_latin).trim()` output from `scripts/r158-transliterator.mjs`.** All 26,604 matched; 19,748 also match the older transliterator.

Existing `scripts/r158-farsi-people.mjs` and `scripts/r159-farsi-fix.mjs` document the historical generation path. This is deterministic evidence that these values are reproducible transliterations; it is **not** proof of a person's original Persian spelling. Forward-generated spelling can be ambiguous even when it looks natural.

Therefore this apparent native-name gap is **not an approved 26,604-row factual correction**. Preserve generated display/search transliterations separately with method/version/basis and clear labeling, or obtain original-source/person-confirmed spellings before canonical promotion. No people names were changed.

People comparison covered IDs, both names, deletion state and timestamps; Supabase-only provenance was captured separately. Timestamps were normalized to UTC, treating naive timestamps as UTC only for comparison. No personal values are included in public evidence.

## Schema and supplementary-data gaps reconfirmed

Fresh schema checks show:

- `people.data_origin` exists in Supabase but not D1.
- `horse_racing_stats.career_as_of` and `career_basis` exist in Supabase but not D1.
- All reviewed D1/Supabase `horses` column names match, but matching columns do not imply matching values.
- The same **33 Supabase base tables remain absent from D1**, including source snapshots, rankings, show data and `show_humans`. An archival table's absence is not automatic permission to put all its contents into public serving models.

Fresh counts include D1 source details **8,000** / basis **4,043**, versus Supabase **47,648** / **24,185**. D1 racing results are **122,807** versus Supabase **122,389**. D1 has three import-ledger rows and 5,802 total quality-issue rows; those totals do **not** mean all issues are open or that the previously tracked 1,125 findings were resolved. Historical completed imports must not be replayed.

## Real incremental review proposal now prepared

The earlier preflight had only synthetic inputs. This session advanced it with authenticated current-state inputs:

- Selected **1,000 stored source observations** across **524 horses** outside the currently annotated horse set.
- Reread current D1/Supabase availability plus the complete scoped target facts and linkage basis. Timestamps and payload hashes passed the preflight.
- Produced **995 proposed annotation rows** and **521 proposed new basis rows**; held **five observations** for unreviewed/name-only linkage.
- Preserved the exact private inputs, proposal and query receipts in the private vault; exact remote readback verified.
- Original observation dates remain **18–19 October 2026**. The stored Supabase payload was reread; **no fresh origin scrape or original-link evidence re-adjudication was performed**.

This is a **real private review proposal**, not an approved import, a fresh-source certification or a database write. It contains no SQL/apply command and authorizes zero canonical edits. Its preparation receipts are historical once their 15-minute window expires; they must be refreshed, not relabeled, before further preparation/application.

I performed an additional read-only inspection of the actual D1 target DDL, unique indexes and triggers. `horse_public_source_details` has primary key `(horse_id,field)`; `horse_public_source_basis` uses `horse_id INTEGER PRIMARY KEY` (one basis row per horse); there are no triggers on either table and zero duplicate groups in the current projections. This means a guarded writer must compare any existing basis row's source and method explicitly and must never `INSERT OR REPLACE`; generic `ON CONFLICT DO NOTHING` alone could conceal a contradictory basis. Full DDL and bounded receipts are in [increment-target-write-boundary.json](evidence/increment-target-write-boundary.json). This inspection found no trigger-driven side effects on these two tables, but does not rule out application/search/analytics derivations or other table references.

Before applying anything: verify the original linkage/source evidence, preserve the exact prewrite baseline, account for all dependent/derived-model effects, establish an actual quota budget, implement/rehearse a conditional insert-only operator for nonempty targets, reread source/basis/visibility/target at the write boundary, then verify exact readback and retain ledger receipts. The old empty-target first-batch operator is not suitable.

## Evidence, cost and limitations

- Fresh projections used keyset pagination, explicit row caps, uniqueness/order checks and matching before/after coarse count/version/max-update fences. No OFFSET pagination or name-only matching.
- **Twelve selected projections** (D1, Supabase, old Turso and canonical Turso × three tables) were privately compressed, uploaded and exactly read back. These are partial audit backups, not full database backups.
- Initial D1 account usage query returned 83 rows read / zero written for the machine-reported UTC date; provider usage may lag. Primary reconciliation measured **698,323 D1 rows read / zero written**. Supplemental metadata/count checks measured **157,440 / zero**. Incremental staging measured **10,620 / zero**. Tiny schema/setup calls are additional; these figures are not a whole-account billing total.
- Captures were sequential live reads, **not one distributed transaction**. Coarse fences cannot rule out every concurrent same-count edit.
- Local preflight tests, exact-copy checks and deterministic transliterator reproduction do not certify external source truth, current ownership/consent, full dataset freshness or release compatibility.
- The prior Persian dark atlas/hardening source remains separate from production. Metadata exact-fallback cost still blocks release, and full supported CI/browser checks are required.

## Candidate gate follow-up (non-production)

The previously dormant release checks were dispatched on the exact remote candidate branch; this does not merge or deploy it. The first remote run proved the PostgreSQL migration/parity gate passes, but surfaced: (a) a Happy DOM incompatibility from constructing `<option>` through the ambient global, (b) an atlas test's fetch stub not being installed in the Window realm, (c) a misleading atlas browser assertion that assumed alphabetical-first search result, (d) `/api/platform/meta` marking data stale in its body but omitting the corresponding no-store/stale response headers, and (e) a TypeScript cast warning for the mock. The option creation and response headers were fixed; the test now stubs the Window fetch and uses a compatible cast, and the browser test selects the known table rather than assuming first-result order. Focused atlas DOM tests (3/3) and serving-count tests (5/5) pass locally under the supported Node 24 binary. The local full Vitest run exceeded the sandbox's 180-second cap, and local TypeScript exhausted the sandbox's ~1 GB Node heap; neither is a pass. The follow-up remote full CI run for exact branch SHA `8a9cdecd78fcd5f2d9788612548157fd56884613` completed successfully: typecheck + full tests + build, PostgreSQL migration/parity, and atlas browser jobs all passed. Subsequent commits through `1844787` change documentation only. Opened draft PR #1 (`https://github.com/RogerAirs11/stellar-basalt-7/pull/1`) for independent review; it is open, draft, and reports clean mergeability. It is deliberately not merged. Production remains untouched. This certifies CI for the code snapshot, not the metadata quota blocker or authorization to deploy.

## Independent source expansion: WAHO Iranian Arabian records

I researched public WAHO Iran Trophy profiles and checked three high-value horses against production D1 with bounded exact-name queries (40 measured D1 rows read; zero writes). All three had one exact-name result in the returned set. Leis Toyleh's year/colour and both linked parent records align with WAHO under spelling/transliteration variation; Chafiyeh's year, colour and sire/dam display names align. Yafteh matches by name, parents and colour, but WAHO's 2010 Trophy page and Iran report give birth year **1992**, while D1 says **1993**. D1's `data_origin` is null and no matching horse audit event was found. Keep this as an adjudication candidate—do not overwrite based only on WAHO web-profile repetition. The D1 sex descriptor `Colt`/`Filly` also differs from WAHO's mature-state `stallion`/`mare`; field semantics must be clarified before calling it a conflict.

The concise evidence and source/rights notes are in [SOURCE-EXPANSION-RESEARCH.md](SOURCE-EXPANSION-RESEARCH.md); a permission-first inquiry is drafted in [REGISTRY-DATA-REQUEST-DRAFT.md](REGISTRY-DATA-REQUEST-DRAFT.md) but not sent. Exact row-level comparison is private. WAHO's 2025 report said its next Iranian Arabian volume (covering 2021–2023) was forthcoming then; its current 2026 release state is **unknown**. This is a clear high-value authorized source to request, not something to assume was published or scrape from mirrors. WAHO/ICSB explicitly restricts copying/storing its studbook without permission; no studbook pages or images were scraped or republished. No correspondence has been sent.

## Next actions

1. Request the current dated Arabian studbook/addenda and permitted structured extract from WAHO/FEIRI; obtain scope/redistribution/storage permission before bulk ingest. Ask the Caspian and other breed registrars separately.
2. Adjudicate Yafteh's 1992/1993 date with the registrar/source copy; do not make an ad-hoc correction.
3. Review the 251 source-only people separately from existing registry ownership; preserve source provenance and avoid name-based duplication.
2. Trace the 734/911 relationship differences through historical merge and lifecycle evidence before any mutation.
3. Keep generated Persian transliterations separate from original native-name claims.
4. Review original identity/source evidence for the 995 annotation proposals and build the correctly guarded incremental operator only after quota/backup/derived-model gates.
5. Continue historical 1,025-horse and parent/year conflict adjudication; no blanket cross-provider synchronization.
6. Run the supported remote release gates on the nonproduction candidate branch. Do not merge/deploy the metadata fallback without cost approval or a certified alternative.

Detailed aggregate evidence is under [evidence](evidence/); private rows and credentials remain outside this public repository.
