// Rammelrand effects: the vocabulary a fighter file may use beyond plain hit
// circles, and the fighter stats with their defaults. Everything is data; the
// shared physics (brawl.js, brawl-act.js), the server (brawl-hits.js,
// brawl-effects.js, brawl-shots.js) and the bots read it. See docs/brawl-roster.md.
//
// Stats (all optional, defaults below): how a fighter moves.
//   weight            knockback taken: 200 / (100 + weight)
//   run, air          top speed on the ground / in the air (units/s)
//   acc, airAcc       how fast it gets there (share of the difference per tick)
//   friction          speed kept per tick when stopping on the ground (1 = ice)
//   jump, jump2       take-off speed of the first jump / of the air jumps
//   airJumps          jumps in the air (0..3)
//   grav, fall, fastFall   gravity per tick, falling speed, fast-fall speed
//   w, h              half width and height of the body (the hurtbox)
//   crouch            0 = cannot crouch; else the body's height while crouching (share of h)
//   dashMul, dashT    dash speed (× run) and length (ticks); dashAgain: a dash may follow a dash
//   airDash, airDashV, airDashT   dashes per flight (double tap in the air), speed, ticks
//   glide, glideFall  ticks per flight you may float down holding jump, at this falling speed
//   wallJump, wallJumpV [vx, vy]  jumps off a wall per flight, and their speed
//   climb, climbV     ticks per flight you may climb a wall (holding into it), and the speed
//
// Move effects (besides the format of brawl-moves.js). Ticks are action ticks.
//   shot { at, kind, x, y, vx, vy, grav, life, r, dmg, kb, kg, ang, max, bounces, bounceV,
//          arm, stun, aim, chargeV, chargeDmg }
//                     an entity leaves at tick `at` from (x forward, y up): see brawl-shots.js.
//                     kind: line (straight), arc (gravity), bounce (bounces on floors),
//                     mine (sits on the floor, goes off when touched after `arm` ticks),
//                     snare (like a mine, holds the one who steps in for `stun` ticks),
//                     hook (a peg only its owner uses, see zip; no damage).
//                     max: at most this many of this move per fighter (oldest goes).
//                     aim: the stick picks the direction. chargeV/chargeDmg: extra speed
//                     and damage at full charge (a special with `charge` holds on B).
//   store             a charging special: shield during the charge keeps the charge for later
//                     (the next time it starts there; full = it fires at once)
//   rapid [a, b, n]   holding the button at tick b goes back to tick a, at most n times
//   reflect [a, b]    shots touching you in this window fly back, yours now
//                     (reflectR radius around the body's middle, reflectMul speed factor)
//   intang [a, b]     nothing touches you in this window
//   tele { at, d, v } teleport d units along the stick (no stick: up), then speed v that way
//   hook { at, x, y } place your peg here (forward/up from the feet); one per fighter
//   zip { at, v, r }  fly to your peg at speed v when it is within r (the peg is used up)
//   buff { at, kind, t, mul }   a buff on yourself for t ticks: speed (runs/flies × mul),
//                     power (your blows × mul), shield (blows on you × mul)
//   field { f0, f1, x, y, r, force }   pulls (force < 0) or pushes (force > 0) others in reach
//   luck [{ w, mul, kb, burn, stun, fx }]   the server picks one per hit (weights w): damage ×mul,
//                     knockback ×kb, extra burn, or a stun instead of a launch
//   cmdHit { at, dmg, kb, kg, ang }    a command grab (hit circle with cmd): holds, then this
//
// Hit circle extras: burn [n, every, dmg] = damage over time, unblock = through shields,
// cmd = a command grab (through shields, see cmdHit).
export const STAT_DEFAULTS = Object.freeze({
  weight: 100, run: 9.8, air: 9, acc: 0.3, airAcc: 0.14, friction: 0.78,
  jump: 18, jump2: 17, airJumps: 1, grav: 1.5, fall: 21, fastFall: 30,
  w: 0.6, h: 2.1, crouch: 0,
  dashMul: 1.55, dashT: 8, dashAgain: false,
  airDash: 0, airDashV: 14, airDashT: 7,
  glide: 0, glideFall: 3.5,
  wallJump: 0, wallJumpV: Object.freeze([12, 17]), climb: 0, climbV: 7,
});
// Sane bounds per stat (the roster test checks every fighter against them).
export const STAT_RANGE = {
  weight: [50, 160], run: [5, 16], air: [5, 14], acc: [0.05, 1], airAcc: [0.04, 0.5], friction: [0.5, 0.99],
  jump: [10, 26], jump2: [8, 24], airJumps: [0, 3], grav: [0.6, 2.4], fall: [8, 32], fastFall: [12, 40],
  w: [0.35, 1.1], h: [1.2, 3], crouch: [0, 0.9],
  dashMul: [1, 2.4], dashT: [3, 16], airDash: [0, 2], airDashV: [6, 24], airDashT: [3, 14],
  glide: [0, 120], glideFall: [1, 10], wallJump: [0, 3], climb: [0, 40], climbV: [2, 14],
};

export const MOVE_KEYS = new Set([
  'total', 'hits', 'imp', 'chain', 'cancel', 'jc', 'dc', 'iasa', 'land', 'charge', 'helpless', 'once', 'dive',
  'pound', 'float', 'armor', 'counter', 'fx',
  'shot', 'store', 'rapid', 'reflect', 'reflectR', 'reflectMul', 'intang', 'tele', 'hook', 'zip', 'buff', 'field', 'luck', 'cmdHit',
]);
export const HIT_KEYS = new Set(['f0', 'f1', 'x', 'y', 'r', 'dmg', 'kb', 'kg', 'ang', 'x1', 'y1', 'both', 'every', 'grab', 'throw', 'sh', 'burn', 'unblock', 'cmd']);
export const SHOT_KEYS = new Set(['at', 'kind', 'x', 'y', 'vx', 'vy', 'grav', 'life', 'r', 'dmg', 'kb', 'kg', 'ang', 'max', 'bounces', 'bounceV', 'arm', 'stun', 'aim', 'chargeV', 'chargeDmg']);
export const LUCK_KEYS = new Set(['w', 'mul', 'kb', 'burn', 'stun', 'fx']);

// Self buffs: s.bk in the fighter state (2 bits).
export const SELF = { NONE: 0, SPEED: 1, POWER: 2, SHIELD: 3 };
export const SELF_KINDS = ['', 'speed', 'power', 'shield'];

// Shots and placed things (3 bits in the record).
export const SHOT = { LINE: 0, ARC: 1, BOUNCE: 2, MINE: 3, SNARE: 4, HOOK: 5 };
export const SHOT_KINDS = ['line', 'arc', 'bounce', 'mine', 'snare', 'hook'];
export const PLACED = (kind) => kind >= SHOT.MINE;
export const SHOT_MAX_EACH = 3; // max of one move per fighter
export const SHOT_DEFAULTS = Object.freeze({
  x: 1, y: 1, vx: 0, vy: 0, grav: 0, life: 45, r: 0.45, dmg: 0, kb: 0, kg: 0, ang: 0, max: 1, bounces: 0,
  arm: 12, stun: 30, chargeV: 0, chargeDmg: 0,
});
export const REFLECT = { R: 1.8, MUL: 1.25 };
export const ZIP_R = 16;
