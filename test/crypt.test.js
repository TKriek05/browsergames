// Krochtkruipers: rooms from a seed, walking (exact prediction), the wire
// format as the client reads it, attacks and skills, going down and getting
// up, choosing, and whole runs by bots that always end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import crypt from '../server/games/crypt.js';
import {
  CRYPT, CLASSES, UPGRADES, FOES, FOE, FOE_STATE, HERO_FLAG, HELPER, ZONE, SHOT, LENGTHS, packAim, unpackAim, packFoe, unpackFoe,
} from '../shared/games/crypt.js';
import { buildRoom, COLS, ROWS, TILE, T, ROOM_W, ROOM_H } from '../shared/maps/crypt-rooms.js';
import { createRunner, copyRunner, stepRunner, tileAt, STATE_KEYS } from '../shared/physics/crypt.js';
import { createField, fillField, followField, stepsTo } from '../server/games/crypt-nav.js';
import { BTN } from '../shared/messages.js';
import { ByteWriter, ByteReader, encodeInput, decodeInput, quantizeAxis } from '../shared/binary.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { createRng } from '../shared/rng.js';
import { Predictor } from '../public/js/core/predict.js';
import { decode, mouseAims } from '../public/games/crypt/client.js';
import { cardHit, cardRects, readyHit } from '../public/games/crypt/hud.js';
import { playRun } from '../tools/crypt/sim.js';

const DT = 1 / 30;
const cls = (id) => CLASSES.findIndex((c) => c.id === id);
const up = (id) => UPGRADES.findIndex((u) => u.id === id);

// Two humans; the test sends their inputs. The room is an empty floor without monsters.
function makeGame(a = 'beukelaar', b = 'mosmeester', settings = {}) {
  const players = [0, 1].map((slot) => ({ id: `p${slot}`, name: `P${slot}`, slot, color: slot, isBot: false, connected: true, role: 'player' }));
  let now = 5000;
  const events = [];
  const room = {
    settings: {}, gamePlayers: () => players, now: () => now, sendTo() {},
    emit: (e, d) => events.push({ e, ...d }), endGame: (r) => { room.result = r; },
  };
  const game = crypt.create(room, { seed: 7, ...settings });
  const seq = [0, 0];
  const tick = (inputs = []) => {
    now += DT * 1000;
    for (const i of [0, 1]) {
      if (inputs[i] === null) continue;
      const { ax = 0, ay = 0, buttons = 0, angle = 0, back = 0 } = inputs[i] ?? {};
      seq[i] = (seq[i] + 1) & 0xffff;
      game.onInput(players[i], { seq: seq[i], ax, ay, buttons, aim: packAim(angle, now - back) });
    }
    game.tick(DT);
  };
  const run = (n, ...inputs) => { for (let i = 0; i < n; i++) tick(inputs); };
  const g = { game, players, room, events, tick, run, A: game.ents[0], B: game.ents[1] };
  g.fight = () => {
    game.setClass(g.A, cls(a));
    game.setClass(g.B, cls(b));
    game.phase = ARCADE_PHASE.PLAY;
    for (const e of game.ents) e.picked = true;
    const open = buildRoom(1, 6, true);
    game.map = open;
    game.wave = 1; // nothing new comes, and the room is not clear either
    game.waves = 9;
    game.checkRoom = () => {};
    g.A.s.x = 300; g.A.s.y = 160;
    g.B.s.x = 60; g.B.s.y = 280;
    return g;
  };
  // A monster that is awake but stays where it is.
  g.dummy = (type, x, y, hp = 1000) => {
    const f = game.addFoe(type, x, y);
    f.hp = f.max = hp;
    f.state = FOE_STATE.REST;
    f.t = 1e9;
    return f;
  };
  return g;
}

// --- Rooms ----------------------------------------------------------------------------
test('rooms: the same seed gives the same room, another seed or number another one', () => {
  assert.deepEqual(buildRoom(42, 3), buildRoom(42, 3));
  const looks = new Set();
  for (let seed = 0; seed < 40; seed++) looks.add(buildRoom(seed, 0).tiles.join(''));
  assert.ok(looks.size > 25, `${looks.size} different rooms out of 40`);
  assert.notDeepEqual(buildRoom(42, 1).tiles, buildRoom(42, 2).tiles);
});

test('rooms: closed all round, start free, every floor tile reachable, enough room', () => {
  for (let seed = 0; seed < 400; seed++) {
    const boss = seed % 8 === 7;
    const m = buildRoom(seed * 7919, seed % 10, boss);
    for (let x = 0; x < COLS; x++) assert.ok(m.tiles[x] === T.WALL && m.tiles[(ROWS - 1) * COLS + x] === T.WALL);
    for (let y = 0; y < ROWS; y++) assert.ok(m.tiles[y * COLS] === T.WALL && m.tiles[y * COLS + COLS - 1] === T.WALL);
    for (const s of m.start) for (const [dx, dy] of [[-6, -6], [6, 6], [-6, 6], [6, -6]]) assert.equal(tileAt(m.tiles, s.x + dx, s.y + dy), T.FLOOR);
    const field = createField();
    fillField(field, m.tiles, m.start[0].x, m.start[0].y);
    let floor = 0;
    for (let i = 0; i < m.tiles.length; i++) {
      if (m.tiles[i] !== T.FLOOR) continue;
      floor++;
      assert.ok(field.dist[i] < 200, `seed ${seed}: tile ${i} cannot be reached`);
    }
    assert.equal(floor, m.floor.length);
    assert.ok(floor > 420, `seed ${seed}: only ${floor} floor tiles`);
  }
});

test('the distance field leads around walls to the goal', () => {
  for (let seed = 0; seed < 30; seed++) {
    const m = buildRoom(seed, 2);
    const field = createField();
    fillField(field, m.tiles, m.start[0].x, m.start[0].y);
    const rng = createRng(seed);
    const i = m.floor[Math.floor(rng() * m.floor.length)];
    const p = { x: ((i % COLS) + 0.5) * TILE, y: (Math.floor(i / COLS) + 0.5) * TILE };
    const dir = { x: 0, y: 0 };
    for (let n = 0; n < 200 && stepsTo(field, p.x, p.y) > 0; n++) {
      assert.ok(followField(field, p.x, p.y, dir));
      p.x += dir.x;
      p.y += dir.y;
      assert.equal(tileAt(m.tiles, p.x, p.y), T.FLOOR);
    }
    assert.equal(stepsTo(field, p.x, p.y), 0, `seed ${seed}`);
  }
});

// --- Walking ----------------------------------------------------------------------------------
test('the shared physics uses no trigonometry, no randomness and no clock', () => {
  for (const f of ['shared/physics/crypt.js', 'shared/maps/crypt-rooms.js']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /Math\.(sin|cos|tan|atan|atan2|hypot|pow|exp|log|random)|Date|performance/, f);
  }
});

test('a hero never gets into a wall, a pit or out of the room', () => {
  for (let seed = 0; seed < 25; seed++) {
    const m = buildRoom(seed, seed % 7);
    const s = createRunner(m.start[0].x, m.start[0].y);
    s.spd = 160;
    const rng = createRng(seed + 1);
    let ax = 1;
    let ay = 0;
    for (let i = 0; i < 1500; i++) {
      if (rng() < 0.1) {
        ax = quantizeAxis(rng() * 2 - 1);
        ay = quantizeAxis(rng() * 2 - 1);
      }
      stepRunner(s, ax, ay, rng() < 0.3 ? BTN.Y : 0, m.tiles);
      assert.equal(tileAt(m.tiles, s.x, s.y), T.FLOOR, `seed ${seed} tick ${i}: ${s.x}, ${s.y}`);
      assert.ok(s.x > 0 && s.x < ROOM_W && s.y > 0 && s.y < ROOM_H);
    }
  }
});

test('dodging: once per press, with a cooldown, further than walking, untouchable meanwhile', () => {
  const g = makeGame().fight();
  const x = g.A.s.x;
  g.run(1, { ax: 1, buttons: BTN.Y });
  assert.ok(g.A.s.dash > 0);
  g.game.hurtHero(g.A, 50);
  assert.equal(g.A.hp, g.A.max, 'untouchable while dodging');
  g.run(6, { ax: 1, buttons: BTN.Y });
  assert.ok(g.A.s.x - x > 50, `moved ${g.A.s.x - x}`);
  g.run(10, { buttons: BTN.Y });
  assert.equal(g.A.s.dash, 0, 'holding the button does not dodge again');
  g.run(1, {});
  g.run(1, { buttons: BTN.Y });
  assert.equal(g.A.s.dash, 0, 'not yet: cooldown');
  g.game.hurtHero(g.A, 50);
  assert.equal(g.A.hp, g.A.max - 50);
});

test('dodging: a hero whose inputs stop mid-dodge does not stay untouchable', () => {
  const g = makeGame().fight();
  g.run(1, { ax: 1, buttons: BTN.Y });
  assert.ok(g.A.s.dash > 0);
  g.run(12, null, {}); // a hidden tab: nothing comes from A
  assert.equal(g.A.s.dash, 0);
  g.game.hurtHero(g.A, 50);
  assert.equal(g.A.hp, g.A.max - 50);
});

test('a new room: no distance field of the old floor plan is left, also not the bot\'s', () => {
  const g = makeGame();
  for (const e of g.game.ents) e.bot.field.from = 123;
  g.game.depth++;
  g.game.enterRoom();
  for (const e of g.game.ents) {
    assert.equal(e.field.from, -1);
    assert.equal(e.bot.field.from, -1);
  }
});

test('Dorst heals per hit, but not from the curse (damage over time)', () => {
  const g = makeGame().fight();
  g.A.ups[up('dorst')] = 2;
  const f = g.dummy(FOE.RAT, 200, 200);
  g.A.hp = g.A.max - 20;
  g.game.hurtFoe(f, 10, g.A, 'rot');
  assert.equal(g.A.hp, g.A.max - 20, 'no healing from the curse');
  g.game.hurtFoe(f, 50, g.A);
  assert.ok(g.A.hp > g.A.max - 20, 'a hit does heal');
});

test('prediction: your own hero is exactly where the server puts it, also with a delay', () => {
  const g = makeGame().fight();
  const pred = new Predictor({ create: createRunner, copy: copyRunner, step: (s, inp) => stepRunner(s, inp.ax, inp.ay, inp.buttons, g.game.map.tiles) });
  const start = {};
  for (const k of STATE_KEYS) start[k] = g.A.s[k];
  pred.reconcile(start, 0);
  const rng = createRng(3);
  const w = new ByteWriter(1024);
  const snaps = [];
  let ax = 0;
  let ay = 0;
  for (let i = 0; i < 600; i++) {
    if (i % 9 === 0) {
      ax = quantizeAxis(rng() * 2 - 1);
      ay = quantizeAxis(rng() * 2 - 1);
    }
    const buttons = rng() < 0.2 ? BTN.Y : 0;
    pred.apply({ ax, ay, buttons, aim: 0 });
    g.run(1, { ax, ay, buttons });
    for (const k of STATE_KEYS) assert.equal(pred.state[k], g.A.s[k], `tick ${i}: ${k}`);
    w.reset();
    g.game.snapshot(w);
    snaps.push(w.toBytes());
    if (snaps.length > 4) {
      const e = decode(new ByteReader(snaps.shift()), 0).ents[0];
      pred.reconcile(e, e.ack);
      for (const k of STATE_KEYS) assert.equal(pred.state[k], g.A.s[k], `after a snapshot, tick ${i}: ${k}`);
    }
  }
  assert.equal(pred.corrections, 0);
});

// --- Wire ----------------------------------------------------------------------------------------
test('aim and view time survive the input packet', () => {
  const w = new ByteWriter(16);
  const out = { angle: 0, view: 0 };
  for (let i = 0; i < 2000; i++) {
    const angle = (i / 2000) * Math.PI * 2 - Math.PI;
    const now = 1.7e12 + i * 7.3;
    const back = (i * 13) % 370;
    const inp = {};
    const r = new ByteReader(encodeInput(w, i, { ax: 0, ay: 0, buttons: 0, aim: packAim(angle, now - back) }));
    r.u16();
    decodeInput(r, inp);
    unpackAim(inp.aim, now, out);
    let d = Math.abs(out.angle - angle) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    assert.ok(d < 0.01, `angle ${angle} → ${out.angle}`);
    assert.ok(Math.abs(out.view - (now - back)) <= 13, `back ${back} → ${now - out.view}`);
  }
});

test('a monster fits in one u32', () => {
  const out = {};
  for (let type = 0; type < FOES.length; type++) {
    for (const state of Object.values(FOE_STATE)) {
      for (const [x, y] of [[0, 0], [ROOM_W, ROOM_H], [123.375, 77.625]]) assert.deepEqual(unpackFoe(packFoe(type, state, x, y), out), { type, state, x, y });
    }
  }
  assert.ok(FOES.length <= 8 && Object.keys(SHOT).length <= 16 && UPGRADES.length === 16 && UPGRADES.every((u) => u.max < 16));
});

test('the client reads the snapshot exactly, with everything on the field', () => {
  const g = makeGame('kruitkop', 'mosmeester').fight();
  const { game: G } = g;
  for (let i = 0; i < 20; i++) G.addFoe(i % 6, 40 + i * 25, 60 + (i % 5) * 40);
  G.dropFoe(G.foes[4]);
  G.addHelper(HELPER.PLANT, g.B, 200, 100, 40, 100);
  G.helpers[0].hp = 20;
  G.addZone(ZONE.HEAL, 210.5, 90, 46, 100, { owner: g.B });
  g.run(1, { angle: 1, buttons: BTN.A });
  g.A.hp = 41.2;
  g.B.down = true;
  g.B.hp = 0;
  const w = new ByteWriter(64);
  G.snapshot(w);
  const s = decode(new ByteReader(w.toBytes()), 1000);
  assert.deepEqual([s.phase, s.seed, s.depth, s.rooms, s.wave, s.waves], [1, G.seed, 0, 7, 1, 9]);
  const [a, b] = s.ents;
  assert.deepEqual([a.cls, a.hp, a.max, a.x, a.y], [g.A.cls, 42, g.A.max, g.A.s.x, g.A.s.y]);
  assert.ok(Math.abs(a.aim - 1) < 0.03);
  assert.ok(b.flags & HERO_FLAG.DOWN && !(a.flags & HERO_FLAG.DOWN));
  const on = G.foes.filter((f) => f.on);
  assert.equal(s.foes.length, on.length);
  s.foes.forEach((f, i) => {
    assert.deepEqual([f.key, f.type], [on[i].slot * 4 + on[i].gen, on[i].type]);
    assert.ok(Math.abs(f.x - on[i].x) < 0.07 && Math.abs(f.y - on[i].y) < 0.07);
  });
  assert.equal(s.shots.length, G.shots.length);
  assert.ok(s.shots.length >= 5);
  s.shots.forEach((p, i) => assert.ok(p.id === G.shots[i].id && p.kind === G.shots[i].kind && Math.abs(p.x - G.shots[i].x) < 0.04 && Math.abs(p.y - G.shots[i].y) < 0.04));
  assert.deepEqual([s.helpers[0].kind, s.helpers[0].slot, s.helpers[0].x], [HELPER.PLANT, 1, G.helpers[0].x]);
  assert.ok(Math.abs(s.helpers[0].hp - 0.5) < 0.01);
  assert.deepEqual([s.zones[0].kind, s.zones[0].x, s.zones[0].r], [ZONE.HEAL, 210.5, 46]);
});

test('everything at its maximum still fits in a small snapshot', () => {
  const g = makeGame().fight();
  const { game: G } = g;
  while (G.addFoe(FOE.RAT, 100, 100));
  assert.equal(G.alive, CRYPT.MAX_FOES);
  for (let i = 0; i < 300; i++) G.addShot({ kind: SHOT.SPIT, x: 300, y: 100, a: i, speed: 90, range: 300, r: 3, dmg: 1 });
  for (let i = 0; i < 50; i++) G.addZone(ZONE.HEAL, 100, 100, 40, 100, { owner: g.A });
  for (let i = 0; i < 50; i++) G.addHelper(HELPER.KNEKEL, g.A, 100, 100, 30, 100);
  const w = new ByteWriter(64);
  G.snapshot(w);
  assert.ok(w.pos < 1300, `${w.pos} bytes`);
  assert.equal(decode(new ByteReader(w.toBytes()), 0).foes.length, CRYPT.MAX_FOES);
});

// --- Attacks and skills --------------------------------------------------------------------------------
test('six classes: own names, a basic attack that hurts, two skills with a cooldown', () => {
  assert.equal(CLASSES.length, 6);
  assert.equal(new Set(CLASSES.flatMap((c) => [c.id, c.name, ...c.skills.map((s) => s.name)])).size, 24);
  for (const C of CLASSES) {
    const g = makeGame(C.id).fight();
    const f = g.dummy(FOE.STEENLOMP, 330, 160, 5000);
    g.run(45, { angle: 0, buttons: BTN.A });
    assert.ok(f.hp < 4975, `${C.name}: ${5000 - f.hp} damage`);
    assert.ok(g.A.dealt > 0);
    assert.equal(C.skills.length, 2);
    for (const s of C.skills) assert.ok(s.cd >= 90 && s.cd <= 600);
  }
});

test('Beukelaar: the swing hits what is in front, not what is behind or behind a wall', () => {
  const g = makeGame('beukelaar').fight();
  const front = g.dummy(FOE.RAMMELAAR, 328, 160);
  const back = g.dummy(FOE.RAMMELAAR, 272, 160);
  g.run(2, { angle: 0, buttons: BTN.A });
  assert.ok(front.hp < 1000);
  assert.equal(back.hp, 1000);
  g.game.map.tiles[Math.floor(160 / TILE) * COLS + Math.floor(316 / TILE)] = T.WALL;
  const before = front.hp;
  g.run(30, { angle: 0, buttons: BTN.A });
  assert.equal(front.hp, before, 'a wall in between');
});

test('lag compensation: a swing hits where the player saw the monster', () => {
  for (const [back, hit] of [[200, true], [0, false]]) {
    const g = makeGame('beukelaar').fight();
    const f = g.dummy(FOE.RAT, 330, 160);
    g.run(8, {});
    f.x = 450; // gone now, but not on the player's screen yet
    g.run(3, {});
    g.run(1, { angle: 0, buttons: BTN.A, back });
    assert.equal(f.hp < 1000, hit, `seen ${back} ms ago`);
  }
});

test('Wervelslag and Razernij: hits all round; angry blows heal', () => {
  const g = makeGame('beukelaar').fight();
  const fs = [[330, 160], [270, 160], [300, 190]].map(([x, y]) => g.dummy(FOE.RAMMELAAR, x, y));
  g.run(1, { buttons: BTN.B });
  g.run(40, {});
  for (const f of fs) assert.ok(f.hp < 970);
  g.A.hp = 50;
  g.run(1, { buttons: BTN.X });
  assert.ok(g.A.s.spd > CLASSES[g.A.cls].speed);
  g.run(30, { buttons: BTN.A });
  assert.ok(g.A.hp > 50);
  g.run(170, {});
  assert.equal(g.A.s.spd, CLASSES[g.A.cls].speed, 'over after a while');
});

test('Knekelaar: raises helpers that fight, then blows them up', () => {
  const g = makeGame('knekelaar').fight();
  const f = g.dummy(FOE.RAMMELAAR, 350, 160);
  g.run(1, { buttons: BTN.B });
  assert.equal(g.game.helpers.filter((h) => h.kind === HELPER.KNEKEL).length, 2);
  g.run(60, {});
  assert.ok(f.hp < 1000, 'the knekels hit it');
  const before = f.hp;
  g.run(1, { buttons: BTN.X });
  assert.ok(before - f.hp >= 60);
  g.run(1, {});
  assert.equal(g.game.helpers.length, 0);
  for (let i = 0; i < 4; i++) { g.A.cd1 = 0; g.run(1, { buttons: BTN.B }); }
  assert.ok(g.game.helpers.length <= 4, 'never more than four');
});

test('Vonkenaar: the fireball hits a group, the ice wave freezes', () => {
  const g = makeGame('vonkenaar').fight();
  const a = g.dummy(FOE.RAMMELAAR, 400, 160);
  const b = g.dummy(FOE.RAMMELAAR, 420, 175);
  g.run(1, { angle: 0, buttons: BTN.B });
  g.run(25, {});
  assert.ok(a.hp < 970 && b.hp < 970);
  const c = g.dummy(FOE.RAT, 330, 160);
  c.state = FOE_STATE.WINDUP;
  g.run(1, { buttons: BTN.X });
  assert.ok(c.froze > 40);
  assert.equal(c.state, FOE_STATE.WALK, 'its attack is off');
});

test('Schemerling: curses eat on, Bloedpact costs life but never the last, Zielsteek pays back', () => {
  const g = makeGame('schemerling').fight();
  const f = g.dummy(FOE.STEENLOMP, 350, 160);
  g.run(1, { angle: 0, buttons: BTN.B });
  assert.ok(g.A.hp < g.A.max);
  g.run(15, {});
  assert.ok(f.rot > 0);
  const hp = f.hp;
  g.run(20, {});
  assert.ok(f.hp < hp, 'the curse goes on by itself');
  g.A.hp = 40;
  g.run(1, { buttons: BTN.X });
  assert.ok(g.A.hp > 40);
  assert.equal(f.rot, 0);
  g.A.hp = 2;
  g.A.cd1 = 0;
  g.run(1, { buttons: BTN.B });
  assert.ok(g.A.hp >= 1 && !g.A.down);
  // Nothing cursed: no cooldown wasted.
  g.A.cd2 = 0;
  g.game.shots.length = 0;
  for (const o of g.game.foes) o.rot = 0;
  g.run(1, { buttons: BTN.X });
  assert.equal(g.A.cd2, 0);
});

test('Mosmeester: the circle heals both, the plant shoots by itself', () => {
  const g = makeGame('mosmeester', 'vonkenaar').fight();
  g.B.s.x = 320; g.B.s.y = 160;
  g.A.hp = g.B.hp = 30;
  g.run(1, { buttons: BTN.B });
  g.run(90, {});
  assert.ok(g.A.hp > 40 && g.B.hp > 40);
  assert.ok(g.A.healed > 20);
  const f = g.dummy(FOE.STEENLOMP, 400, 160);
  g.run(1, { angle: 0, buttons: BTN.X });
  g.run(60, {});
  assert.ok(f.hp < 1000);
});

test('Kruitkop: the keg goes off after a moment, the doll draws the monsters', () => {
  const g = makeGame('kruitkop').fight();
  const f = g.dummy(FOE.STEENLOMP, 358, 160);
  g.run(1, { angle: 0, buttons: BTN.B });
  g.run(20, {});
  assert.equal(f.hp, 1000, 'not yet');
  g.run(15, {});
  assert.ok(f.hp < 970);
  g.game.dropFoe(f);
  g.run(1, { angle: Math.PI / 2, buttons: BTN.X });
  const r = g.game.addFoe(FOE.RAMMELAAR, 300, 280);
  g.run(40, {});
  assert.equal(r.target?.kind, HELPER.DOLL);
});

test('foes: a red ring hurts when it is full, and not when its maker is gone', () => {
  const g = makeGame().fight();
  g.game.addZone(ZONE.SLAM, g.A.s.x, g.A.s.y, 30, 20, { dmg: 25 });
  g.run(18, {});
  assert.equal(g.A.hp, g.A.max);
  g.run(3, {});
  assert.equal(g.A.hp, g.A.max - 25);
  const f = g.dummy(FOE.STEENLOMP, 500, 60);
  g.game.addZone(ZONE.SLAM, g.A.s.x, g.A.s.y, 30, 20, { dmg: 25, foe: f, gen: f.gen });
  g.game.dropFoe(f);
  g.run(25, {});
  assert.equal(g.A.hp, g.A.max - 25);
});

// --- Going down and choosing ---------------------------------------------------------------------------------
test('down: a friend next to you gets you up; both down is the end', () => {
  const g = makeGame().fight();
  delete g.game.checkRoom;
  g.dummy(FOE.STEENLOMP, 540, 40);
  g.game.wave = g.game.waves;
  g.game.hurtHero(g.A, 1e4);
  assert.ok(g.A.down);
  const x = g.A.s.x;
  g.run(30, { ax: 1, buttons: BTN.A | BTN.Y });
  assert.equal(g.A.s.x, x, 'lying down you do not move');
  assert.equal(g.game.phase, ARCADE_PHASE.PLAY, 'one is still up');
  g.B.s.x = g.A.s.x + 15; g.B.s.y = g.A.s.y;
  g.run(CRYPT.REVIVE_T + 1, {});
  assert.ok(!g.A.down && g.A.hp > 0);
  assert.equal(g.B.revives, 1);
  g.game.hurtHero(g.A, 1e4);
  g.game.hurtHero(g.B, 1e4);
  g.run(1);
  assert.equal(g.game.phase, ARCADE_PHASE.END);
  g.run(CRYPT.END_S * 30 + 5);
  assert.match(g.room.result.title, /gestrand in kamer 1/);
  assert.deepEqual(g.room.result.rows.map((r) => r.rank), [1, 1], 'you lose together');
});

test('choosing a class: only valid ones, final after ok, the run starts when both are ready', () => {
  const g = makeGame();
  const { game: G, players: [p, q] } = g;
  for (const bad of [null, 5, {}, { pick: -1 }, { pick: 6 }, { pick: 1.5 }, { pick: '2' }]) {
    const before = g.A.cls;
    G.onAction(p, bad);
    assert.equal(g.A.cls, before);
    assert.ok(!g.A.picked);
  }
  G.onAction(p, { pick: 2 });
  assert.equal(g.A.cls, 2);
  assert.equal(g.A.hp, CLASSES[2].hp);
  G.onAction(p, { pick: 3, ok: 1 });
  G.onAction(p, { pick: 0 });
  assert.equal(g.A.cls, 3, 'final');
  assert.ok(G.phaseEnd - G.time > 10);
  G.onAction(q, { pick: 3, ok: 1 });
  assert.ok(G.phaseEnd - G.time <= CRYPT.READY_S);
  g.run(CRYPT.READY_S * 30 + 2);
  assert.equal(G.phase, ARCADE_PHASE.PLAY);
  assert.ok(G.alive > 5, 'the first wave');
});

test('after a room: three different upgrades each, one choice, then the next room', () => {
  const g = makeGame();
  const { game: G, players: [p] } = g;
  G.onAction(p, { pick: 2, ok: 1 });
  G.onAction(g.players[1], { pick: 1, ok: 1 });
  g.run(CRYPT.READY_S * 30 + 2);
  G.wave = G.waves;
  for (const f of G.foes) G.dropFoe(f);
  g.B.down = true;
  g.B.hp = 0;
  g.run(1);
  assert.equal(G.phase, ARCADE_PHASE.ROUND_END);
  assert.ok(!g.B.down && g.B.hp > 0, 'whoever was down gets up');
  for (const e of G.ents) {
    assert.equal(new Set(e.offer).size, 3);
    for (const u of e.offer) assert.ok(UPGRADES[u].cls === undefined || UPGRADES[u].cls === e.cls);
  }
  const w = new ByteWriter(256);
  G.snapshot(w);
  const s = decode(new ByteReader(w.toBytes()), 0);
  assert.deepEqual(s.ents[0].offer, g.A.offer);
  const u = g.A.offer[1];
  G.onAction(p, { pick: 1 });
  G.onAction(p, { pick: 2 });
  assert.equal(g.A.ups[u], 1);
  assert.equal(g.A.ups.reduce((a, b) => a + b), 1, 'one choice');
  g.run(CRYPT.LOOT_S * 30 + 2); // the other one lets the time run out: the server picks
  assert.equal(g.B.ups.reduce((a, b) => a + b), 1);
  assert.equal(G.depth, 1);
  assert.equal(G.phase, ARCADE_PHASE.COUNTDOWN);
});

test('upgrades do what the card says and stop at their maximum', () => {
  const g = makeGame('kruitkop').fight();
  const e = g.A;
  const base = { max: e.max, spd: e.s.spd, cdMax: e.s.cdMax };
  e.ups[up('huid')] = 1; e.ups[up('laars')] = 1; e.ups[up('adem')] = 1; e.ups[up('hagel')] = 1;
  g.game.recompute(e);
  assert.equal(e.max, Math.round(base.max * 1.2));
  assert.equal(e.s.spd, Math.round(base.spd * 1.08));
  assert.equal(e.s.cdMax, Math.round(base.cdMax * 0.75));
  g.run(1, { buttons: BTN.A });
  assert.equal(g.game.shots.length, 7);
  UPGRADES.forEach((U, i) => { e.ups[i] = U.max; });
  assert.deepEqual(g.game.makeOffer(e), []);
  g.game.recompute(e);
  assert.ok(e.s.spd < 256 && e.max < 65536);
});

test('the cards: every card can be tapped', () => {
  for (const [mode, n] of [['class', 6], ['loot', 3], ['loot', 1]]) {
    cardRects(mode, n, 480).slice().forEach((r, i) => {
      assert.ok(r.x >= 0 && r.x + r.w <= 480 && r.y >= 0 && r.y + r.h <= 240, `${mode} ${i}`);
      assert.equal(cardHit(mode, n, 480, r.x + r.w / 2, r.y + r.h / 2), i);
    });
    assert.equal(cardHit(mode, n, 480, 2, 2), -1);
  }
  assert.ok(readyHit(480, 240, 250) && !readyHit(480, 240, 200));
});

// --- Whole runs -------------------------------------------------------------------------------------------------
test('bots finish every run, win or lose, in every length and level', () => {
  const ends = { won: 0, lost: 0 };
  const lengths = Object.keys(LENGTHS);
  const levels = ['makkelijk', 'normaal', 'zwaar'];
  for (let seed = 1; seed <= 36; seed++) {
    const opts = { seed: seed * 101, length: lengths[seed % 3], level: levels[Math.floor(seed / 3) % 3], bots: ['easy', 'normal', 'hard'][Math.floor(seed / 9) % 3] };
    const r = playRun([seed % 6, Math.floor(seed / 6) % 6], opts);
    assert.ok(r.done, `seed ${seed}: the run never ended`);
    assert.ok(r.seconds < 60 * 25, `seed ${seed}: ${r.seconds} s`);
    assert.equal(r.result.rows.length, 2);
    ends[r.won ? 'won' : 'lost']++;
  }
  assert.ok(ends.won >= 5 && ends.lost >= 3, JSON.stringify(ends));
});

test('nobody plays: the monsters or the dark end the run', () => {
  const g = makeGame();
  // Two players who never send anything, against monsters that cannot reach them.
  g.game.onStart();
  g.game.phase = ARCADE_PHASE.PLAY;
  for (const f of g.game.foes) f.froze = 1e9;
  let ticks = 0;
  while (!g.room.result && ticks < 30 * 400) {
    g.tick([null, null]);
    ticks++;
  }
  assert.ok(g.room.result, 'still going after 400 s');
  assert.ok(g.events.some((e) => e.e === 'dark'));
});

test('one player leaves: the other goes on; the last one leaves: the run ends', () => {
  const g = makeGame('knekelaar').fight();
  g.run(1, { buttons: BTN.B });
  const f = g.dummy(FOE.RAMMELAAR, 400, 160);
  g.game.addRot(f, 50, g.A);
  g.game.onLeave(g.players[0]);
  assert.equal(g.game.helpers.length, 0);
  g.run(30, null, {});
  assert.equal(g.game.phase, ARCADE_PHASE.PLAY);
  g.game.onLeave(g.players[1]);
  g.run(5, null, null);
  assert.equal(g.game.phase, ARCADE_PHASE.END);
});

test('a tick with two heroes and a full room is cheap', () => {
  const g = makeGame('knekelaar', 'schemerling').fight();
  for (const p of g.players) p.isBot = true;
  const w = new ByteWriter(2048);
  let ms = 0;
  let foes = 0;
  const N = 600;
  for (let i = 0; i < N; i++) {
    for (const e of g.game.ents) { e.hp = e.max; e.down = false; }
    while (g.game.alive < 40) g.game.spawnSomewhere(i % 5);
    foes += g.game.alive;
    const t = performance.now();
    g.game.tick(DT);
    w.reset();
    g.game.snapshot(w);
    ms += performance.now() - t;
  }
  assert.ok(foes / N >= 40);
  assert.ok(ms / N < 1.5, `${(ms / N).toFixed(3)} ms per tick`); // 33 ms is the whole budget
});

test('client: a resting mouse keeps aiming (button held, Q/E); a keyboard attack hands it back', () => {
  const m = { at: 1000, on: true, left: false, right: false };
  assert.equal(mouseAims(m, 0, 60000), true, 'resting, walking with WASD');
  assert.equal(mouseAims(m, BTN.X, 60000), true, 'a skill (Q/E) aims at the cursor');
  m.left = true;
  assert.equal(mouseAims(m, BTN.A, 60000), true, 'mouse button held');
  m.left = false;
  assert.equal(mouseAims(m, BTN.A, 2000), true, 'just moved: J does not take it over yet');
  assert.equal(mouseAims(m, BTN.A, 60000), false, 'J/Enter after a long rest: auto-aim again');
  assert.equal(mouseAims(m, 0, 60001), false);
});
