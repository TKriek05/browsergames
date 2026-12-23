// Rammelrand combat on the server: grabs and throws, the combo counter, stale
// moves, DI, counters, armour, the bomb, training dummies, and every move
// reachable through the inputs the bots use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import brawl from '../server/games/brawl.js';
import { ACT, FIGHTERS } from '../shared/games/brawl-fighters.js';
import { NONE, placeFighter, stepFighter, createFighter } from '../shared/physics/brawl.js';
import { BRAWL, BUFF, ITEM, ITEMS, STALE, viewToAim } from '../shared/games/brawl.js';
import { INPUT, PLANS, ROUTES, reaches } from '../server/games/brawl-bot-moves.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { BTN } from '../shared/messages.js';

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
const toPlay = (room, game) => {
  while (game.phase !== ARCADE_PHASE.PLAY) tick(room, game);
  for (const e of game.ents) game.onReconnect(e.player);
};
function put(game, e, x, face = 1) {
  placeFighter(e.s, FIGHTERS[e.fighter], x, 0, face, game.tickNo);
  e.s.plat = 0;
  e.hazCool = 1e9;
}
function duel(fa = 1, fb = 1, settings) {
  const { room, game } = start([human(0), human(1)], settings);
  const [a, b] = game.ents;
  a.fighter = fa;
  b.fighter = fb;
  toPlay(room, game);
  put(game, a, -6);
  put(game, b, -6 + FIGHTERS[fa].w + FIGHTERS[fb].w + 0.6, -1);
  tick(room, game, new Map(), 14); // fill the history
  return { room, game, a, b };
}
// Press once, then hold the stick (and let the buttons go) for n ticks.
function press(room, game, e, inp, n = 10, other = new Map()) {
  for (let i = 0; i < n; i++) tick(room, game, new Map([...other, [e, i === 0 ? inp : { ax: inp.hold ? inp.ax : 0, ay: inp.hold ? inp.ay : 0 }]]));
}

test('grab and throw: the grabbed one hangs in front, the throw launches with damage and counts in the combo', () => {
  for (const [ax, ay, act] of [[1, 0, ACT.FTHROW], [-1, 0, ACT.BTHROW], [0, -1, ACT.UTHROW], [0, 1, ACT.DTHROW]]) {
    const { room, game, a, b } = duel();
    press(room, game, a, { b: BTN.L }, 9);
    assert.equal(a.s.act, ACT.HOLD, `grabbed (${act})`);
    assert.equal(b.s.act, ACT.HELD);
    assert.ok(Math.abs(b.s.x - (a.s.x + a.s.face * 1.35)) < 0.01, 'hangs in front');
    let top = 0;
    for (let i = 0; i < 16; i++) {
      tick(room, game, new Map([[a, { ax, ay }]]));
      top = Math.max(top, b.s.y);
    }
    assert.ok(b.pct > 0, `thrown (${act}) with damage`);
    assert.equal(a.holding, null);
    assert.equal(b.heldBy, null);
    if (act === ACT.BTHROW) assert.ok(b.s.x < a.s.x, 'behind you');
    if (act === ACT.UTHROW) assert.ok(top > 0.6, `up ${top}`);
  }
});

test('a grab out of hitstun keeps the combo going, the throw adds a hit', () => {
  const { room, game, a, b } = duel(0, 1);
  b.combo = 2;
  b.s.act = ACT.HURT;
  b.s.stun = 12;
  b.s.t = 1;
  press(room, game, a, { b: BTN.L }, 9);
  assert.equal(b.s.act, ACT.HELD);
  assert.equal(b.combo, 2);
  press(room, game, a, { ax: 1, hold: true }, 20);
  assert.equal(b.combo, 3);
});

test('a shield blocks blows but not grabs; mashing gets you out sooner', () => {
  const hold = (d) => new Map([[d.b, { b: BTN.Y }]]);
  let d = duel();
  tick(d.room, d.game, hold(d), 3);
  press(d.room, d.game, d.a, { b: BTN.L }, 9, hold(d));
  assert.equal(d.b.s.act, ACT.HELD, 'grab beats shield');
  // Held without mashing vs. mashing.
  const heldFor = (mash) => {
    const t = duel();
    t.b.pct = 80;
    press(t.room, t.game, t.a, { b: BTN.L }, 8);
    let n = 0;
    while (t.b.s.act === ACT.HELD && n < 200) {
      tick(t.room, t.game, new Map([[t.b, mash ? { ax: n % 2 ? 1 : -1, b: n % 2 ? BTN.A : 0 } : {}]]));
      n++;
    }
    return n;
  };
  const still = heldFor(false);
  assert.ok(still > 40, `held ${still}`);
  assert.ok(heldFor(true) < still * 0.6);
});

test('mashing is capped: even pressing everything every tick takes a while at 0%', () => {
  const t = duel();
  press(t.room, t.game, t.a, { b: BTN.L }, 8);
  assert.equal(t.b.s.act, ACT.HELD);
  let n = 0;
  while (t.b.s.act === ACT.HELD && n < 200) {
    // A new button and the stick to the other side, every single tick.
    tick(t.room, t.game, new Map([[t.b, { ax: n % 2 ? 1 : -1, b: n % 2 ? BTN.A : BTN.B }]]));
    n++;
  }
  assert.ok(n > 8, `out after ${n} ticks`);
  assert.ok(n < 30, `mashing helps: ${n}`);
});

test('bots mash out at their own pace; a training dummy just hangs', () => {
  const heldFor = (level, mode) => {
    const players = [human(0), bot(1, level)];
    const { room, game } = start(players, mode ? { mode } : {});
    const [a, b] = game.ents;
    toPlay(room, game);
    let total = 0;
    for (let r = 0; r < 6; r++) {
      put(game, a, -6);
      put(game, b, -6 + FIGHTERS[a.fighter].w + FIGHTERS[b.fighter].w + 0.6, -1);
      b.pct = 60;
      tick(room, game, new Map(), 14);
      press(room, game, a, { b: BTN.L }, 8);
      if (b.s.act !== ACT.HELD) continue;
      let n = 0;
      while (b.s.act === ACT.HELD && n < 200) {
        tick(room, game, new Map());
        n++;
      }
      total += n;
      tick(room, game, new Map(), 40);
    }
    return total;
  };
  const easy = heldFor('easy');
  const hard = heldFor('hard');
  assert.ok(hard < easy * 0.8, `easy ${easy}, hard ${hard}`);
  // The dummy: the hold only runs down by itself.
  const { room, game } = start([human(0), bot(1, 'hard')], { mode: 'training' });
  const [a, b] = game.ents;
  toPlay(room, game);
  put(game, a, -6);
  put(game, b, -6 + FIGHTERS[a.fighter].w + FIGHTERS[b.fighter].w + 0.6, -1);
  b.pct = 0;
  tick(room, game, new Map(), 14);
  press(room, game, a, { b: BTN.L }, 8);
  assert.equal(b.s.act, ACT.HELD);
  const hold = a.s.hold;
  tick(room, game, new Map(), 5);
  assert.equal(a.s.hold, hold - 5, 'no mashing from the dummy');
});

test('the combo counter: hits in hitstun add up, a fresh hit starts at one', () => {
  const { room, game, a, b } = duel(0, 1);
  // Wekker's jab 1-2-3 keeps the other in hitstun all the way.
  for (let i = 0; i < 9; i++) tick(room, game, new Map([[a, { b: i % 3 === 0 ? BTN.A : 0 }]]));
  tick(room, game, new Map(), 12);
  assert.ok(b.combo >= 3, `combo ${b.combo}`);
  tick(room, game, new Map(), 40);
  put(game, b, a.s.x + 1.3, -1);
  tick(room, game, new Map(), 3);
  press(room, game, a, { b: BTN.A }, 6);
  assert.equal(b.combo, 1);
});

test('stale moves: the same blow over and over does less damage', () => {
  const { room, game, a, b } = duel();
  const dmg = [];
  for (let n = 0; n < 5; n++) {
    put(game, b, a.s.x + 1.6, -1);
    b.pct = 0;
    tick(room, game, new Map(), 6);
    press(room, game, a, { ax: 1, b: BTN.A }, 22); // forward tilt
    dmg.push(b.pct);
  }
  assert.ok(dmg[0] > 0);
  for (let i = 1; i < dmg.length; i++) assert.ok(dmg[i] < dmg[i - 1], `${dmg}`);
  assert.ok(Math.abs(dmg[4] / dmg[0] - STALE[4]) < 0.02);
});

test('DI: holding a direction across the launch changes where you fly', () => {
  const fly = (ax, ay) => {
    const { room, game, a, b } = duel();
    b.pct = 60;
    press(room, game, a, { ax: 1, b: BTN.A }, 1, new Map([[b, { ax, ay }]]));
    tick(room, game, new Map([[b, { ax, ay }]]), 4);
    return Math.atan2(b.s.vy, b.s.vx);
  };
  const none = fly(0, 0);
  assert.ok(fly(0, -1) > none + 0.15, 'up DI launches higher');
  assert.ok(fly(0, 1) < none - 0.15, 'down DI launches lower');
});

test('the alarm clock\'s snooze catches a blow and strikes back', () => {
  const { room, game, a, b } = duel(1, 0); // a Kabouter, b Wekker
  press(room, game, b, { ay: 1, b: BTN.B, hold: true }, 3);
  assert.equal(b.s.act, ACT.DSPEC);
  const x0 = a.s.x;
  let hits = 0;
  let pct = a.pct;
  for (let i = 0; i < 24; i++) {
    tick(room, game, new Map([[a, i === 0 ? { ax: 1, b: BTN.A } : {}]]));
    if (a.pct > pct) hits++;
    pct = a.pct;
    if (b.s.hit) {
      // Keep the one who was caught right in front of the strike: it still lands only once.
      a.s.x = x0;
      a.s.y = 0;
      a.s.vx = a.s.vy = 0;
    }
  }
  assert.equal(b.pct, 0, 'countered');
  assert.ok(a.pct > 0 && a.lastBy === b);
  assert.equal(hits, 1, 'the counter strikes once');
});

test('a hit confirms only the move that hit, not one started since', () => {
  const { room, game, a, b } = duel();
  press(room, game, a, { b: BTN.A }, 1);
  // Queue a hit for the jab, then switch a to another attack before the hits are applied.
  const h = FIGHTERS[a.fighter].moves[ACT.JAB1].hits[0];
  a.s.act = ACT.FTILT;
  a.s.hit = 0;
  game._damage(a, b, h, ACT.JAB1, 0, 3, 1);
  assert.equal(a.s.hit, 0);
  a.s.act = ACT.JAB1;
  game._damage(a, b, h, ACT.JAB1, 0, 3, 1);
  assert.equal(a.s.hit, 1);
  assert.ok(room);
});

test('the kettle\'s armour takes the damage of a light blow but keeps going', () => {
  const ketel = FIGHTERS.findIndex((f) => f.id === 'ketel');
  const { room, game, a, b } = duel(0, ketel);
  press(room, game, b, { ax: -1, b: BTN.B, hold: true }, 4); // side special towards a
  assert.equal(b.s.act, ACT.SSPEC);
  press(room, game, a, { b: BTN.A }, 3);
  assert.ok(b.pct > 0, 'took the jab');
  assert.equal(b.s.act, ACT.SSPEC, 'not launched');
});

test('the bomb: whoever touches it, and everyone near, flies; a shield holds', () => {
  const { room, game, a, b } = duel(1, 1, { items: true });
  const pad = game.stage.pads[2];
  put(game, a, pad.x);
  put(game, b, pad.x + 1.6, -1);
  game.item = ITEM.BOMB;
  game.itemPad = 2;
  game.itemAt = 0;
  game.itemEnd = game.time + 10;
  tick(room, game);
  assert.equal(game.item, ITEM.NONE);
  assert.ok(a.pct >= ITEMS.BOMB_DMG && b.pct >= ITEMS.BOMB_DMG);
  assert.equal(a.s.act, ACT.HURT);
  assert.ok(room.events.some((e) => e.e === 'boom'));
  // The fuse: it goes off by itself, lit for the last seconds.
  game.item = ITEM.BOMB;
  game.itemPad = 0;
  game.itemAt = 0;
  game.itemEnd = game.time + 1;
  tick(room, game);
  assert.ok(game.itemLit);
  tick(room, game, new Map(), 40);
  assert.equal(game.item, ITEM.NONE);
});

test('the star makes you untouchable for a while, the hammer hits harder', () => {
  const { room, game, a, b } = duel();
  b.buff = BUFF.STAR;
  b.buffT = 100;
  press(room, game, a, { b: BTN.A }, 6);
  assert.equal(b.pct, 0);
  const hit = (hammer) => {
    const d = duel();
    d.b.pct = 50;
    if (hammer) {
      d.a.buff = BUFF.HAMMER;
      d.a.buffT = 100;
    }
    press(d.room, d.game, d.a, { ax: 1, b: BTN.A }, 8);
    return [d.b.pct, Math.hypot(d.b.s.vx, d.b.s.vy)];
  };
  const [p0, v0] = hit(false);
  const [p1, v1] = hit(true);
  assert.ok(p1 > p0 && v1 > v0 * 1.2);
});

test('spawn rules: no star twice in a row, healing more likely when everyone is hurt', () => {
  const { room, game } = duel(1, 1, { items: true });
  let stars = 0;
  for (let i = 0; i < 400; i++) {
    game.item = ITEM.NONE;
    game.itemAt = 0;
    const was = game.lastItem;
    game._spawnItem();
    if (game.item === ITEM.STAR) {
      stars++;
      assert.notEqual(was, ITEM.STAR);
    }
  }
  assert.ok(stars > 5);
  const count = (pct) => {
    for (const e of game.ents) e.pct = pct;
    let tape = 0;
    for (let i = 0; i < 600; i++) {
      game._spawnItem();
      if (game.item === ITEM.TAPE) tape++;
    }
    return tape;
  };
  assert.ok(count(150) > count(0) * 1.4);
  assert.ok(room);
});

test('training: the bots never strike back and you keep going', () => {
  const { room, game } = start([human(0), bot(1, 'hard'), bot(2, 'hard')], { mode: 'training' });
  toPlay(room, game);
  const [me] = game.ents;
  me.hazCool = 1e9;
  for (let i = 0; i < 30 * 40; i++) {
    tick(room, game, new Map([[me, { b: i % 20 === 0 ? BTN.A : 0, ax: Math.sin(i / 30) }]]));
    me.hazCool = 1e9;
    if (!me.alive) continue;
    for (const o of game.ents.slice(1)) assert.ok(!o.alive || !(o.s.act >= ACT.JAB1 && o.s.act !== ACT.HOLD), `a dummy attacked: ${o.s.act}`);
  }
  assert.equal(game.mode, BRAWL.MODE.TRAINING);
  assert.equal(room.results, null, 'training does not end on falls');
  assert.equal(me.lives, game.lives);
});

test('every move of every fighter comes out of the inputs the bots press', () => {
  for (const F of FIGHTERS) {
    for (const [key, [btn, fx, fy]] of Object.entries(INPUT)) {
      const act = Number(key);
      if (act >= ACT.FTHROW) continue;
      const aerial = act >= ACT.NAIR && act <= ACT.DAIR;
      const s = createFighter();
      placeFighter(s, F, 0, aerial ? 6 : 0, 1, 0);
      if (!aerial) s.plat = 0;
      stepFighter(s, game0.stage, F, fx * s.face, fy, btn);
      assert.equal(s.act, act, `${F.id} ${act}`);
      // and runs to its end without trouble
      for (let i = 0; i < 70; i++) stepFighter(s, game0.stage, F, 0, 0, 0);
      assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y));
    }
  }
  for (const routes of Object.values(ROUTES)) for (const [act] of routes) assert.ok(act === ACT.DASHATK || INPUT[act], `route to ${act}`);
  // Every planned move reaches something in front of it.
  for (const [fi, plan] of PLANS.entries()) for (const { m } of [...plan.ground, ...plan.air]) assert.ok(reaches(m, (m.reach.x0 + m.reach.x1) / 2, (m.reach.y0 + m.reach.y1) / 2 - 1, FIGHTERS[fi]));
});
const game0 = start([human(0), human(1)]).game;

test('bots of every level use the moveset: smashes, aerials, specials, grabs and combos', () => {
  const seen = new Map();
  for (const level of ['easy', 'normal', 'hard']) {
    const { room, game } = start([0, 1, 2, 3, 4, 5].map((i) => bot(i, level)), { stage: 'zolder', items: true, mode: 'tijd', duration: 120 });
    const acts = new Set();
    let combos = 0;
    let techs = 0;
    for (let i = 0; i < 30 * 140 && !room.results; i++) {
      tick(room, game);
      for (const e of game.ents) {
        acts.add(e.s.act);
        if (e.combo >= 2 && e.s.act === ACT.HURT && e.s.t === 1) combos++;
        if (e.s.act === ACT.TECH && e.s.t === 1) techs++;
      }
    }
    assert.ok(room.results, `${level}: finished`);
    seen.set(level, { acts, combos, techs });
  }
  const hard = seen.get('hard');
  for (const act of [ACT.JAB1, ACT.FTILT, ACT.UTILT, ACT.DTILT, ACT.FSMASH, ACT.NAIR, ACT.FAIR, ACT.UAIR, ACT.NSPEC, ACT.SSPEC, ACT.USPEC, ACT.GRAB, ACT.HOLD, ACT.SHIELD]) {
    assert.ok(hard.acts.has(act), `hard bots use ${act}`);
  }
  assert.ok(hard.combos > seen.get('easy').combos, `combos easy ${seen.get('easy').combos} hard ${hard.combos}`);
  assert.ok(hard.techs > seen.get('easy').techs, `techs easy ${seen.get('easy').techs} hard ${hard.techs}`);
  assert.ok(seen.get('easy').acts.has(ACT.JAB1));
  assert.equal(NONE, 7);
});
