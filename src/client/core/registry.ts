/**
 * The registries every part of the office plugs into, instead of being wired by hand into the middle
 * of main.ts: what happens on each server message, who gets a key press, what runs each frame, and
 * what each kind of thing you can use does.
 *
 * Pure: nothing here touches the DOM, so it runs under node in the tests. The office's own
 * types (its messages, its key events, its hint bar) come in as type parameters (see context.ts).
 *
 * Every list here is copied when it changes rather than while it's walked, so a handler that adds or
 * removes one (itself included) mid-dispatch changes the next dispatch, not the one under way.
 */

/** A registration's handle: call it to take the registration back out. */
export type Off = () => void;

/** A list that's copied when it changes, so walking `items` is never disturbed by an add or a removal. */
class List<T> {
  items: readonly T[] = [];

  /** Adds `x` at the end, and returns how to take it back out. */
  add(x: T): Off {
    this.items = [...this.items, x];
    return () => {
      this.items = this.items.filter((y) => y !== x);
    };
  }
}

/** The list at `key` of `map`, made the first time it's wanted. */
function listAt<K, T>(map: Map<K, List<T>>, key: K): List<T> {
  let list = map.get(key);
  if (!list) map.set(key, (list = new List<T>()));
  return list;
}

// ---- Server messages ------------------------------------------------------------------------------

/** When a handler for a message type runs: before the store has applied the message, or after it. */
export type MessagePhase = 'before' | 'after';

interface MessageEntry<M> {
  fn: (m: M) => void;
}

/**
 * What happens on each server message. `dispatch` runs, in this order: the message type's `before`
 * handlers (with the store as it was), `apply` (the store takes the message in, and its topics fire),
 * every `onAny` handler (the routers), then the type's `after` handlers. Within each, handlers run in
 * the order they were registered.
 */
export class Messages<M extends { t: string }> {
  private readonly before = new Map<string, List<MessageEntry<M>>>();
  private readonly after = new Map<string, List<MessageEntry<M>>>();
  private readonly any = new List<MessageEntry<M>>();

  /** `apply` is the store taking a message in (store.apply), passed in so this stays pure. */
  constructor(private readonly apply: (m: M) => void) {}

  /** Runs `fn` on every message of type `t`, `before` the store applies it or (the default) `after`. */
  on<T extends M['t']>(t: T, fn: (m: Extract<M, { t: T }>) => void, phase: MessagePhase = 'after'): Off {
    return listAt(phase === 'before' ? this.before : this.after, t).add({ fn: fn as (m: M) => void });
  }

  /** Runs `fn` on every message, once the store has it and before the type's `after` handlers. */
  onAny(fn: (m: M) => void): Off {
    return this.any.add({ fn });
  }

  dispatch(m: M): void {
    for (const e of this.before.get(m.t)?.items ?? []) e.fn(m);
    this.apply(m);
    for (const e of this.any.items) e.fn(m);
    for (const e of this.after.get(m.t)?.items ?? []) e.fn(m);
  }
}

// ---- Keys -----------------------------------------------------------------------------------------

/** The part of a key press the registry looks at (a KeyboardEvent is one). */
export interface KeyPress {
  readonly code: string;
  readonly key: string;
  readonly repeat: boolean;
  preventDefault(): void;
}

/**
 * The stages a key press goes through before the bindings, in order: guards (nothing gets a key while
 * a window's open, say), then the emotes. A handler returns true when it took the key, which ends it there.
 */
export type KeyStage = 'guard' | 'emote';
export const KEY_STAGES: readonly KeyStage[] = ['guard', 'emote'];

/** A key of the office's own, once no stage has taken it. */
export interface KeyBinding<E extends KeyPress = KeyPress> {
  /** The key(s) this is, by KeyboardEvent.code. A binding that has the code settles the key: nothing after it gets it, whether it acts or not. */
  code?: string | readonly string[];
  /** Or the character typed (KeyboardEvent.key), tried only when no binding has the code: `/` on any keyboard layout. */
  key?: string;
  /** Whether it acts right now. When it doesn't, the key still stops here, unhandled. */
  when?: () => boolean;
  /** False: while the key's held down, its repeats are taken (and count as handled) without running it again. */
  repeat?: boolean;
  /** Stop the browser doing its own thing with the key, whenever this binding takes it. */
  preventDefault?: boolean;
  /** Does what the key's for. Returning false says it didn't after all (the key stops here, unhandled). */
  run(e: E): boolean | void;
}

/**
 * Who took a key press: a stage, a binding that acted on it ('bound'), a binding that has the key but
 * didn't act ('claimed'), or nobody (null).
 */
export type KeyResult = KeyStage | 'bound' | 'claimed' | null;

interface KeyEntry<E> {
  fn: (e: E) => boolean;
}

function hasCode<E extends KeyPress>(b: KeyBinding<E>, code: string): boolean {
  return b.code !== undefined && (typeof b.code === 'string' ? b.code === code : b.code.includes(code));
}

/** Who gets a key press: the stages in order (see KeyStage), then the office's own key bindings. */
export class Keys<E extends KeyPress = KeyPress> {
  private readonly stages = new Map<KeyStage, List<KeyEntry<E>>>();
  private readonly bindings = new List<KeyBinding<E>>();

  /** `fn` gets each key press at `stage` (after the handlers registered there before it), and returns true when it took it. */
  add(stage: KeyStage, fn: (e: E) => boolean): Off {
    return listAt(this.stages, stage).add({ fn });
  }

  bind(b: KeyBinding<E>): Off {
    return this.bindings.add(b);
  }

  /** Hands a key press down the chain; see KeyResult for what comes back. */
  handle(e: E): KeyResult {
    for (const stage of KEY_STAGES) for (const h of this.stages.get(stage)?.items ?? []) if (h.fn(e)) return stage;
    const all = this.bindings.items;
    // A binding with the key's code has it outright; the character counts only for a code nobody has.
    const b = all.find((x) => hasCode(x, e.code)) ?? all.find((x) => x.code === undefined && x.key !== undefined && x.key === e.key);
    if (!b) return null;
    if (b.when && !b.when()) return 'claimed';
    if (b.preventDefault) e.preventDefault();
    if (e.repeat && b.repeat === false) return 'bound';
    return b.run(e) === false ? 'claimed' : 'bound';
  }
}

// ---- The frame ------------------------------------------------------------------------------------

/**
 * The phases of a frame, in the order they run (see frame() in core/loop.ts, which runs them all). Within a
 * phase, callbacks run in the order they were registered: the office's own before any feature's.
 *
 * - move: you move
 * - me: the camera, what you hear, and telling the office where you are
 * - others: everyone else who moves (people, and the workers at their desks)
 * - world: what's in the building (the confetti)
 * - hud: the hint bar, and the panels that follow what people are doing
 * - render: drawing the frame
 */
export const TICK_PHASES = ['move', 'me', 'others', 'world', 'hud', 'render'] as const;
export type TickPhase = (typeof TICK_PHASES)[number];

/** What each tick gets about the frame it's in. */
export interface Frame {
  /** Seconds since the last frame, as it was. */
  readonly delta: number;
  /** Seconds since the last frame, at most 0.1 (after a stall, the world doesn't leap). */
  readonly dt: number;
  /** Seconds since the loop started. */
  readonly t: number;
  /** performance.now() at the start of the frame. */
  readonly now: number;
}

interface TickEntry {
  fn: (f: Frame) => void;
}

/** What runs each frame, phase by phase (see TICK_PHASES). */
export class Ticks {
  private readonly phases = new Map<TickPhase, List<TickEntry>>();

  add(phase: TickPhase, fn: (f: Frame) => void): Off {
    if (!TICK_PHASES.includes(phase)) throw new Error(`No such frame phase: ${phase}`);
    return listAt(this.phases, phase).add({ fn });
  }

  run(f: Frame): void {
    for (const phase of TICK_PHASES) for (const e of this.phases.get(phase)?.items ?? []) e.fn(f);
  }
}

// ---- Things you can use ---------------------------------------------------------------------------

/** The types the office's interactions are about: what you use, its hint, the keys, and the note you're pointing at. */
export interface InteractionTypes {
  it: { kind: string };
  hint: unknown;
  key: string;
  note: unknown;
}

/** One kind of thing you can use: how close you have to be, what the hint bar says about it, and what its keys do. */
export interface InteractionDef<T extends InteractionTypes> {
  /** How close (meters from your eyes) you must be to use it by aiming at it. */
  readonly reach: number;
  hint(it: T['it']): T['hint'];
  /** A key pressed (or the mouse clicked, as E) at it. `note` is the issue note you're pointing at, on the issues board. */
  use(it: T['it'], key: T['key'], note: T['note']): void;
}

/** What each kind of thing you can use does, one definition per kind. */
export class Interactions<T extends InteractionTypes> {
  private readonly defs = new Map<T['it']['kind'], InteractionDef<T>>();

  define(kind: T['it']['kind'], def: InteractionDef<T>): Off {
    if (this.defs.has(kind)) throw new Error(`Interaction ${kind} is already defined`);
    this.defs.set(kind, def);
    return () => {
      if (this.defs.get(kind) === def) this.defs.delete(kind);
    };
  }

  private def(kind: T['it']['kind']): InteractionDef<T> {
    const d = this.defs.get(kind);
    if (!d) throw new Error(`No interaction is defined for ${kind}`);
    return d;
  }

  has(kind: T['it']['kind']): boolean {
    return this.defs.has(kind);
  }

  /** The kinds defined so far. */
  kinds(): T['it']['kind'][] {
    return [...this.defs.keys()];
  }

  /** Which of `all` have no definition. */
  missing(all: readonly T['it']['kind'][]): T['it']['kind'][] {
    return all.filter((k) => !this.defs.has(k));
  }

  reach(kind: T['it']['kind']): number {
    return this.def(kind).reach;
  }

  hint(it: T['it']): T['hint'] {
    return this.def(it.kind).hint(it);
  }

  use(it: T['it'], key: T['key'], note: T['note']): void {
    this.def(it.kind).use(it, key, note);
  }
}

// ---- Things to do when something happens -----------------------------------------------------------

/** Things to do when something happens (a window opening, say), in the order they were added. */
export class Hooks {
  private readonly list = new List<() => void>();

  add(fn: () => void): Off {
    return this.list.add(fn);
  }

  run(): void {
    for (const fn of this.list.items) fn();
  }
}
