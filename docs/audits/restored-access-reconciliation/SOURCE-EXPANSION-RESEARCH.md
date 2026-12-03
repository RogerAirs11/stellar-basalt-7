# Source expansion: WAHO Iranian Arabian records

**Work completed:** narrow web-source review and bounded read-only cross-check against production D1. No bulk scrape, source import, database write, or field correction.

## Why start here?

The World Arabian Horse Organization (WAHO) is the international organization that recognizes the Iranian Arabian Stud Book Authority. Its public Iranian Trophy profiles carry identifiable, attributable horse facts (name, year, colour, parents, award, sometimes breeder/owner/strain). This gives us a useful small, independent cross-check before asking for a proper current studbook source. It is not a substitute for the registrar's underlying record.

## Public-source facts cross-checked

| Horse | WAHO page says | D1 exact-name candidate | Result |
|---|---|---|---|
| Leis Toyleh | 2011 bay stallion; sire Zolfaghar Bezhadi; dam Hobabeh Mojadami; Iran's 2024 WAHO Trophy | One D1 row; year and colour match; both parent records are linked, with display-name spelling/transliteration variants | Strong candidate identity; not a correction. Confirm canonical parent identity against the studbook, not display-name matching. |
| Chafiyeh | 2000 grey mare; Hoom Hosseini II / Saadeh Torfayeh; 2023 Trophy | One D1 row; year, colour and both parent display names match | Corroborates the candidate's selected existing fields; no missing record detected. |
| Yafteh | WAHO's 2010 Trophy material calls him a chestnut stallion born 1992 by Fakeh out of Bazyafteh; an older passage says he was 20 in 2012 | One D1 row; name, colour and both parents match, but D1 birth year is 1993 | **Hold for registrar confirmation.** D1 `data_origin` is null, row version is 1 and no matching `audit_events` row was found. Two WAHO statements support 1992, but they may share a transcription and are not independent studbook copies. A follow-up exact-ID read-only check in Supabase and canonical Turso also returns 1993 (one row each; three rows read and zero written per provider). Supabase attributes its row to `original_import:horse-allll.xlsx/2026-08-24`; canonical Turso has null `data_origin`. D1 and Turso are not independent votes, and the spreadsheet lineage does not establish a primary source. The minimal comparison was saved privately in the owner-controlled vault. No automatic overwrite. |

The D1 lookup returned one case-insensitive exact name match for each of the three source names, among the returned result set. It was a **bounded name search, not a global uniqueness proof**. Query receipts measured 40 D1 rows read and zero rows written. The private exact comparison is stored in the owner-controlled vault, not here.

### Terminology caution

WAHO labels these mature horses “stallion” or “mare,” whereas the D1 `sex_desc` display says “Colt” or “Filly.” Do not change sex or infer a biological sex conflict until the source schema's controlled vocabulary and meaning of `sex_desc` are checked. An individual's state as a breeding stallion/mare may differ from a birth-sex/category field.

## Sources reviewed

- WAHO, [Leis Toyleh — 2024 Iran Trophy profile](https://www.waho.org/leis-toyleh-2024-waho-trophy-winner-iran/), conference-report/profile text also surfaced on the official WAHO Iran page. Search result indexed 2025.
- WAHO, [Chafiyeh — 2023 Iran Trophy profile](https://www.waho.org/chafiyeh-2023-waho-trophy-winner-iran/), indexed 2025.
- WAHO, [2010 Trophy winners](https://www.waho.org/category/waho-2010-trophy-winners/) and [Iran member report](https://www.waho.org/iran/), both report Yafteh as 1992; the Iran report additionally states he was 20 in 2012.
- WAHO, [Iran 2025 conference member report](https://www.waho.org/iran/) says Volume IX (2019–2020 births) had recently been published, and the next Arabian studbook was expected to cover births 2021–2023 and be published “shortly.” Search indexing surfaced the official FEIRI-hosted Volume IX PDF (`http://feiri.ir/wp-content/uploads/UpLoaded/Files/XOPNAAIEYY.pdf`) and its foreword confirms the 2019–2020 scope. Direct retrieval of that official file currently returns an “Account Suspended” hosting page over both HTTP and HTTPS; no PDF was downloaded or saved. Volume IX therefore does **not** answer whether the 2021–2023 volume has since been published. As of December 2026, that later volume's status remains unverified.
- WAHO, [Registering Authority members](http://www.waho.org/list-of-registering-authority-members/), identifies the Iranian Arabian Stud Book Authority within FEIRI and publishes registry contacts. A direct authoritative current export should be requested from the current registrar.
- The International Caspian Society's public [ICSB page](https://caspianhorses.org/ics-studbook/) explicitly restricts reproducing or electronically storing the studbook without permission. **Do not scrape/copy that studbook** absent written permission/license. A public fact search result is not a license to mirror a database.

## Safe next move

1. Ask the Iranian Stud Book Authority/FEIRI for the latest issued Arabian volume (including addenda/corrections), a machine-readable extract if available, the field definitions, source date, update/correction policy, and written permission for the precise intended internal storage and any public display/reuse.
2. Separately ask the International Caspian Society and Iranian Caspian authority for permitted current registry exports; do not copy ICSB content while permission is absent.
3. Request/update comparable sources for Turkmen and Dareshuri only from their actual registering authorities; keep competition results, breed membership, ownership and pedigree as distinct assertions.
4. When an authorized source arrives, ingest it first as a **private, immutable source snapshot**, hash it, map issuer identifiers/UELN/chip IDs, and reconcile by stable identifiers + pedigree evidence. Name-only fuzzy matches remain review-only.
5. For Yafteh, retain the 1992 vs 1993 conflict as a private review item pending direct registrar/studbook verification. Then use the site's standard review/change-request route, not an ad-hoc database update, and record evidence and an audit trail.

No correspondence was sent. No full WAHO page, image or copyrighted studbook was stored or republished. No source-derived field was imported or corrected.