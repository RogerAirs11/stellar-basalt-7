# Racing, Records & Multilingual Terminology Audit — December 2026

**Branch:** `fix/racing-terminology-and-records`  
**Pull Request:** [#27](https://github.com/RogerAirs11/stellar-basalt-7/pull/27)  
**Scope:** End-to-end audit of horse racing / competition records, data quality, live API vs. sister sites (`asbdavani.app`, `sheyhe.com`, `feiorg.ir`, `feiri.ir`, Racing Post, Equibase, FEI Database, ECAHO), and a triple-pass ("OCD pass") terminology & translation sweep across **all 4 languages** (`en`, `fa`, `ar`, `fr`), **all 6 frontends** (Heritage, Modern Horse, EquiData Elite, Federation Classic, Retro Astra, `standalone-frontends/classic-v1.4`), and **backend API modules**.

---

## 1. Branch & Merge Verification (Completed)

- Verified `main` (`992a318`) already contains PR #25, PR #26, and all commits from PR #24 (`review/investor-brief-dec-2026`, zero diff against `main`).
- Closed draft PR #2 and PR #3 were previously superseded/rejected; `integration/v3-1-patch02` is older than `main`.
- No unmerged feature commits remained outside `main` before branching `fix/racing-terminology-and-records`.

---

## 2. Completed Fixes

### Pass 1 & Pass 2 — Racing Presentation, API & Persian Standards (PR #27, commit `c9bef1c`)

- **Shared terminology module (`src/frontend-kit/racingLabels.ts`):** Single bilingual source of truth for disciplines, event tiers, statuses, seasons, bloodlines (including upstream typo `THORUGHBREAD`), Arabian lineages (`KHALES`, `YEK_SAR`, `DO_SAR`), age classes, all 10 live `condition_type` enums (including upstream typo `RESTRIKATED`), location normalization (`آق‌ قلا` → `آق‌قلا`), `week_name` fallback parser (`"هفته 2 گنبدکاووس 1405"`), and prize formatting in **Tomans** (verified against live Aq Qala week 2 1405 cards — NOT Rials).
- **Finish-time parsing bug fix (`src/frontend-kit/racingPresentation.ts`):** Updated `formatFinishTime()` to handle both `scrape:asbdavani.app/YYYY-MM` and `asbdavani:YYYY-MM-DD` source strings. Added `isPendingResult()`, `raceBadges()`, and `racePrizeSummary()`.
- **API enhancements (`src/api/modules/racing.ts`, `src/contracts/platform.ts`, `src/frontend-kit/platformClient.ts`):**
  - Additive `finalized_starts` and `pending_entries` summary fields.
  - Joined race metadata onto horse racing results.
  - Optional archive filters: `status`, `blood`, `breed`, `age_class`, `condition_type`, `distance_m`.
  - Updated `RACING_IDENTITY_CROSSWALK_NOTE` honestly (discloses historical name + birth-year matching).
- **Racing record & archive UI (`src/frontend-kit/RacingRecord.tsx`, `racing-record.css`, `src/donor-apps/modern-horse/src/RaceArchive.tsx`):**
  - Separated pending / `PUBLISHING` / non-runner entries from confirmed starts.
  - Replaced misleading `0 طول اسب` on rank 1 with `پیشتاز / برنده`.
  - Added `وزن لوازم` (`tools_weight`), `RacePrizeTable` (Tomans), status/bloodline/breed/condition badges, and compact archive filters.
- **Cross-frontend terminology cleanup:**
  - `src/api/modules/registryExtras.ts`: fixed `قائل اصلی` → `تیره اصلی` (2×).
  - `Modern Horse` (`SportPage.tsx`, `HorseTabs.tsx`, `HorseDetail.tsx`, `Sport.tsx`, `data.ts`, `records.ts`, `sport-data.ts`): `شرکت‌ها` → `استارت‌ها`, `قهرمانی در نما` → `مقام اول در نما`, `مسابقه` → `کورس`, `m` → `متر`, `هیپودروم اصفهان` → `مجموعه سوارکاری اصفهان`, shared `freestyle` & discipline labels.
  - `Heritage` (`CompetitionsPage.tsx`, `HorseModulesPanels.tsx`, `src/web/main.tsx`): shared discipline/tier labels (`پرش با اسب`, `جشنواره زیبایی (هالتر)`), honest racing tooltip.
  - `EquiData Elite` (`recordModules.tsx`): `شروعها` → `استارت‌ها`, `ماژول‌های رکورد` → `سوابق تکمیلی`.
  - `Federation Classic` (`recordModules.tsx`): `سامانه ثبت مرجع` → `دفتر ثبت ملی`.
  - `Retro Astra` (`messages.ts`, `ReadDesks.tsx`): `شرکت` / `کل شرکت‌ها` / `برد / شرکت` → `استارت` / `کل استارت‌ها` / `پیروزی / استارت`, `تبارنامهی` → `تبارنامه‌ای`, fixed `showing`/`other` keys.
- Rebuilt `public/f/modern-horse/` via `npm run build:donor`.

### Pass 3 — Triple-Check OCD Multilingual & Dictionary Audit (This Commit)

1. **Core dictionary regression fix (`src/shared/uiCopy.fr.json` & `src/shared/uiCopy.ar.json`):**
   - Restored **32 missing keys** introduced by PR #27 label updates (`Horse racing`, `Beauty show (halter)`, `Polo`, `Result detail`, `Racing record`, `Confirmed starts`, `Pending / unresulted`, `Pending results or non-runners`, `Pending result`, `Tack / tools weight`, `Gap behind winner (dL)`, `Winner`, `Prize breakdown`, `All tracks`, `All bloodlines`, `All distances`, `All statuses`, `Saddlecloth No.`, `Entry rating (IOR)`, `Assigned weight`, `Carried weight`, `Jockey`, `Owner at the race`, `Owner on the racecard`, `Recorded time`, `Did not start`, `Result not confirmed`, `No placing recorded`, `Race meeting`, `Class / conditions`, `Race card`, `Racing archive`) plus 17 supporting racing/track/unit keys (`All races`, `Filter races`, `Track`, `Bloodline`, `Distance`, `Wins`, `Starts`, `starters`, `entries`, `lengths`, `kg`, `m`, and Iranian tracks).
2. **Standard English spelling fix for Thoroughbred (`racingLabels.ts` + `src/api/modules/racing.ts`):**
   - Added correctly spelled `THOROUGHBRED` alongside upstream typos `THOROUGHBREAD` and `THORUGHBREAD` in both UI label resolution and the backend SQL `?blood=` filter.
3. **Coat color & breed terminology fixes (`src/frontend-kit/registryEncoding.ts`):**
   - Arabic: `Bay` (`كهر` → `كميت`), `Dark bay` (`كهر داكن` → `كميت داكن`), `Bay → grey` (`كهر إلى رمادي` → `كميت إلى رمادي`), `Chestnut` (`كستنائي` → `أشقر`), `Dark chestnut` (`كستنائي داكن` → `أشقر داكن`), `Chestnut → grey` (`كستنائي إلى رمادي` → `أشقر إلى رمادي`), `Roan` (`أبلق` → `روان`), `Skewbald` (`مرقش` → `أبلق`), `Legally Imported` (`مستورد قانونيا` → `مستورد قانونيًا`).
   - French: `Dun` (`Isabelle` → `Dun`), `Buckskin` (`Bai dun` → `Isabelle`), `Roan` (`Aubère` → `Rouan`), `Thoroughbred` (`Pur sang` → `Pur-sang`).
   - English: `Skewbald` → `Pinto / Skewbald`.
   - Persian: `Kurdish` (`کردی` → `کُرد`), `Caspian` (`کاسپین` → `کاسپین (خزری)`).
4. **Arabic frontend dictionary grammar & domain fixes:**
   - `equidata-elite/arabicCopy.json`: `كل الشعب الرئيسية` → `كل الأرسان الرئيسية`, `الشعبة الفرعية` → `الرسن الفرعي`.
   - `fei-classic/arabicCopy.json`: `أعلى الشعب الرئيسية` → `أعلى الأرسان الرئيسية`, `المواليد المسجّلون` → `النسل المسجّل`, `الأجداد المسجّلون المشتركون` → `الأجداد المسجّلة المشتركة`.
   - `retro-astra/transplant/i18n/arabicInline.json`: `الشعب الرئيسية` → `الأرسان الرئيسية`, `المواليد المسجّلون` → `النسل المسجّل`.
   - `retro-astra/transplant/i18n/arabicMessages.json`: `لحصان كهر` → `لحصان كميت`.
   - `src/shared/uiCopy.ar.json`: `Main strain` → `الرسن الرئيسي`.
5. **Remaining Persian copy, ZWNJ, and equine-standard fixes across all frontends:**
   - `HorseDetail.tsx:303`: `tx('Wins', 'قهرمانی')` → `tx('Wins', 'مقام اول')`.
   - `RaceArchive.tsx:65`: `نژاد / گروه خونی` → `نژاد / گروه نژادی`.
   - `سامانه ثبت مرجع` → `دفتر ثبت ملی` in `equidata-elite/pages.tsx`, `fei-classic/FeiLogo.tsx`, `fei-classic/entry.tsx`.
   - `ماژول‌های رکورد` → `سوابق تکمیلی` in `equidata-elite/recordModules.tsx`, `fei-classic/recordModules.tsx`.
   - `به صورت` → `به‌صورت` in `RacingRecord.tsx`, `src/web/i18n.tsx`.
   - `تولیدکننده` → `پرورش‌دهنده` in `AdminStudioPage.tsx`, `NationalSearch.tsx`, `RegisterWizard.tsx`, `role.tsx`.
   - `شماره یول یکتا` → `شماره UELN یکتا` in `SourceNotes.tsx`.
   - Standardized horse progeny labels `فرزند` / `فرزندان` → `کره` / `کره‌ها` (and `پسر`/`دختر` → `کره نر`/`کره ماده` in generation interval charts) across `i18n.tsx`, `SourceNotes.tsx`, `analysisLocale.ts`, `equidata-elite`, `fei-classic`, `retro-astra`, `heritage`, and `modern-horse/src/records.ts`.
   - Added `Horse racing`, `Beauty show (halter)`, `Polo`, `Result detail` to `standalone-frontends/classic-v1.4/public/ui/service-domain.js`.
6. **Note on intentionally preserved standard terms:**
   - `تلف‌شده` (Persian) and `نافق` (Arabic) are official Iranian/Arabic veterinary registry terms for a deceased horse and are consistent across all frontends.
   - `قهرمانی` in `data.ts`, `people.ts`, `records.ts`, `sport-data.ts`, and `mockPlatformClient.ts` refers to *championship* (`مسابقات قهرمانی ملی`), not individual race wins.
   - `src/research/atlas*` keeps technical FK-graph phrasing (`والد–فرزند`) intentionally because it describes database foreign keys, not equine progeny.

---

## 3. Sister-Site & International Benchmark

| Capability | `asbdavani.app` / `sheyhe.com` | Racing Post / Equibase | FEI / ECAHO | Stellar Basalt (after PR #27) |
|---|---|---|---|---|
| **Separate confirmed starts vs. pending/non-runners** | Yes (card vs. final result) | Yes | Yes | **Yes** (fixed in PR #27) |
| **Aligned desktop racecard table** | Yes | Yes | Yes | **Gap (P2)** — currently card layout |
| **Week / meeting hierarchy (`Track → Season → Week → Round 1–8`)** | Yes | Yes | Yes (Event → Class) | **Gap (P2)** — flat archive list |
| **Track going/surface, draw gate (`دپار`), start time, per-finish earnings** | Partial (gate & start time) | Yes | N/A | **Gap (P2)** — schema additions needed |
| **Race replay video link (`media`), clickable jockey/trainer/sire/dam** | Yes (`media`, profiles) | Yes | Yes | **Gap (P2)** — fields exist in DB/API |
| **Distance-split ratings (`ior_1000`, `ior_1200`, `ior_mile`)** | Partial | Yes (OR/TS/RPR) | N/A | **Gap (P2)** — 18,690 profiles unused |
| **Jumping / Endurance / Dressage / ECAHO 5×20 scorecards** | N/A | N/A | Yes | **Gap (P2)** — currently generic result rows |
| **Prize breakdown in Tomans** | Yes | Yes (currency) | Yes | **Yes** (fixed in PR #27) |
| **4-language (`en`/`fa`/`ar`/`fr`) equine terminology parity** | FA only | EN only | EN/FR | **Yes** (fixed in Pass 3) |

---

## 4. Prioritized Remaining TODOs

### P0 — Deployment & Data Hygiene (Immediate)
- [ ] **Merge PR #27** and **redeploy Cloudflare Worker `asb-ir`** (live Worker currently serves an older build missing `week_number`, `week_name`, `race_name`, `condition_name`).
- [ ] **Close redundant open PR #24** (`review/investor-brief-dec-2026`, zero diff against `main`).
- [ ] **Backfill NULL metadata columns** on `asbdavani:2026-12-03` racing rows (`location`, `week_number`, `season`, `round_no`, `distance_m`, `blood`, `breed`, `age_class`, `condition_type`, `prizes`, `rider_name`).

### P1 — Data Quality & Pre-existing Repo Checks
- [ ] **Quarantine or replace all 48 `demo` rows** in `competitions` (contains `"جشنواره قائل‌های اصیل"`, `"میدان champions بین‌المللی کیش"`, `"انجمن اسبکرد ایران"`, `"اسبدوانی"`, mixed `۱۴۰۴`/`1399`, and Persian inside `name_latin`).
- [ ] **Audit the 8,355 name-matched links** in Turso `horse_racing_stats` (`name+year`: 8,020; `name+year±1`: 242; `name-unique`: 66; `name+year+sex`: 19; `name+year±1(ambig)`: 8) — flag or review the 8 ambiguous + 242 ±1-year matches.
- [ ] **Fix poor Latin transliteration** (`Riu Fukus` for `ریو فوکوس` and audit similar auto-transliterated names).
- [ ] **Review editorial seed script copy** (`scripts/t33-new-articles.mjs:604` — `"مادیان کاسپین با فالش"` should be `"با کره‌اش"`).
- [ ] **Fix pre-existing `validate:frontends` errors** (4 forbidden cross-module imports: `PedigreeWheel`, `routes`).
- [ ] **Fix pre-existing `validate:platform` errors** (`microchip_no` allowlist leak, raw `/api/` call in `AdminStudioPage.tsx`).

### P2 — Product Parity & Schema Upgrades (Sister-Site / Global Standard)
- [ ] **Desktop aligned racecard table** in `RaceArchive` / `RacingRecord` (preserve cards on mobile).
- [ ] **Meeting/week grouping** (`Track → Season → Week → Round 1–8`) in Racing Archive.
- [ ] **Expose existing DB/API fields** on horse & race views:
  - `media` race replay video link.
  - `sire_name`, `dam_name`, `horse_sex`, `horse_birthdate`, `horse_starts`, `horse_p1/2/3`.
  - Clickable profile links for `rider_id`, `coach_id`, `sire_id`, `dam_id`.
  - Distance-split ratings `ior_1000`, `ior_1200`, `ior_mile` (18,690 profiles).
- [ ] **Schema additions** for horse racing:
  - `draw_gate` (شماره دپار / استارت‌باکس — distinct from saddlecloth number).
  - Track surface & going (نوع و وضعیت پیست: خاکی خشک/مرطوب/سنگین و ...).
  - Official race start time (ساعت شروع کورس).
  - Per-finish prize earnings earned by each runner.
- [ ] **Discipline-specific result structures & FEIRI data ingestion:**
  - **Show jumping (`پرش با اسب`):** fence height, R1 / jump-off faults & time, statuses `RET`/`EL`/`WD`.
  - **Endurance (`استقامت`):** loop breakdown, vet-gate pulse & recovery time, average speed, statuses `Q`/`FT`/`DSQ`.
  - **Dressage (`درساژ`):** test name, raw points, percentage (`%`).
  - **Arabian Beauty Show / ECAHO (`جشنواره زیبایی`):** 5×20 scorecard (Type, Head & Neck, Body & Topline, Legs, Movement), individual judge columns, handler, `خالص ایرانی` vs. `خون وارداتی` classes, Champion/Reserve titles.
- [ ] **Expand `racingLabels.ts` to 4 locales** (`en`, `fa`, `ar`, `fr`) directly so racing badges/filters translate natively in AR/FR without falling back through English.

---

## 5. Pass 4 — Full Execution of Code, Validator, UI & Schema Upgrades (Completed)

- [x] **Fixed all `validate:frontends` errors (4 → 0):** exported `PedigreeWheel` from `src/frontend-kit/index.ts` and updated cross-module imports in EquiData Elite, Federation Classic, Modern Horse (`handover.ts`), and Retro Astra (`Pedigree.tsx`).
- [x] **Fixed all `validate:platform` errors (2 → 0):** replaced raw `fetch("/api/health")` in `AdminStudioPage.tsx` with `platform.health()`; aligned `tools/validate-platform-contract.mjs` with the R151 owner directive (`microchip_no` opt-in in `PUBLIC_HORSE_FIELDS`, still forbidden in public presentation descriptors).
- [x] **Fixed editorial seed typos in `scripts/t33-new-articles.mjs`:** `مادیان کاسپین با فالش` → `با کره‌اش`, `وخبوة` → `ومشية`, `قيادة العربات` → `الترويض`.
- [x] **Upgraded `src/frontend-kit/racingLabels.ts` natively to 4 locales (`en`, `fa`, `ar`, `fr`):** disciplines, tiers, statuses, seasons, bloodlines, lineages, age classes, condition types, surfaces, going, runner sex, Iranian tracks, and Toman formatting.
- [x] **Upgraded `RacingRecord.tsx`, `racing-record.css` & `racingPresentation.ts`:**
  - Responsive **aligned desktop racecard table** (`>= 64rem`) + accessible mobile card layout.
  - Exposed existing DB/API runner metadata (`sire_name × dam_name`, `horse_sex` + birth year, career form `horse_starts: p1-p2-p3`) plus optional `draw_gate`, `prize_earned`, and validated `https://` `media_url` replay links.
  - Native 4-locale copy (`en`, `fa`, `ar`, `fr`).
- [x] **Upgraded `RaceArchive.tsx`:** Meeting/week grouping (`Track → Season → Week → Round`), round sorting, Arabian lineage filter (`KHALES`/`YEK_SAR`/`DO_SAR`), class/condition filter, and `decided_count` status display.
- [x] **Added additive migration `migrations/0130_racing_and_discipline_standards.sql`** (`surface`, `going`, `start_time`, `draw_gate`, `prize_earned`, `media_url`, `discipline_details_json`) and matching optional TypeScript interfaces in `src/contracts/platform.ts` (`JumpingResultDetails`, `EnduranceResultDetails`, `DressageResultDetails`, `HalterShowScorecard`).
- [x] **Created safe dry-run audit & backfill generator `scripts/backfill-racing-metadata-and-audit.mjs`** and executed it against live `asb-ir` (inspected 200 recent racing rows → generated **126 dry-run `UPDATE` statements** in `docs/audits/racing-backfill-dryrun-2026-12.sql`; flagged **48/48 demo `competitions` rows** with concrete defects).
- [x] **Verified all checks pass:** `vitest` (24/24), `tsc` (frontend-kit + main, 0 errors), `validate:language`, `validate:syntax`, `validate:frontends`, `validate:platform`, and `npm run build:donor`.

### Remaining Operations Requiring Approved Production Window / External Data
- Apply `migrations/0130_racing_and_discipline_standards.sql` to production DB under an approved maintenance window (then add those optional columns to `RACE_COLUMNS`/`RESULT_COLUMNS` in `src/api/modules/racing.ts`).
- Review & execute `docs/audits/racing-backfill-dryrun-2026-12.sql` (plus extend offset beyond 200 rows if needed for full historical backfill).
- Quarantine/replace the 48 flagged `demo` `competitions` rows with verified FEIRI data.
- Audit the 8,355 name-matched links in Turso `horse_racing_stats` (direct Turso database JWT token needed — the API token in credentials returned 401 on the SQL pipeline endpoint).
