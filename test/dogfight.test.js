// Luchtgevecht: deterministic flight model, islands/spawns, bullets with lag
// compensation, rockets, bots and the snapshot size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import dogfight from '../server/games/dogfight.js';
import {
  stepPlane, createPlaneState, copyPlaneState, STEP, PLANE, DIR_X, DIR_Y, HEADINGS, CENTER, ARENA_R, WORLD,
  headingDiff, isRolling, makeCones, rayCones, pitchSin, pitchCos, Z_MIN, Z_MAX, Z_SPAWN,
} from '../shared/physics/dogfight.js';
import {
  makeIslands, conesOf, spawnPoints, bulletRange, bulletAt, viewTimeToAim, aimToViewTime,
  DOG_RULES, ISLAND_COUNTS, posToU16, speedToU11, u11ToSpeed, segDist2, clearLine,
} from '../shared/games/dogfight.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { ByteWriter, ByteReader, encodeInput, decodeInput, quantizeAxis } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';
import { createRng } from '../shared/rng.js';
import { SIM_TICK_RATE } from '../shared/constants.js';

const DT = 1 / SIM_TICK_RATE;
const NO_CONES = makeCones([]);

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
  const cones = conesOf(islands);
  const rng = createRng(9);
  const inputs = Array.from({ length: 900 }, () => [quantizeAxis(rng() * 2 - 1), quantizeAxis(rng() * 2 - 1), rng() < 0.3 ? BTN.A : rng() < 0.05 ? BTN.B : 0]);
  const runOnce = () => {
    const s = createPlaneState(spawnPoints()[0].x, spawnPoints()[0].y, spawnPoints()[0].h);
    let fired = 0;
    for (const [ax, ay, b] of inputs) if (stepPlane(s, ax, ay, b, cones) & STEP.FIRED) fired++;
    return { s, fired };
  };
  const a = runOnce();
  const b = runOnce();
  assert.deepEqual(a, b);
  assert.ok(a.fired > 10);
  // Every field survives the snapshot quantization without loss.
  assert.equal(posToU16(a.s.x) / 32, a.s.x);
  assert.equal(posToU16(a.s.y) / 32, a.s.y);
  assert.equal(posToU16(a.s.z) / 32, a.s.z);
  assert.equal(u11ToSpeed(speedToU11(a.s.v)), a.s.v);
  assert.ok(Number.isInteger(a.s.p) && Math.abs(a.s.p) <= PLANE.PITCH_MAX);
  assert.ok(Number.isInteger(a.s.h) && a.s.h >= 0 && a.s.h < HEADINGS);
  // Replaying from a copy (what the client predictor does) gives the same result.
  const c = createPlaneState();
  copyPlaneState(c, a.s);
  const d = createPlaneState();
  copyPlaneState(d, a.s);
  for (let i = 0; i < 60; i++) {
    stepPlane(c, 0.5, -1, BTN.A, cones);
    stepPlane(d, 0.5, -1, BTN.A, cones);
  }
  assert.deepEqual(c, d);
});

test('climbing costs speed, diving gives speed, level flight settles at cruise', () => {
  const fly = (ay, ticks, s = createPlaneState(CENTER, CENTER, 0, 100)) => {
    for (let i = 0; i < ticks; i++) stepPlane(s, 0, ay, 0, NO_CONES);
    return s;
  };
  const up = fly(-1, 45);
  assert.ok(up.z > 100 + 20 && up.p > 60, `climbed to ${up.z}`);
  assert.ok(up.v < PLANE.V_CRUISE - 6, `slowed to ${up.v}`);
  const down = fly(1, 45);
  assert.ok(down.z < 100 - 30 && down.p < -60, `dived to ${down.z}`);
  assert.ok(down.v > PLANE.V_CRUISE + 6, `sped up to ${down.v}`);
  // Hands off: the nose comes back to level and the speed to cruise.
  fly(0, 400, up);
  assert.equal(up.p, 0);
  assert.ok(Math.abs(up.v - PLANE.V_CRUISE) < 1.1, `cruise ${up.v}`);
  // Even a gentle climb costs something (no dead band in the wire quantization).
  assert.ok(fly(-0.1, 60).v < PLANE.V_CRUISE - 0.5);
  // A dive and a climb back do not create energy: at most the speed you started with.
  const loop = fly(1, 45);
  const z0 = 100;
  while (loop.z < z0) stepPlane(loop, 0, -1, 0, NO_CONES);
  assert.ok(loop.v <= PLANE.V_CRUISE + 1, `back at height with ${loop.v}`);
});

test('the sea and the ceiling are soft limits: the plane levels out and stays between them', () => {
  for (const ay of [1, -1]) {
    const s = createPlaneState(CENTER, CENTER, 0);
    let jump = 0;
    for (let i = 0; i < 600; i++) {
      const z = s.z;
      stepPlane(s, 0.5, ay, 0, NO_CONES);
      jump = Math.max(jump, Math.abs(s.z - z));
      assert.ok(s.z >= Z_MIN && s.z <= Z_MAX);
      assert.ok(s.v >= PLANE.V_MIN && s.v <= PLANE.V_MAX);
    }
    assert.ok(Math.abs(s.z - (ay > 0 ? Z_MIN : Z_MAX)) < 2, `reached the limit: ${s.z}`);
    assert.ok(Math.abs(s.p) <= 5, 'levelled out by itself');
    assert.ok(jump < PLANE.V_MAX * DT, 'no teleport at the limit');
  }
});

test('turning, the roll and the arena edge', () => {
  const s = createPlaneState(CENTER, CENTER, 0);
  const h0 = s.h;
  stepPlane(s, 1, 0, 0, NO_CONES);
  assert.ok(headingDiff(h0, s.h) > 0, 'right turns increase the heading');
  // Roll: sideways jump, then a cooldown.
  const r = createPlaneState(CENTER, CENTER, 0);
  assert.ok(stepPlane(r, 0, 0, BTN.B, NO_CONES) & STEP.ROLLED);
  assert.ok(isRolling(r));
  for (let i = 0; i < PLANE.ROLL_ACTIVE; i++) stepPlane(r, 0, 0, 0, NO_CONES);
  assert.ok(r.y > CENTER + 10, 'rolled to the right (+y when flying along +x)');
  assert.equal(stepPlane(r, 0, 0, BTN.B, NO_CONES) & STEP.ROLLED, 0, 'cooldown');
  // No guns mid-roll.
  const g = createPlaneState(CENTER, CENTER, 0);
  stepPlane(g, 0, 0, BTN.B, NO_CONES);
  assert.equal(stepPlane(g, 0, 0, BTN.A, NO_CONES) & STEP.FIRED, 0);
  // Flying straight out: the plane turns home by itself and stays in the world.
  const e = createPlaneState(CENTER + ARENA_R - 20, CENTER, 0);
  for (let i = 0; i < 600; i++) {
    stepPlane(e, 0, 0, 0, NO_CONES);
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
      assert.ok(a.some((i) => i.cones.length > 0), 'at least one mountain');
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
      for (const i of a) {
        for (const c of i.cones) {
          assert.ok(Math.hypot(c.x - CENTER, c.y - CENTER) + c.r < ARENA_R, 'mountains inside the arena');
          assert.ok(Math.hypot(c.x - i.x, c.y - i.y) + c.r <= i.r, 'the rock stands on its island');
          assert.ok(c.peak + 30 < Z_MAX, 'every peak can be flown over');
        }
      }
    }
  }
});

test('mountains block at low height, can be flown over, and never swallow a plane', () => {
  const peak = 100;
  const cones = makeCones([{ x: CENTER + 120, y: CENTER, r: 60, peak }]);
  // Distance from a point to the cone's rock (> 0 = outside).
  const gap = (s) => {
    const d = Math.hypot(s.x - (CENTER + 120), s.y - CENTER);
    const L = Math.hypot(60, peak);
    return d * 60 <= (s.z - peak) * peak ? Math.hypot(d, s.z - peak) : (d * peak + (s.z - peak) * 60) / L;
  };
  for (const [z, hit] of [[20, true], [60, true], [95, true], [peak + PLANE.RADIUS + 1, false], [150, false]]) {
    const s = createPlaneState(CENTER, CENTER, 0, z);
    let crashed = false;
    for (let i = 0; i < 130; i++) {
      if (stepPlane(s, 0, 0, 0, cones) & STEP.CRASH) crashed = true;
      assert.ok(gap(s) >= PLANE.RADIUS - 0.1, `inside the rock at z ${z}: ${gap(s)}`);
    }
    assert.equal(crashed, hit, `flying at ${z}`);
  }
  // The same line past the foot of the mountain is blocked low and free higher up.
  const pass = (z) => {
    const s = createPlaneState(CENTER, CENTER + 35, 0, z);
    for (let i = 0; i < 130; i++) if (stepPlane(s, 0, 0, 0, cones) & STEP.CRASH) return false;
    return true;
  };
  assert.equal(pass(20), false);
  assert.equal(pass(70), true);
});

test('rays against cones agree with a brute-force march', () => {
  const rng = createRng(77);
  const cone = { x: 200, y: 200, r: 50, peak: 90 };
  const cones = makeCones([cone]);
  let hits = 0;
  for (let k = 0; k < 1500; k++) {
    const h = Math.floor(rng() * HEADINGS);
    const p = Math.floor(rng() * 241) - 120;
    const o = [100 + rng() * 200, 100 + rng() * 200, 10 + rng() * 140];
    const d = [DIR_X[h] * pitchCos(p), DIR_Y[h] * pitchCos(p), pitchSin(p)];
    const inside = (t) => {
      const z = o[2] + d[2] * t;
      return z < cone.peak && Math.hypot(o[0] + d[0] * t - 200, o[1] + d[1] * t - 200) < cone.r * (1 - z / cone.peak);
    };
    let first = 150;
    for (let t = 0; t < 150; t += 0.05) if (inside(t)) { first = t; break; }
    const got = rayCones(...o, ...d, 150, cones);
    if (first < 150) hits++;
    // A grazing ray may slip between two march steps: then the exact answer must really touch the rock.
    if (Math.abs(got - first) > 0.1) assert.ok(got < first && inside(got + 0.02), `ray ${k}: ${got} vs ${first}`);
  }
  assert.ok(hits > 50);
});

test('bullets fly in a straight 3D line and stop at mountains and the sea', () => {
  const full = DOG_RULES.BULLET_SPEED * DOG_RULES.BULLET_LIFE_S;
  const out = { x: 0, y: 0, z: 0 };
  assert.ok(bulletAt(100, 100, 50, 0, 0, 999, 0.5, out));
  assert.ok(Math.abs(out.x - (100 + DOG_RULES.BULLET_SPEED * 0.5)) < 1e-6 && out.y === 100 && out.z === 50);
  assert.ok(bulletAt(100, 100, 50, 0, 60, 999, 0.5, out));
  assert.ok(Math.abs(Math.hypot(out.x - 100, out.z - 50) - DOG_RULES.BULLET_SPEED * 0.5) < 1e-3 && out.z > 80, 'nose up: the bullet climbs');
  const cones = makeCones([{ x: 200, y: 100, r: 40, peak: 80 }]);
  // At half the height the cone is half as wide.
  const range = bulletRange(100, 100, 40, 0, 0, cones);
  assert.ok(Math.abs(range - 80) < 1e-3, `range ${range}`);
  assert.equal(bulletAt(100, 100, 40, 0, 0, range, 0.5, out), false);
  assert.equal(bulletRange(100, 100, 81, 0, 0, cones), full, 'over the peak');
  assert.ok(bulletRange(100, 100, 81, 0, -40, cones) < 100, 'shooting down onto it');
  assert.ok(Math.abs(bulletRange(100, 300, 20, 0, -60, cones) - 20 / -pitchSin(-60)) < 1e-3, 'the sea stops it');
  // Line of sight: behind the mountain, and over it.
  const a = { x: 100, y: 100, z: 30 };
  assert.equal(clearLine(a, { x: 300, y: 100, z: 30 }, cones), false);
  assert.equal(clearLine({ ...a, z: 100 }, { x: 300, y: 100, z: 90 }, cones), true);
  assert.equal(segDist2(0, 0, 0, 10, 0, 0, 5, 0, 7), 49);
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
  game.cones = NO_CONES;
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
  const put = (e, x, y, h) => { Object.assign(e.s, { x, y, z: Z_SPAWN, h, p: 0, v: PLANE.V_CRUISE, gun: 0, roll: 0 }); e.owed = 0; };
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

test('hit detection is 3D: height counts, now and in the past', () => {
  const put = (e, x, y, z, h, p = 0) => { Object.assign(e.s, { x, y, z, h, p, v: PLANE.V_CRUISE, gun: 0, roll: 0 }); e.owed = 0; };
  const shoot = ({ zB, pA = 0, climbB = 0, lag = 0, warmup = 0, distance = 120 }) => {
    const { room, game, a, b } = setupDuel();
    put(a, 400, 800, 60, 0, pA);
    put(b, 400 + distance, 800, zB, 0, 0);
    let seq = 0;
    const step = (fire, l) => {
      room.clock += DT * 1000;
      seq++;
      a.queue.push({ seq, buttons: fire ? BTN.A : 0, ax: 0, ay: -pA / PLANE.PITCH_MAX, aim: viewTimeToAim(room.clock - l) });
      b.queue.push({ seq, buttons: 0, ax: 0, ay: climbB, aim: 0 });
      game.tick(DT);
    };
    for (let i = 0; i < warmup; i++) step(false, 0);
    if (warmup) put(a, b.s.x - distance, 800, 60, 0, pA);
    step(true, lag);
    for (let i = 0; i < 28; i++) step(false, lag);
    return DOG_RULES.HP - b.hp;
  };
  assert.equal(shoot({ zB: 60 }), 1, 'same height');
  assert.equal(shoot({ zB: 60 + 25 }), 0, 'right above the line of fire: miss');
  assert.equal(shoot({ zB: 60 - 25 }), 0, 'right below: miss');
  // Nose up towards a target that is higher: hit (it flies away level, so aim a little below it).
  assert.equal(shoot({ zB: 60 + 40, pA: 40 }), 1, 'pitched shot');
  // The target pulls up: with 300 ms of lag the shooter still saw it in the line of fire.
  assert.equal(shoot({ zB: 30, climbB: -1, warmup: 40, distance: 40, lag: 300 }), 1, 'rewound height');
  assert.equal(shoot({ zB: 30, climbB: -1, warmup: 40, distance: 40, lag: 0 }), 0, 'without lag it has climbed out');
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
  const put = (e, x, y, h) => { Object.assign(e.s, { x, y, z: Z_SPAWN, h, p: 0, v: PLANE.V_CRUISE, gun: 0, roll: 0 }); e.owed = 0; };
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
  const put = (e, x, y, h) => { Object.assign(e.s, { x, y, z: Z_SPAWN, h, p: 0, v: PLANE.V_CRUISE, gun: 0, roll: 0 }); e.owed = 0; };
  put(a, 500, 800, 0);
  put(b, 700, 800, 0);
  a.rocketCd = 0;
  let fired = false;
  for (let i = 0; i < 150; i++) {
    room.clock += DT * 1000;
    a.queue.push({ seq: i + 1, buttons: a.lockTicks >= DOG_RULES.LOCK_TICKS ? BTN.X : 0, ax: 0, ay: 0, aim: 0 });
    b.queue.push({ seq: i + 1, buttons: 0, ax: 0.1, ay: -0.3, aim: 0 });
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
      let lo = Infinity, hi = 0;
      run(game, room, 60, () => { for (const e of game.ents) if (e.alive) { lo = Math.min(lo, e.s.z); hi = Math.max(hi, e.s.z); } });
      const crashes = room.events.filter((e) => e.e === 'down' && e.how === 'c').length;
      const kills = room.events.filter((e) => e.e === 'down' && e.how !== 'c').length;
      assert.ok(hi - lo > 60, `${level} seed ${seed}: bots use the height (${lo} to ${hi})`);
      assert.ok(crashes <= 1, `${level} seed ${seed}: ${crashes} crashes`);
      if (level !== 'easy') assert.ok(kills > 0, `${level} bots shoot each other down`);
    }
  }
});

test('a rocket climbs after a higher target and explodes against a mountain', () => {
  const { room, game, a, b } = setupDuel();
  Object.assign(a.s, { x: 500, y: 800, z: 40, h: 0, p: 0 });
  Object.assign(b.s, { x: 640, y: 800, z: 110, h: 0, p: 0 });
  assert.ok(game.rockets.launch(a, b));
  const r = game.rockets.list.find((q) => q.on);
  for (let i = 0; i < 90 && r.on; i++) {
    room.clock += DT * 1000;
    game.tick(DT);
    assert.ok(Math.abs(Math.hypot(r.hx, r.hy, r.hz) - 1) < 1e-3, 'the direction stays a unit vector');
  }
  assert.equal(b.hp, DOG_RULES.HP - DOG_RULES.ROCKET_DAMAGE);

  const d = setupDuel();
  Object.assign(d.a.s, { x: 500, y: 800, z: 40, h: 0, p: 0 });
  Object.assign(d.b.s, { x: 760, y: 800, z: 40, h: 0, p: 0 });
  d.game.rockets.launch(d.a, d.b);
  const cones = makeCones([{ x: 620, y: 800, r: 60, peak: 100 }]);
  let boom = null;
  for (let i = 0; i < 90 && !boom; i++) d.game.rockets.step(DT, cones, (q, hit) => { boom = { x: q.x, hit }; });
  assert.ok(boom && boom.hit === null && boom.x < 620, 'the mountain stopped it');

  // Without a target it flies straight on, but never out of the world the snapshot can carry.
  for (const [x, z, h, p] of [[800, 175, 0, 120], [30, 60, HEADINGS / 2, 0], [1590, 60, 0, 0], [800, 20, 0, -120]]) {
    const q = setupDuel();
    Object.assign(q.a.s, { x, y: 800, z, h, p });
    q.game.rockets.launch(q.a, q.b);
    const live = q.game.rockets.list.find((k) => k.on);
    live.target = null;
    let ticks = 0;
    while (live.on && ticks++ < 200) {
      q.game.rockets.step(DT, NO_CONES, () => {});
      if (live.on) assert.ok(live.z > 0 && live.z < 255 && live.x >= 0 && live.x <= WORLD, `rocket at ${live.x}, ${live.z}`);
    }
    assert.ok(ticks < 60, 'gone at the edge, long before its life is over');
  }
});

test('hard bots hit a player that skims the waves', () => {
  let hits = 0;
  let lowest = Infinity;
  for (const seed of [3, 77, 4242]) {
    const players = [human('h', 0), bot('b', 1, 'hard')];
    const room = fakeRoom(players);
    const game = dogfight.create(room, { mode: 'tijd', duration: 300, mapSeed: seed, seed });
    game.cones = NO_CONES; // nothing to hide behind or to fly into: only the height matters
    const [h, b] = game.ents;
    b.rocketCd = Infinity;
    for (let i = 0; i < 30 * SIM_TICK_RATE; i++) {
      room.clock += DT * 1000;
      h.queue.push({ seq: i + 1, buttons: 0, ax: 0.2, ay: 1, aim: 0 });
      const before = h.hp;
      game.tick(DT);
      b.rocketCd = Infinity; // guns only
      if (h.hp < before && h.s.z < Z_MIN + 4) hits++;
      if (b.alive) lowest = Math.min(lowest, b.s.z);
    }
  }
  assert.ok(lowest < Z_MIN + 6, `the bot follows down to ${lowest}`);
  assert.ok(hits >= 10, `${hits} hits`);
});

test('a respawned plane forgets the input of its previous life', () => {
  const { room, game, a } = setupDuel();
  room.clock += DT * 1000;
  a.queue.push({ seq: 1, buttons: BTN.A, ax: 1, ay: -1, aim: viewTimeToAim(room.clock) });
  game.tick(DT);
  assert.ok(a.inBtn & BTN.A);
  a.shield = 0;
  game._damage(a, null, DOG_RULES.HP, 'g');
  assert.equal(a.alive, false);
  while (!a.alive) { room.clock += DT * 1000; game.tick(DT); }
  // No input arrives after the respawn: straight, level and without shooting.
  const h = a.s.h;
  for (let i = 0; i < 10; i++) {
    room.clock += DT * 1000;
    game.tick(DT);
  }
  assert.deepEqual([a.s.h, a.s.p, a.s.z], [h, 0, Z_SPAWN]);
  assert.equal(game.shots.count, 0);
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
