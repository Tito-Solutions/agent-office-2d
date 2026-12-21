/**
 * The workers as you see them: what each is up to at its desk, the ding and the notification when
 * one finishes or stops to ask, the little jump and the confetti when one's done, the Workers panel,
 * and what they've spent. Also the back office growing: a puff of confetti where the wall came down.
 */
import { WING, deskSeat, wingRowZ } from '../../../shared/layout';
import { MEETING_PATTERNS } from '../../../shared/meetings';
import type { WorkerInfo } from '../../../shared/protocol';
import { roleLabel } from '../../../shared/roles';
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import type { Parts } from '../../core/parts';
import { waitingOnSomeone } from '../../notify';
import { renderTitle } from '../../shared/title';
import { store } from '../../state';
import { $ } from '../../ui/dom';
import { openExpand } from '../../ui/floorplan';
import { renderLimits } from '../../ui/limits';
import { renderUsage } from '../../ui/usage';
import { renderWorkers } from '../../ui/workers-panel';

// The kinds of thing you can use that this defines (see InteractKinds in core/types.ts).
declare module '../../core/types' {
  interface InteractKinds {
    expand: true;
  }
}

/** How long a worker jumps for joy once it's done (s). */
const CHEER_S = 1.6;

export class WorkerView {
  status = '';
  acked = true;
  /** When (performance.now()) it last cheered: a jump for joy that eases off. */
  cheeredAt = -Infinity;

  constructor(public deskId: string) {}

  cheer(now = performance.now()) {
    this.cheeredAt = now;
  }

  /** How high off its seat it is, 0–1, as it jumps for joy. */
  bounce(now: number): number {
    const age = (now - this.cheeredAt) / 1000;
    if (age < 0 || age > CHEER_S) return 0;
    return Math.abs(Math.sin(age * Math.PI * 3)) * (1 - age / CHEER_S);
  }
}

export type WorkerViewsParts = Pick<Parts, 'notifier' | 'waiting'>;

/** Registers what follows the workers (store 'workers'), the floor plan, the usage and the limits. */
export function installWorkerViews(ctx: Ctx, parts: WorkerViewsParts) {
  const { sound, net } = ctx;
  const workerViews = new Map<string, WorkerView>();
  /** Workers a `worker.remove` is taking out of the store right now: a puff where they sat. */
  const sentHome = new Set<string>();
  /** Set while a floor's workers arrive with it (a welcome, an elevator ride): no dings for them. */
  let seatedAlready = false;

  /** Where a worker at `deskId` sits, for confetti. */
  function seatOf(deskId: string): { x: number; z: number } | undefined {
    const d = ctx.plan().byId.get(deskId);
    return d && deskSeat(d, 0.85);
  }

  function syncWorkers() {
    const now = performance.now();
    for (const w of store.workers.values()) {
      let v = workerViews.get(w.id);
      const desk = ctx.plan().byId.get(w.deskId);
      if (!desk) continue;
      if (!v) {
        v = new WorkerView(w.deskId);
        workerViews.set(w.id, v);
        // Hired just now (not here already when the floor arrived): a puff where it sits down.
        if (!seatedAlready) {
          const at = seatOf(w.deskId);
          if (at) ctx.fx.burst(at.x, at.z, 14, 1.2);
        }
      }
      if (v.status !== w.status || v.acked !== w.acked) {
        // It just finished or started waiting on you (not already so when this page first saw it): ding
        // (one that needs you has an alarm of its own, see features/needsyou), and notify if you're away.
        if (waitingOnSomeone(w) && v.status !== '' && w.status !== v.status) {
          if (w.status === 'done') sound.ding('done');
          parts.notifier.alert(w);
        }
        // Finished what it was on: a jump for joy and a puff of confetti.
        if (w.status === 'done' && (v.status === 'working' || v.status === 'needs_input')) {
          v.cheer(now);
          const at = seatOf(w.deskId);
          if (at) ctx.fx.burst(at.x, at.z, 40);
        }
        v.status = w.status;
        v.acked = w.acked;
      }
      // Keys clack while it types, not while it reads, watches its tests or browses.
      sound.setTyping(w.id, desk.x, desk.z, w.status === 'working' && (!w.action || w.action === 'edit'));
    }
    for (const [id, v] of workerViews) {
      if (store.workers.has(id)) continue;
      if (sentHome.has(id)) {
        const at = seatOf(v.deskId);
        if (at) ctx.fx.burst(at.x, at.z, 10, 0.8);
      }
      sound.removeTypist(id);
      workerViews.delete(id);
    }
    renderWorkers((id) => parts.waiting.openWorkerTerminal(id));
    parts.waiting.renderWaiting();
    parts.notifier.sync(store.workers);
    renderTitle();
  }
  store.on('workers', syncWorkers);
  store.on('workers', renderUsage);
  store.on('usage', renderUsage);
  store.on('limits', renderLimits);
  // The reset countdowns tick down between reads.
  setInterval(renderLimits, 30_000);
  $('limits').addEventListener('click', () => net.send({ t: 'limits.refresh' }));

  /**
   * The card over a worker: at the meeting table its role, the round, and whether it has the floor;
   * at a desk what it's on.
   */
  function cardFor(w: WorkerInfo): string | undefined {
    const m = store.meeting.current;
    if (w.meeting && m && m.id === w.meeting) {
      const i = m.seats.findIndex((s) => s.workerId === w.id);
      if (i >= 0) {
        const role = m.seats[i].role;
        const p = MEETING_PATTERNS[m.pattern];
        if (m.status !== 'running') return `${role} · ${p.icon} ${m.status === 'done' ? 'done ✅' : 'stopped ⛔'}`;
        const t = m.turns.find((x) => x.seat === i);
        return !t || t.state === 'done' ? `👂 ${role} · round ${m.round} of ${m.rounds}` : `💬 ${role} · ${t.doing}`;
      }
    }
    // Nothing of its own on yet: a role worker says what it was hired as instead.
    return w.task?.name ?? (w.role ? roleLabel(w.role) : undefined);
  }

  /** The floor plan last shown, to tell someone knocking through from arriving on a floor already built out. */
  let shownPlan: { floor: string | null; wing: number } = { floor: null, wing: 0 };
  /** A row knocked through goes up in a puff of confetti. */
  store.on('floorPlan', () => {
    const level = store.floorPlan.wing;
    const was = shownPlan;
    shownPlan = { floor: store.floor, wing: level };
    if (was.floor === store.floor && level > was.wing) ctx.fx.burst((WING.minX + WING.maxX) / 2, wingRowZ(level), 120, 2.5);
    ctx.hint.invalidate();
  });
  ctx.interactions.define('expand', {
    reach: 2.4,
    hint: () => {
      const level = store.floorPlan.wing;
      if (level >= WING.rows) return { k: 'full', parts: [hintTitle('🏢 Back office'), aside('built all the way out'), key('E', 'Wall a row up')] };
      return { k: String(level), parts: [hintTitle(level ? '🚧 Room to grow' : '🚧 Room to grow through the wall'), aside(level ? `${level} of ${WING.rows} rows built` : 'the office can get bigger here'), key('E', level ? 'Another row: 2 more desks' : 'Knock through: 2 more desks')] };
    },
    use: onE(() => openExpand(net)),
  });

  /** Every worker awake on the floor jumps for joy (a pull request merged). */
  function cheerAll() {
    const now = performance.now();
    for (const [id, v] of workerViews) {
      const w = store.workers.get(id);
      if (w && w.status !== 'exited' && w.status !== 'offline') v.cheer(now);
    }
  }

  return {
    /** The workers on this floor, as they're drawn at their desks. */
    workerViews,
    seatedOnArrival: () => void (seatedAlready = true),
    /** A `worker.remove` is taking `id` out of the store: a puff where it sat. */
    sendingHome: (id: string) => void sentHome.add(id),
    /** The store has the message: whoever arrives or goes from now on isn't part of arriving on a floor. */
    settled() {
      seatedAlready = false;
      sentHome.clear();
    },
    syncWorkers,
    cardFor,
    cheerAll,
    seatOf,
  };
}
