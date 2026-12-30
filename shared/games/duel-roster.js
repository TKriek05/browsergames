// Kermisknokkers roster: ten fairground characters. The order is the number
// on the wire (4 bits would do, a u8 is sent): only ever add at the end.
//
// stats (all optional, defaults in STAT_DEFAULTS in duel.js):
//   hp     life (90–110)
//   walk   walking speed (units/tick), jump/jx: jump speed up / sideways
//   reach  length of the normal attacks (×), power: their damage (×)
//   speed  ticks added to startup and recovery of the normals (−1 = quicker)
// move: the special's name (shown on the card).
// special: one per fighter, see SPECIAL_KINDS in duel.js for the fields.
//
// No imports here (duel.js imports this file): hit levels are numbers.
const MID = 0;

export const ROSTER = [
  {
    id: 'ringo', name: 'Ringo Ringwerper', move: 'Werpring', line: 'Gooit ringen, recht en snel',
    stats: { hp: 100 },
    special: { kind: 'shot', s: 12, r: 16, cd: 42, shot: { vx: 0.28, life: 40, y: 1.2, w: 0.35, h: 0.3, dmg: 9, hs: 14, bs: 10, lvl: MID } },
  },
  {
    id: 'kees', name: 'Kees Kanonskogel', move: 'Kanonsprong', line: 'Stormt door klappen heen',
    stats: { hp: 100, walk: 0.095, jump: 0.34, power: 1.05 },
    special: {
      kind: 'rush', s: 8, a: 8, r: 18, cd: 75, vx: 0.34, armor: [3, 14],
      hit: { x0: 0.1, x1: 0.9, y0: 0.3, y1: 1.6, dmg: 12, kd: true, push: 0.2, bs: 14, chip: 2 },
    },
  },
  {
    id: 'zwier', name: 'Zwier Zweefmolen', move: 'Draaimolen', line: 'Draait omhoog, niets raakt hem',
    stats: { hp: 100, walk: 0.12, jump: 0.38, power: 1.05 },
    special: {
      kind: 'rise', s: 3, a: 10, cd: 30, vy: 0.48, vx: 0.08, inv: [0, 9], land: 12,
      hit: { x0: -0.3, x1: 1.0, y0: 0.4, y1: 2.2, dmg: 13, kd: true, bs: 12, chip: 1 },
    },
  },
  {
    id: 'mirella', name: 'Madame Mirella', move: 'Glazen bol', line: 'Ziet je klap aankomen',
    stats: { hp: 95 },
    special: { kind: 'counter', win: [4, 16], r: 22, cd: 60, dmg: 12 },
  },
  {
    id: 'gerrit', name: 'Gerrit Grijper', move: 'Grijpklauw', line: 'Lange klauw, door je blok heen',
    stats: { hp: 95 },
    special: {
      kind: 'grab', s: 10, a: 3, r: 26, cd: 100,
      hit: { x0: 0.2, x1: 1.6, y0: 0.4, y1: 1.6, dmg: 10, kd: true, unblock: true, push: 0.2 },
    },
  },
  {
    id: 'suus', name: 'Suus Suikerspin', move: 'Plakwolk', line: 'Plakwolk: jij wordt traag',
    stats: { hp: 100, walk: 0.12, power: 0.95 },
    special: { kind: 'shot', s: 14, r: 16, cd: 60, shot: { vx: 0.12, life: 80, y: 1.1, w: 0.55, h: 0.5, dmg: 6, hs: 16, bs: 10, lvl: MID, chip: 0, slow: 120 } },
  },
  {
    id: 'goos', name: 'Goos Goochelaar', move: 'Verdwijntruc', line: 'Weg … en ineens achter je',
    stats: { hp: 100 },
    special: { kind: 'tele', s: 9, r: 6, cd: 30, d: 1.2, inv: [2, 12] },
  },
  {
    id: 'oma', name: 'Oma Oliebol', move: 'Oliebol', line: 'Eet een oliebol en knapt op',
    stats: { hp: 105, walk: 0.095, power: 1.05 },
    special: { kind: 'heal', s: 34, r: 10, cd: 330, heal: 16 },
  },
  {
    id: 'vonk', name: 'Vonk Vuurpijl', move: 'Vuurpijl', line: 'Vuurpijl in een boog: knal!',
    stats: { hp: 100 },
    special: {
      kind: 'shot', s: 13, r: 17, cd: 50,
      shot: { vx: 0.17, vy: 0.34, grav: 0.022, life: 90, y: 1.4, w: 0.3, h: 0.3, area: 1.3, dmg: 11, kd: true, bs: 12, lvl: MID },
    },
  },
  {
    id: 'henk', name: 'Henk Hamer', move: 'Mokerslag', line: 'Laadt op; vol gaat door je blok',
    stats: { hp: 105, walk: 0.1, power: 1.1 },
    special: {
      kind: 'charge', max: 30, s: 5, a: 3, r: 16, cd: 20, dmgFull: 24,
      hit: { x0: 0.2, x1: 1.5, y0: 0.6, y1: 1.8, dmg: 13, hs: 18, bs: 14, chip: 2 },
    },
  },
];
