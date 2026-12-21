import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, TOOLS } from '../bin/office-workers.js';
import { DESK_BY_ID } from '../src/shared/layout.js';
import { PROMPTS } from '../src/shared/prompts.js';
import { ROLE_GROUPS, ROLE_META, STUDIO_ROLES, isStudioRole, roleLabel, rolesIn, type RoleGroup, type StudioRole } from '../src/shared/roles.js';
import { roleBrief } from '../src/server/roles.js';
import { briefFor, firstPrompt } from '../src/server/workers/brief.js';
import { seatRefusal } from '../src/server/workers/seating.js';
import { readHireRequest, workerRow } from '../src/server/office-workers.js';
import type { PromptSource } from '../src/server/prompts.js';
import { stationBrief } from '../src/server/stations.js';
import type { WorkerInfo } from '../src/shared/protocol.js';

const GROUPS = Object.keys(ROLE_GROUPS) as RoleGroup[];

test('every role says what it is, what it does and what it leaves behind', () => {
  assert.ok(STUDIO_ROLES.length >= 20, 'the studio has a role per job in the pipeline');
  for (const role of STUDIO_ROLES) {
    const m = ROLE_META[role];
    assert.ok(m.label.trim(), role);
    assert.ok(m.icon.trim(), role);
    assert.ok(GROUPS.includes(m.group), `${role} is in a group that exists`);
    // The one-liner is for a picker row, so it stays a line.
    assert.ok(m.does.trim() && m.does.length <= 60, `${role}'s one-liner`);
    // The job and the deliverable go into a prompt: they have to say something.
    assert.ok(m.job.length > 120, `${role}'s job`);
    assert.ok(m.deliverable.length > 20, `${role}'s deliverable`);
    assert.ok(!/\{\{/.test(m.job + m.deliverable), `${role} has no stray placeholder`);
  }
  const labels = STUDIO_ROLES.map((r) => ROLE_META[r].label);
  assert.equal(new Set(labels).size, labels.length, 'no two roles share a name');
  const icons = STUDIO_ROLES.map((r) => ROLE_META[r].icon);
  assert.equal(new Set(icons).size, icons.length, 'no two roles share an icon');
});

test('the groups partition the roles, in pipeline order', () => {
  assert.deepEqual(GROUPS.flatMap(rolesIn), STUDIO_ROLES);
  for (const g of GROUPS) {
    assert.ok(rolesIn(g).length, `${g} has roles`);
    assert.ok(ROLE_GROUPS[g].trim(), `${g} has a heading`);
  }
});

test('a role is recognised by its id, and nothing else is', () => {
  for (const role of STUDIO_ROLES) assert.ok(isStudioRole(role));
  for (const junk of ['', 'Writer', 'wizard', 'toString', 'constructor', null, undefined, 7, {}]) assert.equal(isStudioRole(junk), false, String(junk));
  assert.equal(roleLabel('writer'), `${ROLE_META.writer.icon} ${ROLE_META.writer.label}`);
});

test("office-workers' role list is the office's, so the CLI and MCP tool can't drift", () => {
  // bin/office-workers.js is plain Node with no build step, so it carries its own copy.
  assert.deepEqual(ROLES, STUDIO_ROLES);
  const hire = TOOLS.find((t: { name: string }) => t.name === 'hire_worker');
  assert.ok(hire, 'hire_worker is a tool');
  assert.deepEqual(hire.inputSchema.properties.role.enum, STUDIO_ROLES);
});

test('a role brief is the role, its job and what it leaves behind, with the request after it', () => {
  const brief = roleBrief('researcher', false);
  const m = ROLE_META.researcher;
  assert.ok(brief.includes(m.label), 'it says which role it is');
  assert.ok(brief.includes(m.job), 'it says what the job is');
  assert.ok(brief.includes(m.deliverable), 'it says what to leave behind');
  assert.ok(brief.trimEnd().endsWith('The request:'), 'the first request follows it in the same prompt');
  assert.ok(!/\{\{/.test(brief), 'every placeholder is filled in');
  // Each role is told its own job, out of the one brief they share.
  assert.ok(!roleBrief('colorist', false).includes(m.job));
  assert.ok(roleBrief('colorist', false).includes(ROLE_META.colorist.job));
});

test("a brief says where it works: its own worktree, or the checkout everyone shares", () => {
  assert.match(roleBrief('writer', true), /worktree of your own/);
  assert.match(roleBrief('writer', true), /pull request/);
  assert.match(roleBrief('writer', false), /other workers share/);
  assert.doesNotMatch(roleBrief('writer', false), /worktree of your own/);
});

test('a rewritten role brief is used for every role', () => {
  const prompts: PromptSource = { text: (id) => (id === 'role.brief' ? 'You are the {{role}}. {{job}} Leave: {{deliverable}}.' : PROMPTS[id].text), agent: () => undefined };
  assert.equal(roleBrief('qa', false, prompts), `You are the ${ROLE_META.qa.label}. ${ROLE_META.qa.job} Leave: ${ROLE_META.qa.deliverable}.`);
});

// --- What a worker is told first -------------------------------------------------------------------

test("a role worker is briefed, a board agent gets the board's brief, and an ordinary worker neither", () => {
  const desk = DESK_BY_ID.get('desk-1');
  assert.equal(briefFor(desk, {}), undefined, 'no role, no brief');
  assert.equal(briefFor(desk, { role: 'sound' }), roleBrief('sound', false));
  assert.equal(briefFor(desk, { role: 'sound', worktree: { path: 'w', branch: 'b', base: 'c' } }), roleBrief('sound', true));
  // A board agent stands at a kiosk and keeps its own job, whatever a role would have said.
  assert.equal(briefFor(DESK_BY_ID.get('station-pulls'), { role: 'sound' }), stationBrief('pulls'));
});

test('the brief comes ahead of the first request, or alone when there is no task yet', () => {
  const desk = DESK_BY_ID.get('desk-1');
  assert.equal(firstPrompt(desk, { role: 'writer' }, 'Script the intro'), `${roleBrief('writer', false)}\n\nScript the intro`);
  // Hired with an empty prompt: the role still arrives, on its own.
  assert.equal(firstPrompt(desk, { role: 'writer' }, undefined), roleBrief('writer', false));
  // No role: the task goes as it always did, and an empty one stays empty.
  assert.equal(firstPrompt(desk, {}, 'Script the intro'), 'Script the intro');
  assert.equal(firstPrompt(desk, {}, undefined), undefined);
});

// --- Where a role worker may sit ------------------------------------------------------------------

const seatOf = (id: string) => DESK_BY_ID.get(id);
const at = (id: string, more: Partial<Parameters<typeof seatRefusal>[0]> = {}) =>
  seatRefusal({ seat: seatOf(id), built: true, occupied: false, kind: 'agent', meeting: false, worktree: false, repos: 0, ...more });

test('a role is hired at a desk, not at a board kiosk, a meeting chair or a shell', () => {
  assert.equal(at('desk-1', { role: 'writer' }), undefined);
  assert.equal(at('beanbag-1', { role: 'writer' }), undefined, 'a bean bag is a seat like any other');
  assert.equal(at('desk-1', { role: 'writer', worktree: true }), undefined);
  assert.match(at('desk-1', { role: 'writer', kind: 'shell' })!, /shell has no studio role/);
  assert.match(at('station-issues', { role: 'writer', prompt: 'hi' })!, /already has its job/);
  assert.match(at('meeting-1', { role: 'writer', meeting: true })!, /its part at the table/);
});

test('the seat checks that moved out of spawn still refuse what they always did', () => {
  assert.equal(at('desk-1'), undefined);
  assert.match(at('nowhere')!, /Unknown desk/);
  assert.match(at('desk-1', { built: false })!, /isn't built yet/);
  assert.match(at('desk-1', { occupied: true })!, /desk is taken/);
  assert.match(at('beanbag-1', { occupied: true })!, /bean bag is taken/);
  assert.match(at('station-issues', { occupied: true, prompt: 'hi' })!, /is already there/);
  assert.match(at('station-issues', { kind: 'shell', prompt: 'hi' })!, /always an agent/);
  assert.match(at('station-issues')!, /Tell the board agent/);
  assert.match(at('meeting-1')!, /Only a meeting seats workers/);
  assert.match(at('desk-1', { meeting: true })!, /A meeting seats its workers/);
  assert.match(at('meeting-1', { meeting: true, worktree: true })!, /in its own worktree/);
  assert.match(at('desk-1', { repos: 2 })!, /own worktree can work in other repositories/);
  assert.match(at('desk-1', { repos: 99, worktree: true })!, /at most 8 other repositories/);
});

// --- What the agents in the office see ------------------------------------------------------------

test('office-workers hires for a role, and refuses one it does not have', () => {
  const ask = readHireRequest({ prompt: 'Draft the script', role: 'writer' }, ['claude']);
  assert.deepEqual(ask, { prompt: 'Draft the script', role: 'writer' });
  assert.deepEqual(readHireRequest({ prompt: 'x' }, ['claude']), { prompt: 'x' }, 'no role asked for, none set');
  assert.match(readHireRequest({ prompt: 'x', role: 'wizard' }, ['claude']) as string, /^role is one of /);
  assert.match(readHireRequest({ prompt: 'x', role: 7 }, ['claude']) as string, /^role is one of /);
});

test('a worker row says which role it was hired for', () => {
  const base: WorkerInfo = { id: 'w1', kind: 'agent', deskId: 'desk-1', name: 'Nova', color: '#fff', status: 'working', acked: true, createdBy: 'Ada', createdAt: 0, cols: 80, rows: 24, viewers: [], viewerIds: [] };
  const view = { pulls: [], tasks: [] };
  assert.equal(workerRow({ ...base, role: 'editor' }, view).role, 'editor');
  assert.equal('role' in workerRow(base, view), false, 'a worker hired without one has no role at all');
});

test('every role id is a plain word, so it is safe in a URL, a flag and a JSON key', () => {
  for (const role of STUDIO_ROLES as StudioRole[]) assert.match(role, /^[a-z][a-z0-9]*$/, role);
});
