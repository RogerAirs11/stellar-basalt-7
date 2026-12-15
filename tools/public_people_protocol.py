"""D05: offline SQLite people publisher. No network, credentials, DDL or CLI.

Use only with a dedicated connection to a disposable SQLite rehearsal copy.
The SQL projection is full-cohort; only changed rows are written. The VM
budget is a local safety limit, not an estimate of Cloudflare billing.
"""
from contextlib import contextmanager
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
import json
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
INSTALL = (ROOT / 'ops/d1/public-people.sql').read_text()
PROJECT = (ROOT / 'ops/d1/public-people-publish.sql').read_text().strip().rstrip(';')
POLICY = 'public-active-v1'
FIELDS = ('person_id', 'has_name', 'name_latin', 'name_native', 'owner_count',
          'breeder_count', 'importer_count', 'passport_receiver_count', 'horse_count')
COLUMNS = ','.join(FIELDS)
STORED = f'SELECT {COLUMNS} FROM registry_public_people_stats ORDER BY person_id'
UPSERT = (f'INSERT INTO registry_public_people_stats({COLUMNS}) VALUES(?,?,?,?,?,?,?,?,?) '
          'ON CONFLICT(person_id) DO UPDATE SET ' + ','.join(f'{k}=excluded.{k}' for k in FIELDS[1:]))


@dataclass(frozen=True)
class Budget:
    rows: int = 50000
    changes: int = 1000
    bytes: int = 8 * 1024 * 1024
    vm_steps: int = 30_000_000


@dataclass(frozen=True)
class Plan:
    epoch: str
    revision: int
    digest: str
    rows: int
    bytes: int
    upserts: int
    deletes: int
    stamp: bool

    @property
    def writes(self):
        return self.upserts + self.deletes + int(self.stamp)


def _trigger_map(db):
    return dict(db.execute("SELECT name,sql FROM main.sqlite_master WHERE type='trigger' AND name GLOB 'public_people_*'"))


def _expected():
    scratch = sqlite3.connect(':memory:')
    try:
        scratch.executescript('CREATE TABLE horses(id,is_active,deleted_at); CREATE TABLE people(id,name_latin,name_native,deleted_at); CREATE TABLE horse_people(horse_id,person_id,role);' + INSTALL)
        return _trigger_map(scratch)
    finally:
        scratch.close()


EXPECTED = _expected()


@contextmanager
def _transaction(db, budget, writing):
    if db.in_transaction or db.row_factory is not None:
        raise ValueError('Dedicated idle SQLite connection with default rows required')
    if any(type(v) is not int or v < 0 for v in vars(budget).values()) or budget.vm_steps < 100:
        raise ValueError('Invalid publication budget')
    if db.execute('SELECT 1 FROM sqlite_temp_master LIMIT 1').fetchone():
        raise ValueError('Unexpected temporary schema')
    remaining = budget.vm_steps // 100
    def progress():
        nonlocal remaining
        remaining -= 1
        return int(remaining < 0)
    db.set_progress_handler(progress, 100)
    try:
        db.execute('BEGIN IMMEDIATE' if writing else 'BEGIN')
        if len(EXPECTED) != 9 or _trigger_map(db) != EXPECTED:
            raise ValueError('Missing or altered people invalidation triggers')
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('registry_public_people_state','registry_public_people_stats') LIMIT 1").fetchone():
            raise ValueError('Unexpected publication target triggers')
        yield
        db.commit()
    except BaseException:
        db.set_progress_handler(None, 0)
        db.rollback()
        raise
    finally:
        db.set_progress_handler(None, 0)


def _rows(db, query, budget):
    size = 0
    for i, row in enumerate(db.execute(query), 1):
        if i > budget.rows:
            raise ValueError('People row budget exceeded')
        line = (json.dumps(row, ensure_ascii=False, separators=(',', ':'), allow_nan=False)+'\n').encode()
        size += len(line)
        if size > budget.bytes:
            raise ValueError('People byte budget exceeded')
        yield row, line


def _state(db):
    state = db.execute('SELECT epoch,revision,ready_revision,audience_policy FROM registry_public_people_state WHERE id=1').fetchone()
    if not state or not re.fullmatch('[a-f0-9]{32}', state[0]) or type(state[1]) is not int or not 0 <= state[1] < 2**53:
        raise ValueError('Invalid people generation')
    return state


def _hash(epoch, revision):
    return sha256(f'people-v1:{POLICY}:{epoch}:{revision}\n'.encode())


def _plan(db, budget):
    epoch, revision, ready, audience = _state(db)
    # Independent audit of imported/legacy SQLite copies that may lack the
    # production CHECK or compound primary key. Never stamp ambiguous counts.
    invalid = db.execute('''SELECT 1 FROM horse_people
        GROUP BY horse_id,person_id,role
        HAVING horse_id IS NULL OR person_id IS NULL OR role IS NULL
          OR role NOT IN ('owner','breeder','importer','passport_receiver')
          OR COUNT(*)<>1 LIMIT 1''').fetchone()
    if invalid:
        raise ValueError('Invalid or duplicate horse-person association')
    digest = _hash(epoch, revision)
    upserts, deletes = [], []
    current = iter(_rows(db, STORED, budget))
    old = next(current, None)
    count = size = 0
    for row, line in _rows(db, PROJECT, budget):
        digest.update(line)
        count += 1
        size += len(line)
        while old and old[0][0] < row[0]:
            deletes.append((old[0][0],))
            old = next(current, None)
        if not old or old[0] != row:
            upserts.append(row)
        if old and old[0][0] == row[0]:
            old = next(current, None)
    while old:
        deletes.append((old[0][0],))
        old = next(current, None)
    stamp = bool(deletes or upserts or ready != revision or audience != POLICY)
    plan = Plan(epoch, revision, digest.hexdigest(), count, size, len(upserts), len(deletes), stamp)
    if plan.writes > budget.changes:
        raise ValueError('People write budget exceeded')
    return plan, upserts, deletes


def prepare(db, budget):
    """Only counts, version and a hash leave this transaction, never person rows."""
    with _transaction(db, budget, False):
        return _plan(db, budget)[0]


def publish(db, expected, budget):
    """Recompute under lock, apply the minimal delta and verify before commit."""
    with _transaction(db, budget, True):
        if _state(db)[:2] != (expected.epoch, expected.revision):
            raise ValueError('Generation changed; prepare again')
        plan, upserts, deletes = _plan(db, budget)
        if plan != expected:
            raise ValueError('Projection or write plan changed; prepare again')
        if not plan.stamp:
            return plan
        before = db.total_changes
        db.executemany('DELETE FROM registry_public_people_stats WHERE person_id=?', deletes)
        db.executemany(UPSERT, upserts)
        digest = _hash(plan.epoch, plan.revision)
        for _, line in _rows(db, STORED, budget):
            digest.update(line)
        if digest.hexdigest() != plan.digest:
            raise ValueError('People readback mismatch')
        cursor = db.execute('''UPDATE registry_public_people_state
            SET ready_revision=revision, audience_policy=?, updated_at=CURRENT_TIMESTAMP
            WHERE id=1 AND epoch=? AND revision=?''', (POLICY, plan.epoch, plan.revision))
        if cursor.rowcount != 1 or db.total_changes-before != plan.writes:
            raise ValueError('Unexpected publication changes')
        return plan
