// Luchtgevecht: the wire format (decoded with the client's own decoder) and
// the edges of the netcode: lag that changes mid-flight, rewound rolls and
// shields, missing input, view times from the future, leaving and joining.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import dogfight from '../server/games/dogfight.js';
import { decodeSnapshot } from '../public/games/dogfight/net.js';
import { PLANE, HEADINGS } from '../shared/physics/dogfight.js';
import { viewTimeToAim, aimToViewTime, DOG_RULES, u8ToSpeed, speedToU8 } from '../shared/games/dogfight.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { ByteWriter, ByteReader, writeSnapshotHeader } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';
import { SIM_TICK_RATE } from '../shared/constants.js';

const DT = 1 / SIM_TICK_RATE;
const HEADER = 14;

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

function startGame(players, settings = {}) {
  const room = fakeRoom(players);
  const game = dogfight.create(room, { mode: 'tijd', duration: 300, islands: 'weinig', mapSeed: 1, ...settings });
  while (game.phase !== ARCADE_PHASE.PLAY) {
    room.clock += DT * 1000;
    game.tick(DT);
  }
  for (const e of game.ents) e.owed = 0; // no debt from the countdown's last tick
  return { room, game };
}

// One tick; `inputs` maps an entity to { buttons, ax, ay, lag } (null = no input this tick).
function tick(room, game, inputs = new Map()) {
  room.clock += DT * 1000;
  for (const [e, inp] of inputs) {
    if (!inp) continue;
    e.seq = (e.seq ?? 0) + 1;
    e.queue.push({ seq: e.seq, buttons: inp.buttons ?? 0, ax: inp.ax ?? 0, ay: inp.ay ?? 0, aim: viewTimeToAim(room.clock - (inp.lag ?? 0)) });
  }
  game.tick(DT);
}

function duel() {
  const { room, game } = startGame([human('a', 0), human('b', 1)]);
  game.obstacles = new Float32Array(0);
  const [a, b] = game.ents;
  a.shield = 0;
  b.shield = 0;
  return { room, game, a, b };
}
const put = (e, x, y, h) => { Object.assign(e.s, { x, y, h, v: PLANE.V_CRUISE, gun: 0, roll: 0 }); e.owed = 0; };

test('a bullet keeps the lag it was fired with, whatever the shooter sends later', () => {
  // Same crossing as the lag-compensation test: hit only with 200 ms of lag.
  const { room, game, a, b } = duel();
  put(a, 400, 800, 0);
  put(b, 520, 771, HEADINGS / 4);
  for (let i = 0; i < 8; i++) tick(room, game, new Map([[a, {}], [b, {}]]));
  const hp = b.hp;
  tick(room, game, new Map([[a, { buttons: BTN.A, lag: 200 }], [b, {}]]));
  // Right after the shot the shooter claims zero lag: the bullet must not care.
  for (let i = 0; i < 20; i++) tick(room, game, new Map([[a, { lag: 0 }], [b, {}]]));
  assert.ok(b.hp < hp, 'the bullet still used its own 200 ms');
  assert.equal(a.lag, 0);

  // And the other way round: fired without lag, a later 200 ms claim does not help.
  const d = duel();
  put(d.a, 400, 800, 0);
  put(d.b, 520, 771, HEADINGS / 4);
  for (let i = 0; i < 8; i++) tick(d.room, d.game, new Map([[d.a, {}], [d.b, {}]]));
  tick(d.room, d.game, new Map([[d.a, { buttons: BTN.A, lag: 0 }], [d.b, {}]]));
  for (let i = 0; i < 20; i++) tick(d.room, d.game, new Map([[d.a, { lag: 200 }], [d.b, {}]]));
  assert.equal(d.b.hp, DOG_RULES.HP);
});

test('rolls and spawn shields are judged as the shooter saw them', () => {
  // Head-on: the target flies straight at the shooter's guns. The distances
  // make the bullet arrive while the rewound target (200 ms back) is still in
  // the state under test. A roll slides sideways: y is pinned so only the
  // timing of the roll matters.
  const ticks = (d, k, a = {}, b = {}) => {
    for (let i = 0; i < k; i++) { tick(d.room, d.game, new Map([[d.a, a], [d.b, b]])); d.b.s.y = 800; }
  };
  const setup = (dx) => {
    const d = duel();
    put(d.a, 400, 800, 0);
    put(d.b, 400 + dx, 800, HEADINGS / 2);
    return d;
  };

  // Rolling now, but not yet 200 ms ago as the shooter saw it: hit.
  let d = setup(50);
  ticks(d, 6);
  tick(d.room, d.game, new Map([[d.a, { buttons: BTN.A, lag: 200 }], [d.b, { buttons: BTN.B }]]));
  assert.ok(d.b.s.roll > 0, 'the target rolls');
  ticks(d, 5, { lag: 200 });
  assert.ok(d.b.hp < DOG_RULES.HP, 'the shooter saw no roll yet');

  // Rolling 200 ms ago (as the shooter saw it), done by now: miss...
  const late = (roll) => {
    const q = setup(80);
    if (roll) q.b.s.roll = PLANE.ROLL_TICKS;
    ticks(q, PLANE.ROLL_ACTIVE - 1);
    tick(q.room, q.game, new Map([[q.a, { buttons: BTN.A, lag: 200 }], [q.b, {}]]));
    q.b.s.y = 800;
    ticks(q, 5, { lag: 200 });
    return q.b.hp;
  };
  assert.equal(late(true), DOG_RULES.HP, 'the shooter saw the roll');
  // ...while the same shot without the roll hits.
  assert.ok(late(false) < DOG_RULES.HP, 'control: no roll, hit');

  // A spawn shield stops bullets.
  d = setup(50);
  d.b.shield = 5;
  tick(d.room, d.game, new Map([[d.a, { buttons: BTN.A }], [d.b, {}]]));
  ticks(d, 5);
  assert.equal(d.b.hp, DOG_RULES.HP);
});

test('a plane without input flies on, and a late input gains no extra step', () => {
  const { room, game, a, b } = duel();
  put(a, 400, 800, 0);
  put(b, 800, 400, 0);
  const x0 = a.s.x;
  // Five ticks without input: still moving at cruise speed.
  for (let i = 0; i < 5; i++) tick(room, game, new Map([[b, {}]]));
  assert.ok(Math.abs(a.s.x - x0 - 5 * PLANE.V_CRUISE * DT) < 0.2, 'flies on with the last input');
  // The late inputs arrive in one burst: they repay the stand-in steps.
  const before = a.s.x;
  room.clock += DT * 1000;
  for (let i = 0; i < 5; i++) {
    a.seq = (a.seq ?? 0) + 1;
    a.queue.push({ seq: a.seq, buttons: 0, ax: 0, ay: 0, aim: viewTimeToAim(room.clock) });
  }
  game.tick(DT);
  room.clock += DT * 1000;
  game.tick(DT);
  // Two ticks passed, so at most two steps (the credits allow a burst, the debt eats it).
  assert.ok(a.s.x - before <= 2 * PLANE.V_CRUISE * DT + 0.1, `moved ${a.s.x - before}`);
});

test('a view time from the future counts as now, not as the longest rewind', () => {
  const now = 2_000_000;
  for (const ahead of [1, 5, 40, 300]) assert.equal(aimToViewTime(viewTimeToAim(now + ahead), now), now);
  const { room, game, a } = duel();
  tick(room, game, new Map([[a, { lag: -30 }]]));
  assert.equal(a.lag, 0);
});

test('leaving and joining mid-match: bots forget the target, a late joiner spawns', () => {
  const players = [bot('b0', 0, 'hard'), bot('b1', 1, 'hard'), human('h', 2)];
  const { room, game } = startGame(players);
  const h = game.ents[2];
  for (const e of game.ents) if (e.player.isBot) e.bot.target = h;
  game.onLeave(players[2]);
  players.pop();
  for (const e of game.ents) assert.equal(e.bot.target, null);
  for (let i = 0; i < 30; i++) tick(room, game);
  // A newcomer joins late, waits a moment, then flies.
  const late = human('late', 3);
  players.push(late);
  game.onJoin(late);
  const e = game.ent('late');
  assert.equal(e.alive, false);
  for (let i = 0; i < 2 * SIM_TICK_RATE; i++) tick(room, game, new Map([[e, {}]]));
  assert.equal(e.alive, true);
  assert.ok(e.shield > 0);
});

test('snapshots decode with the client decoder, every field matches, and stay small', () => {
  const players = [human('h0', 0), human('h1', 1), ...[2, 3, 4, 5].map((i) => bot(`b${i}`, i, 'hard'))];
  const { room, game } = startGame(players);
  const humans = game.ents.filter((e) => !e.player.isBot);
  const w = new ByteWriter(512);
  let total = 0, n = 0, max = 0, shots = 0, locks = 0, down = 0, slow = 0;
  for (let i = 0; i < 30 * 40 && !room.results; i++) {
    // Humans steer in circles and fire now and then.
    const inputs = new Map(humans.map((e, k) => [e, { ax: k ? -0.6 : 0.6, buttons: i % 50 < 20 ? BTN.A : 0, lag: 100 }]));
    tick(room, game, inputs);
    if (i % 3 !== 0) continue;
    writeSnapshotHeader(w, i, room.clock);
    game.snapshot(w);
    const bytes = w.toBytes();
    total += bytes.length;
    max = Math.max(max, bytes.length);
    n++;
    const reader = new ByteReader(bytes);
    reader.pos = HEADER;
    const s = decodeSnapshot({ reader, time: room.clock });
    assert.equal(reader.remaining, 0, 'every byte read');
    assert.equal(s.phase, game.phase);
    assert.equal(s.mode, game.mode);
    assert.equal(s.planes.length, game.ents.length);
    for (const p of s.planes) {
      const e = game.ents.find((q) => q.player.slot === p.slot);
      assert.equal(p.alive, e.alive);
      assert.equal(p.bot, e.player.isBot);
      assert.equal(p.connected, true);
      assert.equal(p.shield, e.shield > 0);
      assert.equal(p.rocketReady, e.rocketCd <= 0);
      if (!p.bot) assert.equal(p.ack, e.queue.ackSeq);
      if (!e.alive) {
        down++;
        assert.equal(p.respawn, Math.min(255, Math.ceil(Math.max(0, e.respawn) * 10)) / 10);
        continue;
      }
      assert.equal(p.x, e.s.x);
      assert.equal(p.y, e.s.y);
      assert.equal(p.h, e.s.h);
      assert.equal(p.gun, e.s.gun);
      assert.equal(p.v, u8ToSpeed(speedToU8(e.s.v)));
      assert.equal(p.v, e.s.v, 'speed is exact on the wire');
      assert.equal(p.roll, e.s.roll);
      assert.equal(p.rdir, e.s.rdir);
      assert.equal(p.hp, Math.max(0, e.hp));
      assert.equal(p.lockTarget, e.lockTarget ? e.lockTarget.player.slot : -1);
      assert.equal(p.lockTicks, e.lockTarget ? Math.min(31, e.lockTicks) : 0);
      if (e.lockTarget) locks++;
    }
    shots += s.shots.length;
    for (const sh of s.shots) assert.ok(sh.slot < 6 && sh.h < HEADINGS);
    assert.equal(s.rockets.length, game.rockets.list.filter((r) => r.on).length);
    if (s.slow) {
      slow++;
      assert.equal(s.slow.seed, game.seed);
      assert.equal(s.slow.islands, game.islands.length);
      for (const sc of s.slow.scores) {
        const e = game.ents.find((q) => q.player.slot === sc.slot);
        assert.deepEqual([sc.kills, sc.deaths, sc.lives], [e.kills, e.deaths, e.lives]);
      }
    }
  }
  const avg = total / n;
  assert.ok(shots > 20, 'shots travel in the snapshot');
  assert.ok(locks > 0 && down > 0 && slow > 0, `cover every branch (locks ${locks}, down ${down}, slow ${slow})`);
  console.log(`# snapshot bytes: avg ${avg.toFixed(1)}, max ${max}`);
  assert.ok(avg < 120, `average snapshot ${avg.toFixed(1)} bytes`);
  assert.ok(max < 250, `max snapshot ${max} bytes`);
});
