/**
 * The room, drawn once and kept: an offscreen canvas the size of the screen that is copied onto it
 * each frame, and only drawn again when what it shows changes (the camera, the window, a sign, a
 * board's count, the doors). The room is most of the drawing and almost never changes, so the office
 * costs next to nothing while nobody moves.
 */
import type { Camera } from '../camera';
import type { Plan } from '../plan';
import { drawRoom, type RoomState } from './room';

/** What's round the floor: the sky-blue the canvas is cleared to. */
const BACKDROP = '#bfe3ff';

export class RoomLayer {
  private readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d', { alpha: false })!;
  /** What the layer was drawn for, or '' to draw it again. */
  private key = '';

  constructor() {
    // A web font that arrives after the first drawing would leave the labels in the fallback one.
    document.fonts?.addEventListener?.('loadingdone', () => this.invalidate());
  }

  invalidate() {
    this.key = '';
  }

  /** Puts the room on `target` (in CSS pixels, at `dpr`), drawing it again first if it changed. */
  draw(target: CanvasRenderingContext2D, cam: Camera, plan: Plan, st: RoomState, dpr: number) {
    // Where the floor's origin is on screen, to a tenth of a pixel: the camera eases toward you in ever
    // smaller steps, and a shift too small to see shouldn't mean drawing it all again.
    const [ox, oy] = cam.toScreen(0, 0);
    const key = [
      Math.round(ox * 10),
      Math.round(oy * 10),
      cam.scale.toFixed(4),
      cam.width,
      cam.height,
      dpr,
      plan.wing,
      st.palette.floor,
      st.palette.floorAlt,
      st.palette.seam,
      st.palette.trim,
      JSON.stringify(st.labels),
      [...st.beanbags].sort().join(','),
      st.doorsOpen,
      st.counts.issues,
      st.counts.queue,
      st.counts.pulls,
      st.counts.services,
      st.meeting,
      st.drawing,
    ].join('|');
    if (key !== this.key) {
      this.key = key;
      const w = Math.round(cam.width * dpr);
      const h = Math.round(cam.height * dpr);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      const g = this.g;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = BACKDROP;
      g.fillRect(0, 0, cam.width, cam.height);
      drawRoom(g, cam, plan, st);
    }
    target.drawImage(this.canvas, 0, 0, cam.width, cam.height);
  }
}
