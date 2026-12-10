// Luchtgevecht: deterministic flight model, islands/spawns, bullets with lag
// compensation, rockets, bots and the snapshot size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import dogfight from '../server/games/dogfight.js';
import {
  stepPlane, createPlaneState, copyPlaneState, STEP, PLANE, DIR_X, DIR_Y, HEADINGS, CENTER, ARENA_R, WORLD,
  headingDiff, isRolling,
} from '../shared/physics/dogfight.js';
import {
  makeIslands, obstaclesOf, spawnPoints, bulletRange, bulletAt, viewTimeToAim, aimToViewTime,
  DOG_RULES, ISLAND_COUNTS, posToU16, speedToU8, u8ToSpeed,
} from '../shared/games/dogfight.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { ByteWriter, ByteReader, encodeInput, decodeInput, quantizeAxis, writeSnapshotHeader } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';
import { createRng } from '../shared/rng.js';
import { SIM_TICK_RATE } from '../shared/constants.js';
import { InputQueue } from '../server/inputqueue.js';

const DT = 1 / SIM_TICK_RATE;

function fakeRoom(players) {
  const room = {
    clock: 1_000_000, events: [], results: null,
    gamePlayers: () => players,
    now: () => room.clock,
    emit: (e, data) => room.events.push({ e, ...data }),
    endGame(results) { room.results = results; },
  };
  return room;
}
const bot = (id, slot, level = 'normal') => ({ id, slot, name: `Bot${slot}`, color: slot, isBot: true, botLevel: level });
const human = (id, slot) => ({ id, slot, name: `Mens${slot}`, color: slot, isBot: false, connected: true });
function run(game, room, seconds, each) {
  for (let i = 0; i < seconds * SIM_TICK_RATE && !room.results; i++) {
    room.clock += DT * 1000;
    game.tick(DT);
    each?.();
  }
}

test('the direction table is a circle of unit vectors with exact symmetry', () => {
  for (let h = 0; h < HEADINGS; h += 7) {
    assert.ok(Math.abs(Math.hypot(DIR_X[h], DIR_Y[h]) - 1) < 1e-6);
    assert.ok(Math.abs(DIR_X[h] - Math.cos((h / HEADINGS) * Math.PI * 2)) < 1e-6, `cos ${h}`);
  }
  assert.equal(DIR_X[0], 1);
  assert.equal(DIR_Y[HEADINGS / 4], 1);
  assert.equal(headingDiff(4090, 5), 11);
  assert.equal(headingDiff(5, 4090), -11);
});

test('the flight model is deterministic and exact on the wire', () => {
  const islands = makeIslands(1234);
  const obstacles = obstaclesOf(islands);
  const rng = createRng(9);
  const inputs = Array.from({ length: 900 }, () => [quantizeAxis(rng() * 2 - 1), quantizeAxis(rng() * 2 - 1), rng() < 0.3 ? BTN.A : rng() < 0.05 ? BTN.B : 0]);
  const runOnce = () => {
    const s = createPlaneState(spawnPoints()[0].x, spawnPoints()[0].y, spawnPoints()[0].h);
    let fired = 0;
    for (const [ax, ay, b] of inputs) if (stepPlane(s, ax, ay, b, obstacles) & STEP.FIRED) fired++;
    return { s, fired };
  };
  const a = runOnce();
  const b = runOnce();
  assert.deepEqual(a, b);
  assert.ok(a.fired > 10);
  // Every field survives the snapshot quantization without loss.
  assert.equal(posToU16(a.s.x) / 32, a.s.x);
  assert.equal(posToU16(a.s.y) / 32, a.s.y);
  assert.equal(u8ToSpeed(speedToU8(a.s.v)), a.s.v);
  assert.ok(Number.isInteger(a.s.h) && a.s.h >= 0 && a.s.h < HEADINGS);
  // Replaying from a copy (what the client predictor does) gives the same result.
  const c = createPlaneState();
  copyPlaneState(c, a.s);
  const d = createPlaneState();
  copyPlaneState(d, a.s);
  for (let i = 0; i < 60; i++) {
    stepPlane(c, 0.5, -1, BTN.A, obstacles);
    stepPlane(d, 0.5, -1, BTN.A, obstacles);
  }
  assert.deepEqual(c, d);
});

test('throttle, turning, the roll and the arena edge', () => {
  const s = createPlaneState(CENTER, CENTER, 0);
  for (let i = 0; i < 90; i++) stepPlane(s, 0, -1, 0, []);
  assert.equal(s.v, PLANE.V_MAX, 'full throttle');
  for (let i = 0; i < 90; i++) stepPlane(s, 0, 1, 0, []);
  assert.equal(s.v, PLANE.V_MIN, 'full brake');
  const h0 = s.h;
  stepPlane(s, 1, 0, 0, []);
  assert.ok(headingDiff(h0, s.h) > 0, 'right turns increase the heading');
  // Roll: sideways jump, then a cooldown.
  const r = createPlaneState(CENTER, CENTER, 0);
  assert.ok(stepPlane(r, 0, 0, BTN.B, []) & STEP.ROLLED);
  assert.ok(isRolling(r));
  for (let i = 0; i < PLANE.ROLL_ACTIVE; i++) stepPlane(r, 0, 0, 0, []);
  assert.ok(r.y > CENTER + 10, 'rolled to the right (+y when flying along +x)');
  assert.equal(stepPlane(r, 0, 0, BTN.B, []) & STEP.ROLLED, 0, 'cooldown');
  // No guns mid-roll.
  const g = createPlaneState(CENTER, CENTER, 0);
  stepPlane(g, 0, 0, BTN.B, []);
  assert.equal(stepPlane(g, 0, 0, BTN.A, []) & STEP.FIRED, 0);
  // Flying straight out: the plane turns home by itself and stays in the world.
  const e = createPlaneState(CENTER + ARENA_R - 20, CENTER, 0);
  for (let i = 0; i < 600; i++) {
    stepPlane(e, 0, -1, 0, []);
    assert.ok(e.x >= 16 && e.x <= WORLD - 16 && e.y >= 16 && e.y <= WORLD - 16);
  }
  assert.ok(Math.hypot(e.x - CENTER, e.y - CENTER) < ARENA_R + 120);
});

test('islands from a seed: same map every time, spawns and spawn lanes free', () => {
  for (let seed = 0; seed < 300; seed++) {
    for (const count of Object.values(ISLAND_COUNTS)) {
      const a = makeIslands(seed, count);
      assert.deepEqual(a, makeIslands(seed, count));
      assert.ok(a.length >= Math.min(count, 4), `seed ${seed}: ${a.length} islands`);
      assert.ok(a.some((i) => i.obstacle > 0), 'at least one mountain');
      for (const sp of spawnPoints()) {
        for (const i of a) {
          // The spawn and the first 180 units of flight are clear of every island.
          for (let k = 0; k <= 4; k++) {
            const px = sp.x + DIR_X[sp.h] * k * 45;
            const py = sp.y + DIR_Y[sp.h] * k * 45;
            assert.ok(Math.hypot(px - i.x, py - i.y) > i.r + 40, `seed ${seed}: spawn lane blocked`);
          }
        }
      }
      for (const i of a) assert.ok(Math.hypot(i.x - CENTER, i.y - CENTER) + i.obstacle < ARENA_R, 'mountains inside the arena');
    }
  }
});

test('crashing into a mountain is reported and never ends inside the rock', () => {
  const obstacles = Float32Array.from([CENTER + 80, CENTER, 30]);
  const s = createPlaneState(CENTER, CENTER, 0);
  let crashed = false;
  for (let i = 0; i < 60; i++) {
    if (stepPlane(s, 0, 0, 0, obstacles) & STEP.CRASH) crashed = true;
    assert.ok(Math.hypot(s.x - obstacles[0], s.y - obstacles[1]) >= 30 + PLANE.RADIUS - 0.05);
  }
  assert.ok(crashed);
});

test('bullets fly in a straight line and stop at mountains', () => {
  const out = { x: 0, y: 0 };
  assert.ok(bulletAt(100, 100, 0, 999, 0.5, out));
  assert.ok(Math.abs(out.x - (100 + DOG_RULES.BULLET_SPEED * 0.5)) < 1e-6 && out.y === 100);
  const range = bulletRange(100, 100, 0, Float32Array.from([200, 100, 20]));
  assert.ok(Math.abs(range - 80) < 1e-4);
  assert.equal(bulletAt(100, 100, 0, range, 0.5, out), false);
  assert.equal(bulletRange(100, 100, 0, Float32Array.from([200, 140, 20])), DOG_RULES.BULLET_SPEED * DOG_RULES.BULLET_LIFE_S);
});

test('the view time survives the input packet', () => {
  const w = new ByteWriter(16);
  for (const now of [1_000_000, 65_534, 3_600_000.4, 123_456_789]) {
    const view = now - 140;
    const bytes = encodeInput(w, 1, { ax: 0, ay: 0, buttons: 0, aim: viewTimeToAim(view) });
    const r = new ByteReader(bytes);
    r.u8(); r.u8();
    const inp = {};
    assert.ok(decodeInput(r, inp));
    assert.equal(aimToViewTime(inp.aim, now + 30), Math.round(view) + (now + 30 - Math.round(now + 30)));
  }
});

function setupDuel() {
  const shooter = human('a', 0);
  const target = human('b', 1);
  const room = fakeRoom([shooter, target]);
  const game = dogfight.create(room, { mode: 'tijd', duration: 120, islands: 'weinig', mapSeed: 1 });
  game.obstacles = new Float32Array(0);
  run(game, room, 3.1); // countdown
  assert.equal(game.phase, ARCADE_PHASE.PLAY);
  const [a, b] = game.ents;
  a.shield = 0;
  b.shield = 0;
  return { room, game, a, b };
}

test('lag compensation: a bullet hits where the shooter saw the target', () => {
  const { room, game, a, b } = setupDuel();
  // The target flies north across the shooter's line of fire.
  const put = (e, x, y, h) => { Object.assign(e.s, { x, y, h, v: PLANE.V_CRUISE, gun: 0, roll: 0 }); };
  put(a, 400, 800, 0);
  put(b, 520, 771, HEADINGS / 4);
  const stepBoth = (shoot, lagMs) => {
    room.clock += DT * 1000;
    const view = room.clock - lagMs;
    a.queue.push({ seq: (a.seq = (a.seq ?? 0) + 1), buttons: shoot ? BTN.A : 0, ax: 0, ay: 0, aim: viewTimeToAim(view) });
    b.queue.push({ seq: (b.seq = (b.seq ?? 0) + 1), buttons: 0, ax: 0, ay: 0, aim: 0 });
    game.tick(DT);
  };
  // The bullet needs ~15 ticks to reach x = 520. The rewound target crosses y = 800
  // just then; the real one is 200 ms (~10 units) further by that time.
  for (let i = 0; i < 8; i++) stepBoth(false, 0);
  // Without lag compensation a shot fired now would miss: the target moved on.
  // With 200 ms of view lag the server rewinds and the bullet hits.
  const hp = b.hp;
  stepBoth(true, 200);
  for (let i = 0; i < 20; i++) stepBoth(false, 200);
  assert.ok(b.hp < hp, 'rewound hit');
  assert.ok(Math.abs(a.lag - 200) < 1);

  // Same geometry without lag: the bullet passes behind the target.
  const second = setupDuel();
  put(second.a, 400, 800, 0);
  put(second.b, 520, 771, HEADINGS / 4);
  const s2 = (shoot) => {
    second.room.clock += DT * 1000;
    second.a.queue.push({ seq: (second.a.seq = (second.a.seq ?? 0) + 1), buttons: shoot ? BTN.A : 0, ax: 0, ay: 0, aim: viewTimeToAim(second.room.clock) });
    second.b.queue.push({ seq: (second.b.seq = (second.b.seq ?? 0) + 1), buttons: 0, ax: 0, ay: 0, aim: 0 });
    second.game.tick(DT);
  };
  for (let i = 0; i < 8; i++) s2(false);
  s2(true);
  for (let i = 0; i < 20; i++) s2(false);
  assert.equal(second.b.hp, DOG_RULES.HP, 'no lag: the target had flown on');
});

test('the rewind is capped at MAX_REWIND_MS', () => {
  const { room, game, a } = setupDuel();
  room.clock += DT * 1000;
  a.queue.push({ seq: 1, buttons: 0, ax: 0, ay: 0, aim: viewTimeToAim(room.clock - 5000) });
  game.tick(DT);
  assert.ok(a.lag <= 350);
});

test('ten bullets down a plane, the kill counts, the plane respawns', () => {
  const { room, game, a, b } = setupDuel();
  const put = (e, x, y, h) => { Object.assign(e.s, { x, y, h, v: PLANE.V_CRUISE, gun: 0, roll: 0 }); };
  for (let i = 0; i < 200 && b.alive; i++) {
    put(a, 400, 800, 0);
    put(b, 470, 800, 0);
    room.clock += DT * 1000;
    a.queue.push({ seq: i + 1, buttons: BTN.A, ax: 0, ay: 0, aim: viewTimeToAim(room.clock) });
    game.tick(DT);
  }
  assert.equal(b.alive, false);
  assert.equal(a.kills, 1);
  assert.equal(b.deaths, 1);
  assert.ok(room.events.some((ev) => ev.e === 'down' && ev.s === 1 && ev.by === 0));
  run(game, room, DOG_RULES.RESPAWN_S + 0.2);
  assert.equal(b.alive, true);
  assert.equal(b.hp, DOG_RULES.HP);
});

test('rockets lock on, home in and hurt', () => {
  const { room, game, a, b } = setupDuel();
  b.player.isBot = false;
  const put = (e, x, y, h) => { Object.assign(e.s, { x, y, h, v: PLANE.V_CRUISE, gun: 0, roll: 0 }); };
  put(a, 500, 800, 0);
  put(b, 700, 800, 0);
  a.rocketCd = 0;
  let fired = false;
  for (let i = 0; i < 150; i++) {
    room.clock += DT * 1000;
    a.queue.push({ seq: i + 1, buttons: a.lockTicks >= DOG_RULES.LOCK_TICKS ? BTN.X : 0, ax: 0, ay: 1, aim: 0 });
    b.queue.push({ seq: i + 1, buttons: 0, ax: 0.3, ay: -1, aim: 0 });
    game.tick(DT);
    if (game.rockets.count) fired = true;
  }
  assert.ok(fired, 'rocket launched after the lock');
  assert.ok(b.hp <= DOG_RULES.HP - DOG_RULES.ROCKET_DAMAGE || !b.alive || b.deaths > 0, 'rocket hit');
});

test('bots fly a whole match without crashing into the islands', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    for (const seed of [3, 77, 4242]) {
      const players = Array.from({ length: 6 }, (_, i) => bot(`b${i}`, i, level));
      const room = fakeRoom(players);
      const game = dogfight.create(room, { mode: 'tijd', duration: 300, islands: 'veel', mapSeed: seed, seed });
      run(game, room, 60);
      const crashes = room.events.filter((e) => e.e === 'down' && e.how === 'c').length;
      const kills = room.events.filter((e) => e.e === 'down' && e.how !== 'c').length;
      assert.ok(crashes <= 1, `${level} seed ${seed}: ${crashes} crashes`);
      if (level !== 'easy') assert.ok(kills > 0, `${level} bots shoot each other down`);
    }
  }
});

test('modes end the match: kill goal, lives and time', () => {
  const players = Array.from({ length: 4 }, (_, i) => bot(`b${i}`, i, 'hard'));
  const room = fakeRoom(players);
  const game = dogfight.create(room, { mode: 'levens', duration: 300, islands: 'weinig', seed: 5 });
  run(game, room, 400);
  assert.ok(room.results, 'lives match ended');
  assert.deepEqual(room.results.columns, ['Levens', 'Neergehaald', 'Neergestort']);
  assert.equal(room.results.rows.length, 4);

  const room2 = fakeRoom([bot('x', 0), bot('y', 1)]);
  const game2 = dogfight.create(room2, { mode: 'tijd', duration: 120, seed: 6 });
  run(game2, room2, 130);
  assert.ok(room2.results, 'time match ended');
});

test('snapshots stay small and decode', () => {
  const players = Array.from({ length: 6 }, (_, i) => bot(`b${i}`, i, 'hard'));
  const room = fakeRoom(players);
  const game = dogfight.create(room, { mode: 'tijd', duration: 300, seed: 11 });
  for (const e of game.ents) e.queue = new InputQueue();
  const w = new ByteWriter(512);
  let total = 0;
  let n = 0;
  let max = 0;
  let shots = 0;
  for (let i = 0; i < 30 * 40; i++) {
    room.clock += DT * 1000;
    game.tick(DT);
    if (i % 3 !== 0) continue; // ~20 Hz (exact pacing does not matter here)
    writeSnapshotHeader(w, i, room.clock);
    game.snapshot(w);
    const bytes = w.toBytes();
    total += bytes.length;
    max = Math.max(max, bytes.length);
    n++;
    // Decode the body like the client does.
    const r = new ByteReader(bytes);
    r.pos = 14;
    r.u8(); r.u16(); r.u8();
    const head = r.u8();
    const count = head & 0x7f;
    assert.equal(count, 6);
    for (let k = 0; k < count; k++) {
      const flags = r.u8();
      const e = game.ents.find((q) => q.player.slot === (flags & 7));
      if (!(flags & 128)) r.u16(); // ack (humans only)
      if (!(flags & 8)) { r.u8(); continue; } // down: respawn time
      const x = r.u16() / 32;
      const y = r.u16() / 32;
      const hg = r.u16();
      r.u8(); r.u8(); r.u8();
      if (hg & 0x8000) r.u8();
      assert.equal(x, e.s.x);
      assert.equal(y, e.s.y);
    }
    const ns = r.u8();
    shots += ns;
    r.pos += ns * 7;
    const nr = r.u8();
    r.pos += nr * 6;
    if (head & 0x80) { r.u16(); r.u8(); r.pos += count * 3; }
    assert.equal(r.remaining, 0);
  }
  const avg = total / n;
  assert.ok(shots > 20, 'shots travel in the snapshot');
  assert.ok(avg < 120, `average snapshot ${avg.toFixed(1)} bytes`);
  console.log(`# snapshot bytes: avg ${avg.toFixed(1)}, max ${max}`);
  assert.ok(max < 250, `max snapshot ${max} bytes`);
});
