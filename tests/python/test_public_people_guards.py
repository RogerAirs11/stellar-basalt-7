"""Trigger-fenced registry_public_people_state protocol and parity tests."""
from pathlib import Path
import sqlite3
import tempfile
import unittest
from dataclasses import replace
from tools.public_people_protocol import Budget, prepare, publish

ROOT = Path(__file__).resolve().parents[2]
INSTALL_SQL = (ROOT / "ops/d1/public-people.sql").read_text()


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
        self.db.commit()
        budget = Budget()
        return int(publish(self.db, prepare(self.db, budget), budget).stamp)

    def test_unchanged_republish_is_a_noop_and_delta_writes_only_one_row_plus_stamp(self):
        self._publish()
        before = self.db.total_changes
        self.assertEqual(self._publish(), 0)
        self.assertEqual(self.db.total_changes, before)
        self.db.execute("UPDATE people SET name_native='نام' WHERE id=11")
        self.db.commit()
        plan = prepare(self.db, Budget())
        self.assertEqual((plan.upserts, plan.deletes, plan.writes), (1,0,2))
        before = self.db.total_changes
        publish(self.db, plan, Budget())
        self.assertEqual(self.db.total_changes-before, 2)
        self.db.execute("UPDATE people SET deleted_at='withdrawn' WHERE id=11")
        self.db.commit()
        plan = prepare(self.db, Budget())
        self.assertEqual(plan.deletes, 1)
        publish(self.db, plan, Budget())
        self.assertIsNone(self.db.execute('SELECT 1 FROM registry_public_people_stats WHERE person_id=11').fetchone())

    def test_withdrawal_and_same_revision_new_epoch_refuse_old_plan(self):
        self._publish()
        for change in ["UPDATE horses SET is_active=0 WHERE id=1", "UPDATE registry_public_people_state SET epoch=lower(hex(randomblob(16)))"]:
            plan = prepare(self.db, Budget())
            self.db.execute(change)
            self.db.commit()
            with self.assertRaisesRegex(ValueError,'Generation changed'):
                publish(self.db,plan,Budget())
            self.assertFalse(self.db.in_transaction)
            self.assertIsNone(self.db.execute('SELECT 1 FROM registry_public_people_state WHERE ready_revision=revision').fetchone())

    def test_replacing_trigger_under_same_name_is_not_valid(self):
        self.db.executescript('''DROP TRIGGER public_people_people_update;
            CREATE TRIGGER public_people_people_update AFTER UPDATE ON people BEGIN SELECT 1; END;''')
        with self.assertRaisesRegex(ValueError,'altered'):
            prepare(self.db, Budget())

    def test_budget_digest_and_rollback(self):
        plan = prepare(self.db, Budget())
        for limited in [Budget(rows=1),Budget(bytes=1),Budget(changes=2)]:
            with self.assertRaisesRegex(ValueError,'budget'):
                publish(self.db,plan,limited)
        with self.assertRaisesRegex(ValueError,'plan changed'):
            publish(self.db,replace(plan,digest='0'*64),Budget())
        # Deny only the final readiness update after the actual inserts.
        def deny_stamp(action, table, column, database, trigger):
            return sqlite3.SQLITE_DENY if action==sqlite3.SQLITE_UPDATE and table=='registry_public_people_state' else sqlite3.SQLITE_OK
        self.db.set_authorizer(deny_stamp)
        try:
            with self.assertRaises(sqlite3.DatabaseError):
                publish(self.db,plan,Budget())
        finally:
            self.db.set_authorizer(None)
        self.assertFalse(self.db.in_transaction)
        self.assertEqual(self.db.execute('SELECT count(*) FROM registry_public_people_stats').fetchone()[0],0)
        self.assertEqual(publish(self.db,plan,Budget()).writes,3)

    def test_real_wal_connections_cannot_publish_a_replaced_projection(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'test.sqlite'
            a = sqlite3.connect(path)
            b = sqlite3.connect(path)
            try:
                self.db.backup(a)
                a.execute('PRAGMA journal_mode=WAL')
                candidate = prepare(a, Budget())
                b.execute("UPDATE people SET name_latin='New' WHERE id=11")
                b.commit()
                with self.assertRaisesRegex(ValueError,'Generation changed'):
                    publish(a, candidate, Budget())
                publish(a,prepare(a,Budget()),Budget())
                self.assertEqual(b.execute('SELECT name_latin FROM registry_public_people_stats WHERE person_id=11').fetchone(), ('New',))
            finally:
                a.close(); b.close()

    def test_vm_budget_stops_large_projection_before_writing(self):
        self.db.executescript('''WITH RECURSIVE n(i) AS (SELECT 100 UNION ALL SELECT i+1 FROM n WHERE i<2100)
            INSERT INTO people(id,name_latin) SELECT i,'Fixture' FROM n;''')
        with self.assertRaisesRegex(sqlite3.OperationalError,'interrupted'):
            prepare(self.db, Budget(vm_steps=1000))
        self.assertFalse(self.db.in_transaction)
        self.assertEqual(self.db.execute('SELECT count(*) FROM registry_public_people_stats').fetchone()[0],0)

    def test_invalid_or_repeated_associations_cannot_publish(self):
        self._publish()
        for role in ('unknown', None, 'breeder'):
            with self.subTest(role=role):
                self.db.execute('INSERT INTO horse_people VALUES(1,11,?)',(role,))
                self.db.commit()
                with self.assertRaisesRegex(ValueError,'association'):
                    prepare(self.db,Budget())
                self.assertIsNone(self.db.execute('SELECT 1 FROM registry_public_people_state WHERE ready_revision=revision').fetchone())
                self.db.execute('DELETE FROM horse_people WHERE rowid=(SELECT MAX(rowid) FROM horse_people)')
                self.db.commit()

    def test_mixed_delta_replaces_only_changed_rows(self):
        self._publish()
        self.db.executescript('''UPDATE people SET name_latin='Changed' WHERE id=11;
            UPDATE people SET deleted_at='withdrawn' WHERE id=10;
            INSERT INTO people VALUES(14,'New',NULL,NULL);
            INSERT INTO horse_people VALUES(1,14,'owner');''')
        plan=prepare(self.db,Budget())
        self.assertEqual((plan.upserts,plan.deletes,plan.writes),(2,1,4))
        publish(self.db,plan,Budget())
        self.assertEqual(self.db.execute('SELECT person_id,name_latin,horse_count FROM registry_public_people_stats ORDER BY person_id').fetchall(),[(11,'Changed',1),(14,'New',1)])

    def test_empty_snapshot_is_published_not_unavailable(self):
        self.db.execute('DELETE FROM people'); self.db.commit()
        plan=prepare(self.db,Budget());self.assertEqual((plan.rows,plan.writes),(0,1))
        publish(self.db,plan,Budget())
        self.assertEqual(self.db.execute('SELECT ready_revision=revision FROM registry_public_people_state').fetchone(),(1,))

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
