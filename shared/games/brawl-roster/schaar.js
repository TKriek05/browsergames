// Schaar: rushes in, cuts quickly, hardly reaches.
// Fighter file: see docs/brawl-roster.md for the format.
import { ACT, ONCE, hb, mv } from '../brawl-moves.js';

const S = ACT;

export default {
  id: 'schaar',
  name: 'Schaar',
  line: 'Razendsnel, kort bereik',
  stats: { weight: 78, run: 12.2, air: 10.4, jump: 19.5, jump2: 17.5, airJumps: 1, grav: 1.6, w: 0.5, h: 2.0 },
  scale: { reach: 0.86, power: 0.92, slow: -1, heavy: -1, land: -1 },
  moves: {
    [S.NSPEC]: mv(22, [
      hb(3, 15, 1.0, 1.1, 0.75, 1.2, 2, 0, 75, { every: 2 }),
      hb(15, 17, 1.1, 1.1, 0.8, 3, 9, 0.1, 45),
    ], { fx: 'slash' }),
    [S.SSPEC]: mv(18, [hb(2, 7, 1.1, 1.0, 0.7, 9, 8, 0.16, 30)], { imp: [[2, 22, 1], [7, 5, null]], float: [2, 7], once: ONCE.SIDE, land: 7, fx: 'slash' }),
    [S.USPEC]: mv(20, [hb(2, 9, 0.5, 1.5, 0.9, 8, 11, 0.14, 75)], { imp: [[2, 4, 22]], helpless: true, once: ONCE.UP, land: 7, fx: 'slash' }),
    [S.DSPEC]: mv(60, [hb(4, 60, 0.6, 0, 0.8, 8, 9, 0.14, -45)], { imp: [[4, 10, -22]], dive: 4, land: 10, fx: 'slash' }),
    [S.JAB1]: mv(7, [hb(1, 3, 1.0, 1.1, 0.65, 2, 3.5, 0.02, 75)], { chain: [ACT.JAB2, 2], cancel: 3 }),
    [S.JAB2]: mv(8, [hb(1, 3, 1.05, 1.05, 0.68, 2, 4, 0.02, 65)], { chain: [ACT.JAB3, 2], cancel: 4 }),
    [S.FAIR]: mv(17, [hb(3, 5, 1.1, 1.0, 0.8, 4, 3, 0.01, 50), hb(6, 9, 1.15, 1.0, 0.85, 5, 9, 0.15, 40)], { land: 5 }),
    [S.DAIR]: mv(20, [hb(4, 13, 0.1, 0, 0.85, 2, 3, 0, -60, { every: 3 }), hb(13, 15, 0.1, -0.1, 0.9, 3, 8, 0.12, -60)], { land: 9 }),
  },
};
