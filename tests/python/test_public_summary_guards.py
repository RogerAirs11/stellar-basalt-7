"""Actual public quality SQL on disposable SQLite; no TypeScript/network needed."""
from pathlib import Path
import re
import sqlite3
import unittest

ROOT=Path(__file__).resolve().parents[2]
SOURCE=(ROOT/'src/api/routes.ts').read_text()
QUALITY=SOURCE.split('async function publicQualitySummary',1)[1].split('async function listPeople',1)[0]
SQL=re.findall(r'db.prepare\("([^"\n]+)"\)',QUALITY)


class PublicSummaryGuardTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:');self.addCleanup(self.db.close)
        self.db.executescript('''CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active,deleted_at);
          CREATE TABLE data_quality_issues(horse_id,issue_code,severity,resolved_at);
          INSERT INTO horses VALUES(1,1,NULL),(2,0,NULL),(3,1,'deleted');
          INSERT INTO data_quality_issues VALUES
          (1,'PUBLIC','warning',NULL),(2,'PRIVATE','error',NULL),(3,'DELETED','error',NULL),
          (NULL,'GLOBAL','warning',NULL),(1,'RESOLVED','warning','done');''')

    def test_uses_three_real_public_sql_statements(self):
        self.assertEqual(len(SQL),3)
        self.assertEqual(self.db.execute(SQL[0]).fetchone()[0],2)
        self.assertEqual(self.db.execute(SQL[1]).fetchall(),[('warning',2)])
        self.assertEqual({r[0] for r in self.db.execute(SQL[2])},{'PUBLIC','GLOBAL'})

    def test_withdrawal_and_quality_only_changes_are_observed(self):
        self.db.execute("INSERT INTO data_quality_issues VALUES(1,'NEW','warning',NULL)")
        self.assertEqual(self.db.execute(SQL[0]).fetchone()[0],3)
        self.db.execute('UPDATE horses SET is_active=0 WHERE id=1')
        self.assertEqual(self.db.execute(SQL[0]).fetchone()[0],1)

    def test_no_legacy_summary_shortcut_or_false_fresh_flag(self):
        self.assertNotIn('loadRuntimeSnapshot',QUALITY);self.assertNotIn('runtime.summary',QUALITY)
        self.assertNotIn('snapshotStale: false',QUALITY);self.assertIn('summarySource: "live-public-sql"',QUALITY)
        metadata=SOURCE.split('async function platformMeta',1)[1].split('async function registryAnalytics',1)[0]
        self.assertNotIn('runtime.summary.stats',metadata)
        self.assertIn('statsSource: "live-public-sql"',metadata)
        self.assertIn('snapshotStale: true',metadata)


if __name__=='__main__':unittest.main()
