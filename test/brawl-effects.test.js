// Rammelrand motor on the server: every effect the server decides, tried with
// the test fighters (test/brawl-proef.js) in a real game, the shot records on
// the wire, and bots that use what a fighter has.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import brawl from '../server/games/brawl.js';
import { ACT } from '../shared/games/brawl-moves.js';
import { SHOT } from '../shared/games/brawl-effects.js';
import { createFighter, placeFighter, stepFighter, NONE } from '../shared/physics/brawl.js';
import { readSnapshot, viewToAim } from '../shared/games/brawl.js';
import { BRAWL_STAGES, outOfBounds, platY } from '../shared/maps/brawl-stages.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { ByteWriter, ByteReader } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';
import { createRng } from '../shared/rng.js';
import { createBrawlBot, stepBrawlBot } from '../server/games/brawl-bots.js';
import { createShotStore } from '../public/games/brawl/shots.js';
import { withProef } from './brawl-proef.js';

const DT = 1 / 30;
const ROSTER = withProef();
const KAB = 1;
const PROEF = 6;
const PROEF2 = 7;
const human = (slot) => ({ id: `h${slot}`, slot, name: `Mens${slot}`, color: slot, isBot: false, connected: true });
const bot = (slot, level = 'hard') => ({ id: `b${slot}`, slot, name: `Bot${slot}`, color: slot, isBot: true, botLevel: level });

function start(players, settings = {}) {
  const room = {
    clock: 1_000_000, events: [], results: null,
    gamePlayers: () => players, now: () => room.clock,
    emit: (e, d) => room.events.push({ e, ...d }), endGame: (r) => { room.results = r; },
  };
  const game = brawl.create(room, { stage: 'zolder', seed: 7, items: false, ...settings });
  game.roster = ROSTER;
  return { room, game };
}
function tick(room, game, inputs = new Map(), n = 1) {
  for (let i = 0; i < n && !room.results; i++) {
    room.clock += DT * 1000;
    for (const e of game.ents) {
      if (e.player.isBot) continue;
      const inp = inputs.get(e) ?? {};
      e.seq = ((e.seq ?? 0) + 1) & 0xffff;
      e.queue.push({ seq: e.seq, buttons: inp.b ?? 0, ax: inp.ax ?? 0, ay: inp.ay ?? 0, aim: viewToAim(room.clock) });
    }
    game.tick(DT);
  }
}
function put(game, e, x, face = 1) {
  placeFighter(e.s, ROSTER[e.fighter], x, 0, face, game.tickNo);
  e.s.plat = 0;
  e.hazCool = 1e9;
}
function duel(fa, fb, xb = 0) {
  const { room, game } = start([human(0), human(1)]);
  const [a, b] = game.ents;
  a.fighter = fa;
  b.fighter = fb;
  while (game.phase !== ARCADE_PHASE.PLAY) tick(room, game);
  put(game, a, -6);
  put(game, b, xb, -1);
  tick(room, game, new Map(), 14);
  return { room, game, a, b };
}
// Hold an input on one fighter (the first tick pressed, then held) and others idle.
const hold = (room, game, e, inp, n, other = new Map()) => {
  for (let i = 0; i < n; i++) tick(room, game, new Map([...other, [e, inp]]));
};
const tap = (room, game, e, inp, n, other = new Map()) => {
  for (let i = 0; i < n; i++) tick(room, game, new Map([...other, [e, i === 0 ? inp : {}]]));
};
function snap(game) {
  game.beginSnapshot();
  const w = new ByteWriter(512);
  game.snapshot(w, null);
  return readSnapshot(new ByteReader(w.toBytes()), game.tickNo, 0);
}
const live = (game) => game.shots.filter((s) => s.on);

test('a shot leaves at its tick, goes out once as a record, and the client flies the same path', () => {
  const { room, game, a, b } = duel(PROEF, KAB, 9);
  tap(room, game, a, { b: BTN.B }, 7);
  const [sh] = live(game);
  assert.ok(sh, 'out');
  assert.equal(sh.kind, SHOT.LINE);
  assert.ok(sh.vx > 0);
  const L = snap(game);
  assert.equal(L.shots.length, 1);
  assert.equal(snap(game).shots.length, 0, 'sent only once');
  const store = createShotStore();
  store.apply(L, ROSTER);
  const t0 = game.tickNo;
  for (let i = 1; i <= 8; i++) {
    tick(room, game);
    if (!sh.on) break;
    let seen = null;
    store.each(t0 + i, game.stage, ROSTER, (c) => { seen = { x: c.x, y: c.y }; });
    assert.deepEqual(seen, { x: sh.x, y: sh.y }, `tick ${i}`);
  }
  for (let i = 0; i < 20 && sh.on; i++) tick(room, game);
  assert.ok(b.pct > 0, 'it hit');
  assert.equal(b.s.act, ACT.HURT);
  const E = snap(game);
  assert.deepEqual(E.ended, [L.shots[0].id], 'the end goes out');
  store.apply(E, ROSTER);
  let n = 0;
  store.each(game.tickNo, game.stage, ROSTER, () => n++);
  assert.equal(n, 0);
  assert.ok(L.shots[0].x > a.s.x, 'in front of the shooter');
});

test('at most `max` shots of a move; a charged shot flies faster and hits harder', () => {
  const { room, game, a, b } = duel(PROEF, KAB, 9);
  b.s.x = 30; // nobody to hit
  b.alive = false;
  b.lives = 5;
  b.respawn = 1e9;
  for (let i = 0; i < 3; i++) tap(room, game, a, { b: BTN.B }, 32);
  assert.ok(live(game).length <= 2);
  const { room: r2, game: g2, a: c } = duel(PROEF, KAB, 9);
  hold(r2, g2, c, { b: BTN.B }, 30);
  tick(r2, g2, new Map(), 8);
  const [fast] = live(g2);
  assert.ok(fast.vx > 22 * 1.3, `${fast.vx}`);
  assert.ok(fast.ch > 20);
});

test('a shield stops a shot; a reflector sends it back as its own', () => {
  const { room, game, a, b } = duel(PROEF, KAB, 0);
  tap(room, game, a, { b: BTN.B }, 3);
  hold(room, game, b, { b: BTN.Y }, 20, new Map([[a, {}]]));
  assert.equal(live(game).length, 0);
  assert.equal(b.pct, 0);
  const d = duel(PROEF, PROEF, 0);
  tap(d.room, d.game, d.a, { b: BTN.B }, 8);
  const sh = live(d.game)[0];
  const id = sh.id;
  tap(d.room, d.game, d.b, { ay: 1, b: BTN.B }, 3, new Map([[d.a, {}]]));
  for (let i = 0; i < 12 && sh.owner !== d.b; i++) tick(d.room, d.game);
  assert.equal(sh.owner, d.b, 'reflected');
  assert.ok(sh.vx < 0 && sh.id !== id);
  assert.ok(d.room.events.some((ev) => ev.e === 'reflect'));
  for (let i = 0; i < 30 && sh.on; i++) tick(d.room, d.game);
  assert.ok(d.a.pct > 0, 'the shooter is hit by their own shot');
});

test('a bouncing shot bounces on the floor a few times', () => {
  const { room, game, a, b } = duel(PROEF, KAB, 9);
  b.s.x = 30;
  b.alive = false;
  b.respawn = 1e9;
  tap(room, game, a, { ax: 1, b: BTN.B }, 6);
  const sh = live(game)[0];
  assert.equal(sh.kind, SHOT.BOUNCE);
  let ups = 0;
  let prev = sh.vy;
  for (let i = 0; i < 80 && sh.on; i++) {
    tick(room, game);
    if (prev < 0 && sh.vy > 0) ups++;
    prev = sh.vy;
  }
  assert.equal(ups, 2);
});

test('a mine arms, goes off under someone else (not its owner) and launches them', () => {
  const { room, game, a, b } = duel(PROEF2, KAB, 6);
  tap(room, game, a, { b: BTN.B }, 30);
  const mine = live(game)[0];
  assert.equal(mine.kind, SHOT.MINE);
  assert.equal(mine.rest, 1, 'lies on the floor');
  assert.equal(mine.y, 0);
  hold(room, game, a, { ax: 1 }, 6);
  assert.ok(mine.on, 'the owner walks over it');
  put(game, b, mine.x + 2.5, -1);
  hold(room, game, b, { ax: -1 }, 20, new Map([[a, {}]]));
  assert.equal(mine.on, false);
  assert.ok(b.pct >= 12);
  assert.ok(room.events.some((ev) => ev.e === 'boom' && ev.s === 1));
});

test('a snare holds whoever steps in', () => {
  const { room, game, a, b } = duel(PROEF2, KAB, 4);
  tap(room, game, a, { ay: 1, b: BTN.A }, 14);
  const sn = live(game)[0];
  assert.equal(sn.kind, SHOT.SNARE);
  put(game, b, sn.x + 1.5, -1);
  hold(room, game, b, { ax: -1 }, 6, new Map([[a, {}]]));
  assert.equal(b.s.act, ACT.HURT);
  assert.ok(Math.abs(b.s.vx) < 1, 'held in place');
});

test('a command grab goes through the shield, holds, then strikes', () => {
  const { room, game, a, b } = duel(PROEF2, KAB, 0);
  put(game, b, -6 + 0.6 + 0.6 + 0.5, -1);
  tick(room, game, new Map([[b, { b: BTN.Y }]]), 4);
  tap(room, game, a, { ax: 1, b: BTN.B }, 6, new Map([[b, { b: BTN.Y }]]));
  assert.equal(b.s.act, ACT.HELD, 'grabbed through the shield');
  tick(room, game, new Map([[b, { b: BTN.Y }]]), 14);
  assert.ok(b.pct >= 11 && b.s.act === ACT.HURT, `struck (${b.pct})`);
});

test('burn: damage over time after the blow; unblock goes through a shield', () => {
  const { room, game, a, b } = duel(PROEF2, KAB, 0);
  put(game, b, -6 + 1.6, -1);
  game.rng = () => 0; // the normal outcome of its luck
  tick(room, game, new Map([[b, { b: BTN.Y }]]), 4);
  tap(room, game, a, { ay: 1, b: BTN.B }, 9, new Map([[b, { b: BTN.Y }]]));
  const hit = b.pct;
  assert.ok(hit >= 6, `through the shield (${hit})`);
  tick(room, game, new Map(), 30);
  assert.ok(b.pct >= hit + 4 * 1.5 - 0.01, `burned (${hit} → ${b.pct})`);
});

test('luck: the server draws the outcome of a blow (double damage now and then)', () => {
  const pct = (r) => {
    const { room, game, a, b } = duel(PROEF2, KAB, 0);
    put(game, b, -6 + 1.6, -1);
    game.rng = () => r;
    tap(room, game, a, { ay: 1, b: BTN.B }, 9);
    return [b.pct, room.events.find((ev) => ev.e === 'luck')];
  };
  const [plain, e0] = pct(0);
  const [lucky, e1] = pct(0.99);
  assert.equal(e0.v, 0);
  assert.equal(e1.v, 1);
  assert.ok(Math.abs(lucky - plain * 2) < 0.6, `${plain} → ${lucky}`);
});

test('a field pulls the others in', () => {
  const { room, game, a, b } = duel(PROEF2, KAB, -1.5);
  tap(room, game, a, { ay: 1, b: BTN.B }, 14);
  assert.ok(b.s.vx < -0.5 || b.s.x < -1.6, `pulled towards the user (${b.s.x}, ${b.s.vx})`);
});

test('self buffs: power hits harder, shield takes less', () => {
  const blow = (buffA, buffB) => {
    const { room, game, a, b } = duel(PROEF2, PROEF2, 0);
    put(game, b, -6 + 0.6 + 0.6 + 0.6, -1);
    a.s.bk = buffA;
    a.s.bt = buffA ? 200 : 0;
    b.s.bk = buffB;
    b.s.bt = buffB ? 200 : 0;
    tap(room, game, a, { b: BTN.A }, 6);
    return b.pct;
  };
  const plain = blow(0, 0);
  assert.ok(plain > 0);
  assert.ok(Math.abs(blow(2, 0) - plain * 1.5) < 0.2, 'power ×1.5');
  assert.ok(Math.abs(blow(0, 3) - plain * 0.5) < 0.2, 'shield ×0.5');
});

test('crouching makes the body smaller: a high blow misses', () => {
  const hits = (crouch) => {
    const { room, game, a, b } = duel(KAB, PROEF, 0);
    put(game, b, -6 + 0.6 + 0.6 + 0.6, -1);
    if (crouch) tick(room, game, new Map([[b, { ay: 1 }]]), 16);
    tap(room, game, a, { ay: -1, b: BTN.A }, 10, new Map([[b, { ay: crouch ? 1 : 0 }]]));
    return b.pct;
  };
  assert.ok(hits(false) > 0);
  assert.equal(hits(true), 0);
});

test('fighters 0..15 fit the wire; a rejoining client gets every shot again', () => {
  const { room, game, a, b } = duel(PROEF2, PROEF, 9);
  game.slowDirty = true;
  const L = snap(game);
  assert.deepEqual(L.slow.rows.map((r) => r.fighter), [PROEF2, PROEF]);
  b.fighter = 13; // only the number on the wire matters here
  game.slowDirty = true;
  assert.equal(snap(game).slow.rows[1].fighter, 13);
  b.fighter = PROEF;
  tap(room, game, a, { b: BTN.B }, 30);
  snap(game);
  assert.equal(snap(game).shots.length, 0);
  game.onReconnect(b.player);
  assert.equal(snap(game).shots.length, 1, 'all again');
});

// What a client's store draws at the game's tick: [id, x, y] per shot.
const drawn = (store, game) => {
  const out = [];
  store.each(game.tickNo, game.stage, ROSTER, (c) => out.push([c.id, c.x, c.y]));
  return out.sort((p, q) => p[0] - q[0]);
};
const real = (game) => live(game).map((s) => [s.id, s.x, s.y]).sort((p, q) => p[0] - q[0]);

test('the slow section carries every live shot: missed records and ghosts are put right', () => {
  const { room, game, a, b } = duel(PROEF2, PROEF, 9);
  const good = createShotStore();
  const bad = createShotStore(); // misses everything but the slow sections
  const slow = () => {
    game.slowDirty = true;
    const L = snap(game);
    good.apply(L, ROSTER);
    bad.apply(L, ROSTER);
    return L;
  };
  tap(room, game, a, { b: BTN.B }, 30);
  game.slowDirty = false;
  game.snaps = 1;
  good.apply(snap(game), ROSTER); // the record of the mine: only the good one hears it
  tick(room, game, new Map(), 20);
  assert.equal(drawn(good, game).length, 1);
  assert.equal(drawn(bad, game).length, 0);
  assert.equal(slow().shots.length, 1);
  assert.deepEqual(drawn(bad, game), real(game), 'the missed mine is there');
  assert.deepEqual(drawn(good, game), real(game));
  // Its end goes missing: a ghost, until the next slow section.
  game._endShot(live(game)[0]);
  game.snaps = 1;
  good.apply(snap(game), ROSTER);
  assert.equal(drawn(good, game).length, 0);
  assert.equal(drawn(bad, game).length, 1);
  assert.equal(slow().shots.length, 0);
  assert.equal(drawn(bad, game).length, 0, 'no ghost left');
  // A shot in flight: a known one flies on exactly, a slow section does not disturb it.
  put(game, b, 11, -1);
  tap(room, game, b, { b: BTN.B }, 8, new Map([[a, {}]]));
  for (let i = 0; i < 6; i++) {
    slow();
    assert.deepEqual(drawn(good, game), real(game));
    assert.deepEqual(drawn(bad, game), real(game));
    tick(room, game);
  }
});

test('a tab that slept for a long time has the mines back with the next slow section', () => {
  const { room, game, a } = duel(PROEF2, PROEF, 9);
  tap(room, game, a, { b: BTN.B }, 30);
  const store = createShotStore();
  store.apply(snap(game), ROSTER);
  assert.equal(drawn(store, game).length, 1);
  const mine = live(game)[0];
  tick(room, game, new Map(), 150); // nothing drawn meanwhile
  assert.ok(mine.on);
  game.slowDirty = true;
  store.apply(snap(game), ROSTER);
  let age = 0;
  store.each(game.tickNo, game.stage, ROSTER, (c) => { age = c.age; });
  assert.ok(age >= 150, 'and armed already');
});

test('after PLAY the shots stand still on the server: a slow section leaves the clients alone', () => {
  const { room, game, a } = duel(PROEF2, PROEF, 9);
  tap(room, game, a, { b: BTN.B }, 30);
  const store = createShotStore();
  store.apply(snap(game), ROSTER);
  game.finish();
  tick(room, game, new Map(), 5);
  game.slowDirty = true;
  const L = snap(game);
  assert.ok(L.slow);
  assert.equal(L.shots.length, 0);
  store.apply(L, ROSTER);
  assert.equal(drawn(store, game).length, 1);
});

test('out for good: mines, snares and the peg go; with a life left they stay', () => {
  const { room, game } = start([human(0), human(1), human(2)], { lives: 2 });
  const [a] = game.ents;
  a.fighter = PROEF2;
  while (game.phase !== ARCADE_PHASE.PLAY) tick(room, game);
  put(game, a, 0); // the others stand further away
  tap(room, game, a, { b: BTN.B }, 30);
  assert.equal(live(game).length, 1);
  a.s.x = 40;
  tick(room, game);
  assert.equal(a.lives, 1);
  assert.equal(live(game).length, 1, 'one life lost: the mine stays');
  while (!a.alive) tick(room, game);
  a.s.hk = 1; // a peg too
  a.s.hx = -3;
  a.s.hy = 6;
  tick(room, game);
  assert.equal(live(game).length, 2);
  snap(game);
  a.s.x = 40;
  tick(room, game);
  assert.equal(a.lives, 0);
  assert.equal(live(game).length, 0);
  assert.equal(a.peg, null);
  assert.equal(snap(game).ended.length, 2, 'the clients hear of it');
});

// Speelgoedkist: the lift (plat 2) dips below the floor beside it.
function onLift(fa, face) {
  const { room, game } = start([human(0), human(1)], { stage: 'speelkist' });
  const [a, b] = game.ents;
  a.fighter = fa;
  b.fighter = KAB;
  while (game.phase !== ARCADE_PHASE.PLAY) tick(room, game);
  const lift = game.stage.plats[0];
  while (platY(lift, game.tickNo + 1) > -0.3 || platY(lift, game.tickNo + 2) > platY(lift, game.tickNo + 1)) tick(room, game);
  for (const [e, x] of [[a, face * 1.6], [b, face * 2.4]]) {
    placeFighter(e.s, ROSTER[e.fighter], x, platY(lift, game.tickNo), e === a ? face : -face, game.tickNo);
    e.s.plat = 2;
    e.hazCool = 1e9;
    e.safe = 0;
  }
  return { room, game, a, b };
}
const GRID = 1 / 256; // the physics round to this when a wall pushes someone out
const inBlock = (game, e) => game.stage.solids.some((s) => e.s.y < s.y && e.s.y + ROSTER[e.fighter].h > s.b
  && e.s.x + ROSTER[e.fighter].w > s.x0 + GRID && e.s.x - ROSTER[e.fighter].w < s.x1 - GRID);

test('held from the lift below the floor: never inside the block beside it (grab, every throw, command grab)', () => {
  for (const face of [1, -1]) {
    for (const [ax, ay] of [[face, 0], [-face, 0], [0, -1], [0, 1]]) {
      const { room, game, a, b } = onLift(KAB, face);
      for (let i = 0; i < 12 && b.s.act !== ACT.HELD; i++) tick(room, game, new Map([[a, i ? {} : { b: BTN.L }]]));
      assert.equal(b.s.act, ACT.HELD);
      assert.ok(a.s.y < -0.2, `the lift is low (${a.s.y})`);
      assert.ok(!inBlock(game, b), `held at ${b.s.x}, ${b.s.y}`);
      assert.equal(b.s.plat, NONE, 'hangs beside the lift');
      const pct = b.pct;
      for (let i = 0; i < 25 && b.pct === pct; i++) {
        tick(room, game, new Map([[a, { ax, ay }]]));
        assert.ok(!inBlock(game, b), `thrown (${ax}, ${ay}) at ${b.s.x}, ${b.s.y}`);
      }
      assert.ok(b.pct > pct, 'thrown');
      tick(room, game, new Map(), 3);
      assert.ok(!inBlock(game, b));
    }
    const { room, game, a, b } = onLift(PROEF2, face);
    for (let i = 0; i < 12 && b.s.act !== ACT.HELD; i++) tick(room, game, new Map([[a, i ? {} : { ax: face, b: BTN.B }]]));
    assert.equal(b.s.act, ACT.HELD, 'command grab');
    for (let i = 0; i < 20 && b.pct === 0; i++) {
      assert.ok(!inBlock(game, b), `held at ${b.s.x}, ${b.s.y}`);
      tick(room, game);
    }
    assert.ok(b.pct > 0 && !inBlock(game, b));
  }
});

test('bots recover with what their fighter has: teleport, glide and air dash, or a peg', () => {
  for (const fi of [PROEF, PROEF2]) {
    const F = ROSTER[fi];
    let back = 0;
    let tries = 0;
    for (const S of BRAWL_STAGES) {
      for (const side of [-1, 1]) {
        for (const [dx, y] of [[2, 1], [4, -1], [6, 2], [3, -3]]) {
          const edge = side > 0 ? S.solids[S.solids.length - 1].x1 : S.solids[0].x0;
          const e = { s: null, bot: createBrawlBot('hard'), fighter: fi, player: { slot: 0 } };
          e.s = createState(F, edge + side * dx, y, -side);
          const g = { stage: S, roster: ROSTER, rng: createRng(tries + 3), ents: [e], shots: [], item: 0 };
          tries++;
          for (let i = 0; i < 160; i++) {
            const inp = stepBrawlBot(e, g);
            stepFighter(e.s, S, F, inp.ax, inp.ay, inp.buttons);
            if (outOfBounds(e.s.x, e.s.y)) break;
            if (e.s.plat !== NONE) {
              back++;
              break;
            }
          }
        }
      }
    }
    assert.ok(back / tries >= 0.8, `${F.id}: ${back}/${tries}`);
  }
});

function createState(F, x, y, face) {
  const s = createFighter();
  placeFighter(s, F, x, y, face, 0);
  s.jumps = 0;
  return s;
}

test('bots fire their shots from afar and defend against the shots of others', () => {
  const { room, game } = start([bot(0), bot(1), bot(2), bot(3)], { mode: 'tijd', duration: 90 });
  for (const e of game.ents) e.fighter = PROEF;
  let shots = 0;
  let blocked = 0;
  for (let i = 0; i < 30 * 80 && !room.results; i++) {
    tick(room, game);
    for (const e of game.ents) {
      if (e.s.act === ACT.NSPEC && e.s.t === 6) shots++;
      if ((e.s.act === ACT.BLOCK && e.s.t === 1) || (e.s.act === ACT.DSPEC && e.s.t === 1)) blocked++;
    }
  }
  assert.ok(shots >= 5, `shots ${shots}`);
  assert.ok(blocked >= 1, `defended ${blocked}`);
});
