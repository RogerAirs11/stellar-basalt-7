"""Trigger-fenced registry_public_meta_state protocol and parity tests."""
from pathlib import Path
import sqlite3
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from prepare_public_meta import compute_public_meta_from_sqlite  # noqa: E402
from public_meta_protocol import INSTALL_SQL, PUBLISH_SQL, publication_params  # noqa: E402


class PublicMetaGuardTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(
            """
            CREATE TABLE horses(id INTEGER PRIMARY KEY, is_active INTEGER, deleted_at TEXT, father_id INTEGER, mother_id INTEGER, dna_status TEXT, dna_desc TEXT);
            CREATE TABLE people(id INTEGER PRIMARY KEY, deleted_at TEXT);
            CREATE TABLE horse_people(horse_id INTEGER, person_id INTEGER, role TEXT);
            CREATE TABLE data_quality_issues(id INTEGER PRIMARY KEY, horse_id INTEGER, resolved_at TEXT);
            CREATE TABLE source_imports(id INTEGER PRIMARY KEY, source_filename TEXT, source_sha256 TEXT, source_sheet TEXT, source_rows INTEGER, completed_at TEXT, status TEXT);
            INSERT INTO horses VALUES
              (1, 1, NULL, NULL, NULL, 'verified', 'pass'),
              (2, 1, NULL, NULL, NULL, '-', NULL),
              (3, 1, NULL, 1, 2, NULL, 'DNA-OK'),
              (4, 0, NULL, 1, 2, 'verified', 'hidden');
            INSERT INTO people VALUES (10, NULL), (11, NULL), (12, 'deleted');
            INSERT INTO horse_people VALUES (1, 10, 'owner'), (3, 11, 'breeder'), (4, 10, 'owner'), (1, 10, 'trainer');
            INSERT INTO data_quality_issues VALUES (1, 1, NULL), (2, 4, NULL), (3, NULL, NULL), (4, 1, '2026-01-01');
            INSERT INTO source_imports VALUES (1, 'master.xlsx', 'abc123', 'Sheet1', 4, '2026-10-29T00:00:00Z', 'complete');
            """
            + INSTALL_SQL
        )

    def _publish(self):
        epoch, rev = self.db.execute("SELECT epoch, revision FROM registry_public_meta_state WHERE id=1").fetchone()
        data = compute_public_meta_from_sqlite(self.db)
        params = publication_params(data, epoch, rev)
        cur = self.db.execute(PUBLISH_SQL, params)
        return cur.rowcount, data, rev

    def test_missing_dna_markers_do_not_inflate_public_coverage(self):
        for marker in [None, "", "   ", "---", " null ", "N/A", "na", " Unknown ", "NONE", "0"]:
            with self.subTest(marker=marker):
                self.db.execute("UPDATE horses SET dna_status=?, dna_desc=? WHERE id=2", (marker, marker))
                self.assertEqual(compute_public_meta_from_sqlite(self.db)["stats"]["horsesWithDnaData"], 2)
        self.db.execute("UPDATE horses SET dna_status='UNKNOWN', dna_desc='Lab report' WHERE id=2")
        self.assertEqual(compute_public_meta_from_sqlite(self.db)["stats"]["horsesWithDnaData"], 3)

    def test_publish_and_trigger_invalidation(self):
        rc, data, rev = self._publish()
        self.assertEqual(rc, 1)
        self.assertEqual(rev, 0)
        self.assertEqual(
            data["stats"],
            {
                "horses": 3,
                "people": 2,
                "ownerLinks": 1,
                "breederLinks": 1,
                "importerLinks": 0,
                "passportReceiverLinks": 0,
                "horsesWithBothParents": 1,
                "horsesWithDnaData": 2,
                "openQualityIssues": 2,
            },
        )
        # Withdrawal bumps revision automatically
        self.db.execute("UPDATE horses SET is_active=0 WHERE id=1")
        row = self.db.execute("SELECT revision, payload_revision FROM registry_public_meta_state WHERE id=1").fetchone()
        self.assertEqual(row, (1, 0))
        # Stale revision publish is rejected
        stale_params = publication_params(data, self.db.execute("SELECT epoch FROM registry_public_meta_state").fetchone()[0], 0)
        self.assertEqual(self.db.execute(PUBLISH_SQL, stale_params).rowcount, 0)

        # Republish succeeds and counts update accurately (horse 1 hidden -> horse 3 loses both parents!)
        rc2, data2, rev2 = self._publish()
        self.assertEqual(rc2, 1)
        self.assertEqual(rev2, 1)
        self.assertEqual(data2["stats"]["horses"], 2)
        self.assertEqual(data2["stats"]["ownerLinks"], 0)
        self.assertEqual(data2["stats"]["horsesWithBothParents"], 0)
        self.assertEqual(data2["stats"]["horsesWithDnaData"], 1)
        self.assertEqual(data2["stats"]["openQualityIssues"], 1)

        # People, horse_people, data_quality_issues, source_imports each invalidate cleanly
        for sql in [
            "INSERT INTO people VALUES (13, NULL)",
            "INSERT INTO horse_people VALUES (2, 13, 'importer')",
            "UPDATE data_quality_issues SET resolved_at='2026-12-01' WHERE id=3",
            "INSERT INTO source_imports VALUES (2, 'delta.xlsx', 'def456', 'Sheet1', 5, '2026-12-01T00:00:00Z', 'complete')",
        ]:
            before = self.db.execute("SELECT revision FROM registry_public_meta_state WHERE id=1").fetchone()[0]
            self.db.execute(sql)
            after = self.db.execute("SELECT revision FROM registry_public_meta_state WHERE id=1").fetchone()[0]
            self.assertEqual(after, before + 1, f"Trigger failed to bump revision for: {sql}")


if __name__ == "__main__":
    unittest.main()
