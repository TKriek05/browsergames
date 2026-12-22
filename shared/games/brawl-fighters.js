// Rammelrand fighters and their attacks. Four things from the junk shelf,
// built from one set of base moves with their own weight, speed, reach and power.
//
// Move: { start, end, total } in ticks (it hits while start ≤ t < end), a hit
// circle (x forward, y up from the feet, r; both = also behind you), dmg (%),
// knockback speed = base + grow × damage, ang = launch angle in degrees,
// vx/vy = your own movement when it starts.

import { sinTurn, cosTurn } from '../physics/tumble.js';

export const ACT = {
  IDLE: 0, HURT: 1, SHIELD: 2, BLOCK: 3, ROLL: 4, AIRDODGE: 5, DIZZY: 6,
  CHARGE_S: 7, CHARGE_U: 8, CHARGE_D: 9,
  L_SIDE: 10, L_UP: 11, L_DOWN: 12, // light
  H_SIDE: 13, H_UP: 14, H_DOWN: 15, // heavy, after a charge on the ground
  A_SIDE: 16, A_UP: 17, A_DOWN: 18, // heavy in the air: lunge, rising blow (recovery), dive
  POUND: 19, // landing after a dive
};
export const isCharge = (a) => a >= ACT.CHARGE_S && a <= ACT.CHARGE_D;
export const isAttack = (a) => a >= ACT.L_SIDE;

const BASE = {
  [ACT.L_SIDE]: { start: 2, end: 5, total: 10, x: 1.25, y: 1.1, r: 0.8, dmg: 5, base: 7, grow: 0.1, ang: 38 },
  [ACT.L_UP]: { start: 2, end: 6, total: 11, x: 0.35, y: 2.35, r: 0.95, dmg: 5, base: 9, grow: 0.09, ang: 82 },
  [ACT.L_DOWN]: { start: 2, end: 5, total: 11, x: 1.05, y: 0.2, r: 0.8, dmg: 5, base: 8, grow: 0.07, ang: 68 },
  [ACT.H_SIDE]: { start: 4, end: 8, total: 20, x: 1.6, y: 1.1, r: 1.05, dmg: 13, base: 14, grow: 0.27, ang: 36, vx: 6 },
  [ACT.H_UP]: { start: 4, end: 9, total: 20, x: 0.2, y: 2.7, r: 1.25, dmg: 12, base: 14, grow: 0.26, ang: 86 },
  [ACT.H_DOWN]: { start: 4, end: 8, total: 21, x: 1.35, y: 0.35, r: 0.95, dmg: 11, base: 14, grow: 0.24, ang: 24, both: true },
  [ACT.A_SIDE]: { start: 5, end: 12, total: 20, x: 1.1, y: 1.0, r: 0.95, dmg: 9, base: 11, grow: 0.2, ang: 40, vx: 16, vy: 3 },
  [ACT.A_UP]: { start: 2, end: 12, total: 20, x: 0.3, y: 1.9, r: 1.1, dmg: 8, base: 11, grow: 0.15, ang: 78, vx: 3, vy: 21.5 },
  [ACT.A_DOWN]: { start: 5, end: 60, total: 63, x: 0, y: -0.1, r: 0.9, dmg: 9, base: 9, grow: 0.15, ang: -62, vy: -24 },
  [ACT.POUND]: { start: 0, end: 3, total: 12, x: 0.9, y: 0.4, r: 1.0, dmg: 6, base: 11, grow: 0.11, ang: 62, both: true },
};

// reach/power multiply the moves; slow = extra ticks before and after heavy hits.
const SPECS = [
  { id: 'wekker', name: 'Wekker', line: 'Snel en licht, drie sprongen', weight: 86, run: 11.5, air: 10, jump: 18.5, jump2: 17, airJumps: 2, grav: 1.5, w: 0.6, h: 1.9, reach: 0.95, power: 0.88, slow: -1 },
  { id: 'kabouter', name: 'Kabouter', line: 'Doet alles redelijk, met een schep', weight: 100, run: 9.8, air: 9, jump: 18, jump2: 17, airJumps: 1, grav: 1.5, w: 0.6, h: 2.1, reach: 1.08, power: 1, slow: 0 },
  { id: 'ketel', name: 'Fluitketel', line: 'Zwaar en traag, slaat hard', weight: 128, run: 8, air: 7.8, jump: 19, jump2: 18, airJumps: 1, grav: 1.6, w: 0.8, h: 1.9, reach: 1.05, power: 1.2, slow: 1 },
  { id: 'bezem', name: 'Bezem', line: 'Ver bereik, zweeft, vliegt snel weg', weight: 80, run: 9.2, air: 9.8, jump: 17, jump2: 16, airJumps: 1, grav: 1.25, w: 0.5, h: 2.4, reach: 1.28, power: 0.96, slow: 0 },
];

function buildMoves(f) {
  const moves = [];
  for (const [key, b] of Object.entries(BASE)) {
    const act = Number(key);
    const heavy = act >= ACT.H_SIDE && act <= ACT.H_DOWN;
    const d = heavy ? f.slow : 0;
    const start = b.start + d;
    moves[act] = Object.freeze({
      act, start, end: b.end + d, total: b.total + d * 2,
      x: b.x * f.reach, y: b.y * (f.h / 2.1), r: b.r * (0.5 + f.reach / 2),
      dmg: Math.round(b.dmg * f.power * 10) / 10, base: b.base, grow: b.grow * (0.5 + f.power / 2),
      ux: cosTurn(b.ang / 360), uy: sinTurn(b.ang / 360), // used by the server only
      vx: b.vx ?? 0, vy: b.vy ?? 0, both: !!b.both,
    });
  }
  return moves;
}

export const FIGHTERS = SPECS.map((f, i) => Object.freeze({ ...f, index: i, moves: buildMoves(f) }));
