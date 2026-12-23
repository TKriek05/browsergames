// Rammelrand: what makes every fighter its own. Four specials each (neutral,
// side, up = recovery, down) and a few normals that differ from the shared set.
// Specials are written for the fighter itself (no scaling); see brawl-moves.js
// for the format.
import { ACT, ONCE, hb, mv } from './brawl-moves.js';

const S = ACT;

export const OWN = {
  // Wekker: quick, light, lives on combos. Rings, winds itself up, snoozes back.
  wekker: {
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
  // Kabouter: does everything decently, with a garden spade.
  kabouter: {
    [S.NSPEC]: mv(26, [hb(6, 15, 1.0, 1.0, 0.7, 5, 6, 0.07, 45, { x1: 6.0, y1: 0.6 })], { fx: 'sand' }),
    [S.SSPEC]: mv(30, [hb(7, 11, 1.6, 1.1, 1.1, 12, 12, 0.2, 35)], { imp: [[4, 9, null]], once: ONCE.SIDE, land: 10, fx: 'sand' }),
    [S.USPEC]: mv(24, [hb(2, 5, 0, 0.3, 1.25, 7, 12, 0.1, 85)], { imp: [[4, 2, 24]], helpless: true, once: ONCE.UP, land: 9, fx: 'sand' }),
    [S.DSPEC]: mv(60, [hb(9, 60, 0, -0.1, 0.9, 9, 8, 0.15, -70)], { imp: [[2, 0, 8]], dive: 9, pound: true, fx: 'sand' }),
    [S.DSMASH]: mv(27, [hb(6, 10, 1.6, 0.35, 1.0, 13, 13, 0.24, 25, { both: true })], { charge: 4 }),
    [S.UAIR]: mv(15, [hb(3, 8, 0.1, 2.45, 1.05, 7, 9, 0.11, 86)], { land: 4 }),
  },
  // Fluitketel: heavy and slow, shrugs off light blows during big moves.
  ketel: {
    [S.NSPEC]: mv(32, [hb(8, 22, 1.2, 1.2, 0.85, 2, 5, 0.03, 25, { x1: 3.8, every: 4 })], { fx: 'steam' }),
    [S.SSPEC]: mv(34, [hb(6, 13, 1.0, 1.0, 1.05, 14, 14, 0.22, 40)], { imp: [[6, 15, null], [14, 3, null]], armor: [3, 12], once: ONCE.SIDE, land: 12, fx: 'steam' }),
    [S.USPEC]: mv(26, [hb(6, 15, 0, -0.2, 1.15, 9, 10, 0.14, 75)], { imp: [[6, 2, 21]], helpless: true, once: ONCE.UP, land: 10, fx: 'steam' }),
    [S.DSPEC]: mv(40, [hb(16, 20, 0, 1.0, 2.1, 18, 16, 0.26, 50, { both: true })], { armor: [2, 15], fx: 'steam' }),
    [S.FSMASH]: mv(30, [hb(9, 12, 1.65, 1.1, 1.1, 17, 14, 0.3, 36)], { charge: 6, armor: [2, 8], imp: [[8, 4, null]] }),
    [S.USMASH]: mv(29, [hb(7, 12, 0.2, 2.7, 1.3, 16, 14, 0.27, 86)], { charge: 5, armor: [2, 7] }),
    [S.BAIR]: mv(20, [hb(5, 9, -1.35, 1.0, 0.95, 13, 12, 0.2, 145)], { land: 9 }),
  },
  // Bezem: long reach and a slow fall; flies far itself too.
  bezem: {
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
  // Schaar: rushes in, cuts quickly, hardly reaches.
  schaar: {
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
  // Gieter: keeps you away with water, floats.
  gieter: {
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
