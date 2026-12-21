// Whether a worker can sit down where it's being hired: the seat itself (built, free, the right kind
// for a board agent or a meeting), and whether what it's hired with (a prompt, a worktree, other
// repositories, a studio role) belongs at that seat. Split out of manager.ts's spawn, which asks
// `seatRefusal` first and goes on to the provider, model and capacity checks only if it says nothing.

import { STATION_AGENT, type DeskDef } from '../../shared/layout.js';
import type { WorkerKind } from '../../shared/protocol.js';
import type { StudioRole } from '../../shared/roles.js';

/** The most other repositories one worker can take on (see WorkerInfo.repos). */
export const MAX_REPOS = 8;

export interface SeatRequest {
  /** The desk, bean bag, kiosk or meeting chair, or undefined when there's no such seat. */
  seat: DeskDef | undefined;
  /** Whether that seat is built out yet (deskBuilt). */
  built: boolean;
  /** Whether someone is already there. */
  occupied: boolean;
  kind: WorkerKind;
  /** The first prompt, which a board agent has to be given. */
  prompt?: string;
  /** True when it's being seated for a meeting. */
  meeting: boolean;
  worktree: boolean;
  /** How many other floors' repositories it takes on too. */
  repos: number;
  role?: StudioRole;
}

/** Why the worker can't sit there, or nothing when it can. */
export function seatRefusal(r: SeatRequest): string | undefined {
  const { seat, kind, meeting, worktree, repos, role } = r;
  if (!seat) return 'Unknown desk';
  if (!r.built) return `${seat.label} isn't built yet: expand the back office first`;
  if (r.occupied) return seat.station ? `The ${STATION_AGENT[seat.station].name} is already there` : `That ${seat.beanbag ? 'bean bag' : 'desk'} is taken`;
  if (kind === 'shell' && seat.station) return 'A board agent is always an agent, not a shell';
  if (seat.station && !r.prompt?.trim()) return 'Tell the board agent what to do';
  if (!seat.room !== !meeting) return seat.room ? 'Only a meeting seats workers at the meeting table: call one in the meeting room' : 'A meeting seats its workers at the meeting table';
  if (meeting && (kind !== 'agent' || worktree)) return 'A meeting seats agents, in its own worktree';
  if (repos && (kind !== 'agent' || !worktree || seat.station || meeting)) return 'Only a worker in its own worktree can work in other repositories too';
  if (repos > MAX_REPOS) return `A worker can take on at most ${MAX_REPOS} other repositories`;
  if (role && kind !== 'agent') return 'A shell has no studio role: hire an agent for one';
  if (role && seat.station) return 'A board agent already has its job: it is not hired for a studio role';
  if (role && meeting) return 'A meeting gives each worker its part at the table, not a studio role';
  return undefined;
}
