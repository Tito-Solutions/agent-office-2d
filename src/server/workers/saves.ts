/**
 * What a worker's terminal leaves on disk, so a crash or a restart doesn't lose what it printed.
 *
 * Serializing a terminal's scrollback takes milliseconds, not microseconds, and the office does its
 * work on one thread: a whole officeful of them in a single tick holds up every socket in the
 * building, and everyone in it stops mid-step. So the regular save keeps the last SAVED_LINES rather
 * than the whole buffer, and queued saves go one per turn of the event loop, with the terminals and
 * the sockets getting their turn in between. A clean stop still saves the whole scrollback: nothing
 * is waiting on the office by then.
 */
import { ScrollbackStore, terminalTail } from '../history.js';
import { SCROLLBACK } from '../ptys.js';
import type { Worker } from './types.js';

/**
 * How many lines the regular save keeps. Enough to see what a worker was doing when the office died,
 * at a fraction of what the whole buffer costs to serialize; a clean stop saves all SCROLLBACK of it.
 */
export const SAVED_LINES = 600;

/** Each worker's saved terminal: where it's kept, and whose turn it is to be written. */
export class Scrollbacks {
  private store: ScrollbackStore;
  /** Workers with output not yet on disk, in the order they'll be written. */
  private queued: string[] = [];
  /** A turn of the event loop is already booked to write the next one. */
  private scheduled = false;
  /** Workers whose copy on disk is a regular save, shorter than their whole scrollback (see close). */
  private short = new Set<string>();

  constructor(
    dataDir: string,
    private workers: Map<string, Worker>,
  ) {
    this.store = new ScrollbackStore(dataDir);
  }

  load(workerId: string): string | undefined {
    return this.store.load(workerId);
  }

  remove(workerId: string) {
    this.drop(workerId);
    this.short.delete(workerId);
    this.store.remove(workerId);
  }

  /** Deletes what's kept for workers that are no longer at a desk. */
  prune(keep: Set<string>) {
    this.store.prune(keep);
  }

  /** Puts a worker in line to be saved: it goes a turn of the event loop from now, after any before it. */
  queue(workerId: string) {
    if (!this.queued.includes(workerId)) this.queued.push(workerId);
    this.start();
  }

  /** Saves `w`'s terminal now, keeping its last `lines`. */
  save(w: Worker, lines = SAVED_LINES) {
    this.drop(w.info.id);
    if (!w.term || !w.ser) return;
    w.unsaved = false;
    if (lines < SCROLLBACK) this.short.add(w.info.id);
    else this.short.delete(w.info.id);
    this.store.save(w.info.id, terminalTail(w.term, w.ser, lines));
  }

  /**
   * The office is closing: `w` whole, if what's on disk for it falls short of its terminal (output
   * since the last save, or only a regular save's last lines). A worker with neither is left alone:
   * what's on disk is all it has. That matters just after a start, when a worker's restored
   * scrollback is on disk but still being written into its new terminal, so saving that terminal
   * would write it out empty, which deletes the file.
   */
  close(w: Worker) {
    if (w.unsaved || this.short.has(w.info.id)) this.save(w, SCROLLBACK);
  }

  /** The office is closing and saves what's left itself (see WorkerManager.stop): nothing more goes out from here. */
  stop() {
    this.queued.length = 0;
    this.scheduled = false;
  }

  /** How many are still waiting, for the tests. */
  get pending(): number {
    return this.queued.length;
  }

  private drop(workerId: string) {
    const at = this.queued.indexOf(workerId);
    if (at >= 0) this.queued.splice(at, 1);
  }

  private start() {
    if (this.scheduled || !this.queued.length) return;
    this.scheduled = true;
    setImmediate(() => this.step());
  }

  private step() {
    this.scheduled = false;
    const id = this.queued.shift();
    const w = id === undefined ? undefined : this.workers.get(id);
    if (w?.unsaved) this.save(w);
    this.start();
  }
}
