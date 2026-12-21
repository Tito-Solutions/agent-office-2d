/**
 * The frame loop, and the office's own parts of each frame: moving you, the camera following, telling
 * the office where you are, what you hear, and the confetti. They're registered before anything
 * else's (see installLoop), so within a phase they come first.
 */
import type { Ctx } from './context';
import type { CoreState } from './ctx';
import type { Parts } from './parts';
import type { Frame } from './registry';

/** Registers the office's own ticks: install it before anything else registers one. */
export function installLoop(ctx: Ctx, core: CoreState, parts: Pick<Parts, 'place'>) {
  ctx.ticks.add('move', ({ dt }) => ctx.player.update(dt));
  ctx.ticks.add('me', followMe);
  ctx.ticks.add('me', listen);
  ctx.ticks.add('me', tellWhereYouAre);
  ctx.ticks.add('world', ({ dt }) => ctx.fx.update(dt));

  let lastSent = { x: 0, z: 0, rotY: 0, moving: false, at: 0 };
  let spotSavedAt = 0;
  /** Which half-stride your walk is on, so each one plays a footstep. */
  let stride = 0;

  /** The camera eases after you (zoomed in), and the floor's bounds are the plan's. */
  function followMe({ dt }: Frame) {
    const { camera, player } = ctx;
    camera.bounds = ctx.plan().bounds;
    camera.update(dt, player.pos);
  }

  /** What you hear, from where you stand, and your footsteps. */
  function listen() {
    const { player, sound } = ctx;
    sound.update({ x: player.pos.x, y: 1.4, z: player.pos.z, fx: Math.sin(player.facing), fz: Math.cos(player.facing) });
    // Night falls by the clock on the wall: the birds outside give way to the crickets.
    const at = new Date();
    const hour = at.getHours() + at.getMinutes() / 60;
    sound.setNight(hour < 6 ? 1 : hour < 7.5 ? 1 - (hour - 6) / 1.5 : hour < 19 ? 0 : hour < 21 ? (hour - 19) / 2 : 1);
    const s = Math.floor(player.walkPhase / Math.PI);
    if (s !== stride) {
      stride = s;
      if (player.moving) sound.step({ x: player.pos.x, y: 0, z: player.pos.z }, player.running ? 1 : 0);
    }
  }

  /** Where you are: to everyone else a few times a second, and to come back to every second. */
  function tellWhereYouAre({ now }: Frame) {
    const { player, net } = ctx;
    if (core.trip) return;
    const moved = Math.abs(player.pos.x - lastSent.x) + Math.abs(player.pos.z - lastSent.z) > 0.01 || Math.abs(player.facing - lastSent.rotY) > 0.02;
    if ((moved || player.moving !== lastSent.moving) && now - lastSent.at > 66) {
      lastSent = { x: player.pos.x, z: player.pos.z, rotY: player.facing, moving: player.moving, at: now };
      net.send({ t: 'move', x: player.pos.x, y: 0, z: player.pos.z, rotY: player.facing, moving: player.moving });
    }
    if (now - spotSavedAt > 1000) {
      spotSavedAt = now;
      parts.place.saveSpot();
    }
  }
}

/**
 * The frame loop: each frame, every phase's ticks, in order (see TICK_PHASES, and installLoop). Its
 * clock starts now; hand what it returns to requestAnimationFrame to start it.
 */
export function frameLoop(ctx: Ctx, loading: { drew(): void }): (ts?: number) => void {
  let last = performance.now();
  const started = last;
  let running = false;
  function frame(ts?: number) {
    // Started twice (the character select renders behind itself): one loop is plenty.
    if (ts === undefined && running) return;
    running = true;
    const now = performance.now();
    const delta = Math.max(0, (now - last) / 1000);
    last = now;
    ctx.ticks.run({ delta, dt: Math.min(delta, 0.1), t: (now - started) / 1000, now });
    loading.drew();
    requestAnimationFrame(frame);
  }
  return frame;
}
