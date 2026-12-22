// Rammelrand physics and rules: deterministic steps, exact state on the wire,
// the knockback formula, stages you can get around on, hazards from the tick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACT, FIGHTERS } from '../shared/games/brawl-fighters.js';
import { BRAWL_STAGES, HAZ, BLAST, SPAWN_X, outOfBounds, platX, platY, lampAt, stampAt, gushAt, hazardHit } from '../shared/maps/brawl-stages.js';
import { BR, EV, NONE, STATE_KEYS, createFighter, copyFighter, placeFighter, stepFighter, launch, block, isSafe } from '../shared/physics/brawl.js';
import { knockback, chargeDamage, stunTicks, moveHits, viewToAim, aimToView, writeFighter, readFighter } from '../shared/games/brawl.js';
import { ByteWriter, ByteReader, quantizeAxis } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';
import { createRng } from '../shared/rng.js';

const [ZOLDER, WERKBANK, DAKGOOT] = BRAWL_STAGES;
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
function inputs(n, seed) {
  const rng = createRng(seed);
  let ax = 0, ay = 0, b = 0;
  return Array.from({ length: n }, () => {
    if (rng() < 0.12) ax = quantizeAxis(rng() * 2 - 1);
    if (rng() < 0.1) ay = quantizeAxis(rng() * 2 - 1);
    if (rng() < 0.25) b = (rng() < 0.3 ? BTN.A : 0) | (rng() < 0.25 ? BTN.B : 0) | (rng() < 0.4 ? BTN.X : 0) | (rng() < 0.15 ? BTN.Y : 0);
    return { ax, ay, b };
  });
}
// Random play with hits thrown in; whoever leaves the field starts again.
function play(S, F, list, each) {
  const s = stand(S, F, 5);
  list.forEach((inp, i) => {
    stepFighter(s, S, F, inp.ax, inp.ay, inp.b);
    if (i % 83 === 40) launch(s, (i % 2 ? 1 : -1) * 18.37, 21.91, 17);
    if (i % 131 === 60 && s.act === ACT.SHIELD) block(s, 1, 40);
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
        writeFighter(w, { player: { slot: 4 }, alive: true, s, pct: 80.4, safe: 1, strong: 0, armour: 1 }, tick, 65530);
        const e = readFighter(new ByteReader(w.toBytes()), tick);
        assert.deepEqual(e.full, s, `${S.id} ${F.id} tick ${i}`);
        assert.deepEqual([e.slot, e.alive, e.pct, e.safe, e.strong, e.armour, e.ack], [4, true, 80, true, false, true, 65530]);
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
  assert.equal(STATE_KEYS.length, 23);
});

test('others are 7 bytes, precise to 1/64', () => {
  const w = new ByteWriter(64);
  const s = stand(ZOLDER, FIGHTERS[0], 0);
  s.x = -23.4375;
  s.y = 17.171875;
  s.act = ACT.H_SIDE;
  s.t = 9;
  writeFighter(w, { player: { slot: 2 }, alive: true, s, pct: 300, safe: 0, strong: 1, armour: 0 }, 5, -1);
  const bytes = w.toBytes();
  assert.equal(bytes.length, 7);
  const e = readFighter(new ByteReader(bytes), 5);
  assert.ok(Math.abs(e.x - s.x) <= 1 / 128 && Math.abs(e.y - s.y) <= 1 / 128);
  assert.deepEqual([e.act, e.t, e.pct, e.strong, e.full], [ACT.H_SIDE, 9, 255, true, null]);
});

test('knockback: more damage, more charge and less weight fly further', () => {
  const m = FIGHTERS[1].moves[ACT.H_SIDE];
  assert.ok(Math.abs(knockback({ base: 10, grow: 0.2 }, 50, 0, 100) - 20) < 1e-9);
  assert.ok(knockback(m, 120, 0, 100) > knockback(m, 20, 0, 100) * 1.8);
  assert.ok(knockback(m, 50, 30, 100) > knockback(m, 50, 0, 100));
  assert.ok(knockback(m, 50, 0, 80) > knockback(m, 50, 0, 128));
  assert.equal(chargeDamage(10, 30), 14);
  assert.ok(stunTicks(5) >= 5 && stunTicks(500) === 40);
});

test('a heavy blow throws you off at high damage, not when you are fresh', () => {
  const flies = (pct) => {
    const F = FIGHTERS[1];
    const m = F.moves[ACT.H_SIDE];
    const s = stand(ZOLDER, F, 5);
    const v = knockback(m, pct, 0, F.weight);
    launch(s, m.ux * v, m.uy * v, stunTicks(v));
    for (let i = 0; i < 120; i++) {
      stepFighter(s, ZOLDER, F, 0, 0, 0);
      if (outOfBounds(s.x, s.y)) return true;
      if (s.plat !== NONE) return false;
    }
    return false;
  };
  assert.equal(flies(15), false);
  assert.equal(flies(170), true);
});

test('blast zone: out on every side, inside on the whole stage', () => {
  for (const [x, y] of [[BLAST.L - 1, 0], [BLAST.R + 1, 0], [0, BLAST.T + 1], [0, BLAST.B - 1]]) assert.ok(outOfBounds(x, y));
  for (const S of BRAWL_STAGES) {
    for (const b of S.solids) assert.ok(!outOfBounds(b.x0 - 4, b.b) && !outOfBounds(b.x1 + 4, b.y + 10));
  }
});

test('stages: spawns on the floor, every platform reachable by every fighter', () => {
  for (const S of BRAWL_STAGES) {
    assert.ok(S.solids.length + S.plats.length <= NONE, 'platform index fits 3 bits');
    for (const x of SPAWN_X) assert.ok(S.solids.some((b) => x > b.x0 && x < b.x1), `${S.id} spawn ${x}`);
    for (const p of S.pads) {
      const on = S.solids.some((b) => p.y === b.y && p.x >= b.x0 && p.x <= b.x1) || S.plats.some((q) => !q.P && q.y === p.y && Math.abs(p.x - q.x) <= q.hw);
      assert.ok(on, `${S.id}: pad stands on something`);
    }
    for (const F of FIGHTERS) {
      const seen = new Set();
      // Walk around with jumps for a while: steer towards platform i and jump.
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

test('one-way platforms: up through them, stand on them, down with S', () => {
  const F = FIGHTERS[1];
  const s = stand(ZOLDER, F, -6.4);
  run(s, ZOLDER, F, 1, 0, 0, BTN.X);
  run(s, ZOLDER, F, 40);
  assert.equal(s.plat, 1);
  assert.equal(s.y, Math.fround(Math.round(3.2 * 256) / 256));
  run(s, ZOLDER, F, 30, 0, 1);
  assert.equal(s.plat, 0);
  run(s, ZOLDER, F, 30, 0, 1);
  assert.equal(s.plat, 0, 'the shelf itself is solid');
});

test('moving platforms carry you', () => {
  const F = FIGHTERS[1];
  const S = WERKBANK;
  const s = createFighter();
  const p = S.plats[0];
  placeFighter(s, F, platX(p, 0), p.y + 0.5, 1, 0);
  run(s, S, F, 200);
  assert.equal(s.plat, S.solids.length);
  assert.ok(Math.abs(s.x - platX(p, s.k)) < 1.2, 'still on the tray');
  assert.equal(platX(p, 17), platX(p, 17 + p.P * 5));
  assert.equal(platY(DAKGOOT.plats[0], 3), platY(DAKGOOT.plats[0], 3 + 210));
});

test('jumps: two for most, three for the alarm clock, the rising blow once per flight', () => {
  for (const F of FIGHTERS) {
    const s = stand(ZOLDER, F, 0);
    let jumps = 0;
    for (let i = 0; i < 24; i++) {
      const ev = stepFighter(s, ZOLDER, F, 0, 0, i % 4 === 0 ? BTN.X : 0);
      if (ev & (EV.JUMP | EV.AIRJUMP)) jumps++;
    }
    assert.equal(jumps, F.id === 'wekker' ? 3 : 2);
  }
  const F = FIGHTERS[1];
  const s = createFighter();
  placeFighter(s, F, 18, 5, 1, 0);
  let rises = 0;
  let prev = 0;
  for (let i = 0; i < 60 && s.y > -11; i++) {
    stepFighter(s, ZOLDER, F, 0, -1, i % 3 === 0 ? BTN.B : 0);
    if (s.act === ACT.A_UP && prev !== ACT.A_UP) rises++;
    prev = s.act;
  }
  assert.equal(rises, 1);
});

test('charging a heavy blow: hold to charge, release to hit, full after a second', () => {
  const F = FIGHTERS[1];
  const s = stand(ZOLDER, F, 0);
  run(s, ZOLDER, F, 12, 0, 0, BTN.B);
  assert.equal(s.act, ACT.CHARGE_S);
  run(s, ZOLDER, F, 1);
  assert.equal(s.act, ACT.H_SIDE);
  assert.ok(s.ch >= 8 && s.ch <= 12);
  run(s, ZOLDER, F, 40);
  assert.equal(s.act, ACT.IDLE);
  run(s, ZOLDER, F, 33, 0, 0, BTN.B);
  assert.equal(s.ch, BR.CHARGE_MAX);
});

test('shield, roll and dodge: safe for a moment, with a cooldown', () => {
  const F = FIGHTERS[1];
  const s = stand(ZOLDER, F, 0);
  run(s, ZOLDER, F, 3, 0, 0, BTN.Y);
  assert.equal(s.act, ACT.SHIELD);
  run(s, ZOLDER, F, 2, 1, 0, BTN.Y);
  assert.equal(s.act, ACT.ROLL);
  assert.ok(isSafe(s));
  let rolls = 0;
  let prev = ACT.ROLL;
  for (let i = 0; i < 30; i++) {
    stepFighter(s, ZOLDER, F, i % 2 ? 1 : 0, 0, BTN.Y);
    if (s.act === ACT.ROLL && prev !== ACT.ROLL) rolls++;
    prev = s.act;
  }
  assert.equal(rolls, 0, 'cooldown');
  // A shield that is held too long breaks.
  const h = stand(ZOLDER, F, 0);
  let broke = false;
  for (let i = 0; i < 130; i++) if (stepFighter(h, ZOLDER, F, 0, 0, BTN.Y) & EV.BREAK) broke = true;
  assert.ok(broke);
});

test('the edge: pressing into the side of the shelf hops you up once', () => {
  for (const F of FIGHTERS) {
    const s = createFighter();
    placeFighter(s, F, 12.6, -0.6, -1, 0);
    s.jumps = 0;
    s.up = 1;
    const ev = run(s, ZOLDER, F, 40, -1);
    assert.ok(ev & EV.HOP, F.id);
    assert.equal(s.plat, 0, `${F.id} stands on the shelf again`);
  }
});

test('hazards follow from the tick: periodic, and nowhere near the spawns at the start', () => {
  const a = {}, b = {};
  for (let k = 0; k < 700; k += 3) {
    assert.deepEqual({ ...lampAt(ZOLDER.hazard, k, a) }, { ...lampAt(ZOLDER.hazard, k + 168 * 4, b) });
    assert.deepEqual({ ...stampAt(WERKBANK.hazard, 1, k, a) }, { ...stampAt(WERKBANK.hazard, 1, k + 900, b) });
    assert.deepEqual({ ...gushAt(DAKGOOT.hazard, k, a) }, { ...gushAt(DAKGOOT.hazard, k + 1320, b) });
  }
  const H = WERKBANK.hazard;
  let hot = 0;
  let warned = false;
  for (let k = 0; k < H.P; k++) {
    stampAt(H, 0, k, a);
    if (a.warn) warned = true;
    if (a.hot) {
      hot++;
      assert.ok(warned, 'always a warning first');
    }
  }
  assert.ok(hot >= 4 && hot <= 9);
  // Every hazard hits something at some point.
  for (const S of [ZOLDER, WERKBANK]) {
    let n = 0;
    for (let k = 0; k < 600; k++) for (let x = -10; x <= 10; x += 0.5) for (const y of [0, 3.2]) if (hazardHit(S, k, x, y, 0.6, 2)) n++;
    assert.ok(n > 10, S.id);
  }
  // The gush carries a standing fighter along.
  const F = FIGHTERS[0];
  const s = stand(DAKGOOT, F, 0);
  let far = 0;
  for (let i = 0; i < 330; i++) {
    stepFighter(s, DAKGOOT, F, 0, 0, 0);
    far = Math.max(far, Math.abs(s.x));
  }
  assert.ok(far > 1.5, `pushed ${far}`);
  assert.equal(DAKGOOT.hazard.type, HAZ.GUSH);
});

test('hit circles: in front, not behind; both sides for a sweep', () => {
  const F = FIGHTERS[1];
  const side = F.moves[ACT.L_SIDE];
  assert.ok(moveHits(side, 0, 0, 1, 2, 0, F));
  assert.ok(!moveHits(side, 0, 0, 1, -2, 0, F));
  assert.ok(moveHits(side, 0, 0, -1, -2, 0, F));
  assert.ok(!moveHits(side, 0, 0, 1, 2, 4, F));
  const low = F.moves[ACT.H_DOWN];
  assert.ok(moveHits(low, 0, 0, 1, 2, 0, F) && moveHits(low, 0, 0, 1, -2, 0, F));
  for (const f of FIGHTERS) {
    for (const m of f.moves) if (m) assert.ok(m.start < m.end && m.end <= m.total && m.total <= 63, `${f.id} ${m.act}`);
  }
});

test('the view time survives the aim field', () => {
  for (const now of [1_000_000, 65_535 * 9 + 20, 123_456_789]) {
    for (const back of [0, 1, 100, 349]) assert.equal(aimToView(viewToAim(now - back), now), now - back);
    assert.equal(aimToView(viewToAim(now + 40), now), now, 'the future counts as now');
  }
});

test('shared code has no engine-dependent maths, and launch directions are unit vectors', () => {
  for (const f of ['games/brawl-fighters.js', 'games/brawl.js', 'physics/brawl.js', 'maps/brawl-stages.js']) {
    const src = readFileSync(new URL(`../shared/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /Math\.(sin|cos|tan|asin|acos|atan2?|pow|exp|log|hypot|random)\b/, f);
  }
  for (const F of FIGHTERS) for (const m of F.moves) if (m) assert.ok(Math.abs(Math.hypot(m.ux, m.uy) - 1) < 1e-6);
  const side = FIGHTERS[1].moves[ACT.H_SIDE];
  assert.ok(Math.abs(side.ux - 0.809017) < 1e-6 && Math.abs(side.uy - 0.587785) < 1e-6); // 36°
});
