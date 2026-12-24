// Rammelrand physics and rules: deterministic steps, exact state on the wire,
// frame data, the knockback formula, DI, stale moves, combos and cancels,
// tech, grabs, stages you can get around and back onto, hazards from the tick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ACT, ACT_COUNT, isAttack, isAerial, isThrow } from '../shared/games/brawl-moves.js';
import { FIGHTERS } from '../shared/games/brawl-fighters.js';
import { BRAWL_STAGES, HAZ, BLAST, SPAWN_X, outOfBounds, platX, platY, lampAt, stampAt, gushAt, windAt, trainAt, hazardHit } from '../shared/maps/brawl-stages.js';
import {
  BR, EV, NONE, STATE_KEYS, createFighter, copyFighter, placeFighter, stepFighter, launch, block, confirm, holdOn, grabbed, release, isSafe, stickDir,
} from '../shared/physics/brawl.js';
import {
  BRAWL, STALE, knockback, chargeDamage, stunTicks, rage, applyDI, staleFactor, circleHits, hitCentre, viewToAim, aimToView, writeFighter, readFighter,
} from '../shared/games/brawl.js';
import { ByteWriter, ByteReader, quantizeAxis } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';
import { createRng } from '../shared/rng.js';

const [ZOLDER, WERKBANK, DAKGOOT, VENSTER, KIST] = BRAWL_STAGES;
const KAB = FIGHTERS[1];
const stand = (S, F, x, k = 0) => {
  const s = createFighter();
  placeFighter(s, F, x, 0, 1, k);
  s.plat = S.solids.findIndex((b) => x >= b.x0 && x <= b.x1);
  return s;
};
const run = (s, S, F, n, ax = 0, ay = 0, btn = 0) => {
  let ev = 0;
  for (let i = 0; i < n; i++) ev |= stepFighter(s, S, F, ax, ay, btn);
  return ev;
};
// Tap a button for one tick (then let go for one).
const tap = (s, S, F, btn, ax = 0, ay = 0) => stepFighter(s, S, F, ax, ay, btn) | stepFighter(s, S, F, ax, ay, 0);
function inputs(n, seed) {
  const rng = createRng(seed);
  let ax = 0, ay = 0, b = 0;
  return Array.from({ length: n }, () => {
    if (rng() < 0.12) ax = quantizeAxis(rng() * 2 - 1);
    if (rng() < 0.1) ay = quantizeAxis(rng() * 2 - 1);
    if (rng() < 0.3) {
      b = (rng() < 0.3 ? BTN.A : 0) | (rng() < 0.15 ? BTN.B : 0) | (rng() < 0.4 ? BTN.X : 0) | (rng() < 0.15 ? BTN.Y : 0)
        | (rng() < 0.08 ? BTN.L : 0) | (rng() < 0.1 ? BTN.R : 0);
    }
    return { ax, ay, b };
  });
}
// Random play with the server's outcomes thrown in; whoever leaves the field starts again.
function play(S, F, list, each) {
  const s = stand(S, F, 5);
  list.forEach((inp, i) => {
    stepFighter(s, S, F, inp.ax, inp.ay, inp.b);
    if (i % 83 === 40) launch(s, (i % 2 ? 1 : -1) * 18.37, 21.91, 17);
    if (i % 131 === 60 && s.act === ACT.SHIELD) block(s, 1, 40);
    if (i % 57 === 20 && isAttack(s.act)) confirm(s);
    if (i % 211 === 100 && s.plat !== NONE) holdOn(s, 40);
    if (i % 233 === 120) grabbed(s);
    if (i % 233 === 150 && s.act === ACT.HELD) release(s, -1);
    if (outOfBounds(s.x, s.y)) placeFighter(s, F, 5, 9, 1, s.k);
    each?.(s, i);
  });
  return s;
}

test('physics: same inputs, same state; everything stays on 1/256', () => {
  for (const S of BRAWL_STAGES) {
    for (const F of FIGHTERS) {
      const list = inputs(1500, F.index + 1);
      const a = play(S, F, list, (s) => {
        for (const k of ['x', 'y', 'vx', 'vy']) assert.ok(Number.isInteger(s[k] * 256), k);
      });
      assert.deepEqual(a, play(S, F, list));
    }
  }
});

test('your own state survives the snapshot exactly, so replaying gives the server state', () => {
  const w = new ByteWriter(64);
  for (const S of BRAWL_STAGES) {
    for (const F of FIGHTERS) {
      const list = inputs(1200, 50 + F.index);
      const kept = [];
      play(S, F, list, (s, i) => {
        w.reset();
        const tick = s.k + 3;
        writeFighter(w, { player: { slot: 4 }, alive: true, s, pct: 80.4, safe: 1, buff: 2, combo: 3 }, tick, 65530);
        const e = readFighter(new ByteReader(w.toBytes()), tick);
        assert.deepEqual(e.full, s, `${S.id} ${F.id} tick ${i}`);
        assert.deepEqual([e.slot, e.alive, e.pct, e.safe, e.buff, e.ack], [4, true, 80, true, 2, 65530]);
        if (i % 40 === 0) kept.push({ i, client: e.full });
      });
      for (const { i, client } of kept.slice(0, 20)) {
        const ref = createFighter();
        copyFighter(ref, client);
        for (let j = i + 1; j < Math.min(i + 7, list.length); j++) {
          stepFighter(client, S, F, list[j].ax, list[j].ay, list[j].b);
          stepFighter(ref, S, F, list[j].ax, list[j].ay, list[j].b);
        }
        assert.deepEqual(client, ref);
      }
    }
  }
  assert.equal(STATE_KEYS.length, 40); // every key is on the wire (see writeFighter)
});

test('others are 7 bytes (8 in hitstun, with the combo), precise to 1/64', () => {
  const w = new ByteWriter(64);
  const s = stand(ZOLDER, FIGHTERS[0], 0);
  s.x = -23.4375;
  s.y = 17.171875;
  s.act = ACT.FSMASH;
  s.t = 9;
  s.face = -1;
  const e = { player: { slot: 2 }, alive: true, s, pct: 300, safe: 0, buff: 3, combo: 4 };
  writeFighter(w, e, 5, -1);
  const bytes = w.toBytes();
  assert.equal(bytes.length, 7);
  const r = readFighter(new ByteReader(bytes), 5);
  assert.ok(Math.abs(r.x - s.x) <= 1 / 128 && Math.abs(r.y - s.y) <= 1 / 128);
  assert.deepEqual([r.act, r.t, r.pct, r.buff, r.face, r.full], [ACT.FSMASH, 9, 255, 3, -1, null]);
  s.act = ACT.HURT;
  w.reset();
  writeFighter(w, e, 5, -1);
  assert.equal(w.toBytes().length, 8);
  assert.equal(readFighter(new ByteReader(w.toBytes()), 5).combo, 4);
  assert.ok(ACT_COUNT <= 64, 'actions fit 6 bits');
});

test('frame data: every fighter has the whole moveset, consistent and its own', () => {
  const pickable = Object.values(ACT).filter((a) => a >= ACT.POUND);
  for (const F of FIGHTERS) {
    for (const a of pickable) {
      const m = F.moves[a];
      assert.ok(m, `${F.id} has ${a}`);
      const where = `${F.id} act ${a}`;
      assert.ok(m.total > 0 && m.total <= 63, `${where}: total`);
      assert.ok(m.hits.length >= 1, `${where}: hits`);
      for (const h of m.hits) {
        assert.ok(h.f0 >= 0 && h.f0 < h.f1 && h.f1 <= m.total, `${where}: window`);
        assert.ok(h.r > 0 && h.kb >= 0 && h.kg >= 0, `${where}: circle`);
        assert.ok(Math.abs(Math.hypot(h.ux, h.uy) - 1) < 1e-6, `${where}: direction`);
        if (!h.grab) assert.ok(h.dmg > 0, `${where}: damage`);
        if (h.every !== undefined) assert.ok(h.every >= 2 && h.every < h.f1 - h.f0, `${where}: multi-hit`);
      }
      if (m.charge !== undefined) assert.ok(m.charge < m.hits[0].f0, `${where}: charges before it hits`);
      for (const k of ['cancel', 'jc', 'dc', 'iasa']) if (m[k] !== undefined) assert.ok(m[k] > m.hits[0].f0 && m[k] < m.total, `${where}: ${k}`);
      if (m.chain) assert.ok(F.moves[m.chain[0]] && m.chain[1] < m.total, `${where}: chain`);
      if (isAerial(a)) assert.ok(m.land >= 2, `${where}: landing lag`);
      if (isThrow(a)) assert.equal(m.hits.filter((h) => h.throw).length, 1, `${where}: lets go once`);
      if (m.counter) assert.ok(m.counter[1] <= m.hits[0].f0, `${where}: strikes after the counter window`);
      if (!isThrow(a)) assert.ok(m.reach.x1 > m.reach.x0 && m.reach.start >= 0, `${where}: reach`);
    }
    assert.equal(F.moves[ACT.USPEC].helpless, true, `${F.id}: up special recovers and leaves you helpless`);
    assert.ok(F.moves[ACT.USPEC].imp.some(([, , vy]) => vy > 15), `${F.id}: up special rises`);
  }
  // Their own: no two fighters share a special.
  const sig = (m) => JSON.stringify([m.total, m.hits.map((h) => [h.f0, h.f1, h.dmg, h.x])]);
  for (const a of [ACT.NSPEC, ACT.SSPEC, ACT.USPEC, ACT.DSPEC]) assert.equal(new Set(FIGHTERS.map((F) => sig(F.moves[a]))).size, FIGHTERS.length, `act ${a}`);
  // Light fighters are quicker, heavy ones hit harder.
  const ketel = FIGHTERS.find((f) => f.id === 'ketel');
  const schaar = FIGHTERS.find((f) => f.id === 'schaar');
  assert.ok(schaar.moves[ACT.JAB1].hits[0].f0 < ketel.moves[ACT.JAB1].hits[0].f0 + 1);
  assert.ok(ketel.moves[ACT.FSMASH].hits[0].dmg > schaar.moves[ACT.FSMASH].hits[0].dmg);
  assert.ok(ketel.moves[ACT.FSMASH].total > schaar.moves[ACT.FSMASH].total);
});

test('knockback, hitstun, DI, rage and stale moves', () => {
  assert.ok(Math.abs(knockback({ kb: 10, kg: 0.2 }, 50, 0, 100) - 20) < 1e-9);
  const h = KAB.moves[ACT.FSMASH].hits[0];
  assert.ok(knockback(h, 120, 0, 100) > knockback(h, 20, 0, 100) * 1.8);
  assert.ok(knockback(h, 50, 30, 100) > knockback(h, 50, 0, 100));
  assert.ok(knockback(h, 50, 0, 80) > knockback(h, 50, 0, 128));
  assert.equal(chargeDamage(10, 30), 14);
  assert.ok(stunTicks(1) === BRAWL.STUN_MIN && stunTicks(500) === BRAWL.STUN_MAX);
  assert.ok(rage(0) === 1 && Math.abs(rage(999) - 1.1) < 1e-9);
  // DI: across the launch bends it up to 15°, along it does nothing.
  const out = { ux: 0, uy: 0 };
  applyDI(1, 0, 0, -1, out); // launched right, holding up
  assert.ok(out.uy > 0.25 && out.uy < 0.27 && Math.abs(Math.hypot(out.ux, out.uy) - 1) < 1e-9);
  applyDI(1, 0, 1, 0, out);
  assert.deepEqual([out.ux, out.uy], [1, 0]);
  applyDI(0.6, 0.8, 0, 0, out);
  assert.deepEqual([out.ux, out.uy], [0.6, 0.8]);
  // Stale: the same move again and again does less, a fresh one does it all.
  const recent = new Uint8Array(9);
  recent.set([ACT.FTILT, ACT.FTILT, ACT.FTILT, ACT.JAB1]);
  assert.equal(staleFactor(recent, ACT.FTILT), STALE[3]);
  assert.equal(staleFactor(recent, ACT.UTILT), 1);
  recent.fill(ACT.FTILT);
  assert.equal(staleFactor(recent, ACT.FTILT), STALE[9]);
});

test('a heavy blow throws you off at high damage, not when you are fresh', () => {
  const flies = (pct) => {
    const h = KAB.moves[ACT.FSMASH].hits[0];
    const s = stand(ZOLDER, KAB, 5);
    const v = knockback(h, pct, 0, KAB.weight);
    launch(s, h.ux * v, h.uy * v, stunTicks(v));
    for (let i = 0; i < 120; i++) {
      stepFighter(s, ZOLDER, KAB, 0, 0, 0);
      if (outOfBounds(s.x, s.y)) return true;
      if (s.plat !== NONE && s.act !== ACT.HURT) return false;
    }
    return false;
  };
  assert.equal(flies(15), false);
  assert.equal(flies(170), true);
});

test('attack by direction: jab, tilts, smashes, aerials, specials, grab', () => {
  assert.deepEqual([stickDir(1, 0), stickDir(0, -1), stickDir(0, 1), stickDir(0.7, -0.7)], [0, 1, 2, 0]);
  const ground = [
    [BTN.A, 0, 0, ACT.JAB1], [BTN.A, 1, 0, ACT.FTILT], [BTN.A, 0, -1, ACT.UTILT], [BTN.A, 0, 1, ACT.DTILT],
    [BTN.R, 0, 0, ACT.FSMASH], [BTN.R, 0, -1, ACT.USMASH], [BTN.R, 0, 1, ACT.DSMASH],
    [BTN.B, 0, 0, ACT.NSPEC], [BTN.B, -1, 0, ACT.SSPEC], [BTN.B, 0, -1, ACT.USPEC], [BTN.B, 0, 1, ACT.DSPEC],
    [BTN.L, 0, 0, ACT.GRAB], [BTN.A | BTN.Y, 0, 0, ACT.GRAB],
  ];
  for (const F of FIGHTERS) {
    for (const [btn, ax, ay, act] of ground) {
      const s = stand(ZOLDER, F, 0);
      stepFighter(s, ZOLDER, F, ax, ay, btn);
      assert.equal(s.act, act, `${F.id} ${btn} ${ax} ${ay}`);
      if (ax < 0) assert.equal(s.face, -1, 'side special turns');
    }
    const air = [[0, 0, ACT.NAIR], [1, 0, ACT.FAIR], [-1, 0, ACT.BAIR], [0, -1, ACT.UAIR], [0, 1, ACT.DAIR]];
    for (const [ax, ay, act] of air) {
      for (const btn of [BTN.A, BTN.R]) {
        const s = createFighter();
        placeFighter(s, F, 0, 6, 1, 0);
        stepFighter(s, ZOLDER, F, ax, ay, btn);
        assert.equal(s.act, act, `${F.id} air ${ax} ${ay}`);
        assert.equal(s.face, 1, 'aerials do not turn you');
      }
    }
  }
});

test('jab 1-2-3 when pressed again in time, starting over when too late', () => {
  for (const F of FIGHTERS) {
    const s = stand(ZOLDER, F, 0);
    const seen = [];
    for (let i = 0; i < 14; i++) {
      stepFighter(s, ZOLDER, F, 0, 0, i % 3 === 0 ? BTN.A : 0);
      if (seen[seen.length - 1] !== s.act && s.act !== ACT.IDLE) seen.push(s.act);
    }
    assert.deepEqual(seen.slice(0, 3), [ACT.JAB1, ACT.JAB2, ACT.JAB3], F.id);
    const t = stand(ZOLDER, F, 0);
    tap(t, ZOLDER, F, BTN.A);
    run(t, ZOLDER, F, 12);
    tap(t, ZOLDER, F, BTN.A);
    assert.equal(t.act, ACT.JAB1, 'too late: a new chain');
  }
});

test('the input buffer: an attack pressed a few ticks early still comes out', () => {
  const s = stand(ZOLDER, KAB, 0);
  stepFighter(s, ZOLDER, KAB, 0, 0, BTN.A);
  run(s, ZOLDER, KAB, KAB.moves[ACT.JAB1].total - 4);
  tap(s, ZOLDER, KAB, BTN.A, 0, -1); // up tilt, pressed during the jab's end lag
  run(s, ZOLDER, KAB, 4, 0, -1);
  assert.equal(s.act, ACT.UTILT);
  // Too early: forgotten.
  const t = stand(ZOLDER, KAB, 0);
  stepFighter(t, ZOLDER, KAB, 0, 0, BTN.R);
  stepFighter(t, ZOLDER, KAB, 0, -1, BTN.A);
  run(t, ZOLDER, KAB, 40);
  assert.equal(t.act, ACT.IDLE);
});

test('cancels only on hit: attack-in-attack, jump cancel, dash cancel', () => {
  const ut = KAB.moves[ACT.UTILT];
  const up = (hit) => {
    const s = stand(ZOLDER, KAB, 0);
    stepFighter(s, ZOLDER, KAB, 0, -1, BTN.A);
    run(s, ZOLDER, KAB, ut.jc - 1);
    if (hit) confirm(s);
    return stepFighter(s, ZOLDER, KAB, 0, 0, BTN.X);
  };
  assert.ok(!(up(false) & EV.JUMP), 'whiffed: no jump cancel');
  assert.ok(up(true) & EV.JUMP, 'hit: jump cancel');
  const ft = (hit) => {
    const s = stand(ZOLDER, KAB, 0);
    stepFighter(s, ZOLDER, KAB, 0, 1, BTN.A); // down tilt
    run(s, ZOLDER, KAB, KAB.moves[ACT.DTILT].cancel);
    if (hit) confirm(s);
    stepFighter(s, ZOLDER, KAB, 1, 0, BTN.A);
    return s.act;
  };
  assert.equal(ft(false), ACT.DTILT);
  assert.equal(ft(true), ACT.FTILT);
  const s = stand(ZOLDER, KAB, 0);
  stepFighter(s, ZOLDER, KAB, 0, 1, BTN.A);
  run(s, ZOLDER, KAB, KAB.moves[ACT.DTILT].dc);
  confirm(s);
  stepFighter(s, ZOLDER, KAB, 1, 0, 0);
  stepFighter(s, ZOLDER, KAB, 0, 0, 0);
  stepFighter(s, ZOLDER, KAB, 1, 0, 0);
  assert.equal(s.act, ACT.DASH, 'double tap on hit: dash cancel');
  // A dash: fast, and attacking out of it is a dash attack.
  stepFighter(s, ZOLDER, KAB, 1, 0, BTN.A);
  assert.equal(s.act, ACT.DASHATK);
});

test('smashes charge while held, up to a second', () => {
  const s = stand(ZOLDER, KAB, 0);
  run(s, ZOLDER, KAB, 14, 1, 0, BTN.R);
  assert.equal(s.act, ACT.FSMASH);
  assert.equal(s.t, KAB.moves[ACT.FSMASH].charge);
  assert.ok(s.ch >= 8);
  run(s, ZOLDER, KAB, 40, 0, 0, BTN.R);
  assert.equal(s.ch, BR.CHARGE_MAX);
  run(s, ZOLDER, KAB, 40);
  assert.equal(s.act, ACT.IDLE);
});

test('tech: shield just before the floor catches you; too early or never knocks you down', () => {
  let landAt = 0;
  const fallInto = (pressAt) => {
    const s = createFighter();
    placeFighter(s, KAB, 0, 12, 1, 0);
    launch(s, 0, -16, 40);
    let ev = 0;
    let i = 0;
    for (; i < 40 && !(ev & EV.LAND); i++) ev |= stepFighter(s, ZOLDER, KAB, 0, 0, pressAt.includes(i) ? BTN.Y : 0);
    landAt = i - 1;
    return s;
  };
  assert.equal(fallInto([]).act, ACT.DOWN);
  const L = landAt;
  assert.ok(L > 12);
  assert.equal(fallInto([L - 3]).act, ACT.TECH);
  assert.ok(isSafe(fallInto([L - 3])));
  assert.equal(fallInto([L - BR.TECH_WIN - 2]).act, ACT.DOWN, 'too early');
  assert.equal(fallInto([L - 11, L - 3]).act, ACT.DOWN, 'mashing locks the tech out');
  // A tech roll goes where you hold.
  const s = createFighter();
  placeFighter(s, KAB, 0, 3, 1, 0);
  launch(s, 0, -20, 30);
  for (let i = 0; i < 12; i++) stepFighter(s, ZOLDER, KAB, 1, 0, i === 3 ? BTN.Y : 0);
  assert.ok(s.x > 0.5);
});

test('grabs: hold, throw in four directions, or let go when the time runs out', () => {
  const throws = [[1, 0, ACT.FTHROW], [-1, 0, ACT.BTHROW], [0, -1, ACT.UTHROW], [0, 1, ACT.DTHROW]];
  for (const F of FIGHTERS) {
    for (const [ax, ay, act] of throws) {
      const s = stand(ZOLDER, F, 0);
      holdOn(s, 40);
      stepFighter(s, ZOLDER, F, ax, ay, 0);
      assert.equal(s.act, ACT.HOLD, 'not at once');
      run(s, ZOLDER, F, BR.HOLD_MIN, ax, ay);
      assert.equal(s.act, act, `${F.id} ${ax} ${ay}`);
    }
  }
  const s = stand(ZOLDER, KAB, 0);
  holdOn(s, 10);
  run(s, ZOLDER, KAB, 10);
  assert.equal(s.act, ACT.IDLE);
  // Whoever is held stays where the server puts them.
  const v = stand(ZOLDER, KAB, 2);
  grabbed(v);
  run(v, ZOLDER, KAB, 20, 1, -1, BTN.X | BTN.A);
  assert.deepEqual([v.act, v.x, v.y], [ACT.HELD, 2, 0]);
});

test('up special: once per flight, then helpless until you land, with landing lag', () => {
  for (const F of FIGHTERS) {
    const s = createFighter();
    placeFighter(s, F, 0, 6, 1, 0);
    let ups = 0;
    let prev = 0;
    let fell = false;
    for (let i = 0; i < 90 && s.plat === NONE; i++) {
      stepFighter(s, ZOLDER, F, 0, -1, i % 3 === 0 ? BTN.B : 0);
      if (s.act === ACT.USPEC && prev !== ACT.USPEC) ups++;
      if (s.act === ACT.FALL) fell = true;
      prev = s.act;
    }
    assert.equal(ups, 1, F.id);
    assert.ok(fell, `${F.id} falls helpless`);
    assert.equal(s.act, ACT.LAND, `${F.id} lands with lag`);
  }
});

test('shield, roll, spot dodge and air dodge: safe for a moment, with a cooldown', () => {
  const s = stand(ZOLDER, KAB, 0);
  run(s, ZOLDER, KAB, 3, 0, 0, BTN.Y);
  assert.equal(s.act, ACT.SHIELD);
  run(s, ZOLDER, KAB, 2, 1, 0, BTN.Y);
  assert.equal(s.act, ACT.ROLL);
  assert.ok(isSafe(s));
  let rolls = 0;
  let prev = ACT.ROLL;
  for (let i = 0; i < 30; i++) {
    stepFighter(s, ZOLDER, KAB, i % 2 ? 1 : 0, 0, BTN.Y);
    if (s.act === ACT.ROLL && prev !== ACT.ROLL) rolls++;
    prev = s.act;
  }
  assert.equal(rolls, 0, 'cooldown');
  const d = stand(ZOLDER, KAB, 0);
  run(d, ZOLDER, KAB, 2, 0, 0, BTN.Y);
  run(d, ZOLDER, KAB, 3, 0, 1, BTN.Y);
  assert.equal(d.act, ACT.SPOT);
  assert.ok(isSafe(d));
  const a = createFighter();
  placeFighter(a, KAB, 0, 8, 1, 0);
  stepFighter(a, ZOLDER, KAB, 1, 0, BTN.Y);
  stepFighter(a, ZOLDER, KAB, 1, 0, 0);
  assert.equal(a.act, ACT.AIRDODGE);
  assert.ok(isSafe(a));
  // A shield that is held too long breaks.
  const h = stand(ZOLDER, KAB, 0);
  let broke = false;
  for (let i = 0; i < 130; i++) if (stepFighter(h, ZOLDER, KAB, 0, 0, BTN.Y) & EV.BREAK) broke = true;
  assert.ok(broke);
});

test('blast zone: out on every side, inside on the whole stage', () => {
  for (const [x, y] of [[BLAST.L - 1, 0], [BLAST.R + 1, 0], [0, BLAST.T + 1], [0, BLAST.B - 1]]) assert.ok(outOfBounds(x, y));
  for (const S of BRAWL_STAGES) {
    for (const b of S.solids) assert.ok(!outOfBounds(b.x0 - 4, b.b) && !outOfBounds(b.x1 + 4, b.y + 10));
  }
});

test('stages: spawns on the floor, every platform reachable by every fighter', () => {
  assert.equal(BRAWL_STAGES.length, 5);
  for (const S of BRAWL_STAGES) {
    assert.ok(S.solids.length + S.plats.length <= NONE, 'platform index fits 3 bits');
    assert.ok(S.pads.length <= 8, 'pad index fits 3 bits');
    for (const x of SPAWN_X) assert.ok(S.solids.some((b) => x > b.x0 && x < b.x1), `${S.id} spawn ${x}`);
    for (const p of S.pads) {
      const on = S.solids.some((b) => p.y === b.y && p.x >= b.x0 && p.x <= b.x1) || S.plats.some((q) => q.y === p.y && Math.abs(p.x - q.x) <= q.hw);
      assert.ok(on, `${S.id}: pad stands on something`);
    }
    for (const F of FIGHTERS) {
      const seen = new Set();
      for (let i = 0; i < S.plats.length; i++) {
        const want = S.solids.length + i;
        const s = stand(S, F, 5);
        for (let k = 0; k < 900 && !seen.has(want); k++) {
          const p = S.plats[i];
          const dx = platX(p, s.k) - s.x;
          const high = platY(p, s.k) > s.y + 0.5;
          const jump = high && k % 12 < 2 && Math.abs(dx) < 6;
          stepFighter(s, S, F, Math.max(-1, Math.min(1, dx)), 0, jump ? BTN.X : 0);
          if (s.plat !== NONE) seen.add(s.plat);
          if (outOfBounds(s.x, s.y)) placeFighter(s, F, 5, 9, 1, s.k);
        }
        assert.ok(seen.has(want), `${S.id}: ${F.id} reaches platform ${i}`);
      }
    }
  }
});

test('recovery: from well over the edge, every fighter gets back with jumps and its up special', () => {
  for (const S of BRAWL_STAGES) {
    for (const F of FIGHTERS) {
      for (const side of [-1, 1]) {
        const edge = side < 0 ? S.solids[0].x0 : S.solids[S.solids.length - 1].x1;
        const s = createFighter();
        placeFighter(s, F, edge + side * 6, -1.5, -side, 0);
        s.jumps = F.airJumps;
        let back = false;
        for (let i = 0; i < 160 && !outOfBounds(s.x, s.y); i++) {
          const over = side < 0 ? s.x > edge + 1 : s.x < edge - 1;
          // Jump at once, then up special when falling again; stop drifting once over the floor.
          const btn = i === 1 || i === 3 ? BTN.X : s.vy < 0 && i > 14 && !(s.once & 2) && i % 2 ? BTN.B : 0;
          const ax = over ? 0 : -side * (btn === BTN.B ? 0.4 : 1);
          stepFighter(s, S, F, ax, btn === BTN.B ? -1 : 0, btn);
          if (s.plat !== NONE) {
            back = true;
            break;
          }
        }
        assert.ok(back, `${S.id} ${F.id} side ${side}`);
      }
    }
  }
});

test('one-way platforms: up through them, stand on them, down with S', () => {
  const s = stand(VENSTER, KAB, -7.2); // under a flower pot that stands still
  run(s, VENSTER, KAB, 1, 0, 0, BTN.X);
  run(s, VENSTER, KAB, 40);
  assert.equal(s.plat, 1);
  assert.equal(s.y, Math.fround(Math.round(3.3 * 256) / 256));
  run(s, VENSTER, KAB, 30, 0, 1);
  assert.equal(s.plat, 0);
  run(s, VENSTER, KAB, 30, 0, 1);
  assert.equal(s.plat, 0, 'the shelf itself is solid');
});

test('moving platforms carry you', () => {
  for (const [S, i] of [[WERKBANK, 0], [VENSTER, 2], [KIST, 0], [ZOLDER, 1]]) {
    const s = createFighter();
    const p = S.plats[i];
    placeFighter(s, KAB, platX(p, 0), platY(p, 0) + 0.5, 1, 0);
    run(s, S, KAB, 200);
    assert.equal(s.plat, S.solids.length + i, S.id);
    assert.ok(Math.abs(s.x - platX(p, s.k)) < 1.2, `${S.id}: still on it`);
    assert.equal(platX(p, 17), platX(p, 17 + p.P * 5));
  }
  assert.equal(platY(DAKGOOT.plats[0], 3), platY(DAKGOOT.plats[0], 3 + 210));
});

test('jumps: two for most, three for the alarm clock', () => {
  for (const F of FIGHTERS) {
    const s = stand(ZOLDER, F, 0);
    let jumps = 0;
    for (let i = 0; i < 24; i++) {
      const ev = stepFighter(s, ZOLDER, F, 0, 0, i % 4 === 0 ? BTN.X : 0);
      if (ev & (EV.JUMP | EV.AIRJUMP)) jumps++;
    }
    assert.equal(jumps, F.id === 'wekker' ? 3 : 2);
  }
});

test('the edge: pressing into the side of the shelf hops you up once', () => {
  for (const F of FIGHTERS) {
    const s = createFighter();
    placeFighter(s, F, 12.6, -0.6, -1, 0);
    s.jumps = 0;
    s.once = 2;
    const ev = run(s, ZOLDER, F, 40, -1);
    assert.ok(ev & EV.HOP, F.id);
    assert.equal(s.plat, 0, `${F.id} stands on the shelf again`);
  }
});

test('hazards follow from the tick: periodic, warned, and they reach the fighters', () => {
  const a = {}, b = {};
  for (let k = 0; k < 700; k += 3) {
    assert.deepEqual({ ...lampAt(ZOLDER.hazard, k, a) }, { ...lampAt(ZOLDER.hazard, k + 168 * 4, b) });
    assert.deepEqual({ ...stampAt(WERKBANK.hazard, 1, k, a) }, { ...stampAt(WERKBANK.hazard, 1, k + 900, b) });
    assert.deepEqual({ ...gushAt(DAKGOOT.hazard, k, a) }, { ...gushAt(DAKGOOT.hazard, k + 1320, b) });
    assert.deepEqual({ ...windAt(VENSTER.hazard, k, a) }, { ...windAt(VENSTER.hazard, k + 1200, b) });
    assert.deepEqual({ ...trainAt(KIST.hazard, k, a) }, { ...trainAt(KIST.hazard, k + 1440, b) });
  }
  for (const [H, at] of [[WERKBANK.hazard, (k, o) => stampAt(WERKBANK.hazard, 0, k, o)], [KIST.hazard, (k, o) => trainAt(KIST.hazard, k, o)]]) {
    let warned = false;
    for (let k = 0; k < H.P; k++) {
      for (const key in a) delete a[key];
      at(k, a);
      if (a.warn) warned = true;
      if (a.hot || a.on) assert.ok(warned, 'always a warning first');
    }
  }
  for (const S of [ZOLDER, WERKBANK, KIST]) {
    let n = 0;
    for (let k = 0; k < 800; k++) for (let x = -10; x <= 10; x += 0.5) for (const y of [0, 3.2]) if (hazardHit(S, k, x, y, 0.6, 2)) n++;
    assert.ok(n > 10, S.id);
  }
  // Water and wind carry a standing fighter along.
  for (const S of [DAKGOOT, VENSTER]) {
    const F = FIGHTERS[0];
    const s = stand(S, F, 0);
    let far = 0;
    for (let i = 0; i < 330; i++) {
      stepFighter(s, S, F, 0, 0, 0);
      far = Math.max(far, Math.abs(s.x));
    }
    assert.ok(far > 1.5, `${S.id} pushed ${far}`);
  }
  assert.deepEqual(BRAWL_STAGES.map((S) => S.hazard.type), [HAZ.LAMP, HAZ.STAMP, HAZ.GUSH, HAZ.WIND, HAZ.TRAIN]);
});

test('hit circles: in front, not behind; both sides for a sweep; moving ones move', () => {
  const ft = KAB.moves[ACT.FTILT].hits[0];
  assert.ok(circleHits(ft, 4, 0, 0, 1, 2, 0, KAB));
  assert.ok(!circleHits(ft, 4, 0, 0, 1, -2, 0, KAB));
  assert.ok(circleHits(ft, 4, 0, 0, -1, -2, 0, KAB));
  assert.ok(!circleHits(ft, 4, 0, 0, 1, 2, 4, KAB));
  const ds = KAB.moves[ACT.DSMASH].hits[0];
  assert.ok(circleHits(ds, 7, 0, 0, 1, 2, 0, KAB) && circleHits(ds, 7, 0, 0, 1, -2, 0, KAB));
  const sand = KAB.moves[ACT.NSPEC].hits[0];
  const at = { x: 0, y: 0 };
  assert.equal(hitCentre(sand, sand.f0, at).x, sand.x);
  assert.ok(Math.abs(hitCentre(sand, sand.f1 - 1, at).x - sand.x1) < 1e-9);
  assert.ok(!circleHits(sand, sand.f0, 0, 0, 1, 5.5, 0, KAB) && circleHits(sand, sand.f1 - 1, 0, 0, 1, 5.5, 0, KAB));
});

test('the view time survives the aim field', () => {
  for (const now of [1_000_000, 65_535 * 9 + 20, 123_456_789]) {
    for (const back of [0, 1, 100, 349]) assert.equal(aimToView(viewToAim(now - back), now), now - back);
    assert.equal(aimToView(viewToAim(now + 40), now), now, 'the future counts as now');
  }
});

test('shared code has no engine-dependent maths', () => {
  const dir = (d, re) => readdirSync(new URL(`../shared/${d}`, import.meta.url)).filter((n) => re.test(n)).map((n) => `${d}${n}`);
  const files = [...dir('games/', /^brawl.*\.js$/), ...dir('physics/', /^brawl.*\.js$/), ...dir('maps/', /^brawl.*\.js$/), ...dir('games/brawl-roster/', /\.js$/)];
  assert.ok(files.length >= 14, 'all shared brawl files');
  for (const f of files) {
    const src = readFileSync(new URL(`../shared/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /Math\.(sin|cos|tan|asin|acos|atan2?|pow|exp|log|hypot|random)\b/, f);
  }
  const h = KAB.moves[ACT.FTILT].hits[0];
  assert.ok(Math.abs(h.ux - 0.819152) < 1e-6 && Math.abs(h.uy - 0.573576) < 1e-6); // 35°
});

test('no fighter leaves through the top with its own jumps and recovery, from the highest place it can stand', () => {
  const MARGIN = 1.5; // a rising platform adds a little
  for (const S of BRAWL_STAGES) {
    let top = Math.max(...S.solids.map((f) => f.y));
    for (const p of S.plats) for (let k = 0; k < 2000; k++) top = Math.max(top, platY(p, k));
    const flat = { ...S, solids: [{ x0: -50, x1: 50, y: 0, b: -2 }], plats: [] };
    for (const F of FIGHTERS) {
      let rise = 0;
      // Every timing of the air jumps and of the up special (stick held up all the way).
      for (let g = 2; g < 20; g++) {
        for (let u = 0; u < 70; u++) {
          const s = createFighter();
          placeFighter(s, F, 0, 0, 1, 0);
          for (let i = 0; i < 100; i++) {
            let b = 0;
            for (let j = 0; j <= F.airJumps; j++) if (i === j * g) b |= BTN.X;
            if (i === u) b |= BTN.B;
            stepFighter(s, flat, F, 0, -1, b);
            if (s.y > rise) rise = s.y;
          }
        }
      }
      assert.ok(top + rise + MARGIN < BLAST.T, `${S.id} ${F.id}: ${top} + ${rise.toFixed(2)} reaches the top`);
    }
  }
});
