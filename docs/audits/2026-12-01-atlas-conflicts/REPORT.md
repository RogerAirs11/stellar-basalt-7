# Conflict investigation and database atlas — 1 December 2026

Checkpoint: runtime tests/deployment pending; no canonical mutations or new quality-queue writes yet.

## Important new evidence

All **1,123** D1-public/Supabase-unavailable IDs occur as losers in preserved historical merge logs, not an unexplained mass disappearance. Of these, 96 trace to turn26,1,019to turn28 and8to turn29. The old worklog explicitly records a D1 mirror stopped by quota exhaustion while Supabase/Turso progressed.

Historical merges are not automatically correct: the same worklog records bulk chip mis-entry and later chip repairs. A new offline classifier compares current D1/Supabase pairs, not timestamps or names alone. Results:14dual-identifier review proposals,1,028historical-merge reviews,81target-visibility/chaining reviews. All remain review proposals, not authorized merge decisions. Existing guarded merge preview/reference/consent/invariant checks must not be bypassed.

New online source search identified official SBAIR/FEIRI studbook PDFs and the WAHO country report. Current fetches were blocked by a suspended FEIRI host and a WAHO server error. Search snippets and plausible birth dates are not enough to edit a horse. No restricted API scraper was restarted.

## Unlisted scientific schema reference

Intended URL: `/research/database-atlas`. A shareable structural reference, not a secret administration interface. Includes186application tables,2,128columns and253declared FK column links across9subject domains. Domain/column search, incoming/outgoing relationships, keys/indexes, selected relationship diagram, JSON/CSV downloads, print styling, methodology/limitations and structural fingerprint.

Only offline, reviewed metadata is bundled. No row values, credential values, database console, dynamic introspection or live database queries. Provider/test internals and FTS shadow objects are excluded explicitly; views/triggers are out of scope. No main-menu link; noindex/nofollow/noarchive headers. An unlisted URL is NOT authentication.

Runtime/browser test receipts and any bounded quality-queue import will be added after verification. The sandbox remains below120MB; dependencies/builds run remotely.

## Verified review-queue improvement

Added **1,123 open warning findings and 1,123 detected events** to the existing, permission-gated admin quality queue. Each includes exact dated source-log references, pair comparison flags and an explicit warning that it is not an approved canonical change. Prewrite private backup and postwrite exact readback are verified;7,919D1writes below10,000budget. [Receipt](quality-review-receipt.json). No canonical horse rows, consent records, merges or lifecycle states were altered. Resolution must use the existing fresh-preview, permission/manifest/invariant-guarded merge workflow—not the historical bulk scripts.

The HTTP WAHO country page was subsequently accessible and describes the studbook authority's use of DNA parent verification; that is a population-level process statement, not proof for any disputed animal. [1](http://www.waho.org/iran/) The official FEIRI PDF URL still returned the hosting suspension page. A public HorseTelex profile was inspected as a source-discovery example, not promoted through a name-only join. [1](https://www.horsetelex.com/horses/pedigree/267441/alme-l)

## More precise parent/date assessment

The saved D1/Supabase comparison is not thousands of opposing nonempty parent claims:
- Sire differences:4,372secondary-only fills,203primary-only fills,26historical-merge-equivalent targets; no other differing nonempty targets after tracing those historical mappings.
- Dam differences:4,407secondary-only fills,204primary-only fills,158historical-merge-equivalent targets, and **two** remaining differing nonempty targets.
- Birth years:112primary values missing in secondary and99differing nonempty values. Calendar/precision/source review remains mandatory; do not automatically repeat old “junk year” cleanup rules.
- All1,025Turso-only IDs report source origin `sheyhe`; that is source-declared metadata, not permission to reinsert records missing from both other providers.

Read-only online checks followed the two linked child pages and their mother pages. Both name the current D1 mother rather than the secondary alternative: [Lion Bangali](https://www.sheyhe.com/horses/pedigree/lion-bangali), [Asvadeh](https://www.sheyhe.com/horses/pedigree/asvadeh), [Romina](https://www.sheyhe.com/horses/pedigree/romina-2), [Dahmeh](https://www.sheyhe.com/horses/pedigree/dahmeh). The maternal profiles match stored identifiers, but only one child has a matching stored identifier; the other relies on an existing reviewed source-reference link. This is **limited source corroboration, not DNA proof or independent identity confirmation for both children**. Accordingly, no D1 overwrite is justified, no secondary provider was silently edited and no finding was falsely closed. Two additional open maternal-review findings/events preserve this evidence in the admin queue.

The four fetch_page responses succeeded; direct sandbox raw-HTML archival failed TLS. The private receipt therefore preserves a structured factual transcription and explicitly does **not** claim an original-byte source hash. [Source comparison receipt](live-maternal-retention-receipt.json) · [Two review findings](maternal-review-queue-receipt.json) · [Parent/date breakdown](parent-date-drift-classification.json) · [Turso-only origin](turso-only-origin-summary.json).

## Candidate verification

Final candidate73f185423bb47d7dfa2c6754784f55b65fab35fd: fullCI46643315146SUCCESS; dedicated browser/route/DOM checks46643315074SUCCESS. Desktop/mobile screenshots inspected; strict same-origin CSP, CSV export, navigation, no horizontal overflow and zero browser errors verified. First candidate failures were test harness issues (DOM type declaration, missing jsdom rather than installed happy-dom, and default Vitest CSS stubbing) plus unsupported latest Ubuntu browser runner; corrected without weakening product permissions. Main CI/deployment independently repeat the full release gates; final deployment receipt follows.
