"""Pure offline publication protocol helpers. No network or production writes.
The operator owns credentials, backup, source export, budgets and readback.
"""
from pathlib import Path
import hashlib
import re
import sqlite3
from prepare_public_facets import canonical_json, KIND, POLICY, VERSION

ROOT = Path(__file__).resolve().parents[1]
INSTALL_SQL = (ROOT / 'ops/d1/public-facets.sql').read_text()
PUBLISH_SQL = (ROOT / 'ops/d1/public-facets-publish.sql').read_text()
TRIGGERS = ('public_facets_insert', 'public_facets_delete', 'public_facets_update')


def ddl_signature(sql):
    sql = re.sub(r'--[^\n]*', '', sql)
    sql = re.sub(r'\bIF\s+NOT\s+EXISTS\s+', '', sql, flags=re.I)
    return re.sub(r'\s+', ' ', sql).strip().rstrip(';').strip().lower()


def expected_triggers():
    """Derive expected DDL from the exact installer, not a second hand copy."""
    with_connection = sqlite3.connect(':memory:')
    try:
        with_connection.executescript('CREATE TABLE horses(id,is_active,deleted_at,breed_desc,sex_desc,birth_place_desc,color_desc,main_strain_desc,imported_from_desc,birth_year,is_dead,is_imported,is_sport,is_stallion,has_sport_card);' + INSTALL_SQL)
        return dict(with_connection.execute("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name LIKE 'public_facets_%'"))
    finally:
        with_connection.close()


def validate_triggers(actual):
    expected = expected_triggers()
    for name in TRIGGERS:
        if name not in actual or ddl_signature(actual[name]) != ddl_signature(expected[name]):
            raise ValueError('Missing or changed facet invalidation trigger: ' + name)
    return [actual[name] for name in TRIGGERS]


def validate_fence(epoch, revision):
    if not isinstance(epoch, str) or not re.fullmatch('[a-f0-9]{32}', epoch):
        raise ValueError('Invalid epoch')
    if type(revision) is not int or not 0 <= revision <= 9007199254740991:
        raise ValueError('Invalid revision')


def envelope(candidate, epoch, revision):
    validate_fence(epoch, revision)
    if (candidate.get('kind') != KIND or candidate.get('audiencePolicy') != POLICY
        or candidate.get('schemaVersion') != VERSION or candidate.get('algorithmVersion') != VERSION
        or candidate.get('publicationState') != 'prepared-not-installed'):
        raise ValueError('Unrecognized candidate policy/version/state')
    content = candidate['content']
    if hashlib.sha256(canonical_json(content).encode()).hexdigest() != candidate['contentSha256']:
        raise ValueError('Candidate content hash mismatch')
    if (type(content['publicHorseCount']) is not int or content['publicHorseCount'] < 0
        or candidate['source']['publicRowsProcessed'] != content['publicHorseCount']
        or not re.fullmatch('[a-f0-9]{64}', candidate['source']['publicProjectionSha256'])):
        raise ValueError('Invalid projected source/count')
    published = {'kind': 'registry-public-facets', 'schemaVersion': VERSION, 'algorithmVersion': VERSION,
                 'audiencePolicy': POLICY, 'epoch': epoch, 'revision': revision,
                 'generatedAt': candidate['generatedAt'], 'publicHorseCount': content['publicHorseCount'],
                 'facets': content['facets'], 'contentSha256': candidate['contentSha256'],
                 'publicProjectionSha256': candidate['source']['publicProjectionSha256']}
    if len(canonical_json(published).encode()) > 1_000_000:
        raise ValueError('Published envelope byte budget exceeded')
    return published


def publication_params(candidate, epoch, revision, actual_trigger_sql):
    return [canonical_json(envelope(candidate, epoch, revision)), revision, POLICY, epoch, revision,
            *validate_triggers(actual_trigger_sql)]


def verify_sqlite_content(conn, candidate):
    """Independent SQL GROUP BY checks on the OFFLINE projection, no cloud IO."""
    from prepare_public_facets import FACETS, FLAGS
    visible = 'deleted_at IS NULL AND is_active=1'
    result = {}
    for key, column, limit in FACETS:
        meaningful = f"{column} IS NOT NULL AND trim({column})<>'' AND upper(trim({column})) NOT IN ('NULL','N/A','NA','UNKNOWN','NONE','0') AND replace(trim({column}),'-','')<>''"
        extra = ' AND is_imported=1' if key == 'importedFrom' else ''
        rows = conn.execute(f'SELECT {column},COUNT(*) AS n FROM horses WHERE {visible}{extra} AND {meaningful} GROUP BY {column} ORDER BY n DESC,{column} COLLATE NOCASE,{column} LIMIT ?', (limit,))
        result[key] = [{'value': row[0], 'count': row[1]} for row in rows]
    result['decades'] = [{'value': r[0], 'count': r[1]} for r in conn.execute(f'SELECT CAST(birth_year/10 AS INTEGER)*10 AS decade,COUNT(*) FROM horses WHERE {visible} AND birth_year BETWEEN 1500 AND 2200 GROUP BY decade ORDER BY decade DESC LIMIT 80')]
    result['lifecycle'] = [{'value': r[0], 'count': r[1]} for r in conn.execute(f"SELECT CASE WHEN is_dead=1 THEN 'deceased' ELSE 'active' END AS label,COUNT(*) AS n FROM horses WHERE {visible} GROUP BY label ORDER BY n DESC,label COLLATE NOCASE,label")]
    result['flags'] = [{'value': key, 'count': conn.execute(f'SELECT COUNT(*) FROM horses WHERE {visible} AND {column}=1').fetchone()[0]} for key, column in FLAGS]
    total = conn.execute(f'SELECT COUNT(*) FROM horses WHERE {visible}').fetchone()[0]
    if candidate['content'] != {'publicHorseCount': total, 'facets': result}:
        raise ValueError('Independent offline SQL facet verification failed')
    return True
