/**
 * Floors and the elevator: riding the elevator to another floor, straight to one from the floor
 * list, and arriving, with the doors opening onto it.
 */
import { inElevator } from '../../shared/layout';
import { store } from '../state';
import { $, closeAllModals, modalOpen } from '../ui/dom';
import { openElevator } from '../ui/elevator';
import type { Ctx } from './context';
import type { CoreState } from './ctx';
import { aside, hintTitle, key, onE } from './hint';
import type { Parts } from './parts';

// The kinds of thing you can use that this defines (see InteractKinds in core/types.ts).
declare module './types' {
  interface InteractKinds {
    elevator: true;
  }
}

export type TravelParts = Pick<Parts, 'place' | 'walking' | 'arrival'>;

/** Registers the elevator (what E does there) and what rides it. */
export function installTravel(ctx: Ctx, core: CoreState, parts: TravelParts) {
  const { player, net, sound } = ctx;
  const { placeInCar, standingAt } = parts.place;
  /** The elevator's doors stand open. */
  let open = false;

  /** Not a trip of yours: the office put you on another floor (yours went), in its elevator car. */
  function takenAway() {
    closeAllModals();
    parts.walking.stopWalkingTo();
    placeInCar();
  }

  // Closing the tab, or reloading: the frame loop saves it every second, and here's the last word.
  window.addEventListener('pagehide', () => parts.place.saveSpot());

  function fade(on: boolean, quick = false) {
    $('fade').classList.toggle('quick', quick);
    $('fade').classList.toggle('on', on);
  }

  function showElevator() {
    openElevator({ net, ride });
  }

  ctx.interactions.define('elevator', {
    reach: 2.6,
    hint: () => {
      const f = store.currentFloor();
      const n = store.floors.length;
      return { k: `${f?.name}|${n}`, parts: [hintTitle('🛗 Elevator'), f ? aside(`${f.name} · ${n} floor${n === 1 ? '' : 's'}`) : '', key('E', n > 1 ? 'Choose a floor' : 'Floors & projects')] };
    },
    use: onE(() => showElevator()),
  });

  /** Rides the elevator to another floor. From outside the car, you step in while the lights are down. */
  function ride(to: string): void {
    if (core.trip || !to || to === store.floor) return;
    closeAllModals();
    parts.walking.stopWalkingTo();
    const inside = inElevator(player.pos.x, player.pos.z);
    core.trip = { floor: to, how: 'elevator', timer: window.setTimeout(tripFailed, 10_000) };
    player.enabled = false;
    player.clearKeys();
    open = false;
    // Wait for the doors to shut on you, then dim the lights and go.
    setTimeout(
      () => {
        fade(true);
        setTimeout(() => {
          placeInCar(inside ? player.pos : undefined);
          net.send({ t: 'floor.go', floor: to });
        }, 320);
      },
      inside ? 650 : 0,
    );
  }

  /** There: the doors open onto it, with a ding. */
  function doorsOpen() {
    setTimeout(() => {
      open = true;
      sound.ding('done');
      player.enabled = !modalOpen();
    }, 450);
  }

  /** Straight to another floor from the floor list: a blink, and you're standing in the same spot there. */
  function switchFloor(floorId: string, keepWalking = false): void {
    if (core.trip || floorId === store.floor) return;
    closeAllModals();
    // The floor list isn't a window, so nothing else stops a walk over to someone on this floor.
    if (!keepWalking) parts.walking.stopWalkingTo();
    core.trip = { floor: floorId, how: 'switch', timer: window.setTimeout(tripFailed, 10_000) };
    player.enabled = false;
    player.clearKeys();
    fade(true, true);
    setTimeout(() => net.send({ t: 'floor.go', floor: floorId, at: standingAt() }), 170);
  }

  /** The floor never came (it's gone, or the office is unreachable): back where you were. */
  function tripFailed() {
    if (!core.trip) return;
    core.trip = null;
    fade(false);
    open = !!store.floor;
    player.enabled = !modalOpen();
  }

  /**
   * You're on a floor (or in the building without one): say so, and open the doors. `back` is
   * standing in the spot you left from last time, the doors open already.
   */
  function arrive(how: 'elevator' | 'switch' | 'back' = core.trip?.how ?? 'elevator') {
    parts.arrival.renderProject();
    if (core.trip) {
      clearTimeout(core.trip.timer);
      core.trip = null;
    }
    ctx.hint.invalidate();
    if (!store.floor) {
      // Nowhere to go yet: the doors stay shut until there's a floor, and the panel says how to add one.
      open = false;
      fade(false);
      player.enabled = !modalOpen();
      showElevator();
      return;
    }
    fade(false);
    if (how === 'back' || how === 'switch') {
      // The doors stand open, the way the last one out left them.
      open = true;
      player.enabled = !modalOpen();
      // Arrived on a spot that's furniture here (a bean bag out, a desk knocked through): the nearest clear one.
      if (!player.fits(player.pos.x, player.pos.z)) {
        const [x, z] = ctx.plan().nav.nearestWalkable([player.pos.x, player.pos.z]);
        player.place(x, z);
      }
      return;
    }
    doorsOpen();
  }

  return { takenAway, showElevator, ride, switchFloor, arrive, doorsOpen: () => open };
}
