// Gieter: keeps you away with water, floats.
// Fighter file: see docs/brawl-roster.md for the format.
import { ACT, ONCE, hb, mv } from '../brawl-moves.js';

const S = ACT;

export default {
  id: 'gieter',
  name: 'Gieter',
  line: 'Spuit je op afstand',
  stats: { weight: 96, run: 8.8, air: 9.2, jump: 17.5, jump2: 16.5, airJumps: 1, grav: 1.35, w: 0.7, h: 1.95 },
  scale: { reach: 1.12, power: 0.98, slow: 0, heavy: 0, land: 0 },
  moves: {
    [S.NSPEC]: mv(30, [hb(8, 24, 1.2, 1.3, 0.6, 1.5, 5, 0.02, 20, { x1: 6.5, y1: 0.9, every: 4 })], { fx: 'water' }),
    [S.SSPEC]: mv(28, [
      hb(4, 16, 1.1, 1.0, 1.0, 2.5, 5, 0, 60, { both: true, every: 4 }),
      hb(17, 19, 1.2, 1.0, 1.05, 5, 11, 0.15, 40, { both: true }),
    ], { imp: [[4, 10, 3]], float: [4, 18], once: ONCE.SIDE, land: 9, fx: 'water' }),
    [S.USPEC]: mv(26, [hb(6, 16, 0, -0.6, 1.0, 2, 6, 0, -85, { every: 3 })], { imp: [[6, 2, 22]], helpless: true, once: ONCE.UP, land: 9, fx: 'water' }),
    [S.DSPEC]: mv(30, [hb(9, 13, 1.8, 0.2, 1.2, 9, 10, 0.16, 70, { both: true })], { fx: 'water' }),
    [S.UTILT]: mv(14, [hb(2, 8, 0.2, 2.4, 1.15, 6, 9, 0.08, 88)], { cancel: 8, jc: 7 }),
    [S.BTHROW]: mv(18, [hb(9, 10, -1, 1, 1, 10, 14, 0.18, 140, { throw: true })]),
    [S.NAIR]: mv(18, [hb(3, 10, 0, 1.0, 1.25, 7, 7, 0.1, 50, { both: true })], { land: 5, fx: 'water' }),
  },
};
