"""Execute the EXACT shipped SQL; measure VM work, not an EXPLAIN guess.
The fallback branch may appear in EXPLAIN without ever running on the hot path.
No production database, network, dependencies or disk database involved.
"""
import re
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = (ROOT / 'src/db/publicBrowseBatch.ts').read_text()
SQL = re.search(r'PUBLIC_BROWSE_COUNT_SQL = `([^`]+)`', SOURCE).group(1)
EXACT = 'SELECT COUNT(*) FROM horses WHERE deleted_at IS NULL AND is_active=1'


class PublicBrowseCountTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript('''CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active INTEGER,deleted_at TEXT);
            CREATE TABLE registry_serving_counts(id INTEGER PRIMARY KEY,horses);
            INSERT INTO registry_serving_counts VALUES(1,0);''')

    def tearDown(self):
        self.db.close()

    def grow(self, size):
        current = self.db.execute('SELECT COUNT(*) FROM horses').fetchone()[0]
        self.db.executemany('INSERT INTO horses VALUES(?,1,NULL)', ((i,) for i in range(current + 1, size + 1)))
        self.db.execute('UPDATE registry_serving_counts SET horses=?', (size,))

    def measured(self, sql):
        # Warm preparation/schema checks before comparing execution work.
        self.db.execute(sql).fetchone()
        steps = 0
        def progress():
            nonlocal steps
            steps += 1
            return 0
        self.db.set_progress_handler(progress, 1)
        try:
            count = self.db.execute(sql).fetchone()[0]
        finally:
            self.db.set_progress_handler(None, 0)
        return count, steps

    def test_valid_counter_short_circuits_scan_and_has_constant_work(self):
        self.grow(2000)
        small = self.measured(SQL)
        self.grow(100000)
        large = self.measured(SQL)
        exact = self.measured(EXACT)
        self.assertEqual(small[0], 2000)
        self.assertEqual(large[0], exact[0])
        self.assertEqual(small[1], large[1])
        self.assertLess(large[1], 100)
        self.assertGreater(exact[1], large[1] * 1000)

    def test_empty_missing_invalid_and_zero_counter_rows(self):
        self.grow(3)
        self.db.execute("UPDATE horses SET is_active=0 WHERE id=2")
        self.db.execute("UPDATE horses SET deleted_at='withdrawn' WHERE id=3")
        for value in (None, -1, 1.5, 'bad', 9007199254740992):
            with self.subTest(value=value):
                self.db.execute('UPDATE registry_serving_counts SET horses=?', (value,))
                self.assertEqual(self.db.execute(SQL).fetchone()[0], 1)
        self.db.execute('DELETE FROM registry_serving_counts')
        self.assertEqual(self.db.execute(SQL).fetchone()[0], 1)
        self.db.execute('UPDATE horses SET is_active=0')
        self.db.execute('INSERT INTO registry_serving_counts VALUES(1,0)')
        self.assertEqual(self.db.execute(SQL).fetchone()[0], 0)

    def test_actual_installed_triggers_keep_browse_total_live_and_rollback_safe(self):
        self.db.executescript('DROP TABLE registry_serving_counts; CREATE TABLE horse_search_source(horse_id INTEGER PRIMARY KEY);')
        self.db.executescript((ROOT / 'ops/d1/serving-counts.sql').read_text())
        for statement in ("INSERT INTO horses VALUES(1,1,NULL)", "UPDATE horses SET is_active=0 WHERE id=1",
                          "UPDATE horses SET is_active=1 WHERE id=1", "UPDATE horses SET deleted_at='withdrawn' WHERE id=1",
                          "UPDATE horses SET deleted_at=NULL WHERE id=1", "DELETE FROM horses WHERE id=1"):
            self.db.execute(statement)
            self.assertEqual(self.db.execute(SQL).fetchone()[0], self.db.execute(EXACT).fetchone()[0])
        self.db.commit()
        self.db.execute('BEGIN')
        self.db.execute('INSERT INTO horses VALUES(2,1,NULL)')
        self.assertEqual(self.db.execute(SQL).fetchone()[0], 1)
        self.db.rollback()
        self.assertEqual(self.db.execute(SQL).fetchone()[0], 0)


if __name__ == '__main__':
    unittest.main()
