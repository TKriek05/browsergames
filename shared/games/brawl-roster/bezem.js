// Bezem: long reach and a slow fall; flies far itself too.
// Fighter file: see docs/brawl-roster.md for the format.
import { ACT, ONCE, hb, mv } from '../brawl-moves.js';

const S = ACT;

export default {
  id: 'bezem',
  name: 'Bezem',
  line: 'Ver bereik, zweeft, licht',
  stats: { weight: 80, run: 9.2, air: 9.8, jump: 17, jump2: 16, airJumps: 1, grav: 1.25, w: 0.5, h: 2.4 },
  scale: { reach: 1.28, power: 0.96, slow: 0, heavy: 0, land: 0 },
  moves: {
    [S.NSPEC]: mv(32, [hb(8, 30, 2.3, 1.1, 1.55, 2, 3, 0, 90, { every: 6 })], { fx: 'dust' }),
    [S.SSPEC]: mv(26, [hb(3, 19, 0.8, 0.6, 0.9, 8, 9, 0.14, 40)], { imp: [[3, 16, 1.5], [19, 6, null]], float: [3, 19], once: ONCE.SIDE, land: 9, fx: 'dust' }),
    [S.USPEC]: mv(24, [
      hb(3, 13, 0.6, 1.4, 1.0, 2, 4, 0, 85, { both: true, every: 3 }),
      hb(13, 15, 0.4, 1.8, 1.1, 4, 10, 0.13, 80, { both: true }),
    ], { imp: [[3, 2, 19]], helpless: true, once: ONCE.UP, land: 8, fx: 'dust' }),
    [S.DSPEC]: mv(26, [
      hb(5, 14, 1.4, 0.2, 0.9, 2, 4, 0, 30, { both: true, every: 3 }),
      hb(15, 17, 1.5, 0.25, 1.0, 5, 9, 0.1, 25, { both: true }),
    ], { fx: 'dust' }),
    [S.FTILT]: mv(16, [hb(3, 6, 2.0, 1.0, 0.85, 8, 8, 0.14, 35)], { cancel: 11 }),
    [S.NAIR]: mv(22, [hb(3, 14, 0, 1.0, 1.2, 6, 7, 0.1, 50, { both: true })], { land: 5 }),
  },
};
