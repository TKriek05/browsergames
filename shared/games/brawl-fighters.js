// Rammelrand fighters: six things from the junk shelf. Each gets the shared
// normals (brawl-moves.js) scaled to its own reach, power and speed, plus its
// own specials and a few normals of its own (brawl-specials.js).
//
// reach/power multiply the normals; slow = extra ticks on smashes, heavy =
// extra ticks on tilts and aerials; land = change of landing lag.
import { ACT, NORMALS, hitDir, isSmash, isAerial } from './brawl-moves.js';
import { OWN } from './brawl-specials.js';

export { ACT, isAttack, isSmash, isAerial, isSpecial, isThrow } from './brawl-moves.js';

const SPECS = [
  { id: 'wekker', name: 'Wekker', line: 'Snel en licht, drie sprongen, combo\'s', weight: 84, run: 11.5, air: 10, jump: 18.5, jump2: 17, airJumps: 2, grav: 1.5, w: 0.6, h: 1.9, reach: 0.95, power: 0.88, slow: -1, heavy: 0, land: -1 },
  { id: 'kabouter', name: 'Kabouter', line: 'Doet alles redelijk, met een schep', weight: 100, run: 9.8, air: 9, jump: 18, jump2: 17, airJumps: 1, grav: 1.5, w: 0.6, h: 2.1, reach: 1.08, power: 1, slow: 0, heavy: 0, land: 0 },
  { id: 'ketel', name: 'Fluitketel', line: 'Zwaar en traag, slaat hard, pantser', weight: 128, run: 8, air: 7.8, jump: 19, jump2: 18, airJumps: 1, grav: 1.6, w: 0.8, h: 1.9, reach: 1.05, power: 1.2, slow: 1, heavy: 1, land: 2 },
  { id: 'bezem', name: 'Bezem', line: 'Ver bereik, zweeft, vliegt snel weg', weight: 80, run: 9.2, air: 9.8, jump: 17, jump2: 16, airJumps: 1, grav: 1.25, w: 0.5, h: 2.4, reach: 1.28, power: 0.96, slow: 0, heavy: 0, land: 0 },
  { id: 'schaar', name: 'Schaar', line: 'Razendsnel dichtbij, kort bereik', weight: 78, run: 12.2, air: 10.4, jump: 19.5, jump2: 17.5, airJumps: 1, grav: 1.6, w: 0.5, h: 2.0, reach: 0.86, power: 0.92, slow: -1, heavy: -1, land: -1 },
  { id: 'gieter', name: 'Gieter', line: 'Houdt je op afstand met water', weight: 96, run: 8.8, air: 9.2, jump: 17.5, jump2: 16.5, airJumps: 1, grav: 1.35, w: 0.7, h: 1.95, reach: 1.12, power: 0.98, slow: 0, heavy: 0, land: 0 },
];

const shiftHit = (h, d) => ({ ...h, f0: Math.max(0, h.f0 + d), f1: Math.max(1, h.f1 + d) });

// A shared normal, fitted to fighter f.
function scaled(act, b, f) {
  const d = isSmash(act) ? f.slow : act >= ACT.FTILT || isAerial(act) ? f.heavy : 0;
  const m = { ...b, total: b.total + d * 2 };
  if (b.charge !== undefined) m.charge = Math.max(1, b.charge + d);
  if (b.cancel !== undefined) m.cancel = b.cancel + d;
  if (b.jc !== undefined) m.jc = b.jc + d;
  if (b.dc !== undefined) m.dc = b.dc + d;
  if (b.iasa !== undefined) m.iasa = b.iasa + d;
  if (b.land !== undefined) m.land = Math.max(2, b.land + f.land);
  if (b.imp) m.imp = b.imp.map(([t, vx, vy]) => [t + d, vx, vy]);
  m.hits = b.hits.map((h) => {
    const s = shiftHit(h, d);
    s.x = h.x * f.reach;
    if (h.x1 !== undefined) s.x1 = h.x1 * f.reach;
    s.y = h.y * (f.h / 2.1);
    if (h.y1 !== undefined) s.y1 = h.y1 * (f.h / 2.1);
    s.r = h.r * (0.5 + f.reach / 2);
    s.dmg = Math.round(h.dmg * f.power * 10) / 10;
    s.kg = h.kg * (0.5 + f.power / 2);
    return s;
  });
  return m;
}

function seal(act, m) {
  const hits = m.hits.map((h) => Object.freeze({ ...h, ...hitDir(h) }));
  return Object.freeze({ ...m, act, hits: Object.freeze(hits), reach: reachOf(hits) });
}

// The box all hit circles of a move cover (x forward), and the first active
// tick: the bots plan with it.
function reachOf(hits) {
  const r = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, start: Infinity };
  for (const h of hits) {
    if (h.grab === undefined && h.throw) continue;
    for (const [x, y] of [[h.x, h.y], [h.x1 ?? h.x, h.y1 ?? h.y]]) {
      r.x0 = Math.min(r.x0, x - h.r, h.both ? -x - h.r : Infinity);
      r.x1 = Math.max(r.x1, x + h.r, h.both ? -x + h.r : -Infinity);
      r.y0 = Math.min(r.y0, y - h.r);
      r.y1 = Math.max(r.y1, y + h.r);
    }
    r.start = Math.min(r.start, h.f0);
  }
  return Object.freeze(r);
}

function buildMoves(f) {
  const moves = [];
  for (const [key, b] of Object.entries(NORMALS)) moves[Number(key)] = seal(Number(key), scaled(Number(key), b, f));
  for (const [key, m] of Object.entries(OWN[f.id])) moves[Number(key)] = seal(Number(key), m);
  return Object.freeze(moves);
}

export const FIGHTERS = Object.freeze(SPECS.map((f, i) => Object.freeze({ ...f, index: i, moves: buildMoves(f) })));
