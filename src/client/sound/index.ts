/**
 * Office sounds, synthesized with Web Audio so there are no audio files to ship: the room's air and a
 * humming fridge, workers typing while they work, footsteps, birds outside the windows by day and
 * crickets at night, the gong, and the dings when a worker needs you.
 *
 * Everything goes through one master gain that Settings turns down or mutes. Voice chat doesn't.
 *
 * OfficeSound is all the rest of the office sees. What every sound shares (the context, the buses,
 * where your ears are, what runs every frame) is AudioCore in core.ts; each sound is a recipe in a
 * file of its own, beside this one (steps.ts, typing.ts and so on) or in its feature's folder
 * (features/gong/sound.ts), and this class only hands them the core.
 */
import type { GongWhy } from '../../shared/protocol';
import { birdsong, Fridge, nightCrickets, startRoomTone } from './ambience';
import { ding } from './alerts';
import { AudioCore, type Listener } from './core';
import { gong } from '../features/gong/sound';
import { needsYou } from '../features/needsyou/sound';
import type { Pos } from './places';
import { Footsteps, pageTurn } from './steps';
import { fidgeting, Typing } from './typing';

export class OfficeSound {
  private readonly a: AudioCore = new AudioCore({ start: (ctx) => this.start(ctx), touched: () => {} });
  private readonly typing = new Typing(this.a);
  private readonly feet = new Footsteps(this.a);
  private readonly fridge = new Fridge(this.a);
  private readonly birds = birdsong(this.a);
  private readonly crickets = nightCrickets(this.a);
  private readonly fidgets = fidgeting(this.typing);
  /** How many of each sound have played, for quick checks from the console. */
  readonly played: Record<string, number> = this.a.played;

  constructor() {
    // What the room does every frame, in this order (it's the order the random numbers are drawn in).
    this.a.every((now) => this.typing.scheduleTyping(now));
    this.a.every((now) => this.fridge.tickFridge(now));
    this.a.every((now) => this.birds.tick(now));
    this.a.every((now) => this.crickets.tick(now));
    this.a.every((now) => this.fidgets.tick(now));
  }

  /** Audio has just started (see AudioCore.unlock): the room starts up. */
  private start(ctx: AudioContext) {
    this.a.applyVolume();
    this.a.applyVisibility();
    startRoomTone(this.a);
    this.fridge.startFridge();
    const now = ctx.currentTime;
    this.birds.start(now);
    this.crickets.start(now);
    this.fidgets.start(now);
  }

  // ---- The room and you ---------------------------------------------------------------------------

  /** Volume is 0–1; muted silences everything without losing the level. */
  setVolume(volume: number, muted: boolean) {
    this.a.setVolume(volume, muted);
  }

  /** Outside the windows: how dark it is (1 at night), for the birds and the crickets. */
  setNight(night: number) {
    this.a.night = night;
  }

  /** Output level (RMS) right now, for headless checks. */
  level(): number {
    return this.a.level();
  }

  get state(): AudioContextState | 'locked' {
    return this.a.state;
  }

  /** How many rows the floor's back office is built out: in there you're indoors too. */
  get wing(): number {
    return this.a.wing;
  }

  set wing(level: number) {
    this.a.wing = level;
  }

  /** Moves your ears and schedules whatever the room does next. */
  update(l: Listener) {
    this.a.update(l);
  }

  // ---- Workers, footsteps and pages (typing.ts, steps.ts) ---------------------------------------

  /** The worker at desk (x, z) types while `on`. */
  setTyping(id: string, x: number, z: number, on: boolean) {
    this.typing.setTyping(id, x, z, on);
  }

  removeTypist(id: string) {
    this.typing.removeTypist(id);
  }

  /** One of your own footsteps, with your feet at `feet`: `pace` is 0 at a walk, 1 at a run. */
  step(feet: Pos, pace = 0) {
    this.feet.step(feet, pace);
  }

  pageTurn() {
    pageTurn(this.a);
  }

  // ---- The gong and the dings ---------------------------------------------------------------------

  gong(why: GongWhy) {
    gong(this.a, why);
  }

  ding(kind: 'done' | 'needs_input') {
    ding(this.a, kind);
  }

  /** The alarm for a worker that needs you, or (`again`) the soft reminder while it still does. */
  needsYou(again = false) {
    needsYou(this.a, again);
  }
}
