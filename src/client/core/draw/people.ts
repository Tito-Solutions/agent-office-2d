/**
 * The people on the floor as the 2D office draws them, seen from above and a little in front: you,
 * everyone else, and the workers at their desks. Each is a head (skin and hair), a body in their
 * color, feet that step while they walk, a name, and whatever they're up to over their head.
 */
import { HAIR_COLORS, SKIN_TONES, type Look } from '../../../shared/avatar';
import { EMOTE_BY_ID, type EmoteId } from '../../../shared/emotes';
import type { WorkerAction, WorkerStatus } from '../../../shared/protocol';
import type { Camera } from '../camera';
import { INK, PAPER, box, disc, emoji, fade, fit, pill } from './text';

/** Labels are drawn once there's room to read them: zoomed in at least this far (px/m). */
const LABEL_FROM = 11;

export interface PersonDraw {
  x: number;
  z: number;
  facing: number;
  color: string;
  look: Look;
  name: string;
  moving: boolean;
  walkPhase: number;
  /** In voice: how loud they are (0–1), or null when they aren't in voice. Muted: -1. */
  voice?: number | null;
  emote?: { id: EmoteId; until: number } | null;
  bubble?: { text: string; until: number } | null;
  /** The line under their name: what they have open, or where they are. */
  doing?: string;
  you?: boolean;
  sharing?: boolean;
}

/** How far the head sits from the feet (m), the way the view slants. */
const HEAD_UP = 0.42;

/** The hair, by style index (see HAIR_STYLES): drawn over the head, from above. */
function hair(g: CanvasRenderingContext2D, x: number, y: number, r: number, look: Look) {
  const color = HAIR_COLORS[look.hair] ?? HAIR_COLORS[0];
  g.fillStyle = color;
  switch (look.style) {
    case 6: // bald
      return;
    case 1: // long: a wider cap, down the sides
      g.beginPath();
      g.arc(x, y - r * 0.05, r * 1.08, Math.PI, 0);
      g.lineTo(x + r * 1.08, y + r * 0.7);
      g.lineTo(x - r * 1.08, y + r * 0.7);
      g.closePath();
      g.fill();
      return;
    case 2: // bun: the cap and a knot on top
      g.beginPath();
      g.arc(x, y - r * 0.1, r * 0.95, Math.PI, 0);
      g.fill();
      disc(g, x, y - r * 0.95, r * 0.42, color, 1.5);
      return;
    case 3: // spiky
      g.beginPath();
      g.moveTo(x - r, y);
      for (let i = 0; i < 5; i++) {
        const t = -r + (i * 2 * r) / 4;
        g.lineTo(t + r / 4, y - r * 1.35);
        g.lineTo(t + r / 2, y - r * 0.6);
      }
      g.lineTo(x + r, y);
      g.closePath();
      g.fill();
      return;
    case 4: // curly: bumps round the top
      for (let i = -2; i <= 2; i++) disc(g, x + i * r * 0.42, y - r * 0.55 - Math.abs(i) * -r * 0.12, r * 0.38, color, 0);
      return;
    case 5: // ponytail: the cap and a tail behind (to the north)
      g.beginPath();
      g.arc(x, y - r * 0.05, r * 0.98, Math.PI, 0);
      g.fill();
      g.beginPath();
      g.ellipse(x, y - r * 1.15, r * 0.3, r * 0.55, 0, 0, Math.PI * 2);
      g.fill();
      return;
    default: // short
      g.beginPath();
      g.arc(x, y - r * 0.05, r * 0.98, Math.PI, 0);
      g.fill();
  }
}

/** A person at `p`, on the floor. `now` is performance.now(), for what times out over their head. */
export function drawPerson(g: CanvasRenderingContext2D, cam: Camera, p: PersonDraw, now: number) {
  const [fx, fy] = cam.toScreen(p.x, p.z);
  const s = cam.scale;
  const body = Math.max(4, s * 0.3);
  const head = Math.max(3.5, s * 0.24);
  const dx = Math.sin(p.facing);
  const dz = Math.cos(p.facing);
  // Shadow, then feet stepping either side of the way they face.
  g.fillStyle = 'rgba(43, 45, 66, .18)';
  g.beginPath();
  g.ellipse(fx, fy + body * 0.3, body * 1.1, body * 0.5, 0, 0, Math.PI * 2);
  g.fill();
  const stride = p.moving ? Math.sin(p.walkPhase) * body * 0.5 : 0;
  const sideX = dz * body * 0.5;
  const sideY = -dx * body * 0.5;
  disc(g, fx + sideX + dx * stride, fy + sideY + dz * stride, body * 0.28, INK, 0);
  disc(g, fx - sideX - dx * stride, fy - sideY - dz * stride, body * 0.28, INK, 0);
  // The body, a little way up from the feet, with a stroke of darker color for the arm on the facing side.
  const by = fy - body * 0.55;
  disc(g, fx, by, body, p.color, Math.max(1.5, s * 0.06));
  disc(g, fx + dx * body * 0.55, by + dz * body * 0.55, body * 0.3, fade(INK, 0.25), 0);
  // The head, further up, with its hair and a face dot toward where they look.
  const hy = fy - body * 0.55 - Math.max(3, s * HEAD_UP);
  disc(g, fx, hy, head, SKIN_TONES[p.look.skin] ?? SKIN_TONES[0], Math.max(1.5, s * 0.06));
  hair(g, fx, hy, head, p.look);
  if (dz > -0.2) {
    disc(g, fx + dx * head * 0.45 - head * 0.3 * dz, hy + head * 0.15, head * 0.1, INK, 0);
    disc(g, fx + dx * head * 0.45 + head * 0.3 * dz, hy + head * 0.15, head * 0.1, INK, 0);
  }
  // In voice: a ring that grows with their voice; muted: a slash.
  if (p.voice !== undefined && p.voice !== null) {
    if (p.voice >= 0) {
      g.beginPath();
      g.arc(fx, hy, head + 3 + p.voice * head * 1.5, 0, Math.PI * 2);
      g.lineWidth = 2;
      g.strokeStyle = p.voice > 0.04 ? '#06d6a0' : fade('#06d6a0', 0.5);
      g.stroke();
    } else emoji(g, fx + head * 1.1, hy - head * 0.9, '🔇', Math.max(9, head));
  }
  if (p.sharing) emoji(g, fx - head * 1.2, hy - head * 0.9, '🖥️', Math.max(9, head));
  const top = hy - head - 4;
  if (s >= LABEL_FROM) {
    const size = Math.max(10, Math.min(13, s * 0.4));
    const w = pill(g, fx, top - size * 0.8, p.name, { size, bg: p.you ? p.color : PAPER, fg: p.you ? '#fff' : INK, max: 160 });
    if (p.doing) pill(g, fx, top - size * 0.8 - size * 1.55, p.doing, { size: size - 2, weight: 700, bg: fade(PAPER, 0.9), fg: '#7a6f65', max: Math.max(w, 180) });
  }
  // An emote plays over the head, floating up as it goes; a chat bubble stays a while.
  if (p.emote && p.emote.until > now) {
    const e = EMOTE_BY_ID.get(p.emote.id);
    if (e) {
      const left = (p.emote.until - now) / 1000 / e.seconds;
      const lift = (1 - left) * 18 + Math.sin(now / 120) * 2;
      const size = Math.max(16, Math.min(30, s * 0.9));
      g.globalAlpha = Math.min(1, left * 3);
      emoji(g, fx + head * 1.3 + size * 0.5, top - 10 - lift, e.emoji, size);
      g.globalAlpha = 1;
    }
  }
  if (p.bubble && p.bubble.until > now) {
    const size = Math.max(11, Math.min(13, s * 0.4));
    g.globalAlpha = Math.min(1, (p.bubble.until - now) / 500);
    const y = top - (s >= LABEL_FROM ? size * 2.9 : size * 0.6) - (p.doing ? size * 1.55 : 0);
    pill(g, fx, y, `💬 ${p.bubble.text}`, { size, weight: 700, bg: '#fff', max: 260 });
    g.globalAlpha = 1;
  }
}

export interface WorkerDraw {
  x: number;
  z: number;
  facing: number;
  color: string;
  name: string;
  status: WorkerStatus;
  /** Waiting on someone: done and nobody looked, or asking something. */
  waiting: boolean;
  lost: boolean;
  action?: WorkerAction;
  /** Its studio role's icon, ahead of its name (see shared/roles.ts). */
  roleIcon?: string;
  /** The card over its head: what it's on. */
  task?: string;
  pr?: 'open' | 'merged';
  /** Up and down for joy (0–1), when it has just finished. */
  bounce: number;
  shell: boolean;
  /** A board agent at its kiosk, standing. */
  standing?: boolean;
  /** A free seat shows a "+": nobody here. */
  vacant?: boolean;
  /** How far across the status dots have gone, for a working one. */
  t: number;
}

const ACTION_ICON: Record<WorkerAction, string> = { read: '📖', edit: '✏️', test: '🧪', web: '🌐', failing: '💥' };

/** What color a worker's body glows, by status. */
function statusTint(status: WorkerStatus): string {
  switch (status) {
    case 'needs_input':
      return '#ef476f';
    case 'done':
      return '#06d6a0';
    case 'working':
      return '#ffd166';
    case 'exited':
    case 'offline':
      return '#9aa0a6';
    default:
      return '#5bc0eb';
  }
}

/** A worker at its seat: a little robot in its color, its status over its head. */
export function drawWorker(g: CanvasRenderingContext2D, cam: Camera, w: WorkerDraw, now: number) {
  const [fx, fy] = cam.toScreen(w.x, w.z);
  const s = cam.scale;
  const size = Math.max(5, s * 0.34);
  if (w.vacant) {
    // A free seat: a faint "+" where a worker would sit.
    g.globalAlpha = 0.55;
    disc(g, fx, fy - size * 0.4, size * 0.8, fade(PAPER, 0.8), 1.5, '#7a6f65');
    g.lineWidth = 2;
    g.strokeStyle = '#7a6f65';
    g.beginPath();
    g.moveTo(fx - size * 0.4, fy - size * 0.4);
    g.lineTo(fx + size * 0.4, fy - size * 0.4);
    g.moveTo(fx, fy - size * 0.8);
    g.lineTo(fx, fy);
    g.stroke();
    g.globalAlpha = 1;
    return;
  }
  const asleep = w.status === 'exited' || w.status === 'offline';
  const lift = w.bounce * size * 0.9;
  const tint = statusTint(w.status);
  const dx = Math.sin(w.facing);
  const dz = Math.cos(w.facing);
  g.fillStyle = 'rgba(43, 45, 66, .18)';
  g.beginPath();
  g.ellipse(fx, fy + size * 0.25, size * 1.05, size * 0.45, 0, 0, Math.PI * 2);
  g.fill();
  const by = fy - size * 0.5 - lift;
  // A box of a body in its color, a visor on the side it faces, and a little antenna with its status light.
  g.globalAlpha = asleep ? 0.65 : 1;
  box(g, fx - size, by - size * 0.9, size * 2, size * 1.8, size * 0.45, w.color, Math.max(1.5, s * 0.06));
  const vx = fx + dx * size * 0.35;
  const vy = by + dz * size * 0.35;
  box(g, vx - size * 0.62, vy - size * 0.28, size * 1.24, size * 0.56, size * 0.25, asleep ? '#5a5f73' : '#1b1d2e', 1.2);
  if (!asleep) {
    // Eyes that look toward the desk; a working one's blink.
    const blink = w.status === 'working' && Math.sin(now / 90 + w.x) > 0.96 ? 0.2 : 1;
    disc(g, vx - size * 0.25, vy, size * 0.11 * blink + 0.5, '#9be7ff', 0);
    disc(g, vx + size * 0.25, vy, size * 0.11 * blink + 0.5, '#9be7ff', 0);
  }
  g.globalAlpha = 1;
  // The status light on top.
  const ay = by - size * 0.9 - size * 0.45;
  g.lineWidth = Math.max(1.5, s * 0.05);
  g.strokeStyle = INK;
  g.beginPath();
  g.moveTo(fx, by - size * 0.9);
  g.lineTo(fx, ay);
  g.stroke();
  const pulse = w.status === 'needs_input' ? 0.75 + 0.25 * Math.sin(now / 160) : 1;
  disc(g, fx, ay, size * 0.22 * pulse + 0.5, tint, 1.2);
  if (w.status === 'needs_input') {
    // A ring spreading out from it, so it shows from across the room.
    const r = ((now / 1000) % 1.4) / 1.4;
    g.beginPath();
    g.arc(fx, ay, size * 0.3 + r * size * 2.4, 0, Math.PI * 2);
    g.lineWidth = 2.5 * (1 - r);
    g.strokeStyle = fade('#ef476f', 1 - r);
    g.stroke();
  }
  // Its pull request, as a badge on its shoulder.
  if (w.pr) disc(g, fx + size * 0.95, by - size * 0.75, size * 0.3 + 1, w.pr === 'merged' ? '#9d4edd' : '#06d6a0', 1.2);
  if (w.lost) emoji(g, fx - size * 1.05, by - size * 0.9, '🌿', Math.max(9, size * 0.9));
  const top = ay - size * 0.4 - 3;
  if (s < LABEL_FROM) return;
  const fs = Math.max(10, Math.min(13, s * 0.4));
  // Its name, in its status color, and over that what it's doing.
  const text = w.status === 'needs_input' ? `🙋 ${w.name}` : w.status === 'done' && w.waiting ? `✅ ${w.name}` : asleep ? `💤 ${w.name}` : w.shell ? `🐚 ${w.name}` : w.roleIcon ? `${w.roleIcon} ${w.name}` : w.name;
  const nw = pill(g, fx, top - fs * 0.8, text, { size: fs, bg: w.status === 'needs_input' ? '#ef476f' : w.status === 'done' && w.waiting ? '#06d6a0' : PAPER, fg: w.status === 'needs_input' || (w.status === 'done' && w.waiting) ? '#fff' : INK, max: 170 });
  const card = w.task ? (w.action && w.status === 'working' ? `${ACTION_ICON[w.action]} ${w.task}` : w.task) : w.status === 'working' ? `${ACTION_ICON[w.action ?? 'edit']} working${'.'.repeat(1 + (Math.floor(w.t * 2) % 3))}` : undefined;
  if (card && s >= LABEL_FROM + 3) {
    g.font = `700 ${fs - 2}px ${FONT_STACK}`;
    const shown = fit(g, card, Math.max(nw, 200));
    pill(g, fx, top - fs * 0.8 - fs * 1.5, shown, { size: fs - 2, weight: 700, bg: fade(PAPER, 0.92), fg: '#5c554f', max: Math.max(nw, 200) });
  }
}

const FONT_STACK = "'Nunito', ui-rounded, 'SF Pro Rounded', system-ui, -apple-system, sans-serif";
