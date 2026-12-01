"""Offline public facet staging: privacy, real SQL parity and publication fences."""
import hashlib
from contextlib import closing
import importlib.util
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('public_facets_candidate', ROOT / 'tools/prepare_public_facets.py')
facets = importlib.util.module_from_spec(spec)
spec.loader.exec_module(facets)


class PublicFacetCandidateTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.source = Path(self.directory.name) / 'source.sqlite'
        with closing(sqlite3.connect(self.source)) as conn, conn:
            conn.executescript('''CREATE TABLE registry_state(id INTEGER PRIMARY KEY,canonical_revision INTEGER);
              INSERT INTO registry_state VALUES(1,7);
              CREATE TABLE horses(id INTEGER PRIMARY KEY,is_active INTEGER DEFAULT 1,deleted_at TEXT,
                breed_desc TEXT,sex_desc TEXT,birth_place_desc TEXT,color_desc TEXT,main_strain_desc TEXT,
                imported_from_desc TEXT,birth_year INTEGER,is_dead INTEGER DEFAULT 0,is_imported INTEGER DEFAULT 0,
                is_sport INTEGER DEFAULT 0,is_stallion INTEGER DEFAULT 0,has_sport_card INTEGER DEFAULT 0);
              INSERT INTO horses(id,breed_desc,sex_desc,birth_year,is_imported,imported_from_desc,is_sport)
                VALUES(1,'Arabian','Female',2001,1,'Public country',1),(2,'Caspian','Male',2012,0,'NOT-AN-IMPORT',0);
              INSERT INTO horses(id,is_active,breed_desc,sex_desc,birth_year) VALUES(3,0,'PRIVATE-BREED','PRIVATE-SEX',1905);
              INSERT INTO horses(id,deleted_at,breed_desc,birth_year) VALUES(4,'withdrawn','DELETED-BREED',1991);
              CREATE TABLE private_evidence(secret TEXT); INSERT INTO private_evidence VALUES('PRIVATE-DOCUMENT');
            ''')

    def update(self, sql, params=()):
        with closing(sqlite3.connect(self.source)) as conn, conn:
            conn.execute(sql, params)

    def candidate(self):
        return facets.prepare(self.source, generated_at='2026-12-01T00:00:00Z')

    def test_numbered_migration_schema_is_supported_without_installing_any_snapshot(self):
        spec = importlib.util.spec_from_file_location('public_facet_fixture_schema', ROOT/'tools/ensure_schema.py')
        schema = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(schema)
        source = self.source.parent / 'full-schema.sqlite'
        schema.apply_migrations(source)
        with closing(sqlite3.connect(source)) as conn, conn:
            conn.execute("INSERT INTO horses(id,name_latin,breed_desc) VALUES(1,'Synthetic public','Arabian')")
            conn.execute("INSERT INTO horses(id,name_latin,is_active,breed_desc) VALUES(2,'Synthetic private',0,'PRIVATE-BREED')")
            before = conn.execute('SELECT canonical_revision,analytics_stale FROM registry_state WHERE id=1').fetchone()
        artifact = facets.prepare(source, generated_at='2026-12-01T00:00:00Z')
        self.assertEqual(artifact['content']['publicHorseCount'], 1)
        self.assertNotIn('PRIVATE-BREED', json.dumps(artifact))
        with closing(sqlite3.connect(source)) as conn:
            self.assertEqual(conn.execute('SELECT canonical_revision,analytics_stale FROM registry_state WHERE id=1').fetchone(), before)
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM analytics_snapshots').fetchone()[0], 0)

    def test_one_horse_projection_not_one_scan_for_each_facet(self):
        queries = []
        real_connect = sqlite3.connect
        def connect(*args, **kwargs):
            conn = real_connect(*args, **kwargs)
            conn.set_trace_callback(queries.append)
            return conn
        with patch.object(facets.sqlite3, 'connect', side_effect=connect):
            self.candidate()
        horse_reads = [sql for sql in queries if 'FROM horses' in sql]
        self.assertEqual(horse_reads, [facets.PUBLIC_ROWS_SQL])
        self.assertEqual(sum('SELECT canonical_revision' in sql for sql in queries), 1)
        self.assertFalse(any(word in sql.upper() for sql in queries for word in ['INSERT ', 'UPDATE ', 'DELETE ', 'CREATE ']))

    def test_public_only_not_private_deleted_evidence_or_nonimport_country(self):
        candidate = self.candidate()
        text = json.dumps(candidate)
        for secret in ['PRIVATE-BREED', 'PRIVATE-SEX', 'DELETED-BREED', 'PRIVATE-DOCUMENT', 'NOT-AN-IMPORT']:
            self.assertNotIn(secret, text)
        self.assertEqual(candidate['content']['publicHorseCount'], 2)
        self.assertEqual(candidate['content']['facets']['importedFrom'], [{'value': 'Public country', 'count': 1}])
        self.assertEqual(candidate['publicationState'], 'prepared-not-installed')
        self.assertNotIn('runtimeSummary', candidate)
        self.assertEqual(candidate['source']['canonicalRevision'], 7)

    def test_stamp_and_rows_use_one_snapshot_during_concurrent_wal_write(self):
        with closing(sqlite3.connect(self.source)) as setup:
            setup.execute('PRAGMA journal_mode=WAL')
        real_connect = sqlite3.connect
        writer = real_connect(self.source)
        self.addCleanup(writer.close)
        changed = False

        def connect(*args, **kwargs):
            conn = real_connect(*args, **kwargs)
            def trace(sql):
                nonlocal changed
                if sql.startswith('SELECT id,') and not changed:
                    changed = True
                    writer.execute("UPDATE horses SET color_desc='Concurrent color' WHERE id=1")
                    writer.execute('UPDATE registry_state SET canonical_revision=8')
                    writer.commit()
            conn.set_trace_callback(trace)
            return conn
        with patch.object(facets.sqlite3, 'connect', side_effect=connect):
            stable = self.candidate()
        self.assertTrue(changed)
        self.assertEqual(stable['source']['canonicalRevision'], 7)
        self.assertNotIn('Concurrent color', json.dumps(stable))
        current = self.candidate()
        self.assertEqual(current['source']['canonicalRevision'], 8)
        self.assertIn('Concurrent color', json.dumps(current))
        self.assertNotEqual(stable['source']['publicProjectionSha256'], current['source']['publicProjectionSha256'])

    def test_unpublished_import_field_does_not_change_public_projection(self):
        original = self.candidate()
        self.update("UPDATE horses SET imported_from_desc='DIFFERENT-NONIMPORT' WHERE id=2")
        self.assertEqual(original, self.candidate())

    def test_reproducible_and_does_not_modify_input_bytes(self):
        before = hashlib.sha256(self.source.read_bytes()).hexdigest()
        with patch('socket.socket', side_effect=AssertionError('Network forbidden')):
            first, second = self.candidate(), self.candidate()
        self.assertEqual(first, second)
        self.assertEqual(before, hashlib.sha256(self.source.read_bytes()).hexdigest())
        self.assertEqual(sorted(p.name for p in self.source.parent.iterdir()), ['source.sqlite'])

    def test_matches_actual_sqlite_public_facet_queries(self):
        # Exercise SQLite NOCASE/trim/upper, null placeholders, Unicode and ties.
        values = ['a', 'A', '  ', '\t', '-', '---', 'NULL', ' null ', 'N/A', 'na', 'Unknown', 'None', '0',
                  '9', 'Ä', 'ä', 'عرب', ' Arab ', 'A-B', None]
        with closing(sqlite3.connect(self.source)) as conn, conn:
            conn.executemany('INSERT INTO horses(id,breed_desc) VALUES(?,?)', enumerate(values, 10))
        result = self.candidate()['content']['facets']['breeds']
        with closing(sqlite3.connect(self.source)) as conn, conn:
            exact = conn.execute('''SELECT breed_desc,COUNT(*) AS n FROM horses
              WHERE deleted_at IS NULL AND is_active=1 AND breed_desc IS NOT NULL
                AND trim(breed_desc)<>'' AND upper(trim(breed_desc)) NOT IN ('NULL','N/A','NA','UNKNOWN','NONE','0')
                AND replace(trim(breed_desc),'-','')<>''
              GROUP BY breed_desc ORDER BY n DESC,breed_desc COLLATE NOCASE,breed_desc LIMIT 40''').fetchall()
        self.assertEqual(result, [{'value': value, 'count': count} for value, count in exact])

    def test_limits_facet_lists_and_uses_counts_then_ascii_nocase(self):
        with closing(sqlite3.connect(self.source)) as conn, conn:
            conn.executemany('INSERT INTO horses(id,breed_desc) VALUES(?,?)', [(100+i, f'Breed {i:03d}') for i in range(100)])
        result = self.candidate()['content']['facets']['breeds']
        self.assertEqual(len(result), 40)
        self.assertEqual(result[0]['value'], 'Arabian')
        self.assertEqual(result[1]['value'], 'Breed 000')

    def test_zero_population_remains_valid_and_flag_zeros_are_explicit(self):
        self.update('UPDATE horses SET is_active=0')
        candidate = self.candidate()
        self.assertEqual(candidate['content']['publicHorseCount'], 0)
        self.assertEqual(candidate['content']['facets']['lifecycle'], [])
        self.assertEqual(candidate['content']['facets']['decades'], [])
        self.assertTrue(all(row['count'] == 0 for row in candidate['content']['facets']['flags']))
        self.assertTrue(facets.verify(self.source, candidate)['verifiedAgainstLocalSource'])

    def test_same_count_content_change_is_detected_even_without_revision_bump(self):
        original = self.candidate()
        self.update("UPDATE horses SET color_desc='Changed public color' WHERE id=1")
        changed = self.candidate()
        self.assertEqual(original['content']['publicHorseCount'], changed['content']['publicHorseCount'])
        self.assertEqual(original['source']['canonicalRevision'], changed['source']['canonicalRevision'])
        self.assertNotEqual(original['source']['publicProjectionSha256'], changed['source']['publicProjectionSha256'])
        with self.assertRaisesRegex(ValueError, 'Candidate mismatch'):
            facets.verify(self.source, original)

    def test_activation_withdrawal_deletion_and_restoration_change_fingerprint(self):
        previous = self.candidate()
        for sql, total in [
            ('UPDATE horses SET is_active=1 WHERE id=3', 3),
            ("UPDATE horses SET deleted_at='withdrawn' WHERE id=1", 2),
            ('UPDATE horses SET deleted_at=NULL WHERE id=1', 3),
            ('UPDATE horses SET is_active=0 WHERE id=2', 2),
        ]:
            self.update(sql)
            current = self.candidate()
            self.assertEqual(current['content']['publicHorseCount'], total)
            self.assertNotEqual(current['source']['publicProjectionSha256'], previous['source']['publicProjectionSha256'])
            previous = current

    def test_private_only_change_does_not_leak_into_public_fingerprint(self):
        original = self.candidate()
        self.update("UPDATE horses SET breed_desc='PRIVATE-CHANGED' WHERE id=3")
        self.assertEqual(original, self.candidate())
        self.update('UPDATE registry_state SET canonical_revision=8')
        with self.assertRaisesRegex(ValueError, 'source'):
            facets.verify(self.source, original)

    def test_policy_content_or_publication_state_tampering_is_rejected(self):
        for field, value in [('audiencePolicy', 'all-horses'), ('publicationState', 'published'),
                             ('contentSha256', '0'*64), ('content', {'publicHorseCount': 2, 'facets': {}})]:
            with self.subTest(field=field):
                candidate = self.candidate()
                candidate[field] = value
                with self.assertRaisesRegex(ValueError, 'Candidate mismatch'):
                    facets.verify(self.source, candidate)

    def test_missing_source_schema_or_revision_fails_closed(self):
        missing = self.source.parent / 'missing.sqlite'
        with self.assertRaises(FileNotFoundError):
            facets.prepare(missing)
        self.assertFalse(missing.exists())
        with self.assertRaises(ValueError):
            facets.prepare(self.source.parent)
        with self.assertRaises(ValueError):
            facets.prepare(self.source, max_rows=0)
        self.update('DELETE FROM registry_state')
        with self.assertRaisesRegex(ValueError, 'revision'):
            self.candidate()
        self.update('INSERT INTO registry_state VALUES(1,7)')
        self.update('DROP TABLE horses')
        with self.assertRaises(sqlite3.OperationalError):
            self.candidate()

    def test_budget_failure_produces_no_artifact_and_no_input_write(self):
        output = self.source.parent / 'candidate.json'
        before = self.source.read_bytes()
        with self.assertRaisesRegex(ValueError, 'row budget'):
            facets.write_candidate(output, facets.prepare(self.source, max_rows=1))
        self.assertFalse(output.exists())
        self.assertEqual(before, self.source.read_bytes())
        with patch.object(facets, 'MAX_ARTIFACT_BYTES', 1):
            with self.assertRaisesRegex(ValueError, 'byte budget'):
                facets.write_candidate(output, self.candidate())
        self.assertFalse(output.exists())

    def test_no_overwrite_even_when_output_is_source_and_cli_is_offline(self):
        candidate = self.candidate()
        before = self.source.read_bytes()
        with self.assertRaises(FileExistsError):
            facets.write_candidate(self.source, candidate)
        self.assertEqual(before, self.source.read_bytes())
        output = self.source.parent / 'candidate.json'
        run = subprocess.run([sys.executable, str(ROOT/'tools/prepare_public_facets.py'), str(self.source), '--out', str(output)], capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stderr)
        run = subprocess.run([sys.executable, str(ROOT/'tools/prepare_public_facets.py'), str(self.source), '--verify', str(output)], capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertFalse(json.loads(run.stdout)['productionFreshnessVerified'])
        run = subprocess.run([sys.executable, str(ROOT/'tools/prepare_public_facets.py'), str(self.source), '--out', str(output)], capture_output=True, text=True)
        self.assertNotEqual(run.returncode, 0)


if __name__ == '__main__':
    unittest.main()
