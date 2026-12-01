"""SQLite/D1 accelerator invariants. Executes real triggers and rollback."""
import random
import sqlite3
import unittest
from pathlib import Path

SQL = (Path(__file__).resolve().parents[2] / 'ops/d1/serving-counts.sql').read_text()

class ServingCountsTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript('''PRAGMA foreign_keys=ON;
        CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active INTEGER,deleted_at TEXT);
        CREATE TABLE horse_search_source(horse_id INTEGER PRIMARY KEY REFERENCES horses(id) ON DELETE CASCADE, name TEXT); 
        INSERT INTO horses VALUES(1,1,NULL),(2,0,NULL),(3,1,'withdrawn');
        INSERT INTO horse_search_source VALUES(1,'one'),(2,'two'),(3,'three');''')
        self.db.executescript(SQL)

    def tearDown(self):
        self.db.close()

    def parity(self):
        expected = (self.db.execute('SELECT COUNT(*) FROM horses WHERE is_active=1 AND deleted_at IS NULL').fetchone()[0],
                    self.db.execute('SELECT COUNT(*) FROM horse_search_source s JOIN horses h ON h.id=s.horse_id WHERE h.is_active=1 AND h.deleted_at IS NULL').fetchone()[0])
        self.assertEqual(self.db.execute('SELECT horses,search_rows FROM registry_serving_counts WHERE id=1').fetchone(), expected)

    def test_initial_and_repeat_install_preserve_canonical(self):
        before = self.db.execute('SELECT * FROM horses').fetchall()
        self.parity()
        self.db.executescript(SQL)
        self.parity()
        self.assertEqual(before, self.db.execute('SELECT * FROM horses').fetchall())
        plan = self.db.execute('EXPLAIN QUERY PLAN SELECT horses,search_rows FROM registry_serving_counts WHERE id=1').fetchall()
        self.assertIn('INTEGER PRIMARY KEY', str(plan))

    def test_visibility_search_moves_and_cascade(self):
        for sql in ["UPDATE horses SET is_active=0 WHERE id=1", "UPDATE horses SET is_active=1 WHERE id=2",
                    "UPDATE horses SET deleted_at=NULL WHERE id=3", "DELETE FROM horse_search_source WHERE horse_id=1",
                    "UPDATE horse_search_source SET horse_id=1 WHERE horse_id=2", "DELETE FROM horses WHERE id=3",
                    "DELETE FROM horses WHERE id=1", "DELETE FROM horses WHERE id=2"]:
            self.db.execute(sql)
            self.parity()

    def test_random_mutations_match_exact_counts(self):
        rng = random.Random(418)
        for i in range(1000):
            key = rng.randrange(1, 45)
            op = rng.randrange(6)
            if op == 0:
                self.db.execute('INSERT INTO horses VALUES(?,1,NULL) ON CONFLICT(id) DO UPDATE SET is_active=excluded.is_active,deleted_at=NULL', (key,))
            elif op == 1:
                self.db.execute('UPDATE horses SET is_active=? WHERE id=?', (rng.choice([0, 1, None]), key))
            elif op == 2:
                self.db.execute('UPDATE horses SET deleted_at=? WHERE id=?', (rng.choice([None, 'gone']), key))
            elif op == 3:
                self.db.execute("INSERT INTO horse_search_source SELECT id,'synthetic' FROM horses WHERE id=? ON CONFLICT(horse_id) DO UPDATE SET name=excluded.name", (key,))
            elif op == 4:
                self.db.execute('DELETE FROM horse_search_source WHERE horse_id=?', (key,))
            else:
                self.db.execute('DELETE FROM horses WHERE id=?', (key,))
            self.parity()

    def test_failed_transaction_rolls_back_counter_and_records(self):
        self.db.commit()
        try:
            with self.db:
                self.db.execute('DELETE FROM horses WHERE id=1')
                self.db.execute("INSERT INTO horse_search_source VALUES(999,'foreign key must fail')")
        except sqlite3.IntegrityError:
            pass
        else:
            self.fail('Expected a failed transaction')
        self.parity()
        self.assertEqual(self.db.execute('SELECT count(*) FROM horses WHERE id=1').fetchone()[0], 1)

if __name__ == '__main__':
    unittest.main()
