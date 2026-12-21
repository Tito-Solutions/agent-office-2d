import test from 'node:test';
import assert from 'node:assert/strict';
import { ELEVATOR, ELEVATOR_FRONT, FLOOR, MEETING_ROOM, MEETING_SEATS, SEATS, STATIONS, WING, deskBuilt, wingMinZ, type DeskDef } from '../src/shared/layout.js';
import { deskPoint, route, walkable, type Pt } from '../src/shared/nav.js';

/** Every seat on a floor built out `wing` rows, at each build-out there is. */
const everywhere = (): [DeskDef, number][] => Array.from({ length: WING.rows + 1 }, (_, wing) => [...SEATS, ...STATIONS, ...MEETING_SEATS].filter((d) => deskBuilt(d, wing)).map((d): [DeskDef, number] => [d, wing])).flat();

/** Every step from a to b is on open floor. */
function clear(a: Pt, b: Pt, wing: number, what: string) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2);
  for (let k = 0; k <= n; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / n;
    const z = a[1] + ((b[1] - a[1]) * k) / n;
    assert.ok(walkable(x, z, wing), `${what} walks into something at (${x.toFixed(2)}, ${z.toFixed(2)})`);
  }
}

test('from the elevator you can walk round the furniture to beside every seat, at every build-out', () => {
  const from: Pt = [ELEVATOR.x, ELEVATOR_FRONT + 0.5];
  for (const [seat, wing] of everywhere()) {
    // Beside the chair on one side or the other, out where you'd stand to talk to whoever's in it.
    const ends = [-1, 1].map((side) => {
      const to = deskPoint(seat, side * 0.95, seat.station ? -1 : seat.room ? 1.4 : 1.25);
      const way = route(from, to, wing);
      return { to, way, miss: Math.hypot(way[way.length - 1][0] - to[0], way[way.length - 1][1] - to[1]) };
    });
    const best = ends[0].miss <= ends[1].miss ? ends[0] : ends[1];
    assert.ok(best.miss < 0.9, `${seat.id} (built out ${wing}) can be reached: the route stops ${best.miss.toFixed(2)} m short`);
    for (let i = 2; i < best.way.length; i++) clear(best.way[i - 1], best.way[i], wing, `${seat.id} (built out ${wing})`);
    // Into the meeting room through its doorway, not the glass.
    if (!seat.room) continue;
    const crossing = best.way.findIndex(([, z], i) => i > 0 && best.way[i - 1][1] < MEETING_ROOM.minZ && z >= MEETING_ROOM.minZ);
    assert.ok(crossing > 0, `${seat.id} goes into the room`);
    const [[ax, az], [bx, bz]] = [best.way[crossing - 1], best.way[crossing]];
    const x = ax + ((bx - ax) * (MEETING_ROOM.minZ - az)) / (bz - az);
    assert.ok(x > MEETING_ROOM.door.x0 && x < MEETING_ROOM.door.x1, `${seat.id} goes in by the door (x ${x.toFixed(2)})`);
  }
});

test('the back office is only floor once it is built out, and only as far as it goes', () => {
  const inside: Pt = [(WING.minX + WING.maxX) / 2 + 1.7, FLOOR.minZ - 1];
  assert.equal(walkable(inside[0], inside[1], 0), false, 'behind the north wall there is nothing');
  for (let wing = 1; wing <= WING.rows; wing++) {
    assert.ok(walkable(inside[0], inside[1], wing), `built out ${wing}, its first row is open floor`);
    assert.equal(walkable(inside[0], wingMinZ(wing) - 0.5, wing), false, `built out ${wing}, past its back wall is not`);
    // And there's a way from the room to the back of it.
    const back: Pt = [WING.minX + 0.6, wingMinZ(wing) + 0.6];
    const way = route([0, 0], back, wing);
    const [ex, ez] = way[way.length - 1];
    assert.ok(Math.hypot(ex - back[0], ez - back[1]) < 0.6, `built out ${wing}, the route gets to the back of it`);
  }
  // Nowhere else through the north wall.
  assert.equal(walkable(0, FLOOR.minZ - 1, WING.rows), false);
});
