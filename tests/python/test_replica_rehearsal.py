import hashlib
import sqlite3
import unittest
from dataclasses import replace
from tools.replica_rehearsal import Rehearsal, batch, chunks, encode, MAX_BYTES, MAX_CHUNK, synthetic


def card(i):
    return dict(id=i,latin='Test',native='اسب آزمایشی',year=2001,breed='test',sire=None,dam=None)


def expected(items):
    return len(items),hashlib.sha256(b''.join(encode(x)+b'\n' for x in items)).hexdigest()


class ProjectionTests(unittest.TestCase):
    def setUp(self):
        self.epoch='a'*32
        self.rev=3
        self.r=Rehearsal(self.epoch,self.rev)
        self.addCleanup(self.r.db.close)

    def chunk(self,items,after=0,kind='card'):
        return batch(self.epoch,self.rev,after,kind,items)

    def test_tombstones_first_then_visible_parents_and_seal(self):
        with self.assertRaises(ValueError):self.r.apply(self.chunk([card(1)]))
        self.r.apply(self.chunk([2],kind='hide'))
        with self.assertRaises(ValueError):self.r.seal('hide',expected([]))
        self.r.seal('hide',expected([2]))
        with self.assertRaisesRegex(ValueError,'tombstone'):self.r.apply(self.chunk([card(1),card(2)]))
        self.assertEqual(self.r.state(),('card',0))
        items=[card(1),dict(card(3),sire=1)]
        self.r.apply(self.chunk(items))
        self.r.seal('card',expected(items))
        self.assertEqual(self.r.state(),('sealed',0))
        with self.assertRaises(ValueError):self.r.apply(self.chunk([card(5)],after=3))

    def test_lost_acknowledgement_and_conflicting_replay(self):
        self.r.seal('hide',expected([]))
        op=self.chunk([card(1)])
        self.assertIsNone(self.r.receipt(op))
        self.r.apply(op) # simulate loss of the committed response
        writes=self.r.db.total_changes
        self.assertEqual(self.r.receipt(op),1)
        self.assertEqual(self.r.apply(op),1)
        self.assertEqual(writes,self.r.db.total_changes)
        with self.assertRaisesRegex(ValueError,'conflicting'):self.r.apply(self.chunk([card(2)]))
        with self.assertRaises(ValueError):self.r.apply(replace(op,epoch='b'*32))
        with self.assertRaises(ValueError):self.r.apply(replace(op,revision=4))
        with self.assertRaises(ValueError):self.r.apply(replace(op,payload=encode([card(2)])))
        with self.assertRaises(ValueError):self.r.apply(self.chunk([card(4)],after=3))

    def test_receipt_failure_rolls_back_rows_and_checkpoint(self):
        self.r.seal('hide',expected([]))
        self.r.db.execute("CREATE TRIGGER fault BEFORE INSERT ON receipt BEGIN SELECT RAISE(ABORT,'fixture'); END")
        op=self.chunk([card(1)])
        with self.assertRaises(sqlite3.IntegrityError):self.r.apply(op)
        self.assertEqual(self.r.digest('card'),expected([]))
        self.assertEqual(self.r.state(),('card',0))
        self.assertIsNone(self.r.receipt(op))

    def test_invisible_parent_or_corrupted_content_cannot_seal(self):
        self.r.seal('hide',expected([]))
        items=[dict(card(1),dam=2)]
        self.r.apply(self.chunk(items))
        with self.assertRaisesRegex(ValueError,'hidden parent'):self.r.seal('card',expected(items))
        self.r.db.execute('UPDATE card SET dam=NULL');self.r.db.commit()
        with self.assertRaisesRegex(ValueError,'readback'):self.r.seal('card',expected(items))
        self.assertEqual(self.r.state(),('card',1))

    def test_strict_scope_and_chunk_limits(self):
        for row in [dict(card(1),microchip='PRIVATE'),dict(card(1),passport_no='PRIVATE'),dict(card(1),sire=True),dict(card(1),native='ا'*513),card(0)]:
            with self.assertRaises(ValueError):self.chunk([row])
        with self.assertRaises(ValueError):self.chunk([card(2),card(1)])
        items=[dict(card(i),latin='L'*1000,native='ی'*500) for i in range(1,50)]
        parts=list(chunks(self.epoch,self.rev,'card',items))
        self.assertTrue(all(len(part.payload)<=MAX_BYTES for part in parts))
        self.assertGreater(len(parts),len(items)//MAX_CHUNK+1)
        self.r.seal('hide',expected([]))
        for part in parts:self.r.apply(part)
        self.r.seal('card',expected(items))
        self.assertFalse(synthetic(17)['promotion_allowed'])
