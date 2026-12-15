"""SQLite verification for D1 efficiency indexes, racing counter, and people summary invalidation."""
from pathlib import Path
import sqlite3
import unittest

ROOT = Path(__file__).resolve().parents[2]
EFFICIENCY_SQL = (ROOT / "ops/d1/efficiency-indexes.sql").read_text()
RACING_SQL = (ROOT / "ops/d1/public-racing.sql").read_text()
PEOPLE_SUMMARY_TRIGGERS_SQL = (ROOT / "ops/d1/public-people-summary-triggers.sql").read_text()
ROUTES_SOURCE = (ROOT / "src/api/routes.ts").read_text()
RACING_SOURCE = (ROOT / "src/api/modules/racing.ts").read_text()
WORKER_SOURCE = (ROOT / "src/worker.ts").read_text()


class EfficiencyGuardTests(unittest.TestCase):
    def test_sources_use_optimized_projections_and_no_unmetered_warm(self):
        # Patch06 retired the unverified analytics summary. Keep the bounded
        # projection guard; test-v37-public-reads.cjs exercises actual SQL plans.
        projection=(ROOT/'src/registry/publicHorseProjection.ts').read_text()
        self.assertIn('registryHorseDeepPageSelectSql(plan)', ROUTES_SOURCE)
        self.assertIn('WITH page_ids AS MATERIALIZED',projection)
        self.assertIn('hp.is_current=1 AND p.deleted_at IS NULL',projection)
        self.assertNotIn('horse_registry_people_summary',projection)
        self.assertIn("WITH page_races AS MATERIALIZED", RACING_SOURCE)
        self.assertIn("publicRacingBrowseBatch", RACING_SOURCE)
        self.assertNotIn("warmUrls", WORKER_SOURCE)
        self.assertNotIn("revalidateEdgeCache", WORKER_SOURCE)
        self.assertIn("if (hourly) {", WORKER_SOURCE)
        self.assertNotIn("https://iraho.ir", WORKER_SOURCE)

    def test_efficiency_indexes_and_racing_triggers_work_on_sqlite(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript(
            """
            CREATE TABLE horses(id INTEGER PRIMARY KEY, is_active INTEGER DEFAULT 1, deleted_at TEXT);
            CREATE TABLE data_quality_issues(id INTEGER PRIMARY KEY, horse_id INTEGER, issue_code TEXT, severity TEXT, resolved_at TEXT);
            CREATE TABLE racing_races(race_id TEXT PRIMARY KEY, week_date TEXT);
            CREATE TABLE racing_results(racehorse_id TEXT PRIMARY KEY, race_id TEXT, is_run INTEGER, rank INTEGER, registry_horse_id TEXT);
            INSERT INTO racing_races VALUES('r1','2026-11-01'),('r2','2026-11-02');
            """
        )
        db.executescript(EFFICIENCY_SQL)
        db.executescript(RACING_SQL)
        self.assertEqual(db.execute("SELECT total_races FROM registry_public_racing_state WHERE id=1").fetchone()[0], 2)
        db.execute("INSERT INTO racing_races VALUES('r3','2026-11-03')")
        self.assertEqual(db.execute("SELECT total_races FROM registry_public_racing_state WHERE id=1").fetchone()[0], 3)
        db.execute("DELETE FROM racing_races WHERE race_id='r1'")
        self.assertEqual(db.execute("SELECT total_races FROM registry_public_racing_state WHERE id=1").fetchone()[0], 2)

        plan = [r[3] for r in db.execute(
            "EXPLAIN QUERY PLAN SELECT severity, COUNT(*) FROM data_quality_issues WHERE resolved_at IS NULL GROUP BY severity"
        ).fetchall()]
        self.assertTrue(any("idx_quality_open_cover" in detail for detail in plan), plan)

    def test_people_summary_invalidation_triggers_evict_mutated_horse_only(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript(
            """
            CREATE TABLE horses(id INTEGER PRIMARY KEY, name_latin TEXT, is_active INTEGER DEFAULT 1, deleted_at TEXT);
            CREATE TABLE people(id INTEGER PRIMARY KEY, name_latin TEXT, name_native TEXT, deleted_at TEXT);
            CREATE TABLE horse_people(horse_id INTEGER, person_id INTEGER, role TEXT, is_current INTEGER, PRIMARY KEY(horse_id, person_id, role));
            CREATE TABLE horse_registry_people_summary(
              horse_id INTEGER PRIMARY KEY, owner_name TEXT, owner_name_native TEXT,
              breeder_name TEXT, breeder_name_native TEXT, importer_name TEXT, importer_name_native TEXT,
              passport_receiver_name TEXT, passport_receiver_name_native TEXT,
              source_revision TEXT NOT NULL, generated_at TEXT NOT NULL
            );
            INSERT INTO horses(id,name_latin) VALUES(1,'H1'),(2,'H2');
            INSERT INTO people(id,name_latin) VALUES(10,'Alice'),(11,'Bob');
            INSERT INTO horse_people VALUES(1,10,'owner',1),(2,11,'owner',1);
            INSERT INTO horse_registry_people_summary(horse_id,owner_name,source_revision,generated_at)
            VALUES(1,'Alice','rev1','2026-12-03'),(2,'Bob','rev1','2026-12-03');
            """
        )
        db.executescript(PEOPLE_SUMMARY_TRIGGERS_SQL)

        db.execute("INSERT INTO horse_people VALUES(1,11,'breeder',1)")
        self.assertIsNone(db.execute("SELECT 1 FROM horse_registry_people_summary WHERE horse_id=1").fetchone())
        self.assertIsNotNone(db.execute("SELECT 1 FROM horse_registry_people_summary WHERE horse_id=2").fetchone())

        db.execute("UPDATE people SET name_latin='Bob Updated' WHERE id=11")
        self.assertIsNone(db.execute("SELECT 1 FROM horse_registry_people_summary WHERE horse_id=2").fetchone())


if __name__ == "__main__":
    unittest.main()
