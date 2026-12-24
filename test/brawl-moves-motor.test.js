// Rammelrand motor, shared physics: every stat and every predicted effect,
// tried on the test fighters (test/brawl-proef.js), plus the wire format of
// the new state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACT, isAttack } from '../shared/games/brawl-moves.js';
import { SELF } from '../shared/games/brawl-effects.js';
import { BRAWL_STAGES } from '../shared/maps/brawl-stages.js';
import { NONE, BR, createFighter, placeFighter, stepFighter, isSafe, launch, STATE_KEYS } from '../shared/physics/brawl.js';
import { writeFighter, readFighter } from '../shared/games/brawl.js';
import { ByteWriter, ByteReader } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';
import { FIGHTERS } from '../shared/games/brawl-fighters.js';
import { withProef } from './brawl-proef.js';

const ROSTER = withProef();
const KAB = FIGHTERS[1];
const P = ROSTER[6];
const P2 = ROSTER[7];
const Z = BRAWL_STAGES[0]; // one floor −11..11 at y 0, bottom −2.4
const stand = (F, x = 0) => {
  const s = createFighter();
  placeFighter(s, F, x, 0, 1, 0);
  s.plat = 0;
  return s;
};
const air = (F, x, y) => {
  const s = createFighter();
  placeFighter(s, F, x, y, 1, 0);
  return s;
};
const run = (s, F, n, ax = 0, ay = 0, b = 0) => {
  let ev = 0;
  for (let i = 0; i < n; i++) ev |= stepFighter(s, Z, F, ax, ay, b);
  return ev;
};

test('stats: friction, falling speed and acceleration come from the fighter', () => {
  const slide = (F) => {
    const s = stand(F, -5);
    run(s, F, 20, 1);
    run(s, F, 1, 0, 1, BTN.A); // a down tilt: no walking, only friction
    const x0 = s.x;
    run(s, F, 6);
    return s.x - x0;
  };
  assert.ok(slide(P) > slide(KAB) * 1.5, 'a slippery fighter slides further');
  const fall = (F) => {
    const s = air(F, -15, 18);
    run(s, F, 40);
    return -s.vy;
  };
  assert.equal(fall(KAB), 21);
  assert.equal(fall(P), 18);
});

test('glide: holding jump on the way down floats, for a limited time', () => {
  const s = air(P, 0, 18);
  s.jumps = 0;
  run(s, P, 20, 0, 0, BTN.X);
  assert.equal(s.vy, -P.glideFall);
  run(s, P, 25, 0, 0, BTN.X);
  assert.equal(s.gl, P.glide, 'used up');
  assert.ok(s.vy < -P.glideFall - 2, 'falls normally afterwards');
  const k = air(KAB, 0, 18);
  run(k, KAB, 20, 0, 0, BTN.X);
  assert.ok(k.vy < -10, 'who cannot glide just falls');
  run(s, P, 80);
  assert.equal(s.gl, 0, 'back on the floor: again');
});

test('wall jump and climbing: off the side of the shelf, a few times per flight', () => {
  // Under the left edge, pressed against the side of the block.
  const s = air(P, -11.7, -1.2);
  s.jumps = 0;
  s.once |= 8; // no ledge hop, to see the wall alone
  run(s, P, 3, 1);
  assert.ok(s.wc > 0, 'touches a wall on the right');
  assert.ok(s.cl > 0 && s.vy > 0, 'climbs while holding into it');
  const ev = run(s, P, 1, 1, 0, BTN.X);
  assert.ok(ev & 32768, 'wall jump');
  assert.ok(s.vx < 0 && s.vy > 10, 'away from the wall and up');
  assert.equal(s.wj, 1);
  const k = air(KAB, -11.7, -1.2);
  k.jumps = 0;
  k.once |= 8;
  run(k, KAB, 3, 1);
  run(k, KAB, 1, 1, 0, BTN.X);
  assert.ok(k.vx >= 0 && k.wj === 0 && k.cl === 0, 'who cannot: no wall jump, no climbing');
});

test('air dash: a double tap in the air, once per flight, without gravity', () => {
  const s = air(P, 0, 10);
  run(s, P, 1, 1);
  run(s, P, 1, 0);
  run(s, P, 1, 1);
  assert.equal(s.act, ACT.AIRDASH);
  assert.equal(s.vx, P.airDashV);
  const y = s.y;
  run(s, P, 3, 1);
  assert.equal(s.y, y, 'no gravity while dashing');
  run(s, P, 6, 0);
  run(s, P, 1, -1);
  run(s, P, 1, 0);
  run(s, P, 1, -1);
  assert.notEqual(s.act, ACT.AIRDASH, 'only once');
  const k = air(KAB, 0, 10);
  run(k, KAB, 1, 1);
  run(k, KAB, 1, 0);
  run(k, KAB, 1, 1);
  assert.notEqual(k.act, ACT.AIRDASH);
});

test('dash again: one fighter may chain dashes, another not', () => {
  const tapTap = (F, s) => {
    run(s, F, 1, 0);
    run(s, F, 1, 1);
    run(s, F, 1, 0);
    return run(s, F, 1, 1);
  };
  const s = stand(P, -5);
  tapTap(P, s);
  assert.equal(s.act, ACT.DASH);
  run(s, P, 2, 1);
  const ev = tapTap(P, s);
  assert.ok(ev & 8192, 'a second dash during the first');
  const k = stand(KAB, -5);
  tapTap(KAB, k);
  run(k, KAB, 2, 1);
  assert.equal(tapTap(KAB, k) & 8192, 0);
});

test('crouch: holding down on a floor, for who can; attacks and jumps still work', () => {
  const s = stand(P);
  run(s, P, 2, 0, 1);
  assert.equal(s.act, ACT.CROUCH);
  run(s, P, 1, 0, 1, BTN.A);
  assert.equal(s.act, ACT.DTILT);
  const k = stand(KAB);
  run(k, KAB, 3, 0, 1);
  assert.equal(k.act, ACT.IDLE);
  const c = stand(P);
  run(c, P, 2, 0, 1);
  run(c, P, 1, 0, 0, BTN.X);
  assert.equal(c.plat, NONE, 'jumps out of a crouch');
});

test('teleport: d units along the stick, never into the floor, untouchable on the way', () => {
  const s = air(P, -14, -2);
  s.jumps = 0;
  run(s, P, 1, 0, -1, BTN.B); // up special
  assert.equal(s.act, ACT.USPEC);
  let safe = false;
  for (let i = 0; i < 4; i++) {
    run(s, P, 1, 0.7, -0.7);
    safe ||= isSafe(s, P);
  }
  assert.ok(safe, 'intangible window');
  const x0 = s.x;
  const y0 = s.y;
  const ev = run(s, P, 3, 0.7, -0.7);
  assert.ok(ev & 65536, 'warped');
  assert.ok(s.x - x0 > 4 && s.y - y0 > 3, `${s.x - x0}, ${s.y - y0}`);
  // Straight down into the floor: put on top of it instead.
  const d = stand(P, 0);
  d.y = 1;
  d.plat = NONE;
  run(d, P, 1, 0, -1, BTN.B);
  run(d, P, 6, 0, 1);
  assert.ok(d.y >= 0 || d.y <= Z.solids[0].b - P.h, `not inside the shelf (${d.y})`);
});

test('peg and zip: the up special places a peg high up and flies to it', () => {
  const t = air(P2, -13, -3);
  run(t, P2, 1, 0, -1, BTN.B);
  run(t, P2, 2);
  assert.equal(t.hk, 1);
  assert.ok(t.hy > t.y + 5.5 && Math.abs(t.hx - t.x - 3) < 0.6, 'up and in front');
  run(t, P2, 4);
  assert.ok(t.vy > 20, 'zips up to the peg');
  assert.equal(t.hk, 0, 'the peg is used up');
  const u = air(P2, -13, -3);
  run(u, P2, 1, 0, -1, BTN.B);
  run(u, P2, 2);
  launch(u, 10, 10, 10);
  assert.equal(u.hk, 1, 'a blow does not take the peg away');
});

test('self buff: speed makes you run faster for a while', () => {
  const s = stand(P, -8);
  run(s, P, 1, 0, 1, BTN.B); // down special: reflector + speed
  run(s, P, 30);
  assert.equal(s.bk, SELF.SPEED);
  const t0 = s.bt;
  run(s, P, 20, 1);
  const fast = s.vx;
  assert.ok(Math.abs(fast - P.run * 1.4) < 0.5, `${fast}`);
  assert.equal(s.bt, t0 - 20);
  run(s, P, 100, 0);
  assert.equal(s.bk, 0, 'worn off');
});

test('charging a special that stores: shield keeps the charge, full fires at once', () => {
  const s = stand(P);
  run(s, P, 1, 0, 0, BTN.B);
  run(s, P, 15, 0, 0, BTN.B);
  assert.equal(s.act, ACT.NSPEC);
  assert.ok(s.ch > 5);
  run(s, P, 1, 0, 0, BTN.B | BTN.Y);
  assert.ok(s.st > 5, 'stored');
  assert.notEqual(s.act, ACT.NSPEC);
  run(s, P, 10);
  const kept = s.st;
  run(s, P, 1, 0, 0, BTN.B);
  assert.equal(s.ch, kept, 'goes on from the stored charge');
  assert.equal(s.st, 0);
  run(s, P, 40, 0, 0, BTN.B);
  assert.ok(s.act !== ACT.NSPEC || s.t > P.moves[ACT.NSPEC].charge, 'fires when full');
});

test('rapid: holding the button loops the hits, at most n times', () => {
  const s = stand(P);
  s.act = ACT.JAB2; // straight into the third jab
  s.t = 5;
  s.hit = 0;
  run(s, P, 1, 0, 0, BTN.A);
  assert.equal(s.act, ACT.JAB3);
  let loops = 0;
  let last = 0;
  for (let i = 0; i < 80 && s.act === ACT.JAB3; i++) {
    run(s, P, 1, 0, 0, BTN.A);
    if (s.act === ACT.JAB3 && s.t < last) loops++;
    last = s.t;
  }
  assert.equal(loops, 6);
  const t = stand(P);
  t.act = ACT.JAB2;
  t.t = 5;
  run(t, P, 1, 0, 0, BTN.A);
  run(t, P, 25);
  assert.notEqual(t.act, ACT.JAB3, 'let go: it just ends');
});

test('the new state goes over the wire exactly', () => {
  const s = air(P2, 3.5, 4.25);
  Object.assign(s, { ad: 1, wj: 2, gl: 17, cl: 9, wc: -2, st: 23, bk: SELF.POWER, bt: 77, hk: 1, hx: -6.25, hy: 9.5 });
  const w = new ByteWriter(64);
  writeFighter(w, { player: { slot: 2 }, alive: true, s, pct: 10, safe: 0, buff: 0, combo: 0 }, s.k, 1);
  const e = readFighter(new ByteReader(w.toBytes()), s.k);
  for (const k of STATE_KEYS) assert.equal(e.full[k], s[k], k);
  // And nothing extra when none of it is used.
  const q = air(KAB, 0, 4);
  w.reset();
  writeFighter(w, { player: { slot: 2 }, alive: true, s: q, pct: 0, safe: 0, buff: 0, combo: 0 }, q.k, 1);
  const plain = w.toBytes().length;
  w.reset();
  writeFighter(w, { player: { slot: 2 }, alive: true, s, pct: 0, safe: 0, buff: 0, combo: 0 }, s.k, 1);
  assert.equal(w.toBytes().length, plain + 9);
});

test('the motor stays deterministic: same inputs, same state, on 1/256', () => {
  for (const F of [P, P2]) {
    const a = stand(F, 2);
    const b = stand(F, 2);
    for (let i = 0; i < 900; i++) {
      const ax = ((i * 37) % 7) / 3 - 1;
      const ay = ((i * 11) % 5) / 2 - 1;
      const btn = [0, BTN.X, BTN.B, BTN.A, BTN.Y, 0, BTN.X][(i * 13) % 7];
      stepFighter(a, Z, F, ax, ay, btn);
      stepFighter(b, Z, F, ax, ay, btn);
      if (a.y < -10 || Math.abs(a.x) > 24) {
        placeFighter(a, F, 0, 6, 1, a.k);
        placeFighter(b, F, 0, 6, 1, b.k);
      }
    }
    assert.deepEqual(a, b);
    for (const k of ['x', 'y', 'vx', 'vy']) assert.equal(a[k] * 256, Math.round(a[k] * 256), k);
    assert.ok(!isAttack(a.act) || F.moves[a.act]);
    assert.ok(BR.SHIELD > 0);
  }
});
