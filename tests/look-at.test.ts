import test from 'node:test';
import assert from 'node:assert/strict';
import { toLookAt } from '../src/server/workers/terminal.js';
import type { Worker } from '../src/server/workers/types.js';

const worker = (id: string, printed: boolean, lookedAt = 0): Worker => ({ info: { id }, printed, lookedAt }) as unknown as Worker;
const ids = (ws: Iterable<Worker>) => [...ws].map((w) => w.info.id);

test('a worker that printed something is looked at, and is not looked at twice for it', () => {
  const w = worker('a', true);
  assert.deepEqual(ids(toLookAt([w], 1000)), ['a']);
  assert.equal(w.printed, false, 'marked as read');
  assert.equal(w.lookedAt, 1000, 'and when');
  assert.deepEqual(ids(toLookAt([w], 1100)), [], 'nothing new on it, and it was just read');
});

test('a worker printing nothing is still looked at now and then: one stuck on a login screen prints no more', () => {
  const w = worker('a', false, 1000);
  assert.deepEqual(ids(toLookAt([w], 5000)), [], 'not yet');
  assert.deepEqual(ids(toLookAt([w], 9001)), ['a'], 'once it has been long enough');
  assert.equal(w.lookedAt, 9001);
  assert.deepEqual(ids(toLookAt([w], 9100)), [], 'and the clock starts again');
});

test('a worker the office restored is looked at on the first tick, though it has printed nothing yet', () => {
  // restoreWorkers clears printed, and lookedAt starts at 0, which any real clock is long past.
  const restored = worker('a', false, 0);
  assert.deepEqual(ids(toLookAt([restored])), ['a']);
});
