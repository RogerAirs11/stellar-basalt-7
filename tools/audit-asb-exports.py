#!/usr/bin/env python3
"""Offline, read-only reconciliation of saved Asbdavani exports.

No network access or database writes. Supply previously exported D1 results as
--ratings-state / --stats-state (plain lists or Cloudflare query envelopes).
Do not interpret source distance codes as metres or match animals by names.
"""
import argparse
import csv
import hashlib
import json
from collections import defaultdict
from pathlib import Path

FILES = {
    "horse_summary": ("horse_summary.csv", "asb_horse_summary_5647_v2.csv"),
    "race_rows": ("race_rows.csv", "asb_race_rows_34253_v2.csv"),
    "doping_rows": ("doping_rows.csv", "asb_doping_rows_490_v2.csv"),
    "rating_history": ("rating_history.csv", "asb_rating_history_3394_v2.csv"),
}
RATING_KEY = ("asbdavani_horse_id", "distance", "jalali_date", "rating")


def read_csv(path):
    raw = path.read_bytes()
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        rows = list(reader)
        fields = reader.fieldnames or []
    if any(None in row for row in rows):
        raise ValueError(f"Extra CSV cells in {path.name}; refusing partial audit")
    return rows, {
        "file": path.name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
        "utf8_without_bom_sha256": hashlib.sha256(raw.removeprefix(b"\xef\xbb\xbf")).hexdigest(),
        "fields": fields,
    }


def snapshot_rows(path):
    value = json.loads(path.read_text())
    if isinstance(value, list):
        return value
    if value.get("success") is not True:
        raise ValueError("Database snapshot is not a successful query receipt")
    results = value.get("result", [])
    if len(results) != 1 or results[0].get("success") is not True:
        raise ValueError("Expected one successful snapshot result")
    return results[0]["results"]


def canonical(row):
    return json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def rating_key(row):
    return tuple(str(row.get(field) if row.get(field) is not None else "") for field in RATING_KEY)


def quality(rows):
    encoded = {canonical(row) for row in rows}
    return {"rows": len(rows), "unique_full_rows": len(encoded),
            "duplicate_full_rows": len(rows) - len(encoded),
            "distinct_source_horses": len({row["asbdavani_horse_id"] for row in rows})}


def audit(directory, ratings_state=None, stats_state=None):
    report = {"schema_version": 1, "mode": "offline_read_only", "datasets": {}, "warnings": []}
    datasets = {}
    for dataset, names in FILES.items():
        path = next((directory / name for name in names if (directory / name).is_file()), None)
        if path is None:
            raise FileNotFoundError(f"Missing {dataset}: expected one of {names}")
        rows, metadata = read_csv(path)
        datasets[dataset] = rows
        report["datasets"][dataset] = {**metadata, **quality(rows)}

    ratings = defaultdict(list)
    for row in datasets["rating_history"]:
        ratings[rating_key(row)].append(row)
    conflicts = sum(len({(r.get("week_date", ""), r.get("note", "")) for r in group}) > 1 for group in ratings.values())
    distance_values = defaultdict(int)
    for row in datasets["rating_history"]:
        distance_values[row["distance"]] += 1
    report["rating_review"] = {
        "distinct_existing_schema_keys": len(ratings),
        "rows_colliding_on_existing_schema_key": len(datasets["rating_history"]) - len(ratings),
        "keys_with_conflicting_payloads": conflicts,
        "distance_values_as_published": dict(sorted(distance_values.items())),
        "unresolved_distance_code_rows": sum(n for k, n in distance_values.items() if k in ("1", "2", "3")),
    }
    if ratings_state:
        stored = {rating_key(r): r for r in snapshot_rows(ratings_state)}
        common = ratings.keys() & stored.keys()
        report["rating_review"].update({
            "stored_keys": len(stored), "overlapping_keys": len(common),
            "export_keys_not_stored": len(ratings.keys() - stored.keys()),
            "stored_keys_not_exported": len(stored.keys() - ratings.keys()),
            "overlapping_keys_with_payload_difference": sum(
                any(str(r.get(c) or "") != str(stored[k].get(c) or "") for c in ("week_date", "note"))
                for k in common for r in ratings[k][:1]),
        })
    if conflicts:
        report["warnings"].append("Some rating events collide on the current primary key but have different notes/dates. Preserve raw events; do not resolve with INSERT OR REPLACE.")
    if report["rating_review"]["unresolved_distance_code_rows"]:
        report["warnings"].append("Distance values 1/2/3 appear in the archived source itself. Their meaning is not established here; do not guess a metres mapping.")
    if stats_state:
        stored = {str(r["asbdavani_horse_id"]): r for r in snapshot_rows(stats_state)}
        source = datasets["horse_summary"]
        matched = [r for r in source if r["asbdavani_horse_id"] in stored]
        def numeric(value):
            return None if value is None or str(value).strip() == "" else int(value)
        differences = {}
        for field in ("starts", "win", "second", "third", "ior_1000", "ior_1200"):
            differences[field] = sum(numeric(r.get(field)) != numeric(stored[r["asbdavani_horse_id"]].get(field)) for r in matched)
        report["summary_review"] = {
            "source_ids": len(source), "already_in_stats": len(matched),
            "absent_from_stats": len(source) - len(matched),
            "matching_source_ids_with_field_differences": differences,
            "source_starts_lower_than_stored": sum(
                numeric(r.get("starts")) is not None and numeric(stored[r["asbdavani_horse_id"]].get("starts")) is not None
                and numeric(r["starts"]) < numeric(stored[r["asbdavani_horse_id"]]["starts"]) for r in matched),
        }
    report["warnings"].extend([
        "Race-row export does not supply canonical runner/race IDs. A name/date coincidence is not an identity crosswalk.",
        "A missing side-table row does not by itself establish missing master horses or justify a new registration.",
        "Do not copy source counters over verified, dated summaries without source/as-of reconciliation.",
    ])
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--exports", type=Path, required=True)
    parser.add_argument("--ratings-state", type=Path)
    parser.add_argument("--stats-state", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    result = audit(args.exports, args.ratings_state, args.stats_state)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"mode": result["mode"], "datasets": {k: v["rows"] for k, v in result["datasets"].items()}, "report": str(args.out)}))


if __name__ == "__main__":
    main()
