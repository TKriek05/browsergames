// Kermisknokkers: values both sides need. A 1-on-1 fighting game on a flat
// fairground: life bars, best of 3 (or 5) rounds, no ledges, no ring-outs.
// Pure data and small helpers: no DOM, no Node APIs, no randomness.
//
// Units: x from -WALL to WALL (fences), floor at y = 0, y up. 30 ticks a
// second; speeds in units per tick. Everything a fighter does is in ticks.
import { ROSTER } from './duel-roster.js';

export { ROSTER };

export const DUEL = {
  DT: 1 / 30,
  WALL: 9, // fences at ±WALL
  HW: 0.42, // half width of a body
  H: 1.8, // standing height
  CH: 1.15, // crouching height
  GRAV: 0.03, // per tick²
  START_X: 2.6, // both start this far from the middle
  BACK_MUL: 0.8, // walking backwards is slower
  SLOW_MUL: 0.6, // walking/jumping speed while slowed (candy floss)
  BUF: 4, // ticks an attack press waits for the fighter to be free
  LAND_LAG: 3, // after a jump
  DOWN_T: 26, // ticks lying down after a knockdown (cannot be hit)
  RISE_T: 10, // getting up (cannot be hit)
  FRICTION: 0.8, // speed left per tick while sliding (hit, block, lying)
  STOP: 3 / 256, // slower than this: stand still
  COMBO_STEP: 0.1, // every next hit in a combo does 10 % less …
  COMBO_MIN: 0.5, // … but never less than half
  MAX_SHOTS: 4,
  PICK_S: 15, // choosing fighters before round 1 (shorter once everybody is ready)
  READY_S: 2.5, // countdown once both picked, and before rounds 2+
  ROUND_END_S: 3,
  END_S: 4,
  MAX_BEHIND: 6, // a human without inputs for this many ticks is stepped with an empty one
};

// Actions (5 bits on the wire). Attacks start at 16.
export const ACT = {
  IDLE: 0, WALK: 1, CROUCH: 2, JUMP: 3, LAND: 4, BLOCK: 5, CBLOCK: 6, BSTUN: 7, CBSTUN: 8,
  HURT: 9, AIRHURT: 10, DOWN: 11, RISE: 12, KO: 13, WIN: 14,
  LP: 16, HP: 17, CLP: 18, CHP: 19, JLP: 20, JHP: 21, SPEC: 22,
};
export const isAttack = (a) => a >= ACT.LP;
export const isAir = (a) => a === ACT.JUMP || a === ACT.JLP || a === ACT.JHP || a === ACT.AIRHURT;
export const isCrouch = (a) => a === ACT.CROUCH || a === ACT.CBLOCK || a === ACT.CBSTUN || a === ACT.CLP || a === ACT.CHP;
export const isBlocking = (a) => a === ACT.BLOCK || a === ACT.CBLOCK || a === ACT.BSTUN || a === ACT.CBSTUN;
export const isNeutral = (a) => a <= ACT.CBLOCK && a !== ACT.JUMP && a !== ACT.LAND;
// Lying, getting up or knocked out: nothing hits you.
export const isDowned = (a) => a === ACT.DOWN || a === ACT.RISE || a === ACT.KO || a === ACT.WIN;

// Hit levels: a low attack must be blocked crouching, a high one (from a jump) standing.
export const LVL = { MID: 0, LOW: 1, HIGH: 2 };

// Buffered press kinds.
export const PRESS = { NONE: 0, LIGHT: 1, HEAVY: 2, SPECIAL: 3 };

// The normal attacks every fighter has. s = first active tick, a = active
// ticks, r = recovery after that. Hitbox: x0..x1 in front of the body centre,
// y0..y1 above the feet. hs/bs = hitstun/blockstun ticks, push = slide speed
// of the one hit. Scaled per fighter (reach, power, speed) in buildFighter.
const N = (s, a, r, x0, x1, y0, y1, dmg, hs, bs, push, lvl, extra = {}) => ({ s, a, r, x0, x1, y0, y1, dmg, hs, bs, push, lvl, kd: false, chip: 0, unblock: false, ...extra });
export const NORMALS = {
  [ACT.LP]: N(5, 3, 6, 0.2, 1.0, 1.0, 1.55, 5, 12, 8, 0.1, LVL.MID),
  [ACT.HP]: N(9, 3, 14, 0.2, 1.4, 0.9, 1.55, 12, 17, 12, 0.16, LVL.MID, { chip: 1 }),
  [ACT.CLP]: N(5, 3, 6, 0.2, 1.0, 0.15, 0.7, 4, 11, 7, 0.1, LVL.LOW),
  [ACT.CHP]: N(9, 4, 16, 0.2, 1.5, 0, 0.45, 10, 0, 12, 0.12, LVL.LOW, { kd: true, chip: 1 }),
  [ACT.JLP]: N(4, 8, 2, 0.1, 0.9, 0.2, 1.1, 6, 13, 9, 0.1, LVL.HIGH),
  [ACT.JHP]: N(7, 6, 2, 0.1, 1.2, 0, 0.9, 10, 16, 11, 0.14, LVL.HIGH, { chip: 1 }),
};

export const STAT_DEFAULTS = { hp: 100, walk: 0.11, jump: 0.36, jx: 0.13, reach: 1, power: 1, speed: 0 };

// Specials: one per fighter, all on one button. Kinds and their fields:
//   shot    { s, r, cd, shot: { vx, vy, grav, life, w, h, dmg, hs, bs, push, lvl, kd?, chip?, slow?, area? } }
//   rush    { s, a, r, cd, vx, armor: [a, b], hit }   charge forward; hits during armor only hurt
//   rise    { s, a, cd, vy, vx, inv: [a, b], land, hit }   rising strike, can't be hit at the start
//   counter { win: [a, b], r, cd, dmg }               a blow in the window is answered at once
//   grab    { s, a, r, cd, hit }                       hit.unblock: through the block, only on the ground
//   tele    { s, r, cd, d, inv: [a, b] }              reappear d behind the other one
//   heal    { s, r, cd, heal }                         eat: heals on tick s (if not hit before)
//   charge  { max, s, a, r, cd, hit, dmgFull }         hold to charge (up to max ticks), full = unblockable
// hit = a hitbox like NORMALS (s/a/r come from the special itself).
export const SPECIAL_KINDS = ['shot', 'rush', 'rise', 'counter', 'grab', 'tele', 'heal', 'charge'];

const scaled = (m, F) => {
  const s = Math.max(2, m.s + F.speed);
  return { ...m, s, r: Math.max(2, m.r + F.speed), x1: m.x0 + (m.x1 - m.x0) * F.reach, dmg: Math.max(1, Math.round(m.dmg * F.power)) };
};

// A roster entry → the full fighter the engine reads.
export function buildFighter(def, index) {
  const F = { ...STAT_DEFAULTS, ...def.stats, id: def.id, name: def.name, move: def.move, line: def.line, index };
  F.moves = [];
  for (const [act, m] of Object.entries(NORMALS)) {
    const own = def.moves?.[act];
    F.moves[act] = own ? { ...m, ...own } : scaled(m, F);
  }
  const sp = { ...def.special };
  if (sp.hit) sp.hit = { ...N(0, 0, 0, 0.2, 1, 0.5, 1.5, 10, 14, 10, 0.15, LVL.MID), ...sp.hit };
  if (sp.kind === 'charge') sp.hitFull = { ...sp.hit, dmg: sp.dmgFull, kd: true, unblock: true };
  if (sp.shot) sp.shot = { grav: 0, vy: 0, w: 0.3, h: 0.3, hs: 14, bs: 10, push: 0.12, lvl: LVL.MID, chip: 1, kd: false, slow: 0, area: 0, ...sp.shot };
  F.special = sp;
  F.specialTotal = specialTotal(sp);
  F.moves[ACT.SPEC] = sp;
  return F;
}

// Length of a special in ticks (a rise ends when it lands, a charge after its swing).
export function specialTotal(sp) {
  switch (sp.kind) {
    case 'counter': return sp.win[1] + sp.r;
    case 'rise': return 255;
    case 'tele': case 'heal': case 'shot': return sp.s + sp.r;
    default: return sp.s + sp.a + sp.r;
  }
}

export const FIGHTERS = ROSTER.map(buildFighter);

// Total length of an attack.
export const moveTotal = (F, act) => (act === ACT.SPEC ? F.specialTotal : F.moves[act].s + F.moves[act].a + F.moves[act].r);

// The hitbox of the action at tick t, or null. For a charge the swing starts
// once the charge is let go (t counts from there).
export function activeHit(F, act, t) {
  if (!isAttack(act)) return null;
  if (act !== ACT.SPEC) {
    const m = F.moves[act];
    return t >= m.s && t < m.s + m.a ? m : null;
  }
  const sp = F.special;
  if (!sp.hit) return null;
  return t >= sp.s && t < sp.s + sp.a ? sp.hit : null;
}

// Damage of a charged hammer blow (ch = ticks charged).
export const chargeDamage = (sp, ch) => Math.round(sp.hit.dmg + ((sp.dmgFull - sp.hit.dmg) * Math.min(ch, sp.max)) / sp.max);

// Damage in a combo: every hit after the first does less.
export const comboScale = (n) => Math.max(DUEL.COMBO_MIN, 1 - DUEL.COMBO_STEP * n);

// Can this hit be blocked by someone in action `act`?
export function blocks(act, lvl) {
  if (!isBlocking(act)) return false;
  const crouching = act === ACT.CBLOCK || act === ACT.CBSTUN;
  return lvl === LVL.MID || (lvl === LVL.LOW) === crouching;
}

// ---------------------------------------------------------------------------
// Wire helpers
// ---------------------------------------------------------------------------
// The attacker's view time (server clock, ms) travels in the input's `aim`
// field: encodeInput() sends round(aim / π × 32767), so every integer
// k in -32767..32767 survives exactly. The time goes modulo 65535.
const MOD = 65535;
export function viewTimeToAim(ms) {
  const k = ((Math.round(ms) % MOD) + MOD) % MOD;
  return ((k - 32767) * Math.PI) / 32767;
}
export function aimToViewTime(aim, now) {
  const k = Math.round((aim / Math.PI) * 32767) + 32767;
  const back = (((Math.round(now) - k) % MOD) + MOD) % MOD;
  return back > MOD / 2 ? now : now - back; // slightly in the future: now
}

// Entity flags in the snapshot (1 and 2 = ArcadeGame.flags).
export const DUEL_FLAG = { BOT: 1, CONNECTED: 2, PICKED: 4 };
