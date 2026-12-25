#!/usr/bin/env python3
"""Prepare/verify a public-only facet candidate from an EXISTING LOCAL SQLite export.

Read-only, offline, standard library only. Never contacts D1/Turso/Supabase,
installs a snapshot, changes registry_state, or marks analytics/search fresh.
This separate artifact is NOT accepted by current production snapshot loaders.
"""
from __future__ import annotations

import argparse
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sqlite3

KIND = "registry-public-facets-candidate"
POLICY = "public-active-v1"
VERSION = "1.0.0"
MAX_ARTIFACT_BYTES = 1_000_000
# SQLite's built-in NOCASE/upper/trim are ASCII, not Python Unicode casefold.
LOWER = str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz")
UPPER = str.maketrans("abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ")
FACETS = (
    ("breeds", "breed_desc", 40), ("sexes", "sex_desc", 20),
    ("places", "birth_place_desc", 40), ("colors", "color_desc", 40),
    ("mainStrains", "main_strain_desc", 40), ("importedFrom", "imported_from_desc", 40),
)
FLAGS = (("imported", "is_imported"), ("sport", "is_sport"),
         ("stallion", "is_stallion"), ("sport_card", "has_sport_card"))
PUBLIC_ROWS_SQL = """SELECT id,breed_desc,sex_desc,birth_place_desc,color_desc,
    main_strain_desc,CASE WHEN is_imported=1 THEN imported_from_desc END AS imported_from_desc,
    CASE WHEN birth_year BETWEEN 1500 AND 2200 THEN CAST(birth_year/10 AS INTEGER)*10 END AS decade,
    CASE WHEN is_dead=1 THEN 'deceased' ELSE 'active' END AS lifecycle,
    CASE WHEN is_imported=1 THEN 1 ELSE 0 END AS imported,
    CASE WHEN is_sport=1 THEN 1 ELSE 0 END AS sport,
    CASE WHEN is_stallion=1 THEN 1 ELSE 0 END AS stallion,
    CASE WHEN has_sport_card=1 THEN 1 ELSE 0 END AS sport_card
    FROM horses WHERE deleted_at IS NULL AND is_active=1 ORDER BY id"""


def canonical_json(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def meaningful(value: str | None) -> bool:
    if value is None:
        return False
    if not isinstance(value, str):
        raise ValueError("Unexpected non-text facet value; inspect the source schema/data")
    trimmed = value.strip(" ")
    return bool(trimmed and trimmed.translate(UPPER) not in {"NULL", "N/A", "NA", "UNKNOWN", "NONE", "0"}
                and trimmed.replace("-", ""))


def _rank(counts: Counter, limit: int) -> list[dict]:
    # A binary tertiary key makes NOCASE ties deterministic without changing
    # the primary count/NOCASE ordering used by the current public endpoint.
    ordered = sorted(counts.items(), key=lambda pair: (-pair[1], pair[0].translate(LOWER), pair[0]))
    return [{"value": value, "count": count} for value, count in ordered[:limit]]


def prepare(source: Path, generated_at: str | None = None, max_rows: int = 200_000) -> dict:
    source = source.resolve(strict=True)
    if not source.is_file():
        raise ValueError("Source must be an existing local SQLite file")
    if not 1 <= max_rows <= 1_000_000:
        raise ValueError("max_rows must be between 1 and 1000000")
    # mode=ro rejects a nonexistent DB and never creates/updates canonical files.
    # No immutable=1: an actively changing local WAL must not be ignored.
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as conn:
        return prepare_connection(conn, generated_at, max_rows)


def prepare_connection(conn: sqlite3.Connection, generated_at: str | None = None, max_rows: int = 200_000) -> dict:
    """Same read-only preparation on an idle connection; caller owns closing it.

    Also supports a bounded disposable in-memory projection assembled by a
    separately revision-fenced export operator; no large local DB is required.
    """
    if conn.in_transaction:
        raise ValueError("Preparation requires an idle connection")
    if not 1 <= max_rows <= 1_000_000:
        raise ValueError("max_rows must be between 1 and 1000000")
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA query_only=ON")
    conn.execute("BEGIN")  # stamp and all rows use one SQLite read snapshot
    try:
        stamp = conn.execute("SELECT canonical_revision FROM registry_state WHERE id=1").fetchone()
        if stamp is None or type(stamp[0]) is not int or stamp[0] < 0:
            raise ValueError("Missing or invalid canonical revision; do not invent freshness")
        counters = {key: Counter() for key, _, _ in FACETS}
        decades, lifecycle = Counter(), Counter()
        flags = {key: 0 for key, _ in FLAGS}
        digest = hashlib.sha256()
        digest.update(canonical_json({"kind": KIND, "policy": POLICY, "version": VERSION,
                                      "projectionSql": PUBLIC_ROWS_SQL}).encode())
        total = 0
        for row in conn.execute(PUBLIC_ROWS_SQL):
            total += 1
            if total > max_rows:
                raise ValueError("Public row budget exceeded; no candidate will be written")
            digest.update(b"\n")
            digest.update(canonical_json(list(row)).encode("utf-8"))
            for key, column, _ in FACETS:
                if key == "importedFrom" and not row["imported"]:
                    continue
                value = row[column]
                if meaningful(value):
                    counters[key][value] += 1
            if row["decade"] is not None:
                decades[int(row["decade"])] += 1
            lifecycle[row["lifecycle"]] += 1
            for key in flags:
                flags[key] += row[key]
    finally:
        conn.rollback()
    facets = {key: _rank(counters[key], limit) for key, _, limit in FACETS}
    facets["decades"] = [{"value": year, "count": decades[year]} for year in sorted(decades, reverse=True)[:80]]
    facets["lifecycle"] = _rank(lifecycle, 2)
    facets["flags"] = [{"value": key, "count": value} for key, value in flags.items()]
    content = {"publicHorseCount": total, "facets": facets}
    return {
        "kind": KIND, "schemaVersion": VERSION, "algorithmVersion": VERSION,
        "audiencePolicy": POLICY, "publicationState": "prepared-not-installed",
        "generatedAt": generated_at or datetime.now(timezone.utc).isoformat(),
        "source": {"canonicalRevision": stamp[0], "publicProjectionSha256": digest.hexdigest(),
                   "publicRowsProcessed": total},
        "contentSha256": hashlib.sha256(canonical_json(content).encode()).hexdigest(),
        "content": content,
        "limits": {"maxPublicRows": max_rows, "maxArtifactBytes": MAX_ARTIFACT_BYTES},
        "scope": "Public facets only. No quality/evidence/person/source-import records. Not full analytics or search freshness.",
    }


def verify(source: Path, artifact: dict, max_rows: int = 200_000) -> dict:
    """Recompute OFFLINE. Equal counts alone are deliberately insufficient."""
    expected = prepare(source, generated_at="verification-only", max_rows=max_rows)
    fields = ("kind", "schemaVersion", "algorithmVersion", "audiencePolicy", "publicationState", "source", "contentSha256", "content")
    for field in fields:
        if artifact.get(field) != expected[field]:
            raise ValueError(f"Candidate mismatch: {field}; rebuild/review, never mark live analytics fresh")
    return {"verifiedAgainstLocalSource": True, "publicHorseCount": expected["content"]["publicHorseCount"],
            "publicationState": "prepared-not-installed", "productionFreshnessVerified": False}


def write_candidate(output: Path, artifact: dict) -> None:
    data = (canonical_json(artifact) + "\n").encode("utf-8")
    if len(data) > MAX_ARTIFACT_BYTES:
        raise ValueError("Artifact byte budget exceeded")
    # Exclusive creation: no overwrite of an export, an earlier receipt or DB.
    with output.open("xb") as file:
        file.write(data)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Existing LOCAL SQLite export; no network URL")
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--out", type=Path, help="New candidate JSON path; existing files are never overwritten")
    action.add_argument("--verify", type=Path, help="Recompute and verify a prepared candidate against this local export")
    parser.add_argument("--max-rows", type=int, default=200_000)
    args = parser.parse_args()
    if args.verify:
        if args.verify.stat().st_size > MAX_ARTIFACT_BYTES:
            parser.error("Candidate exceeds byte budget")
        print(canonical_json(verify(args.source, json.loads(args.verify.read_text()), args.max_rows)))
    else:
        candidate = prepare(args.source, max_rows=args.max_rows)
        write_candidate(args.out, candidate)
        print(canonical_json({"publicationState": candidate["publicationState"],
                              "publicHorseCount": candidate["content"]["publicHorseCount"],
                              "outputBytes": args.out.stat().st_size}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
