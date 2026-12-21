/**
 * The office floor from above: the room in the project's colors, its walls and windows, the elevator,
 * the boards along the north wall, the desks and chairs, the lounge, the kitchen, the meeting room
 * under the loft, the whiteboard, the bookshelf, the gong, the plants, and the back office as far as
 * it's built out. Everything is where shared/layout.ts has it, so what you walk round is what you see.
 * It's drawn once into core/draw/layer.ts's offscreen canvas and kept, so nothing in it may move by itself:
 * whatever it shows has to be in RoomState (and RoomLayer's key).
 */
import { BALCONY_DOOR, BOARDS, BOOKSHELF, DESK_SIZE, ELEVATOR, ELEVATOR_FRONT, EXIT_DOOR, FLOOR, GONG, KIOSK, MEETING_ROOM, MEETING_TABLE, STAIRS, TV, WHITEBOARD, WINDOWS, WING, deskSeat, plantsAt, wingMinZ, type DeskDef } from '../../../shared/layout';
import type { FloorPalette } from '../../../shared/floors';
import type { DeskLabel } from '../../../shared/floorplan';
import type { Camera } from '../camera';
import type { Plan } from '../plan';
import { expandSpot } from '../plan';
import { INK, PAPER, box, disc, emoji, fade, label, pill } from './text';

/** What the room's drawing needs to know besides the plan. */
export interface RoomState {
  palette: FloorPalette;
  /** The signs over the desks, by desk id. */
  labels: Record<string, DeskLabel>;
  /** The bean bags that are out. */
  beanbags: Set<string>;
  /** The elevator's doors are open. */
  doorsOpen: boolean;
  /** What each board says on its face: a count or a word. */
  counts: { issues: number; queue: number; pulls: number; services: number };
  /** The meeting room's door sign. */
  meeting: string;
  /** Who's drawing on the whiteboard (names), or ''. */
  drawing: string;
}

/** Rectangles in meters, drawn through the camera. */
function rect(g: CanvasRenderingContext2D, cam: Camera, x0: number, z0: number, x1: number, z1: number, fill: string, line = 0, r = 0) {
  const [sx, sy] = cam.toScreen(Math.min(x0, x1), Math.min(z0, z1));
  const w = cam.px(Math.abs(x1 - x0));
  const h = cam.px(Math.abs(z1 - z0));
  box(g, sx, sy, w, h, cam.px(r), fill, line);
}

function wallLine(g: CanvasRenderingContext2D, cam: Camera, x0: number, z0: number, x1: number, z1: number, width: number, color = INK) {
  const [ax, ay] = cam.toScreen(x0, z0);
  const [bx, by] = cam.toScreen(x1, z1);
  g.lineWidth = Math.max(2, cam.px(width));
  g.strokeStyle = color;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.stroke();
}

/** A desk's top, as a rect in meters: desks face ±z, so their tops are axis-aligned. */
function deskRect(d: DeskDef): [number, number, number, number] {
  return [d.x - DESK_SIZE.width / 2, d.z - DESK_SIZE.depth / 2, d.x + DESK_SIZE.width / 2, d.z + DESK_SIZE.depth / 2];
}

export function drawRoom(g: CanvasRenderingContext2D, cam: Camera, plan: Plan, st: RoomState) {
  const p = st.palette;
  const s = cam.scale;
  const b = plan.bounds;
  const wingZ = wingMinZ(plan.wing);
  // The floor: planks across the room, and the back office's.
  rect(g, cam, FLOOR.minX, FLOOR.minZ, FLOOR.maxX, FLOOR.maxZ, p.floor);
  if (plan.wing > 0) rect(g, cam, WING.minX, wingZ, WING.maxX, FLOOR.minZ + 0.2, p.floor);
  g.save();
  g.beginPath();
  const [cx, cy] = cam.toScreen(FLOOR.minX, FLOOR.minZ);
  g.rect(cx, cy, cam.px(FLOOR.maxX - FLOOR.minX), cam.px(FLOOR.maxZ - FLOOR.minZ));
  if (plan.wing > 0) {
    const [wx, wy] = cam.toScreen(WING.minX, wingZ);
    g.rect(wx, wy, cam.px(WING.maxX - WING.minX), cam.px(FLOOR.minZ - wingZ + 0.2));
  }
  g.clip();
  g.strokeStyle = p.seam;
  g.lineWidth = 1;
  for (let x = Math.floor(b.minX); x <= b.maxX; x += 2) {
    const [sx] = cam.toScreen(x, 0);
    g.beginPath();
    g.moveTo(sx, 0);
    g.lineTo(sx, cam.height);
    g.stroke();
  }
  for (let z = Math.floor(b.minZ); z <= b.maxZ; z += 1) {
    const [, sy] = cam.toScreen(0, z);
    g.fillStyle = z % 2 ? fade(p.floorAlt, 0.5) : 'transparent';
    if (z % 2) g.fillRect(0, sy, cam.width, cam.px(1));
  }
  g.restore();
  // The balcony out the south doors, and the landing out the west door: outside, lighter.
  rect(g, cam, -10.5, FLOOR.maxZ + 0.3, 2.5, FLOOR.maxZ + 3.7, fade('#cfd8e3', 0.9), 1.5, 0.2);
  // The lounge rug and the kitchen counter.
  rect(g, cam, 9.2, -3.4, 15.4, 4, fade(p.trim, 0.18), 0, 0.4);
  rect(g, cam, -17, 11.7, -10.75, 12.7, '#e9e2d8', 1.5, 0.1);
  emoji(g, ...cam.toScreen(-15.7, 12.2), '☕', Math.max(8, s * 0.7));
  emoji(g, ...cam.toScreen(-11.3, 12.2), '🧊', Math.max(8, s * 0.7));
  // The stairs up to the loft, and the loft's glass over the meeting room.
  for (let i = 0; i < 6; i++) rect(g, cam, STAIRS.fromX + i, STAIRS.minZ, STAIRS.fromX + i + 1, FLOOR.maxZ, i % 2 ? '#d9cfc3' : '#e6ddd2', 1);
  const m = MEETING_ROOM;
  rect(g, cam, m.minX, m.minZ, m.maxX, m.maxZ, fade('#bde0fe', 0.25), Math.max(2, s * 0.08), 0.1);
  rect(g, cam, MEETING_TABLE.x - MEETING_TABLE.width / 2, MEETING_TABLE.z - MEETING_TABLE.depth / 2, MEETING_TABLE.x + MEETING_TABLE.width / 2, MEETING_TABLE.z + MEETING_TABLE.depth / 2, '#c9a27e', 2, 0.5);
  for (const c of plan.meeting) {
    const at = deskSeat(c, 0.85);
    disc(g, ...cam.toScreen(at.x, at.z), Math.max(3, s * 0.3), '#8b6a4f', 1.5);
  }
  // Its door: a gap in the glass.
  rect(g, cam, m.door.x0, m.minZ - 0.12, m.door.x1, m.minZ + 0.12, p.floor);
  if (s >= 12) pill(g, ...cam.toScreen((m.door.x0 + m.door.x1) / 2, m.minZ - 0.55), st.meeting, { size: Math.max(10, Math.min(12, s * 0.36)), weight: 800, max: 220 });
  // The lounge: the couch facing the TV, the coffee table, two bean bags.
  rect(g, cam, 10, -2.2, 11, 2.2, '#ef9a7a', 2, 0.3);
  rect(g, cam, 12.2, -0.8, 13.8, 0.8, '#c9a27e', 2, 0.3);
  disc(g, ...cam.toScreen(12.5, 3.5), Math.max(4, s * 0.5), '#9bc1bc', 2);
  disc(g, ...cam.toScreen(14.5, -3.4), Math.max(4, s * 0.5), '#9bc1bc', 2);
  rect(g, cam, FLOOR.maxX - 0.35, TV.z - TV.width / 2, FLOOR.maxX, TV.z + TV.width / 2, '#1b1d2e', 1.5, 0.05);
  // The whiteboard on its wheels, the bookshelf against the south wall, the gong by the elevator.
  rect(g, cam, WHITEBOARD.x - WHITEBOARD.width / 2, WHITEBOARD.z - 0.15, WHITEBOARD.x + WHITEBOARD.width / 2, WHITEBOARD.z + 0.15, '#fff', 2, 0.05);
  if (s >= 12) pill(g, ...cam.toScreen(WHITEBOARD.x, WHITEBOARD.z - 0.65), st.drawing ? `📝 ${st.drawing} drawing` : '📝 Whiteboard', { size: Math.max(10, Math.min(12, s * 0.36)), max: 220 });
  rect(g, cam, BOOKSHELF.x - BOOKSHELF.width / 2, BOOKSHELF.z - BOOKSHELF.depth / 2, BOOKSHELF.x + BOOKSHELF.width / 2, FLOOR.maxZ, '#8b5e3c', 2, 0.05);
  emoji(g, ...cam.toScreen(BOOKSHELF.x, BOOKSHELF.z - 0.05), '📚', Math.max(8, s * 0.6));
  disc(g, ...cam.toScreen(GONG.x, GONG.z), Math.max(5, s * 0.6), '#e8c547', 2.5, '#8a6d1a');
  // The plants.
  for (const [x, z, sc] of plantsAt(plan.wing)) disc(g, ...cam.toScreen(x, z), Math.max(3, s * 0.3 * sc), '#4caf50', 1.5, '#2e7d32');
  // The desks: each top with its monitor on the worker's side, its chair behind, and its sign over it.
  for (const d of plan.desks) {
    const [x0, z0, x1, z1] = deskRect(d);
    rect(g, cam, x0, z0, x1, z1, '#d7b98f', Math.max(1.5, s * 0.06), 0.1);
    // The laptop sits toward the worker (the +z side at rotY 0).
    const side = Math.cos(d.rotY) > 0 ? 1 : -1;
    rect(g, cam, d.x - 0.35, d.z + side * 0.22 - 0.12, d.x + 0.35, d.z + side * 0.22 + 0.12, '#3b4a66', 1, 0.03);
    const chair = deskSeat(d, 0.9);
    disc(g, ...cam.toScreen(chair.x, chair.z), Math.max(3, s * 0.32), '#4a4e69', 1.5);
    const sign = st.labels[d.id];
    if (sign && s >= 12) pill(g, ...cam.toScreen(d.x, d.z - side * 0.95), `🪧 ${sign.text}`, { size: Math.max(10, Math.min(12, s * 0.34)), bg: sign.color, fg: sign.color === '#ffd166' || sign.color === '#f78c6b' || sign.color === '#06d6a0' ? INK : '#fff', max: cam.px(DESK_SIZE.width) + 20 });
  }
  // Bean bags that are out, with a lap desk.
  for (const bb of plan.overflow) {
    if (!st.beanbags.has(bb.id)) continue;
    disc(g, ...cam.toScreen(bb.x, bb.z), Math.max(4, s * 0.55), '#9bc1bc', 2);
  }
  // The board agents' kiosks.
  for (const k of plan.stations) {
    rect(g, cam, k.x - KIOSK.width / 2, k.z - KIOSK.depth / 2, k.x + KIOSK.width / 2, k.z + KIOSK.depth / 2, '#c9a27e', 1.5, 0.08);
  }
  // The boards along the north wall, and the services board on the east wall.
  const boardFs = Math.max(10, Math.min(13, s * 0.4));
  for (const [key, bd] of [
    ['issues', BOARDS.issues],
    ['queue', BOARDS.queue],
    ['pulls', BOARDS.pulls],
  ] as const) {
    rect(g, cam, bd.x - bd.width / 2, FLOOR.minZ, bd.x + bd.width / 2, FLOOR.minZ + 0.35, key === 'queue' ? '#fff' : '#c89b6d', 2, 0.03);
    if (s >= 10) {
      const n = st.counts[key];
      pill(g, ...cam.toScreen(bd.x, FLOOR.minZ + 0.75), `${key === 'issues' ? '📌 Issues' : key === 'pulls' ? '🔀 Pull requests' : '📋 Task queue'}${n ? ` · ${n}` : ''}`, { size: boardFs, max: cam.px(bd.width) });
    }
  }
  rect(g, cam, FLOOR.maxX - 0.35, BOARDS.services.z - BOARDS.services.width / 2, FLOOR.maxX, BOARDS.services.z + BOARDS.services.width / 2, '#c89b6d', 2, 0.03);
  if (s >= 10) pill(g, ...cam.toScreen(FLOOR.maxX - 1.3, BOARDS.services.z), `🌐 Services${st.counts.services ? ` · ${st.counts.services}` : ''}`, { size: boardFs });
  // The elevator: its shaft against the north wall, its doors open or shut.
  const ex0 = ELEVATOR.x - ELEVATOR.width / 2;
  const ex1 = ELEVATOR.x + ELEVATOR.width / 2;
  rect(g, cam, ex0, FLOOR.minZ, ex1, ELEVATOR_FRONT, '#cfd8e3', Math.max(2, s * 0.1), 0.05);
  const dw = ELEVATOR.doorWidth / 2;
  const open = st.doorsOpen ? dw * 0.85 : 0;
  rect(g, cam, ELEVATOR.x - dw, ELEVATOR_FRONT - 0.12, ELEVATOR.x - open, ELEVATOR_FRONT + 0.06, '#5bc0eb', 1.5);
  rect(g, cam, ELEVATOR.x + open, ELEVATOR_FRONT - 0.12, ELEVATOR.x + dw, ELEVATOR_FRONT + 0.06, '#5bc0eb', 1.5);
  if (s >= 10) pill(g, ...cam.toScreen(ELEVATOR.x, FLOOR.minZ + 0.9), '🛗 Elevator', { size: boardFs });
  // The back office's walls, and the sign where it grows.
  if (plan.wing > 0) {
    wallLine(g, cam, WING.minX, FLOOR.minZ, WING.minX, wingZ, 0.3);
    wallLine(g, cam, WING.maxX, FLOOR.minZ, WING.maxX, wingZ, 0.3);
    wallLine(g, cam, WING.minX, wingZ, WING.maxX, wingZ, 0.3);
  }
  const grow = expandSpot(plan.wing);
  if (s >= 10) pill(g, ...cam.toScreen(grow.x, grow.z - 0.5), plan.wing >= WING.rows ? '🏢 Back office' : '🚧 Room to grow', { size: Math.max(10, Math.min(12, s * 0.34)) });
  // The outside walls, with a gap where the back office opens off the north one, and the windows and doors in them.
  const t = 0.3;
  wallLine(g, cam, FLOOR.minX, FLOOR.minZ, plan.wing > 0 ? WING.minX : FLOOR.maxX, FLOOR.minZ, t);
  wallLine(g, cam, FLOOR.minX, FLOOR.maxZ, FLOOR.maxX, FLOOR.maxZ, t);
  wallLine(g, cam, FLOOR.minX, FLOOR.minZ, FLOOR.minX, FLOOR.maxZ, t);
  wallLine(g, cam, FLOOR.maxX, FLOOR.minZ, FLOOR.maxX, FLOOR.maxZ, t);
  for (const w of WINDOWS) {
    if (w.y0 > 2) continue; // the loft's windows are upstairs
    if (w.wall === 'south') wallLine(g, cam, w.u - w.width / 2, FLOOR.maxZ, w.u + w.width / 2, FLOOR.maxZ, t, '#9be7ff');
    if (w.wall === 'west') wallLine(g, cam, FLOOR.minX, w.u - w.width / 2, FLOOR.minX, w.u + w.width / 2, t, '#9be7ff');
  }
  wallLine(g, cam, BALCONY_DOOR.u - BALCONY_DOOR.width / 2, FLOOR.maxZ, BALCONY_DOOR.u + BALCONY_DOOR.width / 2, FLOOR.maxZ, t, '#bde0fe');
  wallLine(g, cam, FLOOR.minX, EXIT_DOOR.u - EXIT_DOOR.width / 2, FLOOR.minX, EXIT_DOOR.u + EXIT_DOOR.width / 2, t, '#c9a27e');
  if (s >= 14) {
    label(g, ...cam.toScreen(-4, FLOOR.maxZ + 1.9), '🌇 Balcony', Math.max(10, Math.min(12, s * 0.34)), '#5c554f');
    label(g, ...cam.toScreen(13.5, 1.6), '🛋️ Lounge', Math.max(10, Math.min(12, s * 0.34)), '#5c554f');
    label(g, ...cam.toScreen(-13.9, 10.9), '☕ Kitchen', Math.max(10, Math.min(12, s * 0.34)), '#5c554f');
  }
}

/** A ring round something you can use: what you're near (`strong`) or what the mouse is over. */
export function drawRing(g: CanvasRenderingContext2D, cam: Camera, x: number, z: number, radius: number, strong: boolean, now: number) {
  const [sx, sy] = cam.toScreen(x, z);
  g.beginPath();
  g.arc(sx, sy, Math.max(8, cam.px(radius * 0.7)) + (strong ? Math.sin(now / 200) * 1.5 : 0), 0, Math.PI * 2);
  g.lineWidth = strong ? 3 : 2;
  g.setLineDash(strong ? [] : [6, 5]);
  g.strokeStyle = strong ? '#ff8a5b' : fade(INK, 0.55);
  g.stroke();
  g.setLineDash([]);
  if (strong) {
    g.fillStyle = fade('#ff8a5b', 0.12);
    g.fill();
  }
}

export { PAPER };
