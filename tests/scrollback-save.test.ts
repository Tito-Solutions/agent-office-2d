import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import headless from '@xterm/headless';
import serialize from '@xterm/addon-serialize';
import { SAVED_LINES, Scrollbacks } from '../src/server/workers/saves.js';
import { SCROLLBACK } from '../src/server/ptys.js';
import type { Worker } from '../src/server/workers/types.js';

function dataDir(t: { after(fn: () => void): void }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'agent-office-saves-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A worker whose terminal has printed `lines` numbered lines, as much of it as a save needs. */
async function worker(id: string, lines: number): Promise<Worker> {
  const term = new headless.Terminal({ cols: 80, rows: 10, scrollback: SCROLLBACK, allowProposedApi: true });
  const ser = new serialize.SerializeAddon();
  term.loadAddon(ser as any);
  let out = '';
  for (let i = 1; i <= lines; i++) out += `line ${i}\r\n`;
  await new Promise<void>((resolve) => term.write(out, resolve));
  return { info: { id }, term, ser, unsaved: true } as unknown as Worker;
}

/** One turn of the event loop, so one queued save goes out. */
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

const saved = (dir: string, id: string) => path.join(dir, 'scrollback', `${id}.ansi`);
const savedLines = (dir: string, id: string) => readFileSync(saved(dir, id), 'utf8').split(/\r?\n/).filter((l) => l.includes('line ')).length;

test('queued saves go one per turn of the event loop, not all in one tick', async (t) => {
  const dir = dataDir(t);
  const workers = new Map<string, Worker>();
  for (const id of ['a', 'b', 'c']) workers.set(id, await worker(id, 20));
  const scrollbacks = new Scrollbacks(dir, workers);

  for (const id of workers.keys()) scrollbacks.queue(id);
  assert.equal(scrollbacks.pending, 3, 'all three are in line');
  assert.ok(!existsSync(saved(dir, 'a')), 'queueing writes nothing of its own');

  await turn();
  assert.equal(scrollbacks.pending, 2, 'one went');
  assert.ok(existsSync(saved(dir, 'a')) && !existsSync(saved(dir, 'b')), 'the first in line, and only it');

  await turn();
  await turn();
  assert.equal(scrollbacks.pending, 0);
  for (const id of ['a', 'b', 'c']) assert.ok(existsSync(saved(dir, id)), `${id} was saved`);
});

test('a worker queued twice is only saved once, and saving it takes it out of the queue', async (t) => {
  const dir = dataDir(t);
  const workers = new Map([['a', await worker('a', 5)]]);
  const scrollbacks = new Scrollbacks(dir, workers);
  scrollbacks.queue('a');
  scrollbacks.queue('a');
  assert.equal(scrollbacks.pending, 1, 'it only waits once');
  scrollbacks.save(workers.get('a')!);
  assert.equal(scrollbacks.pending, 0, 'saving it now takes it out of the line');
  assert.equal(savedLines(dir, 'a'), 5);
});

test('the regular save keeps the last SAVED_LINES; a clean stop saves the whole scrollback', async (t) => {
  const dir = dataDir(t);
  const w = await worker('a', SAVED_LINES + 400);
  const scrollbacks = new Scrollbacks(dir, new Map([['a', w]]));

  scrollbacks.save(w);
  assert.equal(savedLines(dir, 'a'), SAVED_LINES, 'the regular save keeps its last lines');
  assert.ok(!readFileSync(saved(dir, 'a'), 'utf8').includes('line 1\r\n'), 'the oldest are left behind');
  assert.equal(w.unsaved, false, 'and it has nothing left to save');

  // A worker that went quiet has nothing 'unsaved', and the short save is all that is on disk for it:
  // the clean stop writes it whole anyway (see WorkerManager.shutdown).
  assert.equal(w.unsaved, false);
  scrollbacks.close(w);
  assert.equal(savedLines(dir, 'a'), SAVED_LINES + 400, 'a clean stop saves the lot, new output or not');
});

test("a clean stop just after a start leaves a restored worker's saved scrollback alone", async (t) => {
  const dir = dataDir(t);
  // What the last office left on disk: a worker's whole scrollback.
  const before = await worker('a', SAVED_LINES + 400);
  new Scrollbacks(dir, new Map([['a', before]])).save(before, SCROLLBACK);
  assert.equal(savedLines(dir, 'a'), SAVED_LINES + 400);

  // This office started it again: the restored scrollback is still being written into its new terminal
  // (xterm parses asynchronously), so the terminal is empty yet, and it has printed nothing new.
  const restarted = await worker('a', 0);
  restarted.unsaved = false;
  const scrollbacks = new Scrollbacks(dir, new Map([['a', restarted]]));
  scrollbacks.close(restarted);
  assert.ok(existsSync(saved(dir, 'a')), 'the saved scrollback is still there');
  assert.equal(savedLines(dir, 'a'), SAVED_LINES + 400, 'and still whole');
});

test('a clean stop saves whole a worker with new output, even one never saved before', async (t) => {
  const dir = dataDir(t);
  const w = await worker('a', SAVED_LINES + 50);
  const scrollbacks = new Scrollbacks(dir, new Map([['a', w]]));
  scrollbacks.close(w);
  assert.equal(savedLines(dir, 'a'), SAVED_LINES + 50);
  assert.equal(w.unsaved, false);
});

test('a closing office stands the queue down, and a worker going home takes its place in it', async (t) => {
  const dir = dataDir(t);
  const workers = new Map([['a', await worker('a', 5)], ['b', await worker('b', 5)]]);
  const scrollbacks = new Scrollbacks(dir, workers);

  scrollbacks.queue('a');
  scrollbacks.queue('b');
  scrollbacks.remove('a');
  assert.equal(scrollbacks.pending, 1, 'the worker that went home is out of the line');

  scrollbacks.stop();
  assert.equal(scrollbacks.pending, 0);
  await turn();
  await turn();
  assert.ok(!existsSync(saved(dir, 'b')), 'nothing goes out once the office is closing');
});
