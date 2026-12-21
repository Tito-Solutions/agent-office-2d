import './roles.css';
import { ROLE_GROUPS, ROLE_META, isStudioRole, roleLabel, rolesIn, type RoleGroup, type StudioRole } from '../../shared/roles';
import { h } from './dom';

/**
 * Picking the studio role a new worker is hired as (shared/roles.ts): the job it's told it does,
 * ahead of the first task typed to it. Used by the hire dialog (ui/prompt.ts) and by ✍️ Ask a worker
 * (ui/ask.ts) when it hires one. No role is a role too: then nothing is prepended and the worker is
 * told only the task, which is how the office hired before the roles came in.
 *
 * Every dialog opens on no role, and the last pick is deliberately not remembered. The same picker
 * is in ✍️ Ask a worker and 🤖 Hand to a worker, where the task is a GitHub issue or a pull request:
 * a role carried over from an earlier hire would quietly brief a Colorist to fix a bug. Picking a
 * role is a thing you do on purpose, each time.
 */

/** What "no role" reads as in the picker, and what it means under it. */
const NO_ROLE = { label: 'No role', does: 'The worker is told nothing but your task, as the office always hired.' };

export interface RolePicker {
  element: HTMLElement;
  /** The role picked, or undefined for none. */
  value(): StudioRole | undefined;
}

/**
 * The role field: every role in pipeline order, grouped the way shared/roles.ts groups them, with
 * what that role does on the line underneath.
 */
export function rolePicker(id: string): RolePicker {
  const select = h('select.role-select', { id, 'aria-label': 'Studio role' }) as HTMLSelectElement;
  select.append(h('option', { value: '' }, NO_ROLE.label));
  for (const group of Object.keys(ROLE_GROUPS) as RoleGroup[]) {
    const options = rolesIn(group).map((role) => h('option', { value: role }, roleLabel(role)));
    if (options.length) select.append(h('optgroup', { label: ROLE_GROUPS[group] }, ...options));
  }
  const note = h('small.role-note');
  const element = h('div.role-pick', {}, h('label', { for: id }, '🎬 Role'), select, note);

  const value = (): StudioRole | undefined => (isStudioRole(select.value) ? select.value : undefined);
  const paint = () => {
    const role = value();
    note.textContent = role ? ROLE_META[role].does : NO_ROLE.does;
    select.title = role ? `${roleLabel(role)}: ${ROLE_META[role].does}` : NO_ROLE.does;
  };
  paint();
  select.addEventListener('change', paint);
  return { element, value };
}
