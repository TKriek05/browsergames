// Rammelrand on the server: hits with lag compensation, shields, trades,
// lives, teams, power-ups, bots that get back on the stage, snapshot sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import brawl from '../server/games/brawl.js';
import { ACT, FIGHTERS } from '../shared/games/brawl-fighters.js';
import { BRAWL_STAGES, SPAWN_X, outOfBounds } from '../shared/maps/brawl-stages.js';
import { NONE, createFighter, copyFighter, placeFighter, stepFighter } from '../shared/physics/brawl.js';
import { BRAWL, ITEM, ITEMS, readSnapshot, viewToAim } from '../shared/games/brawl.js';
import { createBrawlBot, stepBrawlBot } from '../server/games/brawl-bots.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { ByteWriter, ByteReader, writeSnapshotHeader, quantizeAxis } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';
import { createRng } from '../shared/rng.js';
import { Predictor } from '../public/js/core/predict.js';
import { normalizeSettings } from '../shared/settings.js';

const DT = 1 / 30;
const bot = (slot, level = 'normal') => ({ id: `b${slot}`, slot, name: `Bot${slot}`, color: slot, isBot: true, botLevel: level });
const human = (slot) => ({ id: `h${slot}`, slot, name: `Mens${slot}`, color: slot, isBot: false, connected: true });

function start(players, settings = {}) {
  const room = {
    clock: 1_000_000, events: [], results: null,
    gamePlayers: () => players, now: () => room.clock,
    emit: (e, d) => room.events.push({ e, ...d }), endGame: (r) => { room.results = r; },
  };
  const game = brawl.create(room, { stage: 'zolder', seed: 7, items: false, ...settings });
  return { room, game };
}
// One tick. inputs: Map(entity → { ax, ay, b, lag }).
function tick(room, game, inputs = new Map(), n = 1) {
  for (let i = 0; i < n && !room.results; i++) {
    room.clock += DT * 1000;
    for (const e of game.ents) {
      if (e.player.isBot) continue;
      const inp = inputs.get(e) ?? {};
      e.seq = ((e.seq ?? 0) + 1) & 0xffff;
      e.queue.push({ seq: e.seq, buttons: inp.b ?? 0, ax: inp.ax ?? 0, ay: inp.ay ?? 0, aim: viewToAim(room.clock - (inp.lag ?? 0)) });
    }
    game.tick(DT);
  }
}
const toPlay = (room, game) => { while (game.phase !== ARCADE_PHASE.PLAY) tick(room, game); };
function put(game, e, x, y = 0) {
  placeFighter(e.s, FIGHTERS[e.fighter], x, y, 1, game.tickNo);
  if (y === 0) e.s.plat = 0;
}
function duel(settings) {
  const { room, game } = start([human(0), human(1)], settings);
  for (const e of game.ents) e.fighter = 1;
  toPlay(room, game);
  const [a, b] = game.ents;
  put(game, a, -6);
  put(game, b, -4.2);
  tick(room, game, new Map(), 14); // fill the history
  return { room, game, a, b };
}
const swing = (room, game, a, inp, n = 8, other = new Map()) => {
  for (let i = 0; i < n; i++) tick(room, game, new Map([...other, [a, i === 0 ? inp : { lag: inp.lag }]]));
};

test('a light hit: damage once, knockback, hitstun, credit', () => {
  const { room, game, a, b } = duel();
  swing(room, game, a, { b: BTN.A });
  assert.equal(b.pct, 5);
  assert.ok(b.s.x > -4.2);
  assert.equal(b.lastBy, a);
  assert.equal(a.pct, 0);
});

test('lag compensation: judged against what the attacker saw, limited in time', () => {
  // The victim stood in reach 200 ms ago and has walked away since.
  const hit = (lag) => {
    const { room, game, a, b } = duel();
    put(game, b, 3);
    tick(room, game, new Map(), 3);
    swing(room, game, a, { b: BTN.A, lag }, 3);
    return b.pct > 0;
  };
  assert.equal(hit(0), false);
  assert.equal(hit(200), true);
  // Older than MAX_REWIND_MS is clamped.
  const { room, game, a, b } = duel();
  put(game, b, 3);
  tick(room, game, new Map(), 12);
  swing(room, game, a, { b: BTN.A, lag: 5000 }, 5);
  assert.equal(b.pct, 0);
});

test('both swing at the same time: both get hurt', () => {
  const { room, game, a, b } = duel();
  b.s.face = -1;
  tick(room, game, new Map([[a, { b: BTN.A }], [b, { b: BTN.A }]]));
  tick(room, game, new Map(), 6);
  assert.ok(a.pct > 0 && b.pct > 0);
});

test('a shield blocks, a roll slips through, protection after a fall holds', () => {
  let d = duel();
  const hold = new Map([[d.b, { b: BTN.Y }]]);
  tick(d.room, d.game, hold, 2);
  swing(d.room, d.game, d.a, { b: BTN.A }, 6, hold);
  assert.equal(d.b.pct, 0);
  assert.ok(d.b.s.shield < 190);
  d = duel();
  d.b.safe = 60;
  swing(d.room, d.game, d.a, { b: BTN.A });
  assert.equal(d.b.pct, 0);
  // Attacking ends your own protection.
  tick(d.room, d.game, new Map(), 10);
  d.a.safe = 60;
  swing(d.room, d.game, d.a, { b: BTN.A }, 1);
  assert.equal(d.a.safe, 0);
});

test('the client cannot step faster than time, and a stalled fighter moves on', () => {
  const { room, game, a } = duel();
  for (let i = 0; i < 12; i++) {
    a.seq++;
    a.queue.push({ seq: a.seq, buttons: 0, ax: 1, ay: 0, aim: 0 });
  }
  tick(room, game, new Map(), 5);
  assert.ok(a.s.k <= game.tickNo + 2);
  put(game, a, -10.5, 12); // clear of the lamp
  for (let i = 0; i < 40; i++) {
    room.clock += DT * 1000;
    game.tick(DT); // no input at all
  }
  assert.ok(a.s.k >= game.tickNo - BRAWL.MAX_BEHIND - 1);
  assert.notEqual(a.s.plat, NONE, 'came down without any input');
});

test('out of bounds costs a life, gives the point to the last hitter, and you return protected', () => {
  const { room, game, a, b } = duel({ lives: 2 });
  swing(room, game, a, { b: BTN.A });
  b.s.x = 26;
  tick(room, game);
  assert.equal(b.alive, false);
  assert.deepEqual([b.lives, b.falls, a.kos], [1, 1, 1]);
  assert.deepEqual(room.events.filter((e) => e.e === 'ko').map((e) => [e.s, e.by, e.out]), [[1, 0, 0]]);
  tick(room, game, new Map(), BRAWL.RESPAWN_T + 1);
  assert.ok(b.alive && b.safe > 0 && b.pct === 0);
  b.s.y = -13;
  tick(room, game);
  assert.equal(b.lives, 0);
  assert.equal(game.phase, ARCADE_PHASE.END);
  tick(room, game, new Map(), 200);
  assert.equal(room.results.rows[0].id, 'h0');
  assert.deepEqual(room.results.rows.map((r) => r.rank), [1, 2]);
  assert.equal(room.results.columns.length, room.results.rows[0].values.length);
});

test('teams: no friendly fire, one winning team, equal ranks', () => {
  const { room, game } = start([human(0), human(1), human(2), human(3)], { teams: true, lives: 2 });
  for (const e of game.ents) e.fighter = 1;
  assert.deepEqual(game.ents.map((e) => e.team), [1, 2, 1, 2]);
  toPlay(room, game);
  const [a, b, c, d] = game.ents;
  put(game, a, -6);
  put(game, c, -4.2);
  put(game, b, 6);
  put(game, d, 9);
  tick(room, game, new Map(), 12);
  swing(room, game, a, { b: BTN.A });
  assert.equal(c.pct, 0);
  b.lives = d.lives = 1;
  b.s.x = d.s.x = 30;
  tick(room, game, new Map(), 200);
  assert.deepEqual(room.results.rows.map((r) => r.rank), [1, 1, 3, 3]);
  assert.equal(room.results.rows[0].values[0], 'Rood');
});

test('on time: points minus falls decide; lives do not run out', () => {
  const { room, game } = start([human(0), human(1)], { mode: 'tijd', duration: 30 });
  toPlay(room, game);
  game.ents[1].s.x = 30;
  tick(room, game, new Map(), 60);
  assert.ok(game.ents[1].alive);
  tick(room, game, new Map(), 30 * 34);
  assert.equal(room.results.rows[0].id, 'h0');
  assert.equal(room.results.rows[1].values[1], '-1');
});

test('power-ups: tape heals, spring and bubble wrap last a while', () => {
  const { room, game, a, b } = duel({ items: true });
  a.pct = 50;
  const pad = game.stage.pads[2];
  const take = (kind) => {
    game.item = kind;
    game.itemPad = 2;
    game.itemAt = 0;
    game.itemEnd = Infinity;
    put(game, a, pad.x);
    tick(room, game);
    assert.equal(game.item, ITEM.NONE);
  };
  take(ITEM.TAPE);
  assert.equal(a.pct, 50 - ITEMS.TAPE_HEAL);
  take(ITEM.SPRING);
  assert.ok(a.strong > 200);
  take(ITEM.WRAP);
  assert.ok(a.armour > 200);
  put(game, b, 9);
  game.itemAt = 0;
  put(game, a, 9);
  tick(room, game);
  assert.ok(game.item >= 1 && game.item <= 3, 'a new one appears');
});

test('choosing a fighter: only during the countdown, only valid ones', () => {
  const { room, game } = start([human(0), human(1)]);
  const [a, b] = game.ents;
  for (const bad of [null, 5, { pick: 9 }, { pick: -1 }, { pick: '1' }, { pick: 1.5 }]) game.onAction(a.player, bad);
  assert.equal(a.picked, false);
  game.onAction(a.player, { pick: 3 });
  assert.equal(a.fighter, 3);
  assert.equal(a.picked, false);
  game.onAction(a.player, { pick: 2, ok: 1 });
  assert.ok(game.phaseEnd > 5, 'the other one is still choosing');
  game.onAction(b.player, { pick: 2, ok: 1 });
  assert.ok(game.phaseEnd <= 3.1, 'everyone ready: go');
  toPlay(room, game);
  game.onAction(a.player, { pick: 0, ok: 1 });
  assert.equal(a.fighter, 2);
});

test('snapshots: small, your own state in full, others only what you can see', () => {
  const players = [human(0), human(1), bot(2), bot(3), bot(4), bot(5)];
  const { room, game } = start(players, { items: true, lives: 5 });
  toPlay(room, game);
  const w = new ByteWriter(256);
  const shot = (viewer) => {
    writeSnapshotHeader(w, game.tickNo, room.now());
    game.snapshot(w, viewer);
    return w.toBytes();
  };
  let total = 0;
  let count = 0;
  let max = 0;
  for (let i = 0; i < 900 && !room.results; i++) {
    tick(room, game, new Map([[game.ents[0], { ax: Math.sin(i / 20), b: i % 9 === 0 ? BTN.A : i % 31 === 0 ? BTN.X : 0 }]]));
    game.beginSnapshot();
    const e = game.ents[0];
    const view = game.viewOf(e.player);
    const bytes = shot(view);
    total += bytes.length;
    count++;
    max = Math.max(max, bytes.length);
    const r = new ByteReader(bytes);
    r.pos = 14;
    const L = readSnapshot(r, game.tickNo, room.now());
    assert.equal(r.remaining, 0);
    assert.equal(L.ents.length, 6);
    const mine = L.ents[0];
    assert.equal(!!mine.full, e.alive);
    if (mine.full) assert.deepEqual(mine.full, e.s);
    for (const o of L.ents.slice(1)) assert.equal(o.full, null);
  }
  assert.ok(total / count < 85, `average ${total / count}`);
  assert.ok(max <= 110, `max ${max}`);
  assert.equal(game.viewOf(players[2]), null);
});

test('bots get back on the stage from over the edge', () => {
  const LEVEL = { normal: 0.8, hard: 0.9 };
  for (const S of BRAWL_STAGES) {
    for (const [level, need] of Object.entries(LEVEL)) {
      let back = 0;
      let tries = 0;
      for (const F of FIGHTERS) {
        for (const side of [-1, 1]) {
          for (const [dx, y] of [[2, 2], [4, 0], [5, 3], [2, -2], [7, 5]]) {
            const s = overTheEdge(F, S, side, dx, y);
            const e = { s, bot: createBrawlBot(level), fighter: F.index, player: { slot: 0 } };
            const g = { stage: S, rng: createRng(tries + 1), ents: [e], history: { positionAt: () => false }, room: { now: () => 0 }, item: 0 };
            tries++;
            for (let i = 0; i < 150; i++) {
              const b = stepBrawlBot(e, g);
              stepFighter(s, S, F, b.ax, b.ay, b.buttons);
              if (outOfBounds(s.x, s.y)) break;
              if (s.plat !== NONE) {
                back++;
                break;
              }
            }
          }
        }
      }
      assert.ok(back / tries >= need, `${S.id} ${level}: ${back}/${tries}`);
    }
  }
});
function overTheEdge(F, S, side, dx, y) {
  const s = createFighter();
  const edge = side < 0 ? S.solids[0].x0 : S.solids[S.solids.length - 1].x1;
  placeFighter(s, F, edge + side * dx, y, -side, 0);
  return s;
}

test('six bots play a whole match on every stage', () => {
  for (const S of BRAWL_STAGES) {
    const { room, game } = start([0, 1, 2, 3, 4, 5].map((i) => bot(i, i % 2 ? 'hard' : 'normal')), { stage: S.id, items: true });
    tick(room, game, new Map(), 30 * 460);
    assert.ok(room.results, S.id);
    assert.equal(room.results.rows.length, 6);
    const kos = room.events.filter((e) => e.e === 'ko');
    assert.ok(kos.filter((e) => e.by >= 0).length > kos.length / 2, 'mostly knocked off, not fallen');
  }
});

test('leaving, joining late and a bot taking over', () => {
  const players = [human(0), human(1), bot(2)];
  const { room, game } = start(players);
  toPlay(room, game);
  game.ents[1].lives = 1;
  game.onLeave(players[1]);
  game.ents[0].lives = 2;
  game.onJoin(human(4));
  const late = game.ents.find((e) => e.player.slot === 4);
  assert.ok(late.alive && late.safe > 0 && late.lives === 2);
  players[0].isBot = true;
  players[0].botLevel = 'hard';
  game.onBotTakeover(players[0]);
  tick(room, game, new Map(), 300);
  assert.ok(SPAWN_X.length >= 6);
});

test('settings: only catalog values, sensible defaults', () => {
  const s = normalizeSettings('brawl', { stage: 'maan', mode: 'tijd', lives: 99, teams: 'ja' });
  assert.deepEqual([s.stage, s.mode, s.lives, s.teams, s.items], ['wissel', 'tijd', 3, false, true]);
  assert.equal(ACT.POUND < 32, true);
});

test('prediction with 230 ms of lag equals the server on every stage, platforms and water included', () => {
  const UP = 4; // ticks an input travels
  const DOWN = 3; // ticks a snapshot travels
  for (const S of BRAWL_STAGES) {
    const { room, game } = start([human(0), human(1)], { stage: S.id, mode: 'tijd', duration: 600 });
    const [a, b] = game.ents;
    toPlay(room, game);
    b.safe = 1e9;
    // Hits by the stage are the server's business (and rightly correct you): leave them out here.
    a.hazCool = 1e9;
    const predictor = new Predictor({
      create: createFighter, copy: copyFighter,
      step: (s, inp) => stepFighter(s, S, FIGHTERS[a.fighter], inp.ax, inp.ay, inp.buttons),
    });
    const rng = createRng(5);
    const wire = [];
    const back = [];
    const w = new ByteWriter(256);
    const inp = { ax: 0, ay: 0, buttons: 0, aim: 0 };
    let checked = 0;
    const plats = new Set();
    for (let i = 0; i < 1500; i++) {
      room.clock += DT * 1000;
      while (wire.length && wire[0].at <= i) a.queue.push(wire.shift().inp);
      b.queue.push({ seq: i & 0xffff, buttons: 0, ax: 0, ay: 0, aim: 0 });
      game.tick(DT);
      game.beginSnapshot();
      writeSnapshotHeader(w, game.tickNo, room.now());
      game.snapshot(w, game.viewOf(a.player));
      back.push({ at: i + DOWN, tick: game.tickNo, bytes: w.toBytes() });
      while (back.length && back[0].at <= i) {
        const m = back.shift();
        const r = new ByteReader(m.bytes);
        r.pos = 14;
        const me = readSnapshot(r, m.tick, 0).ents[0];
        if (!me.full) {
          predictor.reset();
          continue;
        }
        const n = predictor.corrections;
        predictor.reconcile(me.full, me.ack);
        // The first second the server still steps for you until your inputs arrive.
        if (i > 60 && predictor.pending.length) {
          checked++;
          assert.equal(predictor.corrections, n, `${S.id}: corrected at tick ${i}`);
          plats.add(me.plat);
        }
      }
      if (!predictor.ready) continue;
      // Stay near the middle: this is about moving, not about falling off.
      if (rng() < 0.1) inp.ax = quantizeAxis(rng() * 2 - 1 - predictor.state.x / 9);
      inp.ay = rng() < 0.1 ? -1 : 0;
      inp.buttons = rng() < 0.12 ? BTN.X : rng() < 0.08 ? BTN.A : rng() < 0.05 ? BTN.Y : 0;
      const seq = predictor.apply(inp);
      wire.push({ at: i + UP, inp: { ...inp, seq } });
    }
    assert.ok(checked > 700, `${S.id}: ${checked}`);
    assert.ok([...plats].some((p) => p !== NONE && p >= S.solids.length), `${S.id}: rode a platform`);
  }
});
