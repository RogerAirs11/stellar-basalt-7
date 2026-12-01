import csv
import importlib.util
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('prepare_rating', ROOT / 'tools/prepare-rating-evidence.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
URI = 'github://RogerAirs11/basalt-data-vault/scrape-2026-11-25/extracted/rating_history.csv'

class RatingEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / 'source.csv'
        self.db = sqlite3.connect(':memory:')
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.executescript((ROOT/'migrations/0126_rating_event_evidence.sql').read_text())
        self.values = ['source-01','1','1402/01/01','2023-03-21','51',"note 'quoted' \n متن"]
        self.write([self.values, self.values, [*self.values[:5], 'conflicting note']])

    def tearDown(self):
        self.db.close()
        self.temp.cleanup()

    def write(self, rows):
        with self.path.open('w', encoding='utf-8', newline='') as out:
            writer=csv.writer(out); writer.writerow(mod.FIELDS); writer.writerows(rows)

    def apply(self, plan):
        with self.db:
            for sql in plan['statements']:
                self.db.execute(sql)

    def readback(self, plan):
        events=[dict(x) for x in self.db.execute('SELECT * FROM asb_rating_event_evidence')]
        occurrences=[dict(x) for x in self.db.execute('SELECT * FROM asb_rating_event_occurrences WHERE import_id=?', (plan['import_id'],))]
        return events, occurrences

    def test_preserves_codes_conflicts_unicode_and_duplicate_occurrences(self):
        plan=mod.prepare(self.path, URI)
        self.apply(plan)
        events, occurrences=self.readback(plan)
        self.assertEqual(plan['unique_events'], 2)
        self.assertEqual(plan['exact_duplicate_lines'], 1)
        self.assertEqual(mod.verify_readback(plan, events, occurrences)['verified_occurrences'], 3)
        self.assertEqual({x['distance_raw'] for x in events}, {'1'})
        self.assertIn(self.values[-1], {x['note_raw'] for x in events})

    def test_replay_and_interrupted_resume_are_idempotent(self):
        plan=mod.prepare(self.path, URI, batch_size=1)
        for sql in plan['statements'][:3]: self.db.execute(sql)
        self.apply(plan)
        changes=self.db.total_changes
        self.apply(plan)
        self.assertEqual(changes, self.db.total_changes)
        mod.verify_readback(plan, *self.readback(plan))

    def test_corruption_or_missing_occurrence_fails_readback(self):
        plan=mod.prepare(self.path, URI); self.apply(plan)
        events, occurrences=self.readback(plan)
        with self.assertRaises(ValueError): mod.verify_readback(plan, events, occurrences[:-1])
        events[0]['note_raw']='mutated'
        with self.assertRaises(ValueError): mod.verify_readback(plan, events, occurrences)

    def test_bom_is_duplicate_backup_not_new_import(self):
        first=mod.prepare(self.path, URI)
        self.path.write_bytes(b'\xef\xbb\xbf'+self.path.read_bytes())
        second=mod.prepare(self.path, URI)
        self.assertEqual(first, second)
        self.assertNotIn('UPDATE horses', '\n'.join(first['statements']))
        self.assertNotIn('REPLACE', '\n'.join(first['statements']))

    def test_refuses_malformed_or_over_budget_source(self):
        self.path.write_text('unexpected,header\na,b\n')
        with self.assertRaises(ValueError): mod.prepare(self.path, URI)
        self.write([[*self.values[:-1], 'x'*16001]])
        with self.assertRaises(ValueError): mod.prepare(self.path, URI)
        self.write([self.values])
        with self.assertRaises(ValueError): mod.prepare(self.path, 'https://unreviewed.invalid')

if __name__ == '__main__': unittest.main()
