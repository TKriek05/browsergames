// Test-only Rammelrand fighters that use every stat and effect of the motor
// (they are NOT in the roster). Built like real ones; tests put them into a
// game with game.roster = withProef().
import { ACT, ONCE, hb, mv } from '../shared/games/brawl-moves.js';
import { buildFighter } from '../shared/games/brawl-build.js';
import { FIGHTERS } from '../shared/games/brawl-fighters.js';

const S = ACT;

// Moves around: shots, a stored charge, a teleport, a buff, a reflector.
export const PROEF = {
  id: 'proef', name: 'Proef', line: 'Alles wat de motor kan',
  stats: {
    weight: 92, run: 10, air: 9.5, friction: 0.9, fall: 18, glide: 40, glideFall: 3, wallJump: 2, wallJumpV: [11, 16],
    climb: 12, climbV: 6, airDash: 1, airDashV: 15, airDashT: 6, dashAgain: true, crouch: 0.55, airJumps: 1,
  },
  scale: { reach: 1, power: 1 },
  moves: {
    [S.NSPEC]: mv(30, [], { charge: 4, store: true, shot: { at: 6, kind: 'line', x: 1, y: 1.1, vx: 22, life: 40, r: 0.5, dmg: 6, kb: 8, kg: 0.1, ang: 30, max: 2, chargeV: 0.5, chargeDmg: 1 } }),
    [S.SSPEC]: mv(24, [], { shot: { at: 5, kind: 'bounce', x: 1, y: 1.5, vx: 12, vy: 6, grav: 1.2, life: 90, r: 0.45, dmg: 5, kb: 7, kg: 0.08, ang: 45, bounces: 2, max: 1 }, once: ONCE.SIDE, land: 6 }),
    [S.USPEC]: mv(22, [], { tele: { at: 6, d: 7, v: 6 }, intang: [2, 8], helpless: true, once: ONCE.UP, land: 8 }),
    [S.DSPEC]: mv(26, [], { reflect: [3, 18], buff: { at: 10, kind: 'speed', t: 90, mul: 1.4 } }),
    [S.JAB3]: mv(20, [hb(3, 9, 1.2, 1.1, 0.8, 1, 2, 0, 80, { every: 2 })], { rapid: [3, 9, 6] }),
  },
  bot: { prefer: { [S.NSPEC]: 0.5 } },
};

// Placing things and the server-only effects.
export const PROEF2 = {
  id: 'proeftwee', name: 'Proef twee', line: 'Mijnen, valstrik, kapstok',
  stats: { weight: 110, run: 9, airJumps: 1 },
  moves: {
    [S.NSPEC]: mv(24, [], { shot: { at: 5, kind: 'mine', x: 1, y: 0.5, life: 240, r: 0.6, dmg: 12, kb: 14, kg: 0.15, ang: 70, max: 2, arm: 10 } }),
    [S.SSPEC]: mv(24, [hb(4, 8, 1.1, 1.0, 0.7, 0, 0, 0, 0, { cmd: true })], { cmdHit: { at: 18, dmg: 11, kb: 12, kg: 0.15, ang: 40 } }),
    [S.USPEC]: mv(26, [hb(4, 8, 0.3, 1.5, 0.8, 4, 8, 0.05, 80)], { hook: { at: 2, x: 3, y: 6 }, zip: { at: 6, v: 26 }, float: [6, 14], helpless: true, once: ONCE.UP, land: 8 }),
    [S.DSPEC]: mv(30, [hb(5, 9, 1.2, 1.0, 0.9, 6, 9, 0.1, 40, { burn: [4, 6, 1.5], unblock: true })], {
      field: { f0: 10, f1: 26, x: 0, y: 1, r: 6, force: -2.5 },
      luck: [{ w: 3 }, { w: 1, mul: 2, kb: 1.4 }],
    }),
    [S.DTILT]: mv(14, [hb(2, 6, 1.1, 0.3, 0.7, 4, 6, 0.05, 60)], { shot: { at: 3, kind: 'snare', x: 1.5, y: 0.2, life: 200, r: 0.6, dmg: 2, stun: 25, max: 1, arm: 4 } }),
    [S.BAIR]: mv(18, [hb(4, 8, -1.3, 1.0, 0.9, 9, 10, 0.17, 145)], { land: 7, buff: { at: 2, kind: 'power', t: 60, mul: 1.5 } }),
    [S.FAIR]: mv(20, [hb(5, 9, 1.3, 1.0, 0.95, 10, 10, 0.17, 40)], { land: 8, buff: { at: 2, kind: 'shield', t: 60, mul: 0.5 } }),
  },
};

// The standard roster plus the test fighters (indexes 6 and 7).
export function withProef() {
  return [...FIGHTERS, buildFighter(PROEF, FIGHTERS.length), buildFighter(PROEF2, FIGHTERS.length + 1)];
}
