"""D10 offline rehearsal for narrow public cards, not a database sync client.

No credentials, file argument, remote connection, or live promotion path. A
caller must supply a consistent, approved projection; the executable only
creates synthetic data. Readback is not an independent withdrawal witness.
"""
from dataclasses import dataclass
import hashlib
import json
import re
import sqlite3

VERSION = 'fixture-public-card-v1'
MAX_SAFE = 2**53 - 1
COLUMNS = ('id', 'latin', 'native', 'breed', 'year', 'sire', 'dam')
ROW_BINDS = len(COLUMNS) + 1  # also persist revision in each narrow row
MAX_CHUNK = 100 // ROW_BINDS
MAX_BYTES = 16_384


def require(value, reason):
    if not value:
        raise ValueError(reason)


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True,
                      separators=(',', ':')).encode('utf-8')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def valid_id(value):
    return type(value) is int and 0 < value <= MAX_SAFE


def check_card(card):
    require(type(card) is dict and set(card) == set(COLUMNS), 'unapproved field set')
    require(valid_id(card['id']), 'invalid ID')
    for key in ('latin','native','breed'):
        v = card[key]
        require(v is None or (type(v) is str and len(v.encode()) <= 1024), 'invalid text')
    require(any((card[k] or '').strip() for k in ('latin','native')), 'missing name')
    require(card['year'] is None or (type(card['year']) is int and 1000 <= card['year'] <= 9999), 'invalid year')
    for key in ('sire','dam'):
        parent = card[key]
        require(parent is None or (valid_id(parent) and parent != card['id']), 'invalid parent')
    require(card['sire'] is None or card['sire'] != card['dam'], 'repeated parent')


@dataclass(frozen=True)
class Chunk:
    epoch: str
    revision: int
    after: int
    kind: str
    payload: bytes
    digest: str


def batch(epoch, revision, after, kind, items):
    require(type(epoch) is str and re.fullmatch('[a-f0-9]{32}',epoch), 'epoch')
    require(valid_id(revision) and (valid_id(after) or (type(after) is int and after == 0)), 'revision or cursor')
    require(kind in ('hide','card') and 0 < len(items) <= MAX_CHUNK, 'chunk bounds')
    last = after
    for item in items:
        if kind=='card':
            check_card(item)
        identifier = item['id'] if kind=='card' else item
        require(valid_id(identifier) and identifier > last, 'out-of-order ID')
        last = identifier
    data=encode(items)
    require(len(data)<=MAX_BYTES,'byte budget')
    return Chunk(epoch,revision,after,kind,data,sha(encode([VERSION,epoch,revision,after,kind])+b'\n'+data))


def chunks(epoch,revision,kind,items):
    after=0
    pending=[]
    for item in items:
        if pending and (len(pending)>=MAX_CHUNK or len(encode(pending+[item]))>MAX_BYTES):
            yield batch(epoch,revision,after,kind,pending)
            after=pending[-1]['id'] if kind=='card' else pending[-1]
            pending=[]
        pending.append(item)
    if pending:
        yield batch(epoch,revision,after,kind,pending)


class Rehearsal:
    """One private in-memory staging generation. No cross-generation reuse."""
    def __init__(self,epoch,revision,*,max_pages=16000):
        require(type(epoch) is str and re.fullmatch('[a-f0-9]{32}',epoch) and valid_id(revision),'invalid source generation')
        require(type(max_pages) is int and 10 <= max_pages <= 16000, 'invalid capacity')
        self.epoch,self.revision=epoch,revision
        self.db=sqlite3.connect(':memory:')
        self.db.execute('PRAGMA page_size=4096')
        self.db.execute(f'PRAGMA max_page_count={max_pages}')
        self.db.executescript('''
          CREATE TABLE tombstone(id INTEGER PRIMARY KEY);
          CREATE TABLE card(id INTEGER PRIMARY KEY,latin TEXT,native TEXT,breed TEXT,year INTEGER,sire INTEGER,dam INTEGER,revision INTEGER NOT NULL);
          CREATE TABLE receipt(kind TEXT,after_id INTEGER,digest TEXT,last_id INTEGER,PRIMARY KEY(kind,after_id)) WITHOUT ROWID;
          CREATE TABLE cursor_state(id INTEGER PRIMARY KEY,phase TEXT,last_id INTEGER);
          INSERT INTO cursor_state VALUES(1,'hide',0);
        ''')

    def state(self):
        return self.db.execute('SELECT phase,last_id FROM cursor_state WHERE id=1').fetchone()

    def receipt(self,chunk):
        require((chunk.epoch,chunk.revision)==(self.epoch,self.revision),'wrong generation')
        row=self.db.execute('SELECT digest,last_id FROM receipt WHERE kind=? AND after_id=?',(chunk.kind,chunk.after)).fetchone()
        if not row:
            return None
        require(row[0]==chunk.digest,'conflicting receipt')
        return row[1]

    def apply(self,chunk):
        require(type(chunk.payload) is bytes and len(chunk.payload)<=MAX_BYTES,'byte budget')
        require((chunk.epoch,chunk.revision)==(self.epoch,self.revision),'wrong generation')
        items=json.loads(chunk.payload)
        require(isinstance(items,list) and batch(chunk.epoch,chunk.revision,chunk.after,chunk.kind,items)==chunk,'digest mismatch')
        with self.db:
            self.db.execute('BEGIN IMMEDIATE')
            prior=self.receipt(chunk)
            if prior is not None:
                return prior
            require(self.state()==(chunk.kind,chunk.after),'out of order or sealed')
            if chunk.kind=='hide':
                self.db.executemany('INSERT INTO tombstone VALUES(?)',((i,) for i in items))
                last=items[-1]
            else:
                markers=','.join('?' for _ in items)
                hidden=self.db.execute(f'SELECT 1 FROM tombstone WHERE id IN ({markers}) LIMIT 1',[x['id'] for x in items]).fetchone()
                require(not hidden,'tombstone wins')
                values=','.join(['(?,?,?,?,?,?,?,?)']*len(items))
                args=[]
                for item in items:
                    args.extend(item[k] for k in COLUMNS)
                    args.append(self.revision)
                self.db.execute('INSERT INTO card VALUES '+values,args)
                last=items[-1]['id']
            self.db.execute('INSERT INTO receipt VALUES(?,?,?,?)',(chunk.kind,chunk.after,chunk.digest,last))
            self.db.execute('UPDATE cursor_state SET last_id=? WHERE id=1',(last,))
            return last

    def digest(self,kind):
        require(kind in ('hide','card'),'kind')
        sql='SELECT id FROM tombstone ORDER BY id' if kind=='hide' else 'SELECT id,latin,native,breed,year,sire,dam FROM card ORDER BY id'
        h=hashlib.sha256();count=0
        for row in self.db.execute(sql):
            h.update(encode(row[0] if kind=='hide' else dict(zip(COLUMNS,row)))+b'\n')
            count+=1
        return count,h.hexdigest()

    def seal(self,kind,expected):
        with self.db:
            self.db.execute('BEGIN IMMEDIATE')
            require(self.state()[0]==kind and self.digest(kind)==expected,'wrong phase or incomplete readback')
            if kind=='card':
                invalid=self.db.execute('''SELECT 1 FROM card c WHERE revision<>? OR
                    (sire IS NOT NULL AND NOT EXISTS(SELECT 1 FROM card p WHERE p.id=c.sire)) OR
                    (dam IS NOT NULL AND NOT EXISTS(SELECT 1 FROM card p WHERE p.id=c.dam)) OR
                    EXISTS(SELECT 1 FROM tombstone t WHERE t.id=c.id) LIMIT 1''',(self.revision,)).fetchone()
                require(not invalid,'hidden parent or record')
            self.db.execute('UPDATE cursor_state SET phase=?,last_id=0 WHERE id=1',('card' if kind=='hide' else 'sealed',))


def synthetic(size=91883):
    replica=Rehearsal('a'*32,7)
    def cards():
        for i in range(1,size+1):
            yield dict(id=i,latin='Synthetic '+sha(str(i).encode())[:14],native='نمونه '+str(i),breed='B'+str(i%20),year=1980+i%45,
                       sire=i-2 if i>2 else None,dam=i-1 if i>2 else None)
    def expected(items):
        h=hashlib.sha256();n=0
        for item in items:
            h.update(encode(item)+b'\n');n+=1
        return n,h.hexdigest()
    payload=0;transactions=0
    for kind,source in [('hide',lambda:range(size+1,size+51)),('card',cards)]:
        independent=expected(source())
        for chunk in chunks(replica.epoch,replica.revision,kind,source()):
            payload+=len(chunk.payload);transactions+=1
            replica.apply(chunk)
        replica.seal(kind,independent)
    report=dict(synthetic=True,version=VERSION,rows=size,tombstones=50,transactions=transactions,payload_bytes=payload,
                sqlite_bytes=replica.db.execute('PRAGMA page_count').fetchone()[0]*4096,sqlite_row_changes=replica.db.total_changes,
                max_rows_per_chunk=MAX_CHUNK,max_card_binds=MAX_CHUNK*ROW_BINDS,state=replica.state()[0],promotion_allowed=False)
    replica.db.close()
    return report


if __name__=='__main__':
    print(json.dumps(synthetic(),indent=2))
