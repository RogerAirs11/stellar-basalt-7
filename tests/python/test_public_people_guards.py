"""Trigger-fenced registry_public_people_state protocol and parity tests."""
from pathlib import Path
import sqlite3
import unittest

ROOT = Path(__file__).resolve().parents[2]
INSTALL_SQL = (ROOT / "ops/d1/public-people.sql").read_text()
PUBLISH_SQL = (ROOT / "ops/d1/public-people-publish.sql").read_text()


class PublicPeopleGuardTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(
            """
            CREATE TABLE horses(id INTEGER PRIMARY KEY, is_active INTEGER, deleted_at TEXT);
            CREATE TABLE people(id INTEGER PRIMARY KEY, name_latin TEXT, name_native TEXT, deleted_at TEXT);
            CREATE TABLE horse_people(horse_id INTEGER, person_id INTEGER, role TEXT);
            INSERT INTO horses VALUES (1, 1, NULL), (2, 1, NULL), (3, 0, NULL), (4, 1, 'deleted');
            INSERT INTO people VALUES (10, NULL, NULL, NULL), (11, 'Alice', 'آلیس', NULL), (12, 'Deleted', NULL, 'deleted');
            INSERT INTO horse_people VALUES
              (1, 10, 'passport_receiver'), (2, 10, 'passport_receiver'),
              (1, 11, 'breeder'), (3, 11, 'owner'), (4, 11, 'owner');
            """
            + INSTALL_SQL
        )

    def _publish(self):
        epoch, rev = self.db.execute("SELECT epoch, revision FROM registry_public_people_state WHERE id=1").fetchone()
        self.db.executescript(PUBLISH_SQL)
        cur = self.db.execute(
            "UPDATE registry_public_people_state SET ready_revision=?, audience_policy='public-active-v1', updated_at=CURRENT_TIMESTAMP "
            "WHERE id=1 AND epoch=? AND revision=? "
            "AND (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'public_people_%') = 9",
            (rev, epoch, rev),
        )
        return cur.rowcount

    def test_publish_ordering_and_trigger_invalidation(self):
        self.assertEqual(self._publish(), 1)
        rows = self.db.execute(
            "SELECT person_id, has_name, owner_count, breeder_count, passport_receiver_count, horse_count "
            "FROM registry_public_people_stats ORDER BY has_name DESC, horse_count DESC, name_latin COLLATE NOCASE, person_id"
        ).fetchall()
        # Named person (11) ranks ahead of nameless person (10) even with fewer horses,
        # and inactive/deleted horses (3, 4) are excluded from counts.
        self.assertEqual(rows, [(11, 1, 0, 1, 0, 1), (10, 0, 0, 0, 2, 2)])

        # Trigger invalidation on horses, people, horse_people
        for sql in [
            "UPDATE horses SET is_active=1 WHERE id=3",
            "UPDATE people SET name_latin='Bob' WHERE id=10",
            "INSERT INTO horse_people VALUES (2, 11, 'owner')",
        ]:
            before = self.db.execute("SELECT revision FROM registry_public_people_state WHERE id=1").fetchone()[0]
            self.db.execute(sql)
            after, ready = self.db.execute("SELECT revision, ready_revision FROM registry_public_people_state WHERE id=1").fetchone()
            self.assertEqual(after, before + 1)
            self.assertNotEqual(after, ready)
            self.assertEqual(self._publish(), 1)


if __name__ == "__main__":
    unittest.main()
