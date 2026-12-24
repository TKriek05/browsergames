// Kabouter: does everything decently, with a garden spade.
// Fighter file: see docs/brawl-roster.md for the format.
import { ACT, ONCE, hb, mv } from '../brawl-moves.js';

const S = ACT;

export default {
  id: 'kabouter',
  name: 'Kabouter',
  line: 'Allrounder met een schep',
  stats: { weight: 100, run: 9.8, air: 9, jump: 18, jump2: 17, airJumps: 1, grav: 1.5, w: 0.6, h: 2.1 },
  scale: { reach: 1.08, power: 1, slow: 0, heavy: 0, land: 0 },
  moves: {
    [S.NSPEC]: mv(26, [hb(6, 15, 1.0, 1.0, 0.7, 5, 6, 0.07, 45, { x1: 6.0, y1: 0.6 })], { fx: 'sand' }),
    [S.SSPEC]: mv(30, [hb(7, 11, 1.6, 1.1, 1.1, 12, 12, 0.2, 35)], { imp: [[4, 9, null]], once: ONCE.SIDE, land: 10, fx: 'sand' }),
    [S.USPEC]: mv(24, [hb(2, 5, 0, 0.3, 1.25, 7, 12, 0.1, 85)], { imp: [[4, 2, 24]], helpless: true, once: ONCE.UP, land: 9, fx: 'sand' }),
    [S.DSPEC]: mv(60, [hb(9, 60, 0, -0.1, 0.9, 9, 8, 0.15, -70)], { imp: [[2, 0, 8]], dive: 9, pound: true, fx: 'sand' }),
    [S.DSMASH]: mv(27, [hb(6, 10, 1.6, 0.35, 1.0, 13, 13, 0.24, 25, { both: true })], { charge: 4 }),
    [S.UAIR]: mv(15, [hb(3, 8, 0.1, 2.45, 1.05, 7, 9, 0.11, 86)], { land: 4 }),
  },
};
