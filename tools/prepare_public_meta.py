"""Offline public-meta snapshot builder for registry_public_meta_state.
Computes exact PlatformStats & source provenance matching live public SQL."""
import json
import re
from datetime import datetime, timezone

KIND = "registry-public-meta"
POLICY = "public-active-v1"
VERSION = "1.0.0"

# Same sentinel policy as the live public platform/meta query. In particular,
# imported NULL/UNKNOWN/0 text is not evidence of recorded DNA data.
def meaningful_text(column):
    return (f"{column} IS NOT NULL AND trim({column})<>'' "
            f"AND upper(trim({column})) NOT IN ('NULL','N/A','NA','UNKNOWN','NONE','0') "
            f"AND replace(trim({column}),'-','')<>''")


MEANINGFUL_DNA_SQL = (f"(CASE WHEN ({meaningful_text('dna_status')}) OR "
                      f"({meaningful_text('dna_desc')}) THEN 1 ELSE 0 END)")


def canonical_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def compute_public_meta_from_sqlite(conn):
    horses = conn.execute("SELECT COUNT(*) FROM horses WHERE deleted_at IS NULL AND is_active=1").fetchone()[0]
    people = conn.execute("SELECT COUNT(*) FROM people WHERE deleted_at IS NULL").fetchone()[0]
    roles = {
        r[0]: r[1]
        for r in conn.execute(
            "SELECT hp.role, COUNT(*) FROM horse_people hp "
            "JOIN horses h ON h.id=hp.horse_id "
            "WHERE hp.role IN ('owner','breeder','importer','passport_receiver') "
            "AND h.deleted_at IS NULL AND h.is_active=1 GROUP BY hp.role"
        ).fetchall()
    }
    both_parents, dna_data = conn.execute(
        "SELECT "
        "COALESCE(SUM(CASE WHEN EXISTS(SELECT 1 FROM horses p1 WHERE p1.id=horses.father_id AND p1.deleted_at IS NULL AND p1.is_active=1) "
        "AND EXISTS(SELECT 1 FROM horses p2 WHERE p2.id=horses.mother_id AND p2.deleted_at IS NULL AND p2.is_active=1) THEN 1 ELSE 0 END),0), "
        f"COALESCE(SUM({MEANINGFUL_DNA_SQL}),0) "
        "FROM horses WHERE deleted_at IS NULL AND is_active=1"
    ).fetchone()
    open_issues = conn.execute(
        "SELECT COUNT(*) FROM data_quality_issues "
        "WHERE resolved_at IS NULL AND (horse_id IS NULL OR EXISTS(SELECT 1 FROM horses qh WHERE qh.id=data_quality_issues.horse_id AND qh.deleted_at IS NULL AND qh.is_active=1))"
    ).fetchone()[0]
    src_row = conn.execute(
        "SELECT source_filename,source_sha256,source_sheet,source_rows,completed_at,status "
        "FROM source_imports ORDER BY id DESC LIMIT 1"
    ).fetchone()
    source = None
    if src_row and src_row[0] and src_row[1] and src_row[2] and src_row[5]:
        source = {
            "filename": src_row[0],
            "sheet": src_row[2],
            "rowCount": int(src_row[3] or 0),
            "sha256": src_row[1],
            "completedAt": src_row[4],
            "status": src_row[5],
        }
    return {
        "stats": {
            "horses": int(horses),
            "people": int(people),
            "ownerLinks": int(roles.get("owner", 0)),
            "breederLinks": int(roles.get("breeder", 0)),
            "importerLinks": int(roles.get("importer", 0)),
            "passportReceiverLinks": int(roles.get("passport_receiver", 0)),
            "horsesWithBothParents": int(both_parents),
            "horsesWithDnaData": int(dna_data),
            "openQualityIssues": int(open_issues),
        },
        "source": source,
    }


def build_meta_envelope(stats_and_source, epoch, revision, generated_at=None):
    if not isinstance(epoch, str) or not re.fullmatch(r"[a-f0-9]{32}", epoch):
        raise ValueError("Invalid epoch")
    if type(revision) is not int or not 0 <= revision <= 9007199254740991:
        raise ValueError("Invalid revision")
    return {
        "kind": KIND,
        "schemaVersion": VERSION,
        "algorithmVersion": VERSION,
        "audiencePolicy": POLICY,
        "epoch": epoch,
        "revision": revision,
        "generatedAt": generated_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "stats": stats_and_source["stats"],
        "source": stats_and_source["source"],
    }
