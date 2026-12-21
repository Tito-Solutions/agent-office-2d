// The studio role as it reads on the floor (client/core/draw/people.ts): a worker hired for a role
// wears its icon ahead of its name, and gives way to whatever the worker's status is saying.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawWorker, type WorkerDraw } from '../src/client/core/draw/people.js';
import { ROLE_META } from '../src/shared/roles.js';

/** Everything drawWorker asks of a 2D context, keeping the text it writes. */
function fakeCanvas() {
  const texts: string[] = [];
  const noop = () => {};
  const g = {
    texts,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    measureText: (t: string) => ({ width: t.length * 6 }),
    fillText: (t: string) => void texts.push(t),
  };
  return g as typeof g & CanvasRenderingContext2D;
}

/** A camera zoomed in far enough that the names and the cards are drawn. */
const cam = { scale: 40, toScreen: () => [200, 200] } as unknown as Parameters<typeof drawWorker>[1];

function draw(w: Partial<WorkerDraw>): string[] {
  const g = fakeCanvas();
  drawWorker(g, cam, { x: 0, z: 0, facing: 0, color: '#fff', name: 'Nova', status: 'idle', waiting: false, lost: false, bounce: 0, shell: false, t: 0, ...w }, 1000);
  return g.texts;
}

test('a worker hired for a role wears its icon ahead of its name', () => {
  assert.ok(draw({ roleIcon: ROLE_META.writer.icon, status: 'working' }).includes(`${ROLE_META.writer.icon} Nova`));
  assert.ok(draw({ roleIcon: ROLE_META.colorist.icon }).includes(`${ROLE_META.colorist.icon} Nova`));
});

test('a worker hired without a role is just its name, as the office always drew it', () => {
  assert.ok(draw({}).includes('Nova'));
  assert.ok(!draw({}).some((t) => t.endsWith(' Nova')));
});

test('what the worker needs comes before its role: the status icon takes the name pill', () => {
  const icon = ROLE_META.qa.icon;
  assert.ok(draw({ roleIcon: icon, status: 'needs_input' }).includes('🙋 Nova'));
  assert.ok(draw({ roleIcon: icon, status: 'done', waiting: true }).includes('✅ Nova'));
  assert.ok(draw({ roleIcon: icon, status: 'offline' }).includes('💤 Nova'));
  for (const status of ['needs_input', 'done', 'offline'] as const) {
    assert.ok(!draw({ roleIcon: icon, status, waiting: true }).includes(`${icon} Nova`));
  }
});

test('the card over its head says the role while it has nothing of its own on yet (see features/workers/views.ts)', () => {
  // cardFor hands drawWorker the role label; the card is drawn as it comes.
  const texts = draw({ roleIcon: ROLE_META.editor.icon, task: `${ROLE_META.editor.icon} ${ROLE_META.editor.label}` });
  assert.ok(texts.includes(`${ROLE_META.editor.icon} ${ROLE_META.editor.label}`));
});
