"""Real SQLite: publication fences, invalidation, rollback and projected parity."""
from contextlib import closing
import json
from pathlib import Path
import random
import re
import sqlite3
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'tools'))
import public_facet_protocol as protocol
import prepare_public_facets as prepare
import test_prepare_public_facets as fixtures

READ_SQL = re.search(r'PUBLIC_FACET_READ_SQL = `([^`]+)`', (ROOT/'src/db/publicFacets.ts').read_text()).group(1)


class PublicFacetPublicationTests(unittest.TestCase):
    setUpFixture = fixtures.PublicFacetCandidateTests.setUp
    update = fixtures.PublicFacetCandidateTests.update

    def setUp(self):
        self.setUpFixture()
        with closing(sqlite3.connect(self.source)) as conn:
            conn.executescript(protocol.INSTALL_SQL)

    def state(self):
        with closing(sqlite3.connect(self.source)) as conn:
            return conn.execute('SELECT epoch,revision FROM registry_public_facet_state WHERE id=1').fetchone()

    def trigger_sql(self):
        with closing(sqlite3.connect(self.source)) as conn:
            return dict(conn.execute("SELECT name,sql FROM sqlite_master WHERE type='trigger'"))

    def read(self):
        with closing(sqlite3.connect(self.source)) as conn:
            row = conn.execute(READ_SQL).fetchone()
            return json.loads(row[2]) if row else None

    def publish(self, candidate=None, stamp=None):
        stamp = stamp or self.state()
        candidate = candidate or prepare.prepare(self.source)
        with closing(sqlite3.connect(self.source)) as conn, conn:
            cursor = conn.execute(protocol.PUBLISH_SQL, protocol.publication_params(candidate, *stamp, self.trigger_sql()))
            return cursor.rowcount

    def test_first_publish_matches_public_candidate_without_changing_global_analytics(self):
        self.assertIsNone(self.read())
        self.assertEqual(self.publish(), 1)
        body = self.read()
        self.assertEqual(body['publicHorseCount'], 2)
        self.assertEqual(body['facets'], prepare.prepare(self.source)['content']['facets'])
        self.assertEqual(body['kind'], 'registry-public-facets')
        self.assertNotIn('PRIVATE-BREED', json.dumps(body))
        self.assertEqual(self.state()[1], 0)
        with closing(sqlite3.connect(self.source)) as conn:
            self.assertEqual(conn.execute('SELECT canonical_revision FROM registry_state WHERE id=1').fetchone()[0], 7)

    def test_every_public_facet_field_invalidates_even_with_same_total(self):
        changes = { 'breed_desc':'Changed breed','sex_desc':'Changed sex','birth_place_desc':'Changed place',
                    'color_desc':'Changed color','main_strain_desc':'Changed strain','imported_from_desc':'Changed country',
                    'birth_year':2025,'is_dead':1,'is_imported':1,'is_sport':1,'is_stallion':1,'has_sport_card':1 }
        for column, value in changes.items():
            with self.subTest(column=column):
                self.assertEqual(self.publish(), 1)
                old = self.state()
                self.update(f'UPDATE horses SET {column}=? WHERE id=2', (value,))
                self.assertEqual(self.state(), (old[0], old[1]+1))
                self.assertIsNone(self.read())
                self.assertEqual(prepare.prepare(self.source)['content']['publicHorseCount'], 2)

    def test_visibility_insert_delete_and_soft_delete_revoke_on_next_read(self):
        for sql in ["UPDATE horses SET is_active=1 WHERE id=3", "UPDATE horses SET is_active=0 WHERE id=3",
                    "UPDATE horses SET deleted_at='withdrawn' WHERE id=1", 'UPDATE horses SET deleted_at=NULL WHERE id=1',
                    "INSERT INTO horses(id,breed_desc) VALUES(9,'New public')", 'DELETE FROM horses WHERE id=9']:
            self.assertEqual(self.publish(), 1)
            self.update(sql)
            self.assertIsNone(self.read(), sql)

    def test_private_only_noops_and_unrelated_fields_do_not_consume_revision_writes(self):
        self.assertEqual(self.publish(), 1)
        before = self.state()
        for sql in ["UPDATE horses SET breed_desc='Changed private' WHERE id=3", 'DELETE FROM horses WHERE id=3',
                    "INSERT INTO horses(id,is_active,breed_desc) VALUES(10,0,'New private')",
                    'UPDATE horses SET sex_desc=sex_desc WHERE id=1', 'UPDATE horses SET is_active=is_active WHERE id=2']:
            self.update(sql)
            self.assertEqual(self.state(), before)
            self.assertIsNotNone(self.read())

    def test_rollback_restores_both_source_and_freshness(self):
        self.publish(); stamp = self.state()
        with closing(sqlite3.connect(self.source)) as conn:
            conn.execute('BEGIN')
            conn.execute('UPDATE horses SET is_active=0 WHERE id=1')
            self.assertIsNone(conn.execute(READ_SQL).fetchone())
            conn.rollback()
        self.assertEqual(self.state(), stamp)
        self.assertIsNotNone(self.read())

    def test_changed_source_fence_rejects_publication_instead_of_relabelling(self):
        stamp = self.state(); candidate = prepare.prepare(self.source)
        self.update("UPDATE horses SET color_desc='Changed public' WHERE id=1")
        self.assertEqual(self.publish(candidate, stamp), 0)
        self.assertIsNone(self.read())

    def test_epoch_fences_drop_reinstall_aba_even_when_revision_matches(self):
        old = self.state(); candidate = prepare.prepare(self.source)
        self.update('DROP TABLE registry_public_facet_state')
        with closing(sqlite3.connect(self.source)) as conn:
            conn.executescript(protocol.INSTALL_SQL)
        self.assertNotEqual(self.state()[0], old[0]); self.assertEqual(self.state()[1], old[1])
        self.assertEqual(self.publish(candidate, old), 0)

    def test_checked_trigger_sql_and_atomic_publish_predicate_reject_schema_drift(self):
        stamp = self.state(); candidate = prepare.prepare(self.source); actual = self.trigger_sql()
        params = protocol.publication_params(candidate, *stamp, actual)
        self.update('DROP TRIGGER public_facets_update')
        with closing(sqlite3.connect(self.source)) as conn, conn:
            self.assertEqual(conn.execute(protocol.PUBLISH_SQL, params).rowcount, 0)
        with self.assertRaisesRegex(ValueError, 'trigger'):
            protocol.publication_params(candidate, *stamp, self.trigger_sql())
        self.assertIsNone(self.read())

    def test_repeat_install_preserves_epoch_revision_and_snapshot(self):
        self.publish(); self.update("UPDATE horses SET color_desc='Changed' WHERE id=1")
        before = self.state()
        with closing(sqlite3.connect(self.source)) as conn:
            conn.executescript(protocol.INSTALL_SQL)
        self.assertEqual(self.state(), before)
        self.assertIsNone(self.read())

    def test_rejects_tampered_content_and_policy_before_generating_write_params(self):
        for field, value in [('audiencePolicy','all-horses'), ('contentSha256','0'*64), ('publicationState','published')]:
            candidate = prepare.prepare(self.source); candidate[field] = value
            with self.assertRaises(ValueError):
                protocol.publication_params(candidate, *self.state(), self.trigger_sql())

    def test_independent_sql_grouping_verifies_all_facet_lists_and_counts(self):
        candidate = prepare.prepare(self.source)
        with closing(sqlite3.connect(self.source)) as conn:
            self.assertTrue(protocol.verify_sqlite_content(conn, candidate))
            candidate['content']['facets']['breeds'][0]['count'] += 1
            with self.assertRaisesRegex(ValueError, 'Independent offline SQL'):
                protocol.verify_sqlite_content(conn, candidate)

    def test_randomized_updates_remain_exact_after_republication(self):
        rng = random.Random(5401)
        for _ in range(35):
            horse = rng.choice([1,2,3,4]); field = rng.choice(['is_active','is_imported','is_sport','is_dead'])
            self.update(f'UPDATE horses SET {field}=? WHERE id=?', (rng.randrange(2),horse))
            self.assertEqual(self.publish(), 1)
            self.assertEqual(self.read()['facets'], prepare.prepare(self.source)['content']['facets'])


if __name__ == '__main__':
    unittest.main()
