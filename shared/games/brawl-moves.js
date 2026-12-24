// Rammelrand moves: the action ids (6 bits on the wire) and the frame data
// format. A move is pure data, the same on the server and in the client, so
// both sides derive everything about an attack from (action, tick) alone.
//
// Move:
//   total            ticks until it is over (30 per second)
//   hits             hit circles, see hb()
//   imp              [[tick, vx, vy], …] own movement at that tick (vx along facing; null = keep)
//   chain [act, t]   pressing attack again from tick t continues into act (jab 1-2-3)
//   cancel           on hit, from this tick any attack may follow (attack-in-attack)
//   jc / dc          on hit, from this tick a jump / a dash may follow
//   iasa             from this tick anything may follow, hit or not
//   land             landing lag (ticks) when you land during it (aerials)
//   charge           smash: the tick that holds while the button is held
//   helpless         ends in a helpless fall when still in the air (up special)
//   once             bit in s.once: only once per flight (side and up specials)
//   dive             from this tick on: fall fast and hold until you land
//   pound            landing during it becomes ACT.POUND
//   float [a, b]     no gravity between these ticks
//   armor [a, b]     hits do damage but do not launch between these ticks (server)
//   counter [a, b]   being hit between these ticks strikes back instead (server)
//   fx               what the client shows on the hit circles ('ring', 'sand', …)
//   + the effects of brawl-effects.js (shots, reflect, teleport, buffs, …)
//
// Hit circle hb(f0, f1, x, y, r, dmg, kb, kg, ang, o): active while f0 ≤ t < f1,
// centre x forward and y up from the feet, knockback speed kb + kg × damage,
// angle in degrees from forward (90 = up, 180 = backwards, < 0 = down).
// o: x1/y1 = where the centre is at the end (moving), both = also mirrored
// behind you, every = hits again every n ticks, grab = a grab box,
// throw = the throw lets go at f0, sh = shield damage factor; burn, unblock and
// cmd: see brawl-effects.js.
import { sinTurn, cosTurn } from '../physics/tumble.js';

export const ACT = {
  IDLE: 0, HURT: 1, SHIELD: 2, BLOCK: 3, ROLL: 4, SPOT: 5, AIRDODGE: 6, DIZZY: 7,
  TECH: 8, DOWN: 9, LAND: 10, FALL: 11, DASH: 12, HOLD: 13, HELD: 14, CROUCH: 15, AIRDASH: 16, POUND: 17,
  JAB1: 18, JAB2: 19, JAB3: 20, DASHATK: 21,
  FTILT: 22, UTILT: 23, DTILT: 24,
  FSMASH: 25, USMASH: 26, DSMASH: 27,
  NAIR: 28, FAIR: 29, BAIR: 30, UAIR: 31, DAIR: 32,
  NSPEC: 33, SSPEC: 34, USPEC: 35, DSPEC: 36,
  GRAB: 37, FTHROW: 38, BTHROW: 39, UTHROW: 40, DTHROW: 41,
};
export const ACT_COUNT = 42;
// POUND is a move too (the landing of a dive), but you never choose it.
export const isAttack = (a) => a >= ACT.POUND;
export const isSmash = (a) => a >= ACT.FSMASH && a <= ACT.DSMASH;
export const isAerial = (a) => a >= ACT.NAIR && a <= ACT.DAIR;
export const isSpecial = (a) => a >= ACT.NSPEC && a <= ACT.DSPEC;
export const isThrow = (a) => a >= ACT.FTHROW && a <= ACT.DTHROW;
export const SPECIALS = [ACT.NSPEC, ACT.SSPEC, ACT.USPEC, ACT.DSPEC];
export const ONCE = { DODGE: 1, UP: 2, SIDE: 4, HOP: 8 };

export function hb(f0, f1, x, y, r, dmg, kb, kg, ang, o = {}) {
  return { f0, f1, x, y, r, dmg, kb, kg, ang, ...o };
}
export const mv = (total, hits, o = {}) => ({ total, hits, ...o });

// Shared normals, built for a fighter of height 2.1 with reach and power 1.
export const NORMALS = {
  [ACT.JAB1]: mv(8, [hb(2, 4, 1.1, 1.1, 0.7, 2.5, 4, 0.02, 75)], { chain: [ACT.JAB2, 3], cancel: 4 }),
  [ACT.JAB2]: mv(9, [hb(2, 4, 1.15, 1.05, 0.72, 2.5, 4.5, 0.02, 65)], { chain: [ACT.JAB3, 3], cancel: 5 }),
  [ACT.JAB3]: mv(16, [hb(3, 6, 1.3, 1.1, 0.85, 4, 10, 0.12, 40)]),
  [ACT.DASHATK]: mv(21, [hb(4, 10, 1.1, 0.95, 0.9, 8, 9, 0.13, 60)], { imp: [[3, 13, null]] }),
  [ACT.FTILT]: mv(15, [hb(3, 6, 1.5, 1.0, 0.85, 8, 8, 0.14, 35)], { cancel: 10 }),
  [ACT.UTILT]: mv(13, [hb(2, 7, 0.35, 2.35, 0.95, 5.5, 9, 0.08, 86)], { cancel: 7, jc: 6 }),
  [ACT.DTILT]: mv(11, [hb(2, 5, 1.2, 0.25, 0.8, 5, 7, 0.07, 78)], { cancel: 6, dc: 6 }),
  [ACT.FSMASH]: mv(27, [hb(8, 11, 1.65, 1.1, 1.05, 15, 13, 0.28, 38)], { charge: 5, imp: [[7, 5, null]] }),
  [ACT.USMASH]: mv(26, [hb(6, 11, 0.2, 2.7, 1.25, 14, 13, 0.26, 86)], { charge: 4 }),
  [ACT.DSMASH]: mv(26, [hb(6, 9, 1.35, 0.35, 0.95, 13, 13, 0.24, 25, { both: true })], { charge: 4 }),
  [ACT.NAIR]: mv(18, [hb(3, 10, 0, 1.0, 1.15, 7, 7, 0.1, 50, { both: true })], { land: 5 }),
  [ACT.FAIR]: mv(20, [hb(5, 9, 1.3, 1.0, 0.95, 10, 10, 0.17, 40)], { land: 8 }),
  [ACT.BAIR]: mv(18, [hb(4, 8, -1.35, 1.0, 0.9, 11, 11, 0.19, 145)], { land: 7 }),
  [ACT.UAIR]: mv(16, [hb(3, 8, 0.2, 2.4, 1.0, 7, 9, 0.12, 84)], { land: 5 }),
  [ACT.DAIR]: mv(24, [hb(6, 10, 0.1, -0.1, 0.9, 11, 8, 0.16, -72)], { land: 12 }),
  [ACT.GRAB]: mv(22, [hb(5, 7, 1.05, 1.0, 0.8, 0, 0, 0, 0, { grab: true })]),
  [ACT.FTHROW]: mv(14, [hb(6, 7, 1, 1, 1, 7, 12, 0.12, 40, { throw: true })]),
  [ACT.BTHROW]: mv(16, [hb(8, 9, -1, 1, 1, 9, 13, 0.16, 140, { throw: true })]),
  [ACT.UTHROW]: mv(14, [hb(7, 8, 0, 2, 1, 6, 10, 0.1, 88, { throw: true })], { iasa: 12 }),
  [ACT.DTHROW]: mv(16, [hb(8, 9, 0.6, 0, 1, 5, 7, 0.05, 76, { throw: true })], { iasa: 13 }),
  [ACT.POUND]: mv(12, [hb(0, 3, 0.9, 0.4, 1.0, 6, 11, 0.11, 62, { both: true })]),
};
export const TILT_ACTS = [ACT.JAB1, ACT.JAB2, ACT.JAB3, ACT.DASHATK, ACT.FTILT, ACT.UTILT, ACT.DTILT];

// Launch direction of a hit circle (server: knockback; client: the arrow).
export const hitDir = (h) => ({ ux: cosTurn(h.ang / 360), uy: sinTurn(h.ang / 360) });
