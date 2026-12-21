/**
 * Who's waiting on you: N (and the count in the Workers panel) takes you to each in turn. Also going
 * to a worker's desk, opening its terminal (waking it if it's asleep) and its changes, the search
 * over every terminal, and the task queue's window.
 */
import { deskSeat } from '../../../shared/layout';
import { isAsleep } from '../../../shared/status';
import type { Ctx } from '../../core/context';
import type { CoreState } from '../../core/ctx';
import type { Parts } from '../../core/parts';
import { NextUp, waitingInOrder, waitingLabel } from '../../nextup';
import { waitingOnSomeone } from '../../notify';
import { store } from '../../state';
import { openChanges } from '../../ui/changes';
import { $, closeAllModals, h, toast } from '../../ui/dom';
import { openQueue } from '../../ui/queue';
import { openSearch } from '../../ui/search';
import { openTerminal, type TerminalFind } from '../../ui/terminal';

/** Registers N (and the Workers panel's count), / (search), and the corner's count of workers waiting on other floors. */
export function installWaiting(ctx: Ctx, core: CoreState, parts: Pick<Parts, 'actions'>) {
  const { player, net } = ctx;
  const nextUp = new NextUp();
  /** What the last press of N said, which the next press replaces. */
  let nextToast: HTMLElement | null = null;

  /** N: to the first worker waiting on someone (the ones that need you, then the ones that are done, longest first), and on each press after, the next. */
  function goToNextWaiting() {
    if (core.trip) return;
    const w = nextUp.next(store.workers.values(), waitingBeside());
    nextToast?.remove();
    if (!w || !goToWorker(w.id)) {
      const other = store.floors.find((f) => f.id !== store.floor && f.waiting > 0);
      nextToast = toast(other ? `🛗 Nobody's waiting on this floor. ${other.waiting} on the ${other.name} floor: take the elevator` : '👍 Nobody is waiting on you');
      return;
    }
    const waiting = waitingInOrder(store.workers.values());
    const of = waiting.length > 1 ? ` (${waiting.findIndex((x) => x.id === w.id) + 1} of ${waiting.length})` : '';
    nextToast = toast(`${w.status === 'needs_input' ? `🙋 ${w.name} needs you` : `✅ ${w.name} is done`}${of}. E opens its terminal`);
  }

  /** Puts you behind worker `id`, with any window closed. False when there's no getting there (you're between floors, or it's gone). */
  function goToWorker(id: string): boolean {
    const w = store.workers.get(id);
    const desk = w && ctx.plan().byId.get(w.deskId);
    if (core.trip || !desk) return false;
    closeAllModals();
    parts.actions.standAt(desk);
    return true;
  }

  /** From a notification about worker `id`: over to its desk, with its terminal open to answer it. */
  function answerWorker(id: string) {
    goToWorker(id);
    openWorkerTerminal(id);
  }

  /** The waiting worker you're standing at, if any: N skips it while anyone else is waiting. */
  function waitingBeside(): string | undefined {
    let best: string | undefined;
    let bestD = 2.5;
    for (const w of store.workers.values()) {
      const d = ctx.plan().byId.get(w.deskId);
      if (!d || !waitingOnSomeone(w)) continue;
      const at = deskSeat(d, 0.85);
      const dist = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      if (dist < bestD) {
        bestD = dist;
        best = w.id;
      }
    }
    return best;
  }

  function renderWaiting() {
    const waiting = waitingInOrder(store.workers.values());
    const el = $('waiting');
    el.classList.toggle('hidden', !waiting.length);
    el.classList.toggle('all-done', waiting.every((w) => w.status === 'done'));
    el.classList.toggle('needs-you-now', waiting.some((w) => w.status === 'needs_input'));
    if (waiting.length) el.replaceChildren(h('span', {}, waitingLabel(waiting)), h('span.key', {}, 'N'));
  }
  $('waiting').addEventListener('click', () => goToNextWaiting());
  ctx.keys.bind({
    code: 'KeyN',
    run: () => {
      goToNextWaiting();
    },
  });

  /** Opening a sleeping worker's terminal wakes it, so there's nothing to press first. */
  function openWorkerTerminal(id: string, find?: TerminalFind) {
    const w = store.workers.get(id);
    if (!w) return;
    const { actions } = parts;
    if (w.lost) return actions.fixLostWorktree(w);
    if (isAsleep(w.status)) actions.resumeWorker(w);
    openTerminal(net, id, () => openWorkerChanges(id), find);
  }

  /** 🔎 the chat and every terminal; a terminal line opens that terminal right at it. */
  function showSearch() {
    openSearch(openWorkerTerminal);
  }
  // By the character, so it's / on any keyboard layout. The search box opens without it.
  ctx.keys.bind({
    key: '/',
    preventDefault: true,
    run: () => {
      showSearch();
    },
  });

  /** What the worker changed: changed files, diff, commit / discard / open a PR; `repo` for another floor's repository it works in. */
  function openWorkerChanges(id: string, repo?: string) {
    const w = store.workers.get(id);
    if (!w) return;
    if (w.lost) return parts.actions.fixLostWorktree(w);
    openChanges(net, id, () => openWorkerTerminal(id), repo);
  }

  function showQueue() {
    openQueue(net, { openTerminal: openWorkerTerminal });
  }

  /** Workers waiting on someone, per floor, the last time the elevator said so. */
  const waitingOn = new Map<string, number>();
  /** Someone's waiting on another floor: say so, since you can't see or hear it from here. */
  function noticeElsewhere() {
    let elsewhere = 0;
    for (const f of store.floors) {
      const before = waitingOn.get(f.id);
      waitingOn.set(f.id, f.waiting);
      if (f.id === store.floor) continue;
      elsewhere += f.waiting;
      if (before !== undefined && f.waiting > before) {
        toast(`🙋 A worker on the ${f.name} floor is waiting on someone — take the elevator up`, 'warn');
        ctx.sound.ding('needs_input');
      }
    }
    const badge = $('floors-waiting');
    badge.textContent = elsewhere ? String(elsewhere) : '';
    badge.classList.toggle('hidden', !elsewhere);
    $('project').title = elsewhere ? `${elsewhere} worker${elsewhere === 1 ? '' : 's'} on other floors waiting on someone — click to go there` : 'Floors: go to another project';
  }
  store.on('floors', noticeElsewhere);
  store.on('floor', noticeElsewhere);

  return { goToNextWaiting, goToWorker, answerWorker, renderWaiting, openWorkerTerminal, openWorkerChanges, showSearch, showQueue };
}
