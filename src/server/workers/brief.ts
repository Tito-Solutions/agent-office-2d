// What a worker is told ahead of the first request typed to it, in the same prompt: the brief of the
// board it stands by (stations.ts), or of the studio role it was hired for (roles.ts). An ordinary
// worker has neither and is told only the request. A worker is briefed when it has no session to
// carry on, so hiring one brief it, and so does resuming one whose session never came or was lost,
// while resuming one mid-conversation doesn't say it all over again.

import type { DeskDef } from '../../shared/layout.js';
import type { WorkerInfo } from '../../shared/protocol.js';
import type { PromptSource } from '../prompts.js';
import { roleBrief } from '../roles.js';
import { stationBrief } from '../stations.js';

/** The brief for a worker at `seat`, or nothing when it isn't owed one. */
export function briefFor(seat: DeskDef | undefined, info: Pick<WorkerInfo, 'role' | 'worktree'>, prompts?: PromptSource): string | undefined {
  if (seat?.station) return stationBrief(seat.station, prompts);
  return info.role ? roleBrief(info.role, !!info.worktree, prompts) : undefined;
}

/** That brief with the first request after it, either on its own when there's no request yet. */
export function firstPrompt(seat: DeskDef | undefined, info: Pick<WorkerInfo, 'role' | 'worktree'>, prompt: string | undefined, prompts?: PromptSource): string | undefined {
  const brief = briefFor(seat, info, prompts);
  if (!brief) return prompt;
  return prompt ? `${brief}\n\n${prompt}` : brief;
}
