#!/usr/bin/env python3
"""Portable Asbdavani.app -> Turso / D1 / Supabase delta sync worker.

Queries the live public GraphQL API at https://asbdavani.app/api/graphql,
compares weekIds and humanIds against Turso (when TURSO_DB_URL and
TURSO_AUTH_TOKEN are set), fetches missing races/runners/videos/photo-finish/
humans, and writes portable artifacts usable across ALL three databases:
  - out/asbdavani_delta.jsonl          (DB-agnostic structured rows)
  - out/asbdavani_delta_sqlite.sql     (Turso & Cloudflare D1 idempotent SQL)
  - out/asbdavani_delta_postgres.sql   (Supabase Postgres idempotent SQL)

Optional direct write: set SYNC_TO_TURSO=1 along with TURSO_DB_URL and
TURSO_AUTH_TOKEN to upsert directly into Turso.
"""
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone

GQL_URL = "https://asbdavani.app/api/graphql"
OUT_DIR = os.environ.get("DELTA_OUT_DIR", "out")
TURSO_URL = os.environ.get("TURSO_DB_URL", "").strip()
TURSO_TOKEN = os.environ.get("TURSO_AUTH_TOKEN", "").strip()
SYNC_TO_TURSO = os.environ.get("SYNC_TO_TURSO", "0") == "1"
MAX_WEEKS = int(os.environ.get("MAX_WEEKS", "40"))

CITY_MAP = {
    "گنبدکاووس": "IR-27-163", "گنبد": "IR-27-163",
    "بندرترکمن": "IR-27-164", "بندر ترکمن": "IR-27-164",
    "آق قلا": "IR-27-119", "یزد": "IR-21-139",
    "تهران": "IR-23-127", "اهواز": "IR-06-108",
    "کیش": "IR-22-KSH", "انبارآلوم": "IR-27-AAL", "مشهد": "IR-09-159",
}

WEEK_INFO = """query raceCardWeekInfo($weekId: ID!) {
  raceCardWeekInfo(weekId: $weekId) {
    id name date leagueId weekNumber
    league { season }
    races {
      id round name media status
      prize { id name prizes }
      plan { id name distance age blood breed condition { id name type } }
      raceHorses {
        id number rank isRun weight carriedWeight toolsWeight
        entranceRating dl time registrationCost owner
        horse { id name birthdate sex starts p1 p2 p3 father { id name } mother { id name } }
        coach { id name }
        rider { id name }
      }
    }
  }
}"""

HUMAN_INFO = """query landingHumanInfo($humanId: ID!) {
  landingHumanInfo(humanId: $humanId) {
    id name starts p1 p2 p3 extra
    certificates { type }
  }
}"""

def sql_lit(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"

def gql(query, variables=None):
    req = urllib.request.Request(
        GQL_URL,
        data=json.dumps({"query": query, "variables": variables or {}}).encode(),
        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0",
                 "Origin": "https://asbdavani.app", "Referer": "https://asbdavani.app/"},
    )
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode())

def turso_http_url():
    if TURSO_URL.startswith("libsql://"):
        return "https://" + TURSO_URL[len("libsql://"):].rstrip("/") + "/v2/pipeline"
    return TURSO_URL.rstrip("/") + "/v2/pipeline"

def tq(sql):
    body = json.dumps({"requests": [{"type": "execute", "stmt": {"sql": sql}}, {"type": "close"}]}).encode()
    req = urllib.request.Request(
        turso_http_url(), data=body,
        headers={"Authorization": f"Bearer {TURSO_TOKEN}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=45) as r:
        res = json.loads(r.read().decode())["results"][0]
    if res["type"] == "error":
        raise RuntimeError(res["error"])
    rr = res["response"]["result"]
    cols = [c["name"] for c in rr["cols"]]
    return [{cols[i]: (None if row[i]["type"] == "null" else row[i].get("value")) for i in range(len(cols))} for row in rr["rows"]]

def infer_loc(week_name):
    if not week_name:
        return (None, None)
    clean = week_name.replace("\u200c", "")
    for label, code in CITY_MAP.items():
        if label.replace("\u200c", "") in clean:
            return (label, code)
    return (None, None)

def build_upsert_sql(table, rows, pk_cols, dialect="sqlite"):
    if not rows:
        return []
    cols = list(rows[0].keys())
    stmts = []
    for r in rows:
        vals = ",".join(sql_lit(r.get(c)) for c in cols)
        if dialect == "sqlite":
            stmts.append(f"INSERT OR REPLACE INTO {table} ({','.join(cols)}) VALUES ({vals});")
        else:
            updates = ",".join(f"{c}=EXCLUDED.{c}" for c in cols if c not in pk_cols)
            stmts.append(
                f"INSERT INTO {table} ({','.join(cols)}) VALUES ({vals}) "
                f"ON CONFLICT ({','.join(pk_cols)}) DO UPDATE SET {updates};"
            )
    return stmts

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    seo = gql("query { seoData { weekIds humanIds } }")["data"]["seoData"]
    all_weeks = set(seo.get("weekIds") or [])
    all_humans = set(seo.get("humanIds") or [])

    known_weeks, known_humans, xwalk = set(), set(), {}
    if TURSO_URL and TURSO_TOKEN:
        known_weeks = {r["week_id"] for r in tq("SELECT DISTINCT week_id FROM racing_races WHERE week_id IS NOT NULL")}
        known_humans = {r["human_id"] for r in tq("SELECT human_id FROM racing_humans WHERE human_id IS NOT NULL")}
        for r in tq("SELECT DISTINCT horse_id, registry_horse_id FROM racing_results WHERE horse_id IS NOT NULL AND registry_horse_id IS NOT NULL AND registry_horse_id != ''"):
            xwalk[r["horse_id"]] = r["registry_horse_id"]
    else:
        print("TURSO_DB_URL/TOKEN not set — fetching latest 15 weeks into portable artifacts.", file=sys.stderr)
        known_weeks = set(sorted(all_weeks)[:-15])
        known_humans = set(sorted(all_humans))

    missing_weeks = sorted(all_weeks - known_weeks)[:MAX_WEEKS]
    missing_humans = sorted(all_humans - known_humans)
    print(f"[{stamp}] Candidate missing weeks={len(missing_weeks)}, missing humans={len(missing_humans)}")

    races, results, media_assets, humans = [], [], [], []
    for wid in missing_weeks:
        time.sleep(0.18)
        try:
            w = (gql(WEEK_INFO, {"weekId": wid}).get("data") or {}).get("raceCardWeekInfo")
        except Exception as exc:
            print(f"  skip week {wid}: {exc}", file=sys.stderr)
            continue
        if not w or not w.get("races"):
            continue
        loc_name, city_code = infer_loc(w.get("name"))
        season = (w.get("league") or {}).get("season")
        for r in w["races"]:
            rid = r["id"]
            media_list = r.get("media") or []
            primary_video = None
            photo_finish = None
            for m in media_list:
                if not isinstance(m, dict):
                    continue
                murl = (m.get("url") or "").strip()
                mtype = (m.get("type") or "").upper()
                mname = (m.get("name") or "").strip() or None
                mtitle = (m.get("title") or "").strip()[:300] or None
                if not murl:
                    continue
                if mtype == "PHOTO_FINISH" or murl.startswith("photofinish/"):
                    full_url = murl if murl.startswith("http") else f"https://cdn.asbdavani.app/{murl.lstrip('/')}"
                    media_assets.append({"race_id": rid, "asset_type": "PHOTO_FINISH", "provider": "asbdavani_cdn",
                                         "url": full_url, "title": mtitle, "camera_name": mname, "source_raw_type": mtype})
                    photo_finish = photo_finish or full_url
                elif "aparat.com" in murl.lower():
                    if murl.startswith("http://"):
                        murl = "https://" + murl[7:]
                    atype = "APARAT_MASTER" if ("مستر" in (mname or "") or mtype == "APARAT") else ("APARAT_MIX" if mtype == "YOUTUBE" else "APARAT_VIDEO")
                    media_assets.append({"race_id": rid, "asset_type": atype, "provider": "aparat",
                                         "url": murl, "title": mtitle, "camera_name": mname, "source_raw_type": mtype})
                    if primary_video is None or atype == "APARAT_MASTER":
                        primary_video = murl
            plan = r.get("plan") or {}
            cond = plan.get("condition") or {}
            prize = r.get("prize") or {}
            races.append({
                "race_id": rid, "week_id": wid, "week_name": w.get("name"), "week_date": w.get("date"),
                "week_number": w.get("weekNumber"), "league_id": w.get("leagueId"), "season": season,
                "location": loc_name, "location_city_code": city_code, "round_no": r.get("round"),
                "race_name": r.get("name"), "status": r.get("status"),
                "media": json.dumps(media_list, ensure_ascii=False),
                "plan_id": plan.get("id"), "plan_name": plan.get("name"), "distance_m": plan.get("distance"),
                "age_class": plan.get("age"), "blood": plan.get("blood"), "breed": plan.get("breed"),
                "condition_name": cond.get("name"), "condition_type": cond.get("type"),
                "prize_name": prize.get("name"),
                "prizes": json.dumps(prize.get("prizes"), ensure_ascii=False) if prize.get("prizes") is not None else None,
                "primary_video_url": primary_video, "photo_finish_url": photo_finish,
                "data_origin": f"asbdavani_delta_sync:{stamp}",
            })
            for rh in (r.get("raceHorses") or []):
                h = rh.get("horse") or {}
                rider = rh.get("rider") or {}
                coach = rh.get("coach") or {}
                sire = h.get("father") or {}
                dam = h.get("mother") or {}
                hid = h.get("id")
                results.append({
                    "racehorse_id": rh["id"], "race_id": rid, "week_id": wid, "week_date": w.get("date"),
                    "season": season, "location": loc_name, "round_no": r.get("round"),
                    "plan_name": plan.get("name"), "distance_m": plan.get("distance"),
                    "number": rh.get("number"), "rank": rh.get("rank"),
                    "is_run": 1 if rh.get("isRun") else (0 if rh.get("isRun") is False else None),
                    "time_s": rh.get("time"), "weight": rh.get("weight"),
                    "carried_weight": rh.get("carriedWeight"), "tools_weight": rh.get("toolsWeight"),
                    "entrance_rating": rh.get("entranceRating"), "dl": rh.get("dl"),
                    "registration_cost": rh.get("registrationCost"), "owner_text": rh.get("owner"),
                    "horse_id": hid, "horse_name": h.get("name"), "horse_sex": h.get("sex"),
                    "horse_birthdate": h.get("birthdate"), "horse_starts": h.get("starts"),
                    "horse_p1": h.get("p1"), "horse_p2": h.get("p2"), "horse_p3": h.get("p3"),
                    "sire_id": sire.get("id"), "sire_name": sire.get("name"),
                    "dam_id": dam.get("id"), "dam_name": dam.get("name"),
                    "rider_id": rider.get("id"), "rider_name": rider.get("name"),
                    "coach_id": coach.get("id"), "coach_name": coach.get("name"),
                    "registry_horse_id": xwalk.get(hid), "media_url": primary_video,
                    "data_origin": f"asbdavani_delta_sync:{stamp}",
                })

    for hid in missing_humans:
        time.sleep(0.12)
        try:
            hm = (gql(HUMAN_INFO, {"humanId": hid}).get("data") or {}).get("landingHumanInfo")
            if not hm or not hm.get("name"):
                continue
            nm = hm["name"].strip()
            is_ascii = all(ord(ch) < 128 for ch in nm)
            certs = "|".join(sorted({c["type"] for c in (hm.get("certificates") or []) if c.get("type")})) or None
            humans.append({
                "human_id": hm["id"], "name": nm, "role": certs, "certificates": certs,
                "starts": hm.get("starts"), "p1": hm.get("p1"), "p2": hm.get("p2"), "p3": hm.get("p3"),
                "name_native": None if is_ascii else nm, "name_latin": nm if is_ascii else None,
                "source": f"asbdavani_delta_sync:{stamp}",
            })
        except Exception as exc:
            print(f"  skip human {hid}: {exc}", file=sys.stderr)

    # 1. Portable JSONL (replay into Turso, D1, Supabase, DuckDB, etc.)
    with open(os.path.join(OUT_DIR, "asbdavani_delta.jsonl"), "w", encoding="utf-8") as f:
        for tname, items in [("racing_races", races), ("racing_results", results), ("race_media_assets", media_assets), ("racing_humans", humans)]:
            for item in items:
                f.write(json.dumps({"table": tname, "row": item}, ensure_ascii=False) + "\n")

    # 2. Portable SQLite SQL (Turso + Cloudflare D1)
    sqlite_stmts = (
        build_upsert_sql("racing_races", races, ["race_id"], "sqlite")
        + build_upsert_sql("racing_results", results, ["racehorse_id"], "sqlite")
        + build_upsert_sql("race_media_assets", media_assets, ["race_id", "url"], "sqlite")
        + build_upsert_sql("racing_humans", humans, ["human_id"], "sqlite")
    )
    with open(os.path.join(OUT_DIR, "asbdavani_delta_sqlite.sql"), "w", encoding="utf-8") as f:
        f.write("\n".join(sqlite_stmts) + "\n")

    # 3. Portable Postgres SQL (Supabase)
    pg_stmts = (
        build_upsert_sql("racing_races", races, ["race_id"], "postgres")
        + build_upsert_sql("racing_results", results, ["racehorse_id"], "postgres")
        + build_upsert_sql("race_media_assets", media_assets, ["race_id", "url"], "postgres")
        + build_upsert_sql("racing_humans", humans, ["human_id"], "postgres")
    )
    with open(os.path.join(OUT_DIR, "asbdavani_delta_postgres.sql"), "w", encoding="utf-8") as f:
        f.write("\n".join(pg_stmts) + "\n")

    print(f"Wrote portable delta artifacts: races={len(races)}, results={len(results)}, media={len(media_assets)}, humans={len(humans)}")

    # 4. Optional direct Turso upsert
    if SYNC_TO_TURSO and TURSO_URL and TURSO_TOKEN and sqlite_stmts:
        for i in range(0, len(sqlite_stmts), 25):
            tq(" ".join(sqlite_stmts[i:i+25]))
        try:
            tq(
                "INSERT INTO registry_public_racing_state (id, total_races, updated_at) "
                "SELECT 1, COUNT(*), CURRENT_TIMESTAMP FROM racing_races "
                "ON CONFLICT(id) DO UPDATE SET total_races = excluded.total_races, updated_at = excluded.updated_at;"
            )
        except Exception as exc:
            print(f"  skip registry_public_racing_state refresh: {exc}", file=sys.stderr)
        print(f"Synced {len(sqlite_stmts)} statements directly into Turso.")

if __name__ == "__main__":
    main()
