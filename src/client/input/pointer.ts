/**
 * The mouse (or a finger) on the floor: pointing at something shows it's there, a click on it uses it
 * (walking over first if it's out of reach), a click on the floor walks you there, and the wheel
 * (or a pinch, or the + and − in the corner) zooms in and out.
 */
import type { Ctx } from '../core/context';
import type { CoreState } from '../core/ctx';
import type { Parts } from '../core/parts';
import type { Interactable } from '../core/types';
import { store } from '../state';
import { modalOpen } from '../ui/dom';

export function installPointer(ctx: Ctx, core: CoreState, parts: Pick<Parts, 'interact' | 'walking'>) {
  const { canvas, camera } = ctx;
  let hover: Interactable | null = null;
  /** The fingers down on the floor, for pinching. */
  const touches = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  /** Where the pointer went down, to tell a tap from a drag or a pinch. */
  let down: { x: number; y: number; id: number } | null = null;

  const worldAt = (e: PointerEvent): [number, number] => camera.toWorld(e.offsetX, e.offsetY);

  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size >= 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) camera.zoomBy(d / pinch, (a.x + b.x) / 2 - canvas.getBoundingClientRect().left, (a.y + b.y) / 2 - canvas.getBoundingClientRect().top);
      pinch = d;
      return;
    }
    const [x, z] = worldAt(e);
    hover = modalOpen() ? null : parts.interact.at(x, z);
    canvas.style.cursor = hover ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    canvas.style.cursor = 'default';
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = 0;
    }
    if (e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  const lift = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = 0;
    if (!down || down.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    // A tap, not a drag or the end of a pinch.
    if (moved > 8 || touches.size) return;
    click(e);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  /** A click on the floor: use what's there, or walk over to it, or to the spot. */
  function click(e: PointerEvent) {
    if (modalOpen() || core.trip || !store.floor || !ctx.player.enabled) return;
    const [x, z] = worldAt(e);
    const it = parts.interact.at(x, z);
    if (it) {
      if (parts.interact.inReach(it)) parts.interact.use(it, 'E');
      else parts.walking.walkThen(it, () => parts.interact.use(it, 'E'));
      return;
    }
    parts.walking.walkToSpot(x, z);
  }

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      camera.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.offsetX, e.offsetY);
    },
    { passive: false },
  );
  // The + and − in the corner, for anyone without a wheel or the keys to hand.
  for (const [id, factor] of [['zoom-in', 1.2], ['zoom-out', 1 / 1.2]] as const) {
    const btn = document.getElementById(id);
    btn?.addEventListener('click', () => {
      camera.zoomBy(factor);
      btn.blur();
    });
  }
  // The right button does nothing on the floor; neither does the browser's menu.
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return { hover: () => hover };
}
