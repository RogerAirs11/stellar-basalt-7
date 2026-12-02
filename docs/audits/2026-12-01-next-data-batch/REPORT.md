# Data completeness, freshness and the next safe batch

**1 December 2026 — no new production import or canonical correction performed.**

## Direct answer

**No: all databases have not been updated with every latest, most accurate source observation, and their full contents have not been reconciled.** There is no defensible whole-dataset freshness/completeness percentage from the available evidence.

A recent import date is not a recent observation date. A newer scrape is not automatically more authoritative than an older official record. Matching names, plausible parentage, equal row counts and agreement between copied databases do not prove accuracy.

This checkpoint continues the work with a tested, offline incremental-source preflight. Actual private candidate selection, fresh source reconciliation and production application remain blocked by missing managed access. **No synthetic fixture is presented as a real import plan.**

## What is actually complete—and what that means

| Workstream | Verified recorded scope | What it does NOT establish |
|---|---|---|
| Rating export | 3,391 distinct attributed events and all 3,394 source occurrences imported; exact saved-export payload verified; 1,400 legacy rating rows retained | All future/source events scraped, accepted career history updated, or every career total current |
| Public source annotations | 8,000 attributed country/use/province observations for 4,043 linked horses; exact payload/date/basis readback | All source fields imported, every link independently re-adjudicated today, or canonical names/parents/dates corrected |
| Evidence review queue | 1,123 availability findings plus two maternal findings recorded; 1,125 open findings | Findings resolved or every historical merge validated |
| Public facets | Separate, public-only, revision-fenced derived cache; live source remains `public-facets`, revision 0 | General analytics, search documents, people/quality summaries or all-provider freshness |
| Schema atlas | Dated, row-free structure reference | Record correctness, enforced constraints on every path, full recovery coverage or feature completeness |
| Hardening/Persian dark atlas | Local source candidate and offline preview preserved | A deployed UI, successful full candidate CI or a production performance/cost approval |

The 8,000 annotation rows retain source dates **18–19 October 2026**. Only 13 have recorded 21 November recheck dates in that batch; 7,987 have no recorded recheck date. Importing those observations on 1 December did not refresh them.

The earlier source inventory reported **47,648 source fields**, but that historical count is not a current eligible denominator. Do **not** infer that subtracting 8,000 yields an approved remaining import batch: identity, visibility, duplicates, conflicts, source dates and existing target state must be checked first.

References: [saved rating import](../2026-12-01-readiness/data-receipt.json), [annotation scope](../2026-12-01-completeness/source-annotation-scope.json), [annotation release](../2026-12-01-completeness/REPORT.md), [conflict investigation](../2026-12-01-atlas-conflicts/REPORT.md). [Hashed receipt index](evidence/historical-status-index.json) identifies the exact files reviewed; it is not a new private-state attestation.

## Fresh public status check—not a private database audit

Three bounded unauthenticated GETs at `2026-12-01T21:55:21Z` reported:

- Health 200, D1 active in `d1_full`, no failover, 90,995 public horses and 90,995 search rows from maintained counts.
- Health still says `analyticsReady:false`, `snapshotStale:true`, `analyticsCountParity:false`.
- Facets 200, `public-facets`, `public-active-v1`, revision 0, private/no-store.
- General registry analytics still returns **409** `public_snapshot_rebuild_required`.

These checks do not prove private Supabase/Turso contents, exact deployed Worker management state or search-document freshness. No full-book production GROUP BY/count audit was run. [Public check receipt](evidence/bounded-public-status.json).

## What remains, in the right order

### 1. Restore and verify the access needed for real work

This restored sandbox has no managed GitHub/private-vault, Cloudflare, Supabase database or Turso authentication. Public repository fetch works; public API access is not private database or write access.

Restore **minimum necessary managed access**, initially read-only where possible, for:

- Private archives, immutable source plans/history and existing import ledgers.
- Current authoritative database state and quota/provider management.
- Read-only comparison snapshots from the other providers.
- Authenticated source push/CI and private backup preservation before later approved writes.

Never add tokens, connection passwords, private projections or row-level evidence to this public repository, report, preview or continuation archive.

### 2. Reconcile archives and collector state before fetching anything again

The saved collection queue contains pending/held states, but those are historical observations. A saved `pending` value does not prove a page is still uncollected; the archive/catalog may already contain it. The saved collection-control `paused:false` value also does not establish current collector activity.

Reconcile source URL/profile keys, content digests, extraction versions, actual archive availability and observation/as-of dates. Reuse existing archived evidence where it answers the question. Only then fetch a bounded set of genuinely missing/stale **permitted** public pages.

Respect robots restrictions, terms and human-data privacy; the recorded Asbdavani `/api` restriction must not be bypassed. Do not restart duplicate scrapers or scrape private owner/contact data merely because an old human-profile queue exists.

### 3. Prepare a genuinely incremental annotation batch

The completed first-batch operator assumed empty target tables. Those tables now contain the imported facts. It must not be replayed.

A new preflight, `tools/plan_source_increment.py`, now:

- Requires recent explicit UTC receipts for primary/secondary visibility, target baseline and source-payload recheck; rejects stale, future or naive timestamps and altered payload hashes.
- Pins the documented provider roles and exact candidate target scope; rejects duplicate/conflicting state/baseline rows.
- Skips exact already-present observations with the same admitted linkage basis.
- Holds changed values, dates, sources, mismatched linkage and orphan history rather than overwriting, re-dating or repairing identity implicitly.
- Excludes unavailable/missing horses, name-only/unreviewed links and every nonallowlisted canonical field.
- Collapses identical candidates and stops conflicting candidates rather than choosing a plausible or newer-looking winner.
- Caps inputs at five megabytes/1,000 observations, emits aggregate stdout only, creates private output files exclusively with mode 0600, refuses public-repository output and existing-plan overwrites, and checks workspace output headroom.
- Emits **no SQL, apply command or canonical mutation authorization**. Its output always says latest/complete data is not certified.

The source fields remain only `country_as_published`, `use_as_published`, `province_as_published`. A linkage category is an assertion requiring protected supporting evidence, not a substitute for that evidence. Recent database-payload rechecking does not prove the original source observation is recent.

**Actual data-plan status:** none prepared; private inputs are unavailable. The tool was tested on synthetic fixtures only. An authenticated operator still needs a private prewrite backup, fresh write-boundary source/target/basis/visibility checks, actual index/trigger-inclusive quota budget, a rehearsed guarded insert-only incremental operator and exact readback. The preflight provides no distributed cross-provider transaction or automatic authorization.

[Operating guide](../../operations/INCREMENTAL-SOURCE-PREFLIGHT.md).

### 4. Resolve canonical conflicts through evidence, not guesswork

The saved conflict investigation classified the 1,123 historical availability cases as 14 dual-identifier review cases, 1,028 historical-merge review cases and 81 visibility/target-chain cases. These remain review categories, not approved merges.

Other recorded issues include missing parent values, two differing nonempty maternal claims, birth-year/calendar disagreements and 1,025 Turso-only IDs. Many proposed parent fills came from older name-based enrichment, so a nonempty secondary field is not automatically a correction.

Use fresh protected-reference manifests, independent identity/source evidence, permissions and reversible versioned merge/change workflows. Preserve unresolved cases where evidence remains ambiguous. A public page corroborating a maternal name is not DNA proof or an automatic identity decision.

### 5. Make time-varying data and derived datasets explicit

Career/results, visibility, ownership and other changing fields need an observation/as-of basis, not silent preference for the biggest number or newest import. The existing `career_as_of` / `career_basis` compatibility work remains unfinished; never lower verified career totals from an older scrape snapshot.

Analytics, search content, people and quality need audience/input-revision coverage and independent content verification. Search-row parity and `searchReady:true` are population checks, not content proof. Do not remove analytics guards to make a dashboard look finished.

The local quality/metadata trust fix remains unshipped. Its metadata exact-fallback batch needs explicit quota/capacity approval or a separately certified read model before production deployment. The Persian dark atlas can be split into an independent release if that is the safer sequencing.

### 6. Update replicas only after authority and scope are established

D1 is the currently publicly reported primary. Do not switch provider modes or make three databases identical just because they disagree. Differences can be intentional privacy/lifecycle decisions, old merges, provider-specific models or stale derived content.

After approved canonical changes, propagate only the correct reviewed projection to intended replicas using explicit watermarks, schema versions, idempotency and content checks. Never copy private tables into public models, resurrect withdrawn records, replace primary records from name-based matches or promote an old replica solely because it has more rows.

## What “fixing with logic” can safely do

Logic is useful for **detecting and prioritizing**:

- Impossible/malformed dates, ambiguous calendars and inconsistent observation chronology.
- Self-parent references, pedigree cycles and broken references.
- Conflicting identifiers, orphan source annotations and contradictory lifecycle state.
- Duplicate import fingerprints and stale derived-state claims.

It cannot by itself determine the true missing parent, correct disputed birth year, intended withdrawal state, biological parentage or which similar name denotes the same horse. Even normalization should preserve the original source value and distinguish derived search normalization from canonical identity editing.

Unambiguous mechanical repairs still need bounded scope, before/after evidence, tests and reversible execution. This batch performed no such canonical repair because current private state/evidence could not be inspected.

## Validation and changes in this checkpoint

- **16 new incremental-preflight tests passed**, including nonempty targets, exact skip, conflict/orphan holds, source chronology, visibility, linkage, unsafe IDs, duplicate/partial snapshots, stale/hash checks, private CLI permissions, aggregate-only output and overwrite refusal.
- **80 focused offline Python tests passed** including the prior 64 checks. This is not a full Node 24/Vitest/native/PostgreSQL/Chromium/build run.
- Public main fetched unchanged at `e74be7b…`; prior local hardening candidate `c380041…` remains unpushed. This checkpoint adds offline tools/tests/docs only; no runtime/data/schema/provider change.
- Prior two local executable-bit differences were preserved, not included in the checkpoint.
- No new production import, source scrape, canonical edit, mirror sync or collector restart. No private source candidate rows were downloaded or included in public artifacts.

The next substantive data action is **authenticated archive/ledger/current-state reconciliation**, followed by a reviewed bounded incremental batch—not replaying the first batch or blanket synchronizing all providers.
