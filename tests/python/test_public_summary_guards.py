"""Actual public quality SQL on disposable SQLite; no TypeScript/network needed."""
from pathlib import Path
import re
import sqlite3
import unittest

ROOT=Path(__file__).resolve().parents[2]
SOURCE=(ROOT/'src/api/routes.ts').read_text()
QUALITY=SOURCE.split('async function publicQualitySummary',1)[1].split('async function listPeople',1)[0]
MODEL=(ROOT/'src/db/publicQuality.ts').read_text()
SQL=re.search(r'PUBLIC_QUALITY_SQL = `([^`]+)`',MODEL).group(1)


class PublicSummaryGuardTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:');self.addCleanup(self.db.close)
        self.db.executescript('''CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active,deleted_at);
          CREATE TABLE data_quality_issues(horse_id,issue_code,severity,resolved_at);
          INSERT INTO horses VALUES(1,1,NULL),(2,0,NULL),(3,1,'deleted');
          INSERT INTO data_quality_issues VALUES
          (1,'PUBLIC','warning',NULL),(2,'PRIVATE','error',NULL),(3,'DELETED','error',NULL),
          (NULL,'GLOBAL','warning',NULL),(1,'RESOLVED','warning','done');''')

    def test_one_materialized_subject_pass_for_both_views(self):
        self.assertIn('readPublicQuality(db)',QUALITY)
        plan=[row[-1] for row in self.db.execute('EXPLAIN QUERY PLAN '+SQL)]
        self.assertEqual(sum(step.startswith('SCAN q') for step in plan),1)
        self.assertEqual(self.db.execute(SQL).fetchall(),[
            ('severity','warning',2),('code','GLOBAL',1),('code','PUBLIC',1)])

    def test_total_is_not_derived_from_the_top_twelve(self):
        self.db.executemany('INSERT INTO data_quality_issues VALUES(1,?,?,NULL)',
                            [(f'TEST{i:02}',severity) for i in range(20) for severity in ('warning','error')])
        rows=self.db.execute(SQL).fetchall()
        self.assertEqual(rows[:2],[('severity','warning',22),('severity','error',20)])
        self.assertEqual(rows[2:],[('code',f'TEST{i:02}',2) for i in range(12)])

    def test_no_visible_rows(self):
        self.db.execute('DELETE FROM data_quality_issues')
        self.assertEqual(self.db.execute(SQL).fetchall(),[])

    def test_withdrawal_and_quality_only_changes_are_observed(self):
        self.db.execute("INSERT INTO data_quality_issues VALUES(1,'NEW','warning',NULL)")
        self.assertEqual(self.db.execute(SQL).fetchone()[2],3)
        self.db.execute('UPDATE horses SET is_active=0 WHERE id=1')
        self.assertEqual(self.db.execute(SQL).fetchall(),[('severity','warning',1),('code','GLOBAL',1)])

    def test_no_legacy_summary_shortcut_or_false_fresh_flag(self):
        self.assertNotIn('loadRuntimeSnapshot',QUALITY);self.assertNotIn('runtime.summary',QUALITY)
        self.assertNotIn('snapshotStale: false',QUALITY);self.assertIn("summarySource:'live-public-sql'",MODEL)
        metadata=SOURCE.split('async function platformMeta',1)[1].split('async function registryAnalytics',1)[0]
        self.assertNotIn('runtime.summary.stats',metadata)
        self.assertIn('statsSource: "live-public-sql"',metadata)
        self.assertIn('snapshotStale: true',metadata)


if __name__=='__main__':unittest.main()
