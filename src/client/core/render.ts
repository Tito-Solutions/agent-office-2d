/**
 * Drawing the floor each frame (the 'render' tick): the room in the project's colors, the workers at
 * their desks, everyone else, you, what you can use, and the confetti. The canvas follows the window
 * and the screen's pixel density.
 */
import { MEETING_PATTERNS, meetingStage } from '../../shared/meetings';
import { floorPalette } from '../../shared/floors';
import { KIOSK, STATION_AGENT, beanbagsOut, deskSeat } from '../../shared/layout';
import { ROLE_META } from '../../shared/roles';
import { workerPr } from '../../shared/status';
import { waitingOnSomeone } from '../notify';
import { store } from '../state';
import { clip, modalOpen } from '../ui/dom';
import type { Ctx } from './context';
import type { Parts } from './parts';
import { drawPerson, drawWorker, type PersonDraw, type WorkerDraw } from './draw/people';
import { drawRing, drawRoom } from './draw/room';

export type RenderParts = Pick<Parts, 'views' | 'peers' | 'interact' | 'pointer' | 'travel' | 'walking'>;

export function installRender(ctx: Ctx, parts: RenderParts) {
  const { canvas, camera } = ctx;
  const g = canvas.getContext('2d', { alpha: false })!;

  /** The canvas as big as the window, in device pixels, drawn in CSS pixels. */
  function fit() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    camera.resize(w, h);
  }
  window.addEventListener('resize', fit);
  fit();

  /** What the meeting room's door says. */
  function meetingSign(): string {
    const m = store.meeting.current;
    const p = m && MEETING_PATTERNS[m.pattern];
    if (!m || !p) return '🤝 Meeting room';
    return clip(m.status === 'running' ? `🤝 ${p.icon} ${meetingStage(m)}` : `🤝 ${p.icon} ${m.status === 'done' ? 'done ✅' : 'stopped ⛔'}`, 40);
  }

  function drawWorkers(now: number, t: number) {
    const plan = ctx.plan();
    const seated = new Set<string>();
    const list: WorkerDraw[] = [];
    for (const w of store.workers.values()) {
      const d = plan.byId.get(w.deskId);
      if (!d || !plan.usables.some((u) => u.deskId === d.id) || (d.beanbag && !plan.usables.some((u) => u.deskId === d.id && !u.off))) continue;
      seated.add(d.id);
      const at = deskSeat(d, d.station ? KIOSK.stand : 0.85);
      const v = parts.views.workerViews.get(w.id);
      const pr = workerPr(w, store.pulls.items, store.queue.tasks);
      list.push({
        x: at.x,
        z: at.z,
        facing: d.rotY + Math.PI,
        color: w.color,
        name: w.name,
        status: w.status,
        waiting: waitingOnSomeone(w),
        lost: !!w.lost,
        action: w.action,
        roleIcon: w.role ? ROLE_META[w.role].icon : undefined,
        task: parts.views.cardFor(w),
        pr: pr?.state,
        bounce: v ? v.bounce(now) : 0,
        shell: w.kind === 'shell',
        standing: !!d.station,
        t,
      });
    }
    // Free seats show a "+"; a kiosk with nobody at it has its agent waiting to be asked.
    for (const d of plan.desks) if (!seated.has(d.id)) list.push(vacant(deskSeat(d, 0.85), d.rotY + Math.PI, t));
    for (const b of plan.overflow) if (!seated.has(b.id) && plan.usables.some((u) => u.deskId === b.id && !u.off)) list.push(vacant(deskSeat(b, 0.85), b.rotY + Math.PI, t));
    for (const k of plan.stations) {
      if (seated.has(k.id)) continue;
      const agent = STATION_AGENT[k.station!];
      const at = deskSeat(k, KIOSK.stand);
      list.push({ x: at.x, z: at.z, facing: k.rotY + Math.PI, color: agent.color, name: agent.name, status: 'idle', waiting: false, lost: false, bounce: 0, shell: false, standing: true, t, task: 'Ask me' });
    }
    list.sort((a, b) => a.z - b.z);
    for (const w of list) drawWorker(g, camera, w, now);
  }

  const vacant = (at: { x: number; z: number }, facing: number, t: number): WorkerDraw => ({ ...at, facing, color: '#fff', name: '', status: 'idle', waiting: false, lost: false, bounce: 0, shell: false, vacant: true, t });

  function drawPeople(now: number) {
    const { player, voice } = ctx;
    const people: PersonDraw[] = [];
    for (const r of parts.peers.remotes.values()) people.push(r.draw(now));
    const me = store.profile;
    people.push({
      x: player.pos.x,
      z: player.pos.z,
      facing: player.facing,
      color: me.color,
      look: me.look,
      name: me.name,
      moving: player.moving,
      walkPhase: player.walkPhase,
      voice: voice.inVoice ? (voice.muted ? -1 : voice.localLevel) : null,
      emote: player.emote,
      bubble: parts.peers.myBubble(),
      you: true,
      sharing: voice.sharing,
    });
    people.sort((a, b) => a.z - b.z);
    for (const p of people) drawPerson(g, camera, p, now);
  }

  ctx.ticks.add('render', ({ now, t }) => {
    fit();
    g.fillStyle = '#bfe3ff';
    g.fillRect(0, 0, camera.width, camera.height);
    const plan = ctx.plan();
    const floor = store.currentFloor();
    const drawing = store.drawing.flatMap((id) => (id === store.you ? [] : (store.peers.get(id)?.name ?? []))).join(', ');
    drawRoom(g, camera, plan, {
      palette: floorPalette(floor?.palette ?? 0),
      labels: store.floorPlan.labels,
      beanbags: beanbagsOut((id) => !!store.workerAtDesk(id), plan.wing),
      doorsOpen: parts.travel.doorsOpen(),
      counts: {
        issues: store.issues.items.filter((i) => i.state === 'OPEN').length,
        queue: store.queue.tasks.filter((x) => x.status !== 'done').length,
        pulls: store.pulls.items.filter((p) => p.state === 'OPEN').length,
        services: store.services.items.length,
      },
      meeting: meetingSign(),
      drawing: clip(drawing, 30),
      now,
    });
    // What you can use from here, and what the mouse is over.
    const target = modalOpen() ? null : parts.interact.target();
    const hover = modalOpen() ? null : parts.pointer.hover();
    if (hover && hover !== target) drawRing(g, camera, hover.x, hover.z, hover.radius, false, now);
    if (target) drawRing(g, camera, target.x, target.z, target.radius, true, now);
    const going = parts.walking.destination();
    if (going) drawRing(g, camera, going[0], going[1], 0.5, false, now);
    drawWorkers(now, t);
    drawPeople(now);
    ctx.fx.draw(g, camera);
  });
}
