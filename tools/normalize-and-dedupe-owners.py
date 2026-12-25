#!/usr/bin/env python3
"""
Lossless, reversible owner/people normalization, exact deduplication,
joint-owner splitting, co-owner linking, and order resequencing for Horse-DB.

Dry-run by default. Pass --apply to mutate live Supabase PostgreSQL.
Requires SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF env vars (no secrets stored).
"""
import argparse
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone

ORG_LATIN = re.compile(
    r"\b(stud|farm|club|stable|stables|ranch|center|centre|company|corp|inc|ltd|llc|nv|bv|group|bloodstock|arabians|thoroughbreds|association|federation|society|community|estate|family|breeding|foundation|academy|ministry|university|co\.?|& co)\b",
    re.I,
)
ORG_NATIVE = re.compile(
    r"(باشگاه|مزرعه|شرکت|انجمن|هیأت|هیات|فدراسیون|سازمان|گروه|مرکز|مجموعه|کشاورزی|پرورش|دامداری|تعاونی|بنیاد|خانواده|صنعت|بازرگانی|توسعه)"
)
ARABIC_RE = re.compile(r"[\u0600-\u06FF]")
LATIN_RE = re.compile(r"[A-Za-z]")
TRUNC_RE = re.compile(r"(\.\.\.|…|\u2026)")
SHARE_RE = re.compile(r"\(?\s*([0-9۰-۹٠-٩]+(?:[.,][0-9۰-۹٠-٩]+)?)\s*(?:%|٪)\s*\)?$")
HONORIFIC_RE = re.compile(r"^(mr|mrs|ms|miss|dr|prof|eng|sir|lady|sheikh|haj|haji)\.?$", re.I)


def to_ascii_digits(s: str) -> str:
    out = []
    for ch in s:
        o = ord(ch)
        if 0x06F0 <= o <= 0x06F9:
            out.append(str(o - 0x06F0))
        elif 0x0660 <= o <= 0x0669:
            out.append(str(o - 0x0660))
        else:
            out.append(ch)
    return "".join(out)


def clean_display(v):
    if v is None:
        return None
    s = (
        str(v)
        .replace("\u064A", "\u06CC")
        .replace("\u0649", "\u06CC")
        .replace("\u0643", "\u06A9")
        .replace("\u0640", "")
        .replace("\u00A0", " ")
    )
    s = re.sub(r"[\t\r\n]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s or None


def norm_key(v) -> str:
    s = clean_display(v)
    if not s:
        return ""
    s = to_ascii_digits(unicodedata.normalize("NFKC", s))
    return re.sub(r"\s+", " ", s).strip().lower()


def is_org(s) -> bool:
    s = (s or "").strip()
    return bool(s and (ORG_LATIN.search(s) or ORG_NATIVE.search(s)))


def extract_share(raw: str):
    t = raw.strip()
    m = SHARE_RE.search(t)
    if not m:
        return t, None
    try:
        num = float(to_ascii_digits(m.group(1)).replace(",", "."))
    except ValueError:
        return t, None
    if num <= 0 or num > 100:
        return t, None
    name = re.sub(r"[-–—:,]+$", "", t[: m.start()].strip()).strip()
    if not name:
        return t, None
    return name, round(num, 2)


def classify(latin, native):
    la = clean_display(latin) or ""
    na = clean_display(native) or ""
    primary = na if (na and ARABIC_RE.search(na)) else (la or na)
    if not primary:
        return ("single", [], "blank")
    if TRUNC_RE.search(primary):
        return (
            "co_owners_ambiguous",
            [{"name": primary, "share": None, "isOrg": is_org(primary)}],
            "truncated_source_text",
        )
    has_comma = bool(re.search(r"[,;،؛]", primary))
    has_joint = bool(re.search(r"\s(&|\+|/|و)\s", primary) or re.search(r"\s+and\s+", primary, re.I))
    if not has_comma and not has_joint:
        return ("single", [], "no_delimiter")
    if has_comma:
        parts = []
        for p in re.split(r"[,;،؛]+", primary):
            p = p.strip()
            if p:
                nm, sh = extract_share(p)
                parts.append({"name": nm, "share": sh, "isOrg": is_org(nm)})
        if len(parts) == 2 and sum(1 for x in parts if x["isOrg"]) == 1:
            return ("person_and_org", parts, "comma_person_and_org")
        return ("co_owners_ambiguous", parts, "comma_delimited_requires_review")

    raw_parts = [p.strip() for p in re.split(r"\s+(?:&|\+|/|و|and)\s+", primary, flags=re.I) if p.strip()]
    if len(raw_parts) < 2:
        return ("single", [], "single_after_split")
    if len(raw_parts) == 2 and re.search(r"\s/\s", primary):
        a_fa, b_fa = bool(ARABIC_RE.search(raw_parts[0])), bool(ARABIC_RE.search(raw_parts[1]))
        a_la, b_la = bool(LATIN_RE.search(raw_parts[0])), bool(LATIN_RE.search(raw_parts[1]))
        if (a_fa and not a_la and b_la and not b_fa) or (a_la and not a_fa and b_fa and not b_la):
            return (
                "co_owners_ambiguous",
                [{"name": p, "share": None, "isOrg": False} for p in raw_parts],
                "possible_bilingual_single_person",
            )
    if is_org(primary) or any(is_org(p) for p in raw_parts):
        return (
            "co_owners_ambiguous",
            [
                {"name": extract_share(p)[0], "share": extract_share(p)[1], "isOrg": is_org(extract_share(p)[0])}
                for p in raw_parts
            ],
            "contains_organization_keyword",
        )
    parsed = []
    for p in raw_parts:
        nm, sh = extract_share(p)
        parsed.append({"name": nm, "share": sh, "isOrg": False})

    if len(parsed) == 2 and re.search(r"\s(&|و)\s", primary):
        ft = parsed[0]["name"].split()
        st = parsed[1]["name"].split()
        if (
            len(ft) == 1
            and len(ft[0]) >= 2
            and not ft[0].endswith(".")
            and not HONORIFIC_RE.match(ft[0])
            and len(st) == 2
            and len(st[0]) >= 2
            and len(st[1]) >= 2
            and not st[0].endswith(".")
            and not st[1].endswith(".")
            and not HONORIFIC_RE.match(st[0])
        ):
            parsed[0]["name"] = f"{ft[0]} {st[1]}"

    all_full = True
    for p in parsed:
        nm = p["name"].strip()
        if len(nm) < 3 or TRUNC_RE.search(nm) or re.search(r"\d", nm) or re.search(r"[&,;؛،/+]", nm) or is_org(nm):
            all_full = False
            break
        toks = nm.split()
        if len(toks) < 2:
            all_full = False
            break
        if any(t.endswith(".") and (len(t) <= 2 or HONORIFIC_RE.match(t)) for t in toks):
            all_full = False
            break
        if any(len(t) == 1 for t in toks):
            all_full = False
            break
    ssum = sum(p["share"] for p in parsed if p["share"] is not None)
    if ssum > 100.001:
        return ("co_owners_ambiguous", parsed, "share_sum_exceeds_100")
    if not all_full:
        return ("co_owners_ambiguous", parsed, "incomplete_or_initial_token")
    keys = [norm_key(p["name"]) for p in parsed]
    if len(set(keys)) != len(keys):
        return ("co_owners_ambiguous", parsed, "duplicate_part_in_source")
    return ("co_owners_safe", parsed, "joint_people_verified")


def sql_lit(v) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return str(v)
    s = str(v).replace("'", "''")
    return f"'{s}'"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--batch-id", default="owner-cleanup-2026-12-25-v1")
    args = parser.parse_args()

    token = os.environ["SUPABASE_ACCESS_TOKEN"]
    ref = os.environ["SUPABASE_PROJECT_REF"]
    url = f"https://api.supabase.com/v1/projects/{ref}/database/query"

    def q(sql: str, retries: int = 3):
        for attempt in range(retries):
            req = urllib.request.Request(
                url,
                data=json.dumps({"query": sql}).encode(),
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                    "User-Agent": "curl/8.0",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=90) as r:
                    return json.loads(r.read())
            except urllib.error.HTTPError as e:
                body = e.read().decode("utf-8", "replace")
                if e.code in (429, 502, 503, 504) and attempt + 1 < retries:
                    time.sleep(2 * (attempt + 1))
                    continue
                raise RuntimeError(f"SQL HTTP {e.code}: {body[:600]}")

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    batch = args.batch_id
    mode = "APPLY" if args.apply else "DRY-RUN"
    print(f"[{mode}] batch={batch} ref={ref}")

    # Load baseline state
    people = q("""
      SELECT p.id, p.name_latin, p.name_native, p.data_origin, p.entity_type, p.external_ref,
             p.name_native_status, coalesce(hp.cnt, 0) AS link_count
      FROM public.people p
      LEFT JOIN (SELECT person_id, count(*) AS cnt FROM public.horse_people GROUP BY person_id) hp
        ON hp.person_id = p.id
      WHERE p.deleted_at IS NULL
      ORDER BY p.id;
    """)
    print(f"Loaded active people: {len(people)}")

    # Safety check: verify the 11 workflow tables referencing people(id) are still empty
    wf_counts = q("""
      SELECT
        (SELECT count(*) FROM public.directory_claims) +
        (SELECT count(*) FROM public.directory_profiles) +
        (SELECT count(*) FROM public.horse_claims) +
        (SELECT count(*) FROM public.horse_ownership_periods) +
        (SELECT count(*) FROM public.organization_official_appointments) +
        (SELECT count(*) FROM public.person_credentials) +
        (SELECT count(*) FROM public.provider_block_complaints) +
        (SELECT count(*) FROM public.service_provider_blocks) +
        (SELECT count(*) FROM public.service_request_blocks) +
        (SELECT count(*) FROM public.service_requests) +
        (SELECT count(*) FROM public.user_person_links) AS total_wf;
    """)[0]["total_wf"]
    if int(wf_counts) != 0:
        raise SystemExit(f"ABORT: workflow tables referencing people(id) are non-empty ({wf_counts}); manual mapping required.")

    # Phase A: Display cleanup (Yeh/Kaf/Tatweel/whitespace)
    clean_updates = []
    for p in people:
        nl = clean_display(p["name_latin"])
        nn = clean_display(p["name_native"])
        if nl != p["name_latin"] or nn != p["name_native"]:
            clean_updates.append((p, nl, nn))
    print(f"[Phase A] Display cleanup rows: {len(clean_updates)}")

    if args.apply and clean_updates:
        stmts = ["BEGIN;", "SET LOCAL lock_timeout = '15s';"]
        for p, nl, nn in clean_updates:
            stmts.append(
                f"INSERT INTO public.owner_split_backups(batch_id, table_name, record_key, action, before_json) "
                f"VALUES ({sql_lit(batch)}, 'people', {sql_lit(str(p['id']))}, 'clean_display', {sql_lit(json.dumps(p, ensure_ascii=False))});"
            )
            stmts.append(
                f"INSERT INTO public.person_aliases(person_id, alias_latin, alias_native, alias_latin_norm, alias_native_norm, alias_type, source) "
                f"VALUES ({p['id']}, {sql_lit(p['name_latin'])}, {sql_lit(p['name_native'])}, {sql_lit(norm_key(p['name_latin']))}, {sql_lit(norm_key(p['name_native']))}, 'pre_normalization', {sql_lit(batch)}) "
                f"ON CONFLICT (person_id, alias_latin_norm, alias_native_norm) DO NOTHING;"
            )
            stmts.append(
                f"UPDATE public.people SET name_latin={sql_lit(nl)}, name_native={sql_lit(nn)}, updated_at={sql_lit(now_iso)} WHERE id={p['id']};"
            )
            p["name_latin"] = nl
            p["name_native"] = nn
        stmts.append("COMMIT;")
        q("\n".join(stmts))
        print(f"  -> Applied {len(clean_updates)} display cleanups.")
    else:
        for p, nl, nn in clean_updates:
            p["name_latin"] = nl
            p["name_native"] = nn

    # Phase B: Exact canonical duplicate people merge (blank placeholders untouched)
    buckets = defaultdict(list)
    for p in people:
        lk, nk = norm_key(p["name_latin"]), norm_key(p["name_native"])
        if not lk and not nk:
            continue
        buckets[(lk, nk)].append(p)

    def rank_person(r):
        return (
            0 if (r["name_native"] and ARABIC_RE.search(r["name_native"])) else 1,
            0 if r["data_origin"] == "registry" else 1,
            -int(r["link_count"]),
            int(r["id"]),
        )

    merge_pairs = []  # (loser, survivor)
    loser_ids = set()
    for (lk, nk), lst in buckets.items():
        if len(lst) < 2:
            continue
        s = sorted(lst, key=rank_person)
        survivor = s[0]
        for loser in s[1:]:
            merge_pairs.append((loser, survivor))
            loser_ids.add(int(loser["id"]))

    print(f"[Phase B] Exact duplicate merges: {len(merge_pairs)} loser rows")

    touched_horses = set()
    if args.apply and merge_pairs:
        BATCH = 100
        total_hp_moved = 0
        for i in range(0, len(merge_pairs), BATCH):
            chunk = merge_pairs[i : i + BATCH]
            lids = ",".join(str(int(loser["id"])) for loser, _ in chunk)
            hp_rows = q(f"SELECT horse_id, person_id, role, is_current FROM public.horse_people WHERE person_id IN ({lids});")
            pr_rows = q(f"SELECT person_id, role, source, is_verified FROM public.person_roles WHERE person_id IN ({lids});")
            hco_rows = q(f"SELECT id, horse_id, person_id, is_current FROM public.horse_co_owners WHERE person_id IN ({lids});")
            hp_by_p = defaultdict(list)
            for r in hp_rows:
                hp_by_p[int(r["person_id"])].append(r)
                touched_horses.add(int(r["horse_id"]))
            pr_by_p = defaultdict(list)
            for r in pr_rows:
                pr_by_p[int(r["person_id"])].append(r)
            hco_by_p = defaultdict(list)
            for r in hco_rows:
                hco_by_p[int(r["person_id"])].append(r)

            stmts = ["BEGIN;", "SET LOCAL lock_timeout = '15s';"]
            for loser, survivor in chunk:
                lid, tid = int(loser["id"]), int(survivor["id"])
                total_hp_moved += len(hp_by_p[lid])
                refs = {
                    "horse_people": hp_by_p[lid],
                    "person_roles": pr_by_p[lid],
                    "horse_co_owners": hco_by_p[lid],
                }
                stmts.append(
                    f"INSERT INTO public.person_merges(source_person_id, target_person_id, batch_id, reason, source_snapshot_json, moved_refs_json, merged_by, merged_at) "
                    f"VALUES ({lid}, {tid}, {sql_lit(batch)}, 'exact_canonical_duplicate', {sql_lit(json.dumps(loser, ensure_ascii=False))}, {sql_lit(json.dumps(refs, ensure_ascii=False))}, 'normalize-and-dedupe-owners', {sql_lit(now_iso)});"
                )
                stmts.append(
                    f"INSERT INTO public.person_aliases(person_id, alias_latin, alias_native, alias_latin_norm, alias_native_norm, alias_type, source) "
                    f"VALUES ({tid}, {sql_lit(loser['name_latin'])}, {sql_lit(loser['name_native'])}, {sql_lit(norm_key(loser['name_latin']))}, {sql_lit(norm_key(loser['name_native']))}, 'merged_duplicate', {sql_lit(batch)}) "
                    f"ON CONFLICT (person_id, alias_latin_norm, alias_native_norm) DO NOTHING;"
                )
                if not survivor.get("external_ref") and loser.get("external_ref"):
                    stmts.append(
                        f"UPDATE public.people SET external_ref={sql_lit(loser['external_ref'])} "
                        f"WHERE id={tid} AND external_ref IS NULL AND NOT EXISTS ("
                        f"SELECT 1 FROM public.people WHERE data_origin={sql_lit(survivor['data_origin'])} AND external_ref={sql_lit(loser['external_ref'])});"
                    )
                # Repoint horse_people safely (keep max is_current if target already linked)
                stmts.append(
                    f"INSERT INTO public.horse_people(horse_id, person_id, role, is_current, created_at) "
                    f"SELECT horse_id, {tid}, role, is_current, created_at FROM public.horse_people WHERE person_id={lid} "
                    f"ON CONFLICT (horse_id, person_id, role) DO UPDATE SET is_current = GREATEST(public.horse_people.is_current, EXCLUDED.is_current);"
                )
                stmts.append(f"DELETE FROM public.horse_people WHERE person_id={lid};")
                # Repoint person_roles safely
                stmts.append(
                    f"INSERT INTO public.person_roles(person_id, role, source, is_verified, created_at) "
                    f"SELECT {tid}, role, source, is_verified, created_at FROM public.person_roles WHERE person_id={lid} "
                    f"ON CONFLICT (person_id, role) DO UPDATE SET is_verified = GREATEST(public.person_roles.is_verified, EXCLUDED.is_verified);"
                )
                stmts.append(f"DELETE FROM public.person_roles WHERE person_id={lid};")
                # Repoint horse_co_owners safely (if target already exists as current co-owner on same horse, merge into existing)
                for hco_r in hco_by_p[lid]:
                    hid = int(hco_r["horse_id"])
                    if int(hco_r["is_current"]) == 1:
                        stmts.append(
                            f"DELETE FROM public.horse_co_owners WHERE id={hco_r['id']} "
                            f"AND EXISTS (SELECT 1 FROM public.horse_co_owners WHERE horse_id={hid} AND person_id={tid} AND is_current=1 AND id<>{hco_r['id']});"
                        )
                    stmts.append(f"UPDATE public.horse_co_owners SET person_id={tid}, updated_at={sql_lit(now_iso)} WHERE id={hco_r['id']};")
                # Remove loser's cached stats row (rebuilt after)
                stmts.append(f"DELETE FROM public.person_registry_stats WHERE person_id={lid};")
                # Soft-delete loser cleanly
                stmts.append(f"UPDATE public.people SET deleted_at={sql_lit(now_iso)}, updated_at={sql_lit(now_iso)} WHERE id={lid};")
            stmts.append("COMMIT;")
            q("\n".join(stmts))
        print(f"  -> Merged {len(merge_pairs)} duplicates (repointed {total_hp_moved} horse_people links).")

    # Reload survivors after Phase B
    survivors = [p for p in people if int(p["id"]) not in loser_ids]
    latin_map = {}
    native_map = {}
    latin_counts = Counter()
    native_counts = Counter()
    for p in survivors:
        lk, nk = norm_key(p["name_latin"]), norm_key(p["name_native"])
        if lk:
            latin_counts[lk] += 1
            latin_map[lk] = p
        if nk and nk != lk:
            native_counts[nk] += 1
            native_map[nk] = p

    def find_unique_person(name: str):
        k = norm_key(name)
        if not k:
            return None
        if ARABIC_RE.search(name):
            if native_counts.get(k) == 1:
                return native_map[k]
            if latin_counts.get(k) == 1:
                return latin_map[k]
        else:
            if latin_counts.get(k) == 1:
                return latin_map[k]
            if native_counts.get(k) == 1:
                return native_map[k]
        return None

    # Phase C: Classify compound people (on survivors)
    safe_people = []
    review_queue = []
    for p in survivors:
        c, parts, reason = classify(p["name_latin"], p["name_native"])
        if c == "co_owners_safe":
            safe_people.append((p, parts, reason))
        elif c != "single":
            review_queue.append(("people", int(p["id"]), p["name_latin"] or p["name_native"] or "", c, reason, parts))
        elif not norm_key(p["name_latin"]) and not norm_key(p["name_native"]):
            review_queue.append(("people", int(p["id"]), "(blank)", "blank_placeholder", "both_names_empty", []))

    print(f"[Phase C] Safe compound people to split: {len(safe_people)}; review people: {len(review_queue)}")

    if args.apply and safe_people:
        max_id = int(q("SELECT coalesce(max(id), 0) AS m FROM public.people;")[0]["m"])
        next_id = max_id + 1
        created_people = 0
        split_horses = set()
        new_people_cache = {}  # norm_key -> person dict
        # Fetch all horse_people links for safe compound people
        safe_ids_sql = ",".join(str(int(p["id"])) for p, _, _ in safe_people)
        hp_all = q(f"SELECT horse_id, person_id, role, is_current FROM public.horse_people WHERE person_id IN ({safe_ids_sql});")
        hp_by_safe = defaultdict(list)
        for r in hp_all:
            hp_by_safe[int(r["person_id"])].append(r)
        # Fetch existing people_split_compound horses to avoid duplicate co-owner rows
        existing_split_h = {
            int(r["horse_id"])
            for r in q("SELECT DISTINCT horse_id FROM public.horse_co_owners WHERE source IN ('people_split_compound','people_split_compound_v2');")
        }
        existing_max_order = {
            int(r["horse_id"]): int(r["mo"])
            for r in q("SELECT horse_id, coalesce(max(owner_order), 0) AS mo FROM public.horse_co_owners GROUP BY horse_id;")
        }

        BATCH = 40
        for i in range(0, len(safe_people), BATCH):
            chunk = safe_people[i : i + BATCH]
            stmts = ["BEGIN;", "SET LOCAL lock_timeout = '15s';"]
            for p, parts, reason in chunk:
                pid = int(p["id"])
                raw_text = p["name_latin"] or p["name_native"] or ""
                links = hp_by_safe[pid]
                stmts.append(
                    f"INSERT INTO public.owner_split_backups(batch_id, table_name, record_key, action, before_json) "
                    f"VALUES ({sql_lit(batch)}, 'people', {sql_lit(str(pid))}, 'split_compound_person', "
                    f"{sql_lit(json.dumps({'person': p, 'horse_people': links}, ensure_ascii=False))});"
                )
                part_ids = []
                for part in parts:
                    nm = clean_display(part["name"])
                    nk = norm_key(nm)
                    existing = find_unique_person(nm) or new_people_cache.get(nk)
                    if existing:
                        part_pid = int(existing["id"])
                    else:
                        part_pid = next_id
                        next_id += 1
                        is_fa = bool(ARABIC_RE.search(nm))
                        n_lat = None if is_fa else nm
                        n_nat = nm if is_fa else nm
                        stmts.append(
                            f"INSERT INTO public.people(id, name_latin, name_native, data_origin, entity_type, created_at, updated_at) "
                            f"VALUES ({part_pid}, {sql_lit(n_lat)}, {sql_lit(n_nat)}, 'registry', 'person', {sql_lit(now_iso)}, {sql_lit(now_iso)});"
                        )
                        rec = {"id": part_pid, "name_latin": n_lat, "name_native": n_nat, "data_origin": "registry"}
                        new_people_cache[nk] = rec
                        if n_lat:
                            latin_counts[norm_key(n_lat)] += 1
                            latin_map[norm_key(n_lat)] = rec
                        if n_nat and norm_key(n_nat) != norm_key(n_lat):
                            native_counts[norm_key(n_nat)] += 1
                            native_map[norm_key(n_nat)] = rec
                        created_people += 1
                    part_ids.append((part_pid, nm, part["share"]))

                # Add horse_people + person_roles for each split person
                roles_seen = set()
                owner_horses = set()
                for lk in links:
                    hid, role, is_cur = int(lk["horse_id"]), lk["role"], int(lk["is_current"])
                    touched_horses.add(hid)
                    split_horses.add(hid)
                    roles_seen.add(role)
                    if role == "owner" and is_cur == 1:
                        owner_horses.add(hid)
                    for part_pid, _, _ in part_ids:
                        stmts.append(
                            f"INSERT INTO public.horse_people(horse_id, person_id, role, is_current, created_at) "
                            f"VALUES ({hid}, {part_pid}, {sql_lit(role)}, {is_cur}, {sql_lit(now_iso)}) "
                            f"ON CONFLICT (horse_id, person_id, role) DO UPDATE SET is_current = GREATEST(public.horse_people.is_current, EXCLUDED.is_current);"
                        )
                for role in roles_seen:
                    for part_pid, _, _ in part_ids:
                        stmts.append(
                            f"INSERT INTO public.person_roles(person_id, role, source, is_verified, created_at) "
                            f"VALUES ({part_pid}, {sql_lit(role)}, {sql_lit(batch)}, 0, {sql_lit(now_iso)}) "
                            f"ON CONFLICT (person_id, role) DO NOTHING;"
                        )
                # Create horse_co_owners rows for owner horses not already split
                for hid in sorted(owner_horses):
                    if hid in existing_split_h:
                        continue
                    order = existing_max_order.get(hid, 0)
                    for part_pid, nm, sh in part_ids:
                        order += 1
                        is_fa = bool(ARABIC_RE.search(nm))
                        st = "confirmed" if sh is not None else "unknown_unreported"
                        stmts.append(
                            f"INSERT INTO public.horse_co_owners("
                            f"horse_id, person_id, legacy_person_id, owner_name_native, owner_name_latin, "
                            f"owner_order, share_percent, share_status, source, raw_combined_text, is_current, created_at, updated_at"
                            f") VALUES ("
                            f"{hid}, {part_pid}, {pid}, {sql_lit(nm if is_fa else None)}, {sql_lit(None if is_fa else nm)}, "
                            f"{order}, {sql_lit(sh)}, {sql_lit(st)}, 'people_split_compound_v2', {sql_lit(raw_text)}, 1, {sql_lit(now_iso)}, {sql_lit(now_iso)});"
                        )
                    existing_max_order[hid] = order
                    existing_split_h.add(hid)

                # Record reversible manifest in person_merges (targeting first split part) and remove old compound link + soft-delete
                stmts.append(
                    f"INSERT INTO public.person_merges(source_person_id, target_person_id, batch_id, reason, source_snapshot_json, moved_refs_json, merged_by, merged_at) "
                    f"VALUES ({pid}, {part_ids[0][0]}, {sql_lit(batch)}, 'split_compound_person', {sql_lit(json.dumps(p, ensure_ascii=False))}, "
                    f"{sql_lit(json.dumps({'split_into': [x[0] for x in part_ids], 'horse_people': links}, ensure_ascii=False))}, 'normalize-and-dedupe-owners', {sql_lit(now_iso)});"
                )
                stmts.append(f"INSERT INTO public.owner_split_backups(batch_id, table_name, record_key, action, before_json, created_at) SELECT {sql_lit(batch)}, 'person_roles', pr.person_id::text || ':' || pr.role, 'cleanup_split_compound_person_role', row_to_json(pr)::text, {sql_lit(now_iso)} FROM public.person_roles pr WHERE pr.person_id={pid};")
                stmts.append(f"DELETE FROM public.horse_people WHERE person_id={pid};")
                stmts.append(f"DELETE FROM public.person_roles WHERE person_id={pid};")
                stmts.append(f"DELETE FROM public.person_registry_stats WHERE person_id={pid};")
                stmts.append(f"UPDATE public.people SET deleted_at={sql_lit(now_iso)}, updated_at={sql_lit(now_iso)} WHERE id={pid};")
            stmts.append("COMMIT;")
            q("\n".join(stmts))
        print(f"  -> Split {len(safe_people)} compound people (created {created_people} new individual people, touched {len(split_horses)} horses).")

    # Reload horse_co_owners for Phase C2 (split safe compound HCO), Phase D (link exact), Phase E (resequence + dedupe)
    hco_all = q("SELECT id, horse_id, person_id, legacy_person_id, owner_name_native, owner_name_latin, owner_order, share_percent, share_status, observed_date, source, raw_combined_text, is_current FROM public.horse_co_owners ORDER BY horse_id, CASE source WHEN 'admin_create' THEN 0 WHEN 'people_split_compound_v2' THEN 1 WHEN 'people_split_compound' THEN 2 ELSE 3 END, owner_order, id;")
    safe_hco = []
    for r in hco_all:
        c, parts, reason = classify(r["owner_name_latin"], r["owner_name_native"])
        if c == "co_owners_safe":
            safe_hco.append((r, parts, reason))
        elif c != "single":
            review_queue.append(("horse_co_owners", int(r["id"]), r["owner_name_native"] or r["owner_name_latin"] or "", c, reason, parts))
    print(f"[Phase C2] Safe compound horse_co_owners to split: {len(safe_hco)}; total review queue items: {len(review_queue)}")

    if args.apply and safe_hco:
        stmts = ["BEGIN;", "SET LOCAL lock_timeout = '15s';"]
        next_order_by_h = defaultdict(int)
        for r in hco_all:
            next_order_by_h[int(r["horse_id"])] = max(next_order_by_h[int(r["horse_id"])], int(r["owner_order"]))
        for r, parts, _ in safe_hco:
            hid = int(r["horse_id"])
            raw_t = r["raw_combined_text"] or r["owner_name_native"] or r["owner_name_latin"] or ""
            stmts.append(
                f"INSERT INTO public.owner_split_backups(batch_id, table_name, record_key, action, before_json) "
                f"VALUES ({sql_lit(batch)}, 'horse_co_owners', {sql_lit(str(r['id']))}, 'split_compound_hco', {sql_lit(json.dumps(r, ensure_ascii=False))});"
            )
            stmts.append(f"DELETE FROM public.horse_co_owners WHERE id={r['id']};")
            for part in parts:
                next_order_by_h[hid] += 1
                nm = clean_display(part["name"])
                is_fa = bool(ARABIC_RE.search(nm))
                matched = find_unique_person(nm)
                pid_val = int(matched["id"]) if matched else None
                sh = part["share"]
                st = "confirmed" if sh is not None else (r["share_status"] or "unknown_unreported")
                stmts.append(
                    f"INSERT INTO public.horse_co_owners("
                    f"horse_id, person_id, legacy_person_id, owner_name_native, owner_name_latin, "
                    f"owner_order, share_percent, share_status, observed_date, source, raw_combined_text, is_current, created_at, updated_at"
                    f") VALUES ("
                    f"{hid}, {sql_lit(pid_val)}, {sql_lit(r['legacy_person_id'])}, {sql_lit(nm if is_fa else None)}, {sql_lit(None if is_fa else nm)}, "
                    f"{next_order_by_h[hid]}, {sql_lit(sh)}, {sql_lit(st)}, {sql_lit(r['observed_date'])}, {sql_lit(r['source'])}, {sql_lit(raw_t)}, {int(r['is_current'])}, {sql_lit(now_iso)}, {sql_lit(now_iso)});"
                )
        stmts.append("COMMIT;")
        q("\n".join(stmts))
        print(f"  -> Split {len(safe_hco)} compound horse_co_owners rows.")

    # Phase D & E: Exact unique link + dedupe current (horse_id, person_id) + resequence owner_order 1..N
    if args.apply:
        hco_now = q("SELECT id, horse_id, person_id, owner_name_native, owner_name_latin, owner_order, share_percent, share_status, source, is_current FROM public.horse_co_owners ORDER BY horse_id, CASE source WHEN 'admin_create' THEN 0 WHEN 'people_split_compound_v2' THEN 1 WHEN 'people_split_compound' THEN 2 ELSE 3 END, owner_order, id;")
        by_horse = defaultdict(list)
        for r in hco_now:
            by_horse[int(r["horse_id"])].append(r)

        linked_cnt = 0
        deduped_cnt = 0
        reordered_cnt = 0
        ops = []
        for hid, rows in by_horse.items():
            seen_cur_pid = {}  # pid -> kept row dict
            kept = []
            for r in rows:
                pid = int(r["person_id"]) if r["person_id"] is not None else None
                if pid is None:
                    nm_candidates = [r["owner_name_native"], r["owner_name_latin"]]
                    for nm in nm_candidates:
                        if not nm:
                            continue
                        m = find_unique_person(nm)
                        if m:
                            pid = int(m["id"])
                            break
                is_cur = int(r["is_current"]) == 1
                if pid is not None and is_cur and pid in seen_cur_pid:
                    # Merge missing bilingual names/share onto keeper row, backup & drop duplicate
                    keeper = seen_cur_pid[pid]
                    upd = {}
                    if not keeper["owner_name_native"] and r["owner_name_native"]:
                        keeper["owner_name_native"] = r["owner_name_native"]
                        upd["owner_name_native"] = r["owner_name_native"]
                    if not keeper["owner_name_latin"] and r["owner_name_latin"]:
                        keeper["owner_name_latin"] = r["owner_name_latin"]
                        upd["owner_name_latin"] = r["owner_name_latin"]
                    if keeper["share_percent"] is None and r["share_percent"] is not None:
                        keeper["share_percent"] = r["share_percent"]
                        upd["share_percent"] = r["share_percent"]
                    if upd:
                        sets = ", ".join(f"{k}={sql_lit(v)}" for k, v in upd.items())
                        ops.append(f"UPDATE public.horse_co_owners SET {sets}, updated_at={sql_lit(now_iso)} WHERE id={keeper['id']};")
                    ops.append(
                        f"INSERT INTO public.owner_split_backups(batch_id, table_name, record_key, action, before_json) "
                        f"VALUES ({sql_lit(batch)}, 'horse_co_owners', {sql_lit(str(r['id']))}, 'dedupe_same_person', {sql_lit(json.dumps(r, ensure_ascii=False))});"
                    )
                    ops.append(f"DELETE FROM public.horse_co_owners WHERE id={r['id']};")
                    deduped_cnt += 1
                    continue
                if r["person_id"] is None and pid is not None:
                    r["person_id"] = pid
                    ops.append(f"UPDATE public.horse_co_owners SET person_id={pid}, updated_at={sql_lit(now_iso)} WHERE id={r['id']};")
                    linked_cnt += 1
                if pid is not None and is_cur:
                    seen_cur_pid[pid] = r
                kept.append(r)
            for idx, r in enumerate(kept, start=1):
                if int(r["owner_order"]) != idx:
                    ops.append(f"UPDATE public.horse_co_owners SET owner_order={idx} WHERE id={r['id']};")
                    reordered_cnt += 1

        # Apply ops in chunked transactions (note: reorder collisions avoided since unique index isn't added yet!)
        print(f"[Phase D/E] link_exact={linked_cnt}, dedupe_same_person={deduped_cnt}, reordered_rows={reordered_cnt}")
        CHUNK = 400
        for i in range(0, len(ops), CHUNK):
            q("BEGIN;\nSET LOCAL lock_timeout = '15s';\n" + "\n".join(ops[i : i + CHUNK]) + "\nCOMMIT;")

        # Phase F: Populate owner_review_queue
        rq_stmts = ["BEGIN;", "SET LOCAL lock_timeout = '15s';"]
        for src_tbl, src_id, raw_text, cls, reason, parts in review_queue:
            rq_stmts.append(
                f"INSERT INTO public.owner_review_queue(batch_id, source_table, source_id, raw_text, classification, reason, candidate_parts_json, status) "
                f"VALUES ({sql_lit(batch)}, {sql_lit(src_tbl)}, {src_id}, {sql_lit(raw_text)}, {sql_lit(cls)}, {sql_lit(reason)}, {sql_lit(json.dumps(parts, ensure_ascii=False))}, 'open') "
                f"ON CONFLICT (source_table, source_id, classification) DO NOTHING;"
            )
        rq_stmts.append("COMMIT;")
        q("\n".join(rq_stmts))
        print(f"[Phase F] Logged {len(review_queue)} items to owner_review_queue.")

        # Phase G: Apply PG integrity constraints (FK + unique indexes + drop redundant index)
        q("""
          SET lock_timeout = '15s';
          DO $$
          BEGIN
            IF NOT EXISTS (
              SELECT 1 FROM pg_constraint
              WHERE conname = 'horse_co_owners_horse_id_fkey'
                AND conrelid = 'public.horse_co_owners'::regclass
            ) THEN
              ALTER TABLE public.horse_co_owners
                ADD CONSTRAINT horse_co_owners_horse_id_fkey
                FOREIGN KEY (horse_id) REFERENCES public.horses(id) ON DELETE CASCADE;
            END IF;
          END $$;
          DROP INDEX IF EXISTS public.idx_hco_horse;
          CREATE UNIQUE INDEX IF NOT EXISTS uq_horse_co_owners_horse_order
            ON public.horse_co_owners(horse_id, owner_order);
          CREATE UNIQUE INDEX IF NOT EXISTS uq_horse_co_owners_current_person
            ON public.horse_co_owners(horse_id, person_id)
            WHERE person_id IS NOT NULL AND is_current = 1;
        """)
        print("[Phase G] Applied horse_co_owners FK + unique indexes and dropped redundant idx_hco_horse.")

    print("DONE.")


if __name__ == "__main__":
    main()
