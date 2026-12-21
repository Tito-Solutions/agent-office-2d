import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Hooks, Interactions, Keys, Messages, TICK_PHASES, Ticks, type KeyPress } from '../src/client/core/registry.js';

type Msg = { t: 'hello'; n: number } | { t: 'bye' };

test('messages run before the store, then the routers, then after, each in registration order', () => {
  const log: string[] = [];
  const messages = new Messages<Msg>((m) => log.push(`apply ${m.t}`));
  messages.on('hello', (m) => log.push(`after1 ${m.n}`));
  messages.on('hello', () => log.push('before1'), 'before');
  messages.onAny((m) => log.push(`any1 ${m.t}`));
  messages.on('hello', () => log.push('after2'), 'after');
  messages.on('hello', () => log.push('before2'), 'before');
  messages.onAny(() => log.push('any2'));
  messages.on('bye', () => log.push('bye after'));
  messages.dispatch({ t: 'hello', n: 7 });
  assert.deepEqual(log, ['before1', 'before2', 'apply hello', 'any1 hello', 'any2', 'after1 7', 'after2']);
  log.length = 0;
  messages.dispatch({ t: 'bye' });
  assert.deepEqual(log, ['apply bye', 'any1 bye', 'any2', 'bye after']);
});

test('a message handler taken out stops running, from the next message on', () => {
  const log: string[] = [];
  const messages = new Messages<Msg>(() => {});
  const off = messages.on('hello', () => {
    log.push('once');
    off();
  });
  messages.on('hello', () => log.push('always'));
  messages.dispatch({ t: 'hello', n: 1 });
  messages.dispatch({ t: 'hello', n: 2 });
  assert.deepEqual(log, ['once', 'always', 'always']);
});

const press = (code: string, extra: Partial<{ key: string; repeat: boolean }> = {}) => {
  const e = { code, key: extra.key ?? code, repeat: extra.repeat ?? false, prevented: false, preventDefault: () => (e.prevented = true) };
  return e;
};
type Press = ReturnType<typeof press>;

test('keys go to the guards, then emotes, then bindings', () => {
  const log: string[] = [];
  const keys = new Keys<Press>();
  keys.bind({ code: 'KeyE', run: () => void log.push('bound E') });
  keys.add('emote', (e) => (log.push('emote'), e.code === 'KeyG'));
  keys.add('guard', (e) => (log.push('guard'), e.key === 'typing'));
  assert.equal(keys.handle(press('KeyE', { key: 'typing' })), 'guard');
  assert.deepEqual(log, ['guard']);
  log.length = 0;
  assert.equal(keys.handle(press('KeyG')), 'emote');
  assert.deepEqual(log, ['guard', 'emote']);
  log.length = 0;
  assert.equal(keys.handle(press('KeyE')), 'bound');
  assert.deepEqual(log, ['guard', 'emote', 'bound E']);
  assert.equal(keys.handle(press('KeyZ')), null);
});

test('a binding with the code has the key even when it does nothing; the character counts only for other codes', () => {
  let carrying = false;
  const log: string[] = [];
  const keys = new Keys<Press>();
  keys.bind({ key: '/', preventDefault: true, run: () => void log.push('search') });
  keys.bind({ code: 'KeyQ', when: () => carrying, run: () => void log.push('put back') });
  keys.bind({ code: ['KeyP', 'KeyL'], run: (e) => e.code === 'KeyP' });
  // A layout where Q types '/': Q is Q's, carrying or not.
  assert.equal(keys.handle(press('KeyQ', { key: '/' })), 'claimed');
  carrying = true;
  assert.equal(keys.handle(press('KeyQ', { key: '/' })), 'bound');
  const slash = press('Slash', { key: '/' });
  assert.equal(keys.handle(slash), 'bound');
  assert.equal(slash.prevented, true);
  assert.deepEqual(log, ['put back', 'search']);
  // run() returning false: the key stops there, unhandled.
  assert.equal(keys.handle(press('KeyP')), 'bound');
  assert.equal(keys.handle(press('KeyL')), 'claimed');
});

test('a binding that swallows repeats takes them as handled without running', () => {
  let runs = 0;
  const keys = new Keys<Press>();
  keys.bind({ code: 'KeyV', repeat: false, run: () => void runs++ });
  keys.bind({ code: 'KeyT', preventDefault: true, run: () => void runs++ });
  assert.equal(keys.handle(press('KeyV')), 'bound');
  assert.equal(keys.handle(press('KeyV', { repeat: true })), 'bound');
  assert.equal(runs, 1);
  // Repeats run by default.
  const t = press('KeyT', { repeat: true });
  assert.equal(keys.handle(t), 'bound');
  assert.equal(runs, 2);
  assert.equal(t.prevented, true);
});

test('the key registry works with any key press shape', () => {
  const keys = new Keys<KeyPress>();
  keys.bind({ code: 'KeyH', run: () => {} });
  assert.equal(keys.handle({ code: 'KeyH', key: 'h', repeat: false, preventDefault() {} }), 'bound');
});

test('ticks run phase by phase in the frame order, and in registration order within a phase', () => {
  const log: string[] = [];
  const ticks = new Ticks();
  for (const phase of [...TICK_PHASES].reverse()) ticks.add(phase, () => log.push(phase));
  ticks.add('move', () => log.push('move 2'));
  ticks.add('render', (f) => log.push(`render 2 ${f.dt}`));
  ticks.run({ delta: 0.5, dt: 0.1, t: 3, now: 3000 });
  const want: string[] = [];
  for (const phase of TICK_PHASES) {
    want.push(phase);
    if (phase === 'move') want.push('move 2');
    if (phase === 'render') want.push('render 2 0.1');
  }
  assert.deepEqual(log, want);
  assert.throws(() => ticks.add('nope' as never, () => {}));
});

test('a tick taken out mid-frame still runs the rest of that frame', () => {
  const log: string[] = [];
  const ticks = new Ticks();
  const off = ticks.add('hud', () => {
    log.push('a');
    off();
  });
  ticks.add('hud', () => log.push('b'));
  const f = { delta: 0, dt: 0, t: 0, now: 0 };
  ticks.run(f);
  ticks.run(f);
  assert.deepEqual(log, ['a', 'b', 'b']);
});

test('hooks run in the order they were added, and one taken out stops running', () => {
  const log: string[] = [];
  const hooks = new Hooks();
  hooks.add(() => log.push('ball'));
  const off = hooks.add(() => log.push('wheel'));
  hooks.add(() => log.push('last'));
  hooks.run();
  assert.deepEqual(log, ['ball', 'wheel', 'last']);
  log.length = 0;
  off();
  hooks.run();
  assert.deepEqual(log, ['ball', 'last']);
});

test('a hook added while the hooks run runs from the next time on', () => {
  const log: string[] = [];
  const hooks = new Hooks();
  hooks.add(() => {
    log.push('first');
    hooks.add(() => log.push('late'));
  });
  hooks.run();
  assert.deepEqual(log, ['first']);
  log.length = 0;
  hooks.run();
  assert.deepEqual(log, ['first', 'late']);
});

test('interactions: one definition per kind, with its reach, hint and use', () => {
  const log: string[] = [];
  const things = new Interactions<{ it: It; hint: string; key: 'E' | 'O'; note: string | null }>();
  things.define('dog', { reach: 3.2, hint: () => 'pet the dog', use: (it, key, note) => void log.push(`${it.kind} ${key} ${note}`) });
  things.define('desk', { reach: 4.5, hint: (it) => `desk ${it.name}`, use: () => void log.push('desk') });
  assert.equal(things.reach('dog'), 3.2);
  assert.equal(things.hint({ kind: 'desk', name: 'D1' }), 'desk D1');
  things.use({ kind: 'dog' }, 'E', null);
  assert.deepEqual(log, ['dog E null']);
  assert.deepEqual(things.missing(['desk', 'dog', 'tv']), ['tv']);
  assert.deepEqual(things.kinds().sort(), ['desk', 'dog']);
  assert.throws(() => things.define('dog', { reach: 1, hint: () => '', use: () => {} }));
  assert.throws(() => things.hint({ kind: 'tv' }));
});

/** Every .ts file in the client, by its path under src/client, with its code (its comments taken out). */
function clientSources(): { file: string; src: string }[] {
  const root = path.join(import.meta.dirname, '../src/client');
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  return (readdirSync(root, { recursive: true }) as string[]).filter((rel) => rel.endsWith('.ts')).map((rel) => ({ file: rel.split(path.sep).join('/'), src: code(readFileSync(path.join(root, rel), 'utf8')) }));
}

/**
 * The kinds of thing you can use, as the client adds them to core/types.ts's InteractKinds (each
 * where it's defined), with the file each is added in. Every `interface InteractKinds` in the client
 * is read, and each line in one must be a kind (`name: true;`), so none can slip past.
 */
function interactKinds(): { kind: string; file: string }[] {
  const out: { kind: string; file: string }[] = [];
  for (const { file, src } of clientSources()) {
    for (const m of src.matchAll(/interface InteractKinds\b([^{]*)\{([^}]*)\}/g)) {
      assert.equal(m[1].trim(), '', `${file}: InteractKinds is only ever augmented, never extended`);
      for (const line of m[2].split('\n').map((l) => l.trim())) {
        if (!line) continue;
        const k = /^([a-z]+): true;$/.exec(line);
        assert.ok(k, `${file}: "${line}" in InteractKinds isn't a kind (name: true;)`);
        out.push({ kind: k[1], file });
      }
    }
    // Declared any other way, the scan above wouldn't see it.
    assert.equal([...src.matchAll(/\bInteractKinds\b/g)].length - [...src.matchAll(/interface InteractKinds\b/g)].length, file === 'core/types.ts' ? 1 : 0, `${file} names InteractKinds other than to add kinds to it`);
  }
  return out;
}

/** Every `interactions.define('kind', …)` in the client, wherever it lives, with the file it's in. */
function definedKinds(): { kind: string; file: string }[] {
  const out: { kind: string; file: string }[] = [];
  for (const { file, src } of clientSources()) for (const m of src.matchAll(/interactions\.define\(\s*'([a-z]+)'/g)) out.push({ kind: m[1], file });
  return out;
}

test('InteractKind is the kinds added to InteractKinds, and core/types.ts adds none itself', () => {
  const src = readFileSync(path.join(import.meta.dirname, '../src/client/core/types.ts'), 'utf8');
  assert.match(src, /^export interface InteractKinds \{\}$/m);
  assert.match(src, /^export type InteractKind = keyof InteractKinds;$/m);
  assert.deepEqual(interactKinds().filter((k) => k.file === 'core/types.ts'), []);
});

test('every kind of thing you can use has exactly one definition, in the file that adds the kind, and nothing else is defined', () => {
  const added = interactKinds();
  const kinds = added.map((k) => k.kind);
  assert.ok(kinds.length >= 12, `found ${kinds.length} kinds`);
  assert.deepEqual(
    kinds.filter((k, i) => kinds.indexOf(k) !== i),
    [],
    'kinds added more than once',
  );
  const defined = definedKinds();
  const count = new Map<string, number>();
  for (const d of defined) count.set(d.kind, (count.get(d.kind) ?? 0) + 1);
  assert.deepEqual(
    kinds.filter((k) => !count.has(k)),
    [],
    'kinds with no definition',
  );
  assert.deepEqual(
    [...count].filter(([, n]) => n > 1).map(([k]) => k),
    [],
    'kinds defined more than once',
  );
  assert.deepEqual(
    [...count.keys()].filter((k) => !kinds.includes(k)),
    [],
    'definitions for kinds InteractKinds does not have',
  );
  assert.deepEqual(
    defined.filter((d) => !added.some((a) => a.kind === d.kind && a.file === d.file)).map((d) => `${d.kind} in ${d.file}`),
    [],
    'kinds defined somewhere other than where they are added',
  );
});
