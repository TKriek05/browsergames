// Wekker: quick, light, lives on combos. Rings, winds itself up, snoozes back.
// Fighter file: see docs/brawl-roster.md for the format.
import { ACT, ONCE, hb, mv } from '../brawl-moves.js';

const S = ACT;

export default {
  id: 'wekker',
  name: 'Wekker',
  line: 'Licht en snel, drie sprongen',
  stats: { weight: 84, run: 11.5, air: 10, jump: 18.5, jump2: 16.5, airJumps: 2, grav: 1.5, w: 0.6, h: 1.9 },
  scale: { reach: 0.95, power: 0.88, slow: -1, heavy: 0, land: -1 },
  moves: {
    [S.NSPEC]: mv(26, [
      hb(6, 18, 0, 1.0, 1.55, 1.5, 3, 0, 80, { both: true, every: 4 }),
      hb(18, 20, 0, 1.0, 1.8, 4, 10, 0.12, 50, { both: true }),
    ], { float: [4, 20], fx: 'ring' }),
    [S.SSPEC]: mv(24, [hb(5, 12, 0.9, 0.9, 0.85, 7, 9, 0.12, 35)], { imp: [[5, 18, 2], [13, 4, null]], float: [5, 12], once: ONCE.SIDE, land: 8, fx: 'spark' }),
    [S.USPEC]: mv(22, [hb(3, 10, 0.2, 1.9, 1.0, 6, 10, 0.12, 80)], { imp: [[3, 3, 23]], helpless: true, once: ONCE.UP, land: 8, fx: 'spark' }),
    [S.DSPEC]: mv(28, [hb(15, 18, 1.0, 1.0, 1.0, 9, 12, 0.18, 40)], { counter: [3, 14], fx: 'ring' }),
    [S.JAB3]: mv(16, [
      hb(3, 10, 1.25, 1.1, 0.8, 1, 2, 0, 80, { every: 2 }),
      hb(11, 13, 1.35, 1.1, 0.9, 3, 10, 0.1, 42),
    ], { fx: 'ring' }),
    [S.FAIR]: mv(18, [hb(4, 7, 1.15, 1.0, 0.85, 4, 4, 0.02, 60), hb(8, 11, 1.2, 1.0, 0.9, 6, 9, 0.16, 40)], { land: 6 }),
    [S.DTHROW]: mv(14, [hb(7, 8, 0.5, 0, 1, 4, 7, 0.04, 80, { throw: true })], { iasa: 11 }),
  },
};
