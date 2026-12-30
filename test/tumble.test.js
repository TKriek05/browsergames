// Tuimelrace: deterministic + periodic obstacles, exact runner state on the
// wire, prediction = server, safe spawns, every course can be finished (bots),
// server pushes, the stalled-clock catch-up, compact snapshots and results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import tumble from '../server/games/tumble.js';
import { TB, EV, HZ, NONE, sinTurn, cosTurn, phase, boxOffset, boxTilt, hazardAngle, createRunner, placeRunner, stepRunner, stepInput, spawnPoint, groundAt } from '../shared/physics/tumble.js';
import { TUMBLE_COURSES, buildCourse } from '../shared/maps/tumble-courses.js';
import { TF, writeRunner, readRunner, readHeader, writeHeader } from '../shared/games/tumble.js';
import { createTumbleBot, stepTumbleBot, beginBotTick } from '../server/games/tumble-bots.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { ByteWriter, ByteReader, quantizeAxis } from '../shared/binary.js';
import { createRng } from '../shared/rng.js';
import { normalizeSettings } from '../shared/settings.js';
import { CATALOG } from '../shared/catalog.js';

const DT = TB.DT;
const IDS = TUMBLE_COURSES.map((c) => c.id);
const SEEDS = [0, 1, 777, 65535];

function fakeRoom(players) {
  const room = {
    clock: 0, events: [], results: null,
    gamePlayers: () => players,
    now: () => room.clock,
    emit: (e, data) => room.events.push({ e, ...data }),
    endGame(results) { room.results = results; },
  };
  return room;
}
const bot = (slot, level = 'hard') => ({ id: `b${slot}`, slot, name: `Bot${slot}`, color: slot, isBot: true, botLevel: level });
const human = (slot) => ({ id: `h${slot}`, slot, name: `Mens${slot}`, color: slot, isBot: false, connected: true });
const tick = (game, room, n = 1) => {
  for (let i = 0; i < n && !room.results; i++) {
    room.clock += DT * 1000;
    game.tick(DT);
  }
};
const toPlay = (game, room) => {
  while (game.phase !== ARCADE_PHASE.PLAY) tick(game, room);
};

test('sine polynomial: accurate, symmetric, no Math.sin needed', () => {
  for (let i = -400; i <= 400; i++) {
    const u = i / 97;
    assert.ok(Math.abs(sinTurn(u) - Math.sin(u * 2 * Math.PI)) < 1e-7, `sin ${u}`);
    assert.ok(Math.abs(cosTurn(u) - Math.cos(u * 2 * Math.PI)) < 1e-7, `cos ${u}`);
  }
  assert.equal(sinTurn(0), 0);
  assert.equal(sinTurn(0.5) + 0, 0);
  assert.equal(sinTurn(0.25), -sinTurn(0.75));
});

test('courses are deterministic per seed and differ between seeds', () => {
  for (const id of IDS) {
    const a = JSON.stringify(buildCourse(id, 42));
    assert.equal(a, JSON.stringify(buildCourse(id, 42)), id);
    assert.notEqual(a, JSON.stringify(buildCourse(id, 43)), id);
  }
});

test('every obstacle is a periodic function of the tick', () => {
  const a = { x: 0, y: 0, z: 0 };
  const b = { x: 0, y: 0, z: 0 };
  for (const id of IDS) {
    for (const seed of SEEDS) {
      const C = buildCourse(id, seed);
      for (const box of C.boxes) {
        if (!box.P) continue;
        assert.ok(Number.isInteger(box.P) && box.P >= 30);
        for (let k = 0; k < 400; k += 7) {
          assert.deepEqual(boxOffset(box, k, a), boxOffset(box, k + box.P * 3, b));
          assert.equal(boxTilt(box, k), boxTilt(box, k + box.P));
        }
      }
      for (const h of C.hazards) {
        assert.ok(Number.isInteger(h.P));
        for (let k = 0; k < 400; k += 5) {
          assert.equal(phase(k, h.P, h.off), phase(k + h.P * 2, h.P, h.off));
          const d = hazardAngle(h, k) - hazardAngle(h, k + h.P);
          assert.ok(h.type === HZ.HAMMER ? d === 0 : Number.isInteger(d), `${id} hazard angle`);
        }
      }
    }
  }
});

// A random but repeatable input stream.
function inputs(n, seed) {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => ({ ax: quantizeAxis(rng() * 2 - 1), ay: quantizeAxis(-rng() * 1.3 + 0.3), buttons: (rng() < 0.08 ? 1 : 0) | (rng() < 0.03 ? 2 : 0) }));
}

test('runner steps are deterministic and their state is quantized exactly', () => {
  for (const id of IDS) {
    const C = buildCourse(id, 5);
    const list = inputs(900, 3);
    const run = () => {
      const s = createRunner(1);
      placeRunner(s, C, 0, 0);
      for (const inp of list) stepInput(s, C, inp);
      return s;
    };
    const s = run();
    assert.deepEqual(s, run());
    for (const k of ['x', 'z', 'vx', 'vy', 'vz']) assert.ok(Number.isInteger(s[k] * 256), k);
    assert.ok(Number.isInteger(s.y * 128));
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) assert.equal(s[k], Math.fround(s[k]), k);
  }
});

test('full runner state survives the snapshot exactly; replays match the server', () => {
  const C = buildCourse('fabriek', 9);
  const list = inputs(700, 8);
  const server = createRunner(3);
  placeRunner(server, C, 0, 0);
  const w = new ByteWriter(64);
  for (let i = 0; i < list.length; i++) {
    stepInput(server, C, list[i]);
    if (i % 50 !== 0) continue;
    // Client: decode the server state at input i, replay the next 6 inputs, compare.
    w.reset();
    writeRunner(w, 3, 0, server, i);
    const e = readRunner(new ByteReader(w.toBytes()));
    assert.ok(e.full && e.ack === i);
    const client = createRunner(3);
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'fx', 'fy', 'k', 'stun', 'cool', 'air', 'jb', 'plat', 'cp', 'bits']) client[k] = e[k];
    assert.deepEqual(client, server, `state at ${i}`);
    const ahead = { ...server };
    for (let j = i + 1; j < Math.min(list.length, i + 7); j++) {
      stepInput(client, C, list[j]);
      stepInput(ahead, C, list[j]);
    }
    assert.deepEqual(client, ahead);
  }
});

test('a moving platform carries you and a sweeper knocks you away', () => {
  const C = buildCourse('wolken', 4);
  const ferry = C.boxes.findIndex((b) => b.my);
  const s = createRunner(0);
  const b = C.boxes[ferry];
  const o = boxOffset(b, 0, { x: 0, y: 0, z: 0 });
  Object.assign(s, { x: b.cx + o.x, y: b.cy + o.y, z: b.z + o.z, plat: ferry, k: 0 });
  for (let k = 0; k < b.P; k++) {
    stepRunner(s, C, 0, 0, 0);
    const p = boxOffset(b, s.k, { x: 0, y: 0, z: 0 });
    assert.equal(s.plat, ferry, 'still on the ferry');
    assert.ok(Math.abs(s.y - (b.cy + p.y)) < 0.05, 'moves along');
  }
  // Stand in the path of the first sweeper of the factory until it hits.
  const F = buildCourse('fabriek', 4);
  const h = F.hazards.find((x) => x.type === HZ.SWEEP);
  const r = createRunner(0);
  placeRunner(r, F, 0, 0);
  Object.assign(r, { x: h.cx + 3, y: h.cy, z: 0, plat: NONE });
  let hit = 0;
  for (let k = 0; k < h.P && !hit; k++) hit = stepRunner(r, F, 0, 0, 0) & EV.HIT;
  assert.ok(hit, 'the bar comes round');
  assert.ok(r.stun > 0 && r.vz > 0 && Math.hypot(r.vx, r.vy) > TB.KNOCK * 0.9);
});

test('spawns are on solid ground and never in an obstacle', () => {
  const p = { x: 0, y: 0 };
  for (const id of IDS) {
    for (const seed of SEEDS) {
      const C = buildCourse(id, seed);
      const longest = Math.max(...C.hazards.map((h) => h.P), ...C.boxes.map((b) => b.P));
      C.checkpoints.forEach((cp, i) => {
        assert.ok(!C.boxes[cp.box].P, 'checkpoint floors do not move');
        for (let lane = 0; lane < 6; lane++) {
          spawnPoint(C, i, lane, p);
          const s = createRunner(lane);
          placeRunner(s, C, i, 0);
          for (let k = 0; k < longest * 2; k++) {
            const ev = stepRunner(s, C, 0, 0, 0);
            assert.equal(ev & (EV.HIT | EV.RESPAWN), 0, `${id}/${seed} cp ${i} lane ${lane} tick ${k}`);
          }
          assert.equal(s.x, p.x);
          assert.equal(s.y, p.y);
          assert.equal(s.plat, cp.box);
        }
      });
    }
  }
});

test('every course can be finished: a bot reaches every checkpoint and the finish', () => {
  for (const id of IDS) {
    for (const seed of [1, 2, 3, 4]) {
      const C = buildCourse(id, seed);
      const e = { s: createRunner(2), bot: createTumbleBot('hard'), done: false };
      placeRunner(e.s, C, 0, 0);
      const rng = createRng(seed);
      let t = 0;
      for (; t < 30 * 90 && e.s.y < C.finishY; t++) {
        beginBotTick();
        stepRunner(e.s, C, e.bot.wx, e.bot.wy, stepTumbleBot(e, C, [e], rng));
      }
      assert.ok(e.s.y >= C.finishY, `${id}/${seed}: finished (y ${e.s.y.toFixed(1)}, cp ${e.s.cp})`);
      assert.equal(e.s.cp, C.checkpoints.length - 1, 'all checkpoints');
      assert.ok(groundAt(C, 0, C.finishY + 1, 0, 50, { i: 0 }) > -1e9, 'the finish has a floor');
    }
  }
});

test('a full tour with six bots ends with results for everyone', () => {
  const players = [0, 1, 2, 3, 4, 5].map((i) => bot(i, ['easy', 'normal', 'hard'][i % 3]));
  const room = fakeRoom(players);
  const game = tumble.create(room, { seed: 11, course: 'tour', limit: 120 });
  tick(game, room, 30 * 60 * 8);
  assert.ok(room.results, 'game ended');
  assert.equal(room.results.rows.length, 6);
  assert.deepEqual(room.events.filter((e) => e.e === 'course').map((e) => e.n), [0, 1, 2]);
  assert.ok(room.events.filter((e) => e.e === 'finish').length >= 12, 'most runners finish the courses');
  const pts = room.results.rows.map((r) => Number(r.values[0]));
  assert.deepEqual(pts, [...pts].sort((a, b) => b - a));
  assert.equal(room.results.rows[0].rank, 1);
});

test("'alles' plays all courses to the results, the header counts along to 16 of 16", () => {
  const players = [bot(0), bot(1)];
  const room = fakeRoom(players);
  const game = tumble.create(room, { seed: 5, course: 'alles', limit: 60 });
  const w = new ByteWriter(512);
  const seen = [];
  for (let i = 0; i < 30 * 60 * 20 && !room.results; i++) {
    if (game.num === seen.length) {
      w.reset();
      game.snapshot(w, players[0]);
      const h = readHeader(new ByteReader(w.toBytes()), {});
      assert.deepEqual([h.num, h.total, IDS[h.course]], [game.num, IDS.length, game.course.id]);
      seen.push(game.course.id);
    }
    tick(game, room);
  }
  assert.ok(room.results, 'game ended');
  assert.deepEqual(seen.sort(), IDS.slice().sort());
});

test('Kermiskolder: a dodgem shoves you aside without knocking you over', () => {
  const C = buildCourse('kermis', 6);
  const cart = C.boxes.find((b) => b.look === 'dodgem');
  const s = createRunner(0);
  Object.assign(s, { x: 0, y: cart.cy, z: 0, k: 0 });
  let far = 0;
  for (let k = 0; k < cart.P * 2 && far <= 2; k++) {
    assert.equal(stepRunner(s, C, 0, 0, 0) & (EV.HIT | EV.RESPAWN), 0);
    assert.equal(s.stun, 0);
    far = Math.max(far, Math.abs(s.x));
  }
  assert.ok(far > 2, `shoved ${far.toFixed(1)}`);
});

test('push: only someone in front and within reach is knocked away', () => {
  const players = [human(0), human(1)];
  const room = fakeRoom(players);
  const game = tumble.create(room, { seed: 3, course: 'fabriek' });
  toPlay(game, room);
  const [a, b] = game.ents;
  // b stands right in front of a.
  Object.assign(b.s, { x: a.s.x, y: a.s.y + 1.8 });
  a.queue.push({ seq: 1, buttons: 2, ax: 0, ay: -1, aim: 0 });
  tick(game, room);
  assert.ok(b.s.stun > 0 && b.s.vy > 5, 'knocked forward');
  assert.equal(a.pushes, 1);
  // Cooldown: pushing again right away does nothing.
  b.s.stun = 0;
  b.s.vy = 0;
  a.queue.push({ seq: 2, buttons: 0, ax: 0, ay: -1, aim: 0 });
  a.queue.push({ seq: 3, buttons: 2, ax: 0, ay: -1, aim: 0 });
  tick(game, room, 2);
  assert.equal(a.pushes, 1);
  // Behind you does not count.
  const c = createRunner();
  Object.assign(b.s, { x: a.s.x, y: a.s.y - 1.5, stun: 0 });
  a.s.cool = 0;
  a.queue.push({ seq: 4, buttons: 0, ax: 0, ay: -1, aim: 0 });
  a.queue.push({ seq: 5, buttons: 2, ax: 0, ay: -1, aim: 0 });
  tick(game, room, 2);
  assert.equal(b.s.stun, c.stun);
});

test('a stalled player is kept on the course clock; late joiners start at the start', () => {
  const players = [human(0), bot(1)];
  const room = fakeRoom(players);
  const game = tumble.create(room, { seed: 3, course: 'kasteel' });
  toPlay(game, room);
  tick(game, room, 90);
  const e = game.ents[0];
  assert.ok(e.s.k >= game.tickNo - 31 && e.s.k <= game.tickNo, `clock ${e.s.k} vs ${game.tickNo}`);
  const late = human(2);
  players.push(late);
  game.onJoin(late);
  const l = game.ent(late.id);
  assert.equal(l.s.k, game.tickNo);
  assert.equal(l.s.cp, 0);
});

test('snapshots: compact, own runner in full, header round trip', () => {
  const players = [human(0), human(1), bot(2), bot(3), bot(4), bot(5)];
  const room = fakeRoom(players);
  const game = tumble.create(room, { seed: 8 });
  toPlay(game, room);
  tick(game, room, 30);
  const w = new ByteWriter(512);
  game.snapshot(w, players[0]);
  const mine = w.toBytes();
  w.reset();
  game.snapshot(w, { id: 'spectator' });
  const watcher = w.toBytes();
  // header 8 + score 3 + count 1 + 6 × 10 + 15 extra for your own runner
  assert.equal(watcher.length, 72);
  assert.equal(mine.length, 87);
  const r = new ByteReader(mine);
  const head = readHeader(r, {});
  assert.equal(head.phase, ARCADE_PHASE.PLAY);
  assert.equal(head.seed, game.course.seed);
  assert.equal(head.tick, game.tickNo);
  assert.equal(head.total, 3);
  r.u8(); r.u8(); r.u8();
  const n = r.u8();
  const list = Array.from({ length: n }, () => readRunner(r));
  assert.equal(r.remaining, 0);
  assert.equal(list.filter((e) => e.full).length, 1);
  assert.ok(list[0].full && (list[0].flags & TF.CONNECTED));
  assert.equal(list[0].k, game.ents[0].s.k);
  assert.ok(list[2].flags & TF.BOT);
});

test('settings: the room only accepts catalog values, the game clamps the rest', () => {
  const clean = normalizeSettings('tumble', { course: 'maan', limit: 9999, extra: 1 });
  assert.deepEqual(clean, { course: 'tour', limit: 120 });
  assert.deepEqual(normalizeSettings('tumble', { course: 'wolken', limit: 90 }), { course: 'wolken', limit: 90 });
  const make = (settings) => tumble.create(fakeRoom([bot(0), bot(1)]), { seed: 1, ...settings });
  assert.equal(make({ limit: 99999 }).limit, 300);
  assert.equal(make({ limit: -5 }).limit, 60);
  assert.equal(make({ limit: 'veel' }).limit, 120);
  assert.deepEqual(make({ course: 'maan' }).order, ['fabriek']);
  assert.deepEqual(make({ course: { x: 1 } }).order.length, 3);
  assert.deepEqual(make({ course: 'kasteel' }).order, ['kasteel']);
});

// Speed after n ticks of running forward from standing still on box i.
function speedAfter(C, i, n) {
  const b = C.boxes[i];
  const s = createRunner(0);
  Object.assign(s, { x: b.cx, y: b.cy - b.hy + 1.5, z: b.z, plat: i, k: 0 });
  for (let t = 0; t < n; t++) stepRunner(s, C, 0, 1, 0);
  return s.vy;
}

test('course tour and header: the course index fits, box ids fit a byte, tour draws 3 different, alles plays all', () => {
  assert.ok(TUMBLE_COURSES.length <= 16, 'four bits in the phase byte');
  const w = new ByteWriter(16);
  for (let i = 0; i < 16; i++) {
    for (const ph of [ARCADE_PHASE.COUNTDOWN, ARCADE_PHASE.END]) {
      w.reset();
      // 'alles': course i + 1 of 16.
      writeHeader(w, ph, 12.3, i, i, 16, 4321, 999);
      const h = readHeader(new ByteReader(w.toBytes()), {});
      assert.deepEqual([h.phase, h.course, h.num, h.total, h.seed, h.tick], [ph, i, i, 16, 4321, 999]);
    }
  }
  for (const id of IDS) for (const seed of SEEDS) assert.ok(buildCourse(id, seed).boxes.length < NONE, 'plat is a u8');
  const make = (course, seed) => tumble.create(fakeRoom([bot(0), bot(1)]), { seed, course });
  assert.deepEqual([...make('alles', 4).order].sort(), IDS.slice().sort());
  const seen = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const tour = make('tour', seed).order;
    assert.equal(new Set(tour).size, Math.min(3, IDS.length));
    tour.forEach((id) => seen.add(id));
  }
  assert.equal(seen.size, IDS.length, 'a tour can draw every course');
  for (const course of ['alles', ...IDS]) assert.equal(normalizeSettings('tumble', { course }).course, course);
});

test('the setting Banen lists every course by name, in order', () => {
  const opts = CATALOG.tumble.settings.find((s) => s.key === 'course').options;
  assert.deepEqual(opts.slice(2).map((o) => [o.value, o.label]), TUMBLE_COURSES.map((c) => [c.id, c.name]));
});

test('course sizes stay inside what the wire and the physics carry', () => {
  for (const id of IDS) {
    for (const seed of SEEDS) {
      const C = buildCourse(id, seed);
      assert.ok(C.length < 470, `${id}: y is clamped at 490`);
      assert.ok(C.checkpoints.length < 256);
      for (const b of C.boxes) assert.ok(Math.abs(b.cx) + Math.abs(b.mx) + b.hx < 100 && b.z + Math.abs(b.mz) < 60, id);
    }
  }
});

test('Glibbergletsjer: ice has little grip', () => {
  const I = buildCourse('ijs', 2);
  const F = buildCourse('fabriek', 2);
  assert.equal(speedAfter(F, F.boxes.findIndex((b) => b.look === 'metal'), 6), TB.RUN);
  assert.ok(speedAfter(I, I.boxes.findIndex((b) => b.ice && !b.P), 6) < TB.RUN * 0.25, 'ice: slow to get going');
});

test('Junglerunie: the river drags you sideways', () => {
  const J = buildCourse('jungle', 2);
  const ri = J.boxes.findIndex((b) => b.cvx);
  const rb = J.boxes[ri];
  const s = createRunner(0);
  Object.assign(s, { x: rb.cx, y: rb.cy, z: rb.z, plat: ri, k: 0 });
  for (let t = 0; t < 30; t++) stepRunner(s, J, 0, 0, 0);
  assert.ok(Math.abs(s.x - rb.cvx) < 0.05 && Math.abs(s.x) > 3, `drifted to ${s.x}`);
});

test('Sterrenstation: trampolines launch you, a jump press adds height, low gravity', () => {
  const R = buildCourse('ruimte', 2);
  assert.ok(R.g < TB.G && R.g > 0);
  const tb = R.boxes.find((b) => b.bounce);
  const launch = (btn) => {
    const r = createRunner(0);
    Object.assign(r, { x: tb.cx, y: tb.cy, z: tb.z + 0.3, vz: -6, plat: NONE, air: 10, k: 0 });
    let ev = 0;
    for (let t = 0; t < 10 && !(ev & EV.BOUNCE); t++) ev = stepRunner(r, R, 0, 0, t === 0 ? btn : 0);
    assert.ok(ev & EV.BOUNCE, 'bounced');
    assert.equal(r.plat, NONE);
    return r.vz;
  };
  assert.equal(launch(0), tb.bounce);
  assert.equal(launch(1), tb.bounce + TB.BOUNCE_BOOST);
  const peak = (C) => {
    const r = createRunner(2);
    placeRunner(r, C, 0, 0);
    const z0 = r.z;
    let top = z0;
    for (let t = 0; t < 60; t++) {
      stepRunner(r, C, 0, 0, t === 0 ? 1 : 0);
      top = Math.max(top, r.z);
    }
    return top - z0;
  };
  const F = buildCourse('fabriek', 2);
  assert.ok(peak(R) > peak(F) * 1.4, `space jump ${peak(R)} vs ${peak(F)}`);
});
