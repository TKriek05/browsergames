// Fluitketel: heavy and slow, shrugs off light blows during big moves.
// Fighter file: see docs/brawl-roster.md for the format.
import { ACT, ONCE, hb, mv } from '../brawl-moves.js';

const S = ACT;

export default {
  id: 'ketel',
  name: 'Fluitketel',
  line: 'Zwaar, slaat hard, pantser',
  stats: { weight: 128, run: 8, air: 7.8, jump: 19, jump2: 18, airJumps: 1, grav: 1.6, w: 0.8, h: 1.9 },
  scale: { reach: 1.05, power: 1.2, slow: 1, heavy: 1, land: 2 },
  moves: {
    [S.NSPEC]: mv(32, [hb(8, 22, 1.2, 1.2, 0.85, 2, 5, 0.03, 25, { x1: 3.8, every: 4 })], { fx: 'steam' }),
    [S.SSPEC]: mv(34, [hb(6, 13, 1.0, 1.0, 1.05, 14, 14, 0.22, 40)], { imp: [[6, 15, null], [14, 3, null]], armor: [3, 12], once: ONCE.SIDE, land: 12, fx: 'steam' }),
    [S.USPEC]: mv(26, [hb(6, 15, 0, -0.2, 1.15, 9, 10, 0.14, 75)], { imp: [[6, 2, 21]], helpless: true, once: ONCE.UP, land: 10, fx: 'steam' }),
    [S.DSPEC]: mv(40, [hb(16, 20, 0, 1.0, 2.1, 18, 16, 0.26, 50, { both: true })], { armor: [2, 15], fx: 'steam' }),
    [S.FSMASH]: mv(30, [hb(9, 12, 1.65, 1.1, 1.1, 17, 14, 0.3, 36)], { charge: 6, armor: [2, 8], imp: [[8, 4, null]] }),
    [S.USMASH]: mv(29, [hb(7, 12, 0.2, 2.7, 1.3, 16, 14, 0.27, 86)], { charge: 5, armor: [2, 7] }),
    [S.BAIR]: mv(20, [hb(5, 9, -1.35, 1.0, 0.95, 13, 12, 0.2, 145)], { land: 9 }),
  },
};
