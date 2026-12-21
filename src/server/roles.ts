// What a worker hired for a studio role is told when it sits down: the role's own job (shared/roles.ts)
// wrapped in the `role.brief` prompt, which the office can rewrite in ⚙️ Settings (shared/prompts.ts).
// It goes ahead of the first request typed at the desk, in the same prompt, the way a board agent's
// brief does (stations.ts).

import { ROLE_META, type StudioRole } from '../shared/roles.js';
import { officePrompt, type PromptSource } from './prompts.js';

/** What a role worker may do where it works, for the brief's {{where}}. */
const WHERE = {
  worktree:
    "You're in a git worktree of your own, on a fresh branch made for you. Commit your files there, push the branch, and open a pull request from it so the studio can read what you wrote.",
  shared:
    "You're in the project's own checkout, which other people and other workers share: write your files there, but don't switch branches, reset or stash, and only commit when you're asked to.",
};

export function roleBrief(role: StudioRole, worktree: boolean, prompts?: PromptSource): string {
  const meta = ROLE_META[role];
  return officePrompt(prompts, 'role.brief', {
    role: meta.label,
    job: meta.job,
    deliverable: meta.deliverable,
    where: worktree ? WHERE.worktree : WHERE.shared,
  });
}
