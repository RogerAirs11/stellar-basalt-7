import test from 'node:test';
import assert from 'node:assert/strict';
import { composeAbortSignal, boundedMapSet } from './abortCompat';

test('composeAbortSignal propagates external abort immediately', () => {
  const ext = new AbortController();
  ext.abort('cancelled');
  const { signal, cleanup } = composeAbortSignal(5000, ext.signal);
  try {
    assert.equal(signal.aborted, true);
  } finally {
    cleanup();
  }
});

test('composeAbortSignal forwards later external abort and cleans up', () => {
  const ext = new AbortController();
  const { signal, cleanup } = composeAbortSignal(5000, ext.signal);
  assert.equal(signal.aborted, false);
  ext.abort('stop');
  assert.equal(signal.aborted, true);
  cleanup();
});

test('composeAbortSignal aborts on timeout', async () => {
  const { signal, cleanup } = composeAbortSignal(25);
  try {
    assert.equal(signal.aborted, false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(signal.aborted, true);
  } finally {
    cleanup();
  }
});

test('boundedMapSet enforces max size and keeps pinned/recent keys', () => {
  const map = new Map<string, number>();
  const pinned = new Set(['a']);
  boundedMapSet(map, 'a', 1, 3, pinned);
  boundedMapSet(map, 'b', 2, 3, pinned);
  boundedMapSet(map, 'c', 3, 3, pinned);
  // Touch 'b' so 'c' becomes oldest unpinned
  boundedMapSet(map, 'b', 20, 3, pinned);
  boundedMapSet(map, 'd', 4, 3, pinned);
  assert.equal(map.size, 3);
  assert.equal(map.has('a'), true);
  assert.equal(map.has('b'), true);
  assert.equal(map.has('d'), true);
  assert.equal(map.has('c'), false);
});
