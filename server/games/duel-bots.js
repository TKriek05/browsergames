// Kermisknokkers bots. They read the other fighter through a short delay
// (reaction time per level) and play the same buttons a human would: walk
// in, poke, block what comes, punish a jump, finish a hit with a combo, and
// use their own special where it makes sense. No hidden information exists
// in this game, so the bot reads the state directly.
import { BTN } from '../../shared/messages.js';
import { DUEL, ACT, FIGHTERS, isAttack, isNeutral } from '../../shared/games/duel.js';
import { specialReady } from '../../shared/physics/duel.js';

const LEVELS = {
  easy: { react: 13, block: 0.25, anti: 0.15, combo: 0.15, act: 0.08, idle: 0.04 },
  normal: { react: 8, block: 0.55, anti: 0.45, combo: 0.5, act: 0.16, idle: 0.01 },
  hard: { react: 5, block: 0.8, anti: 0.75, combo: 0.85, act: 0.24, idle: 0 },
};
const RING = 16; // > the slowest reaction (13) + 2

export function createDuelBot(level = 'normal') {
  return {
    L: LEVELS[level] ?? LEVELS.normal,
    // What the bot saw of the other one, tick by tick (it acts on what it saw `react` ticks ago).
    ring: Array.from({ length: RING }, () => ({ act: 0, t: 0, x: 0, y: 0, vy: 0, ch: 0, shot: 99 })),
    head: 0, seen: 0, out: { ax: 0, ay: 0, buttons: 0 }, hold: 0, keep: 0, threat: 0, air: 0, cancel: 0,
    // New round: forget everything (the old positions are gone).
    reset() {
      this.hold = this.keep = this.threat = this.air = this.cancel = this.seen = 0;
    },
  };
}

// How far an action of fighter F reaches from its centre.
function reach(F, act) {
  if (act === ACT.SPEC) {
    const sp = F.special;
    if (sp.kind === 'rush') return sp.vx * sp.a + 1;
    return sp.hit ? sp.hit.x1 + DUEL.HW : 0;
  }
  return (F.moves[act]?.x1 ?? 1) + DUEL.HW;
}

function set(b, ax, ay, press, hold = 0, keep = 0) {
  b.out.ax = ax;
  b.out.ay = ay;
  b.out.buttons = press | keep;
  b.hold = hold;
  b.keep = keep;
  return b.out;
}

// One tick: { ax, ay, buttons }.
export function stepDuelBot(e, game, rng) {
  const b = e.bot;
  const s = e.s;
  const o = game.other(e);
  if (!o) return set(b, 0, 0, 0);
  const L = b.L;
  b.head = (b.head + 1) % RING;
  const r = b.ring[b.head];
  r.act = o.s.act;
  r.t = o.s.t;
  r.x = o.s.x;
  r.y = o.s.y;
  r.vy = o.s.vy;
  r.ch = o.s.ch;
  // The nearest shot of the other one flying at the bot (distance), as seen now.
  r.shot = 99;
  for (const p of game.shots) {
    if (p.owner === o && (p.x - s.x) * p.vx < 0) r.shot = Math.min(r.shot, Math.abs(p.x - s.x));
  }
  b.seen = Math.min(RING, b.seen + 1);
  // Everything below reads only what was seen `react` ticks ago (less right after a reset).
  const delay = Math.min(L.react, b.seen - 1);
  const seen = b.ring[(b.head - delay + RING) % RING];
  const before = b.ring[(b.head - Math.min(delay + 2, b.seen - 1) + RING) % RING];
  const F = FIGHTERS[e.fighter];
  const OF = FIGHTERS[o.fighter];
  const sp = F.special;
  const dx = seen.x - s.x;
  const dir = dx >= 0 ? 1 : -1;
  const dist = Math.abs(dx);
  const ready = specialReady(s);

  // A charging hammer: let go once the other one is in reach (or it is full).
  if (s.act === ACT.SPEC && sp.kind === 'charge' && s.t === 0) {
    return set(b, 0, 0, 0, 0, dist > reach(F, ACT.SPEC) + 0.3 ? BTN.L : 0);
  }
  if (b.hold > 0) {
    b.hold--;
    b.out.buttons = b.keep;
    return b.out;
  }
  b.keep = 0;

  // Combo: a light hit that touched → a heavy or the special, once.
  if (s.act === ACT.LP || s.act === ACT.CLP) {
    if (s.hit && !b.cancel) {
      b.cancel = 1;
      if (rng() < L.combo) {
        const melee = sp.kind === 'rush' || sp.kind === 'grab' || sp.kind === 'rise';
        if (melee && ready && rng() < 0.5) return set(b, 0, 0, BTN.L);
        return set(b, 0, rng() < 0.5 ? 1 : 0, BTN.B);
      }
    }
    return set(b, 0, 0, 0);
  }
  b.cancel = 0;

  // In the air: kick on the way down.
  if (s.act === ACT.JUMP) {
    if (!s.once && dist < 1.9 && s.vy < 0.1) return set(b, 0, 0, rng() < 0.6 ? BTN.B : BTN.A);
    return set(b, 0, 0, 0);
  }
  if (!isNeutral(s.act)) return set(b, 0, 0, 0);

  // --- Threats: an attack in reach, a shot on its way, a jump coming in.
  const oppAir = seen.act === ACT.JUMP || seen.act === ACT.JLP || seen.act === ACT.JHP;
  const melee = isAttack(seen.act) && dist < reach(OF, seen.act) + 0.6;
  const shot = seen.shot < 2.6;
  if (melee || shot) {
    if (!b.threat) {
      b.threat = 1;
      if (melee && sp.kind === 'counter' && ready && rng() < 0.55) return set(b, 0, 0, BTN.L);
      if (oppAir && sp.kind === 'rise' && ready && rng() < L.anti) return set(b, 0, 0, BTN.L);
      // A claw or a full hammer goes through the block: step away or jump instead.
      const through = seen.act === ACT.SPEC && (OF.special.kind === 'grab' || (OF.special.kind === 'charge' && seen.ch >= OF.special.max));
      if (through && rng() < L.block) return rng() < 0.3 ? set(b, -dir, 0, 0, 8) : set(b, -dir, 0, BTN.X, 2);
      if (!through && rng() < L.block) {
        const low = melee && (seen.act === ACT.CLP || seen.act === ACT.CHP);
        return set(b, 0, low ? 1 : 0, 0, 8 + Math.floor(rng() * 6), BTN.Y);
      }
    }
  } else b.threat = 0;

  if (oppAir && dist < 2.6 && (seen.x - s.x) * (seen.x - before.x) <= 0.01) {
    if (!b.air) {
      b.air = 1;
      if (rng() < L.anti) {
        if (sp.kind === 'rise' && ready) return set(b, 0, 0, BTN.L);
        return set(b, 0, 0, BTN.B);
      }
    }
  } else if (!oppAir) b.air = 0;

  if (rng() < L.idle) return set(b, 0, 0, 0, 10);

  // The other one lies down: wait close by and strike as they get up.
  if (seen.act === ACT.DOWN || seen.act === ACT.RISE) {
    if (dist > 1.5) return set(b, dir, 0, 0, 3);
    if (seen.act === ACT.RISE && seen.t >= DUEL.RISE_T - 4) return set(b, 0, rng() < 0.4 ? 1 : 0, BTN.A);
    return set(b, 0, 0, 0);
  }

  // Never swing into a crystal ball: wait it out.
  if (seen.act === ACT.SPEC && OF.special.kind === 'counter' && rng() < L.block) return set(b, 0, 0, 0, 4);
  const lp = reach(F, ACT.LP);
  const act = rng() < L.act;
  // --- Specials that need room.
  if (act && ready) {
    const hpLow = e.hp < F.hp * 0.75;
    switch (sp.kind) {
      case 'shot': if (dist > 2.4) return set(b, 0, 0, BTN.L); break;
      case 'heal': if (hpLow && dist > 4) return set(b, 0, 0, BTN.L); break;
      case 'charge': if (dist > 2.6) return set(b, 0, 0, BTN.L, 0, BTN.L); break;
      case 'rush': if (dist > 1.6 && dist < 4.2 && rng() < 0.5) return set(b, 0, 0, BTN.L); break;
      case 'grab': if (dist < reach(F, ACT.SPEC) - 0.1 && dist > 1 && rng() < 0.6) return set(b, 0, 0, BTN.L); break;
      case 'tele': if (dist > 2.5 && rng() < 0.4) return set(b, 0, 0, BTN.L); break;
      default: break;
    }
  }
  // --- Close: poke, sweep, heavy, or step back.
  if (dist < lp + 0.15) {
    if (!act) return set(b, 0, 0, 0);
    const k = rng();
    if (k < 0.3) return set(b, 0, 0, BTN.A);
    if (k < 0.5) return set(b, 0, 1, BTN.A);
    if (k < 0.68) return set(b, 0, 0, BTN.B);
    if (k < 0.86) return set(b, 0, 1, BTN.B);
    if (k < 0.93) return set(b, -dir, 0, 0, 6);
    return set(b, 0, 0, 0, 6, BTN.Y);
  }
  // --- Shooters keep their distance while the special cools down … or to shoot again.
  if (sp.kind === 'shot' && dist < 3.4 && dist > lp + 0.4 && rng() < 0.5) return set(b, -dir, 0, 0, 4 + Math.floor(rng() * 4));
  // --- Further away: walk in, now and then jump in.
  if (act && dist < 4 && rng() < 0.18) return set(b, dir, 0, BTN.X, 2);
  return set(b, dir, 0, 0, 3 + Math.floor(rng() * 6));
}
