// Rammelrand: turns a fighter file (shared/games/brawl-roster/<id>.js) into the
// fighter the physics, server and bots use: stats with their defaults, the
// shared normals (brawl-moves.js) scaled to its reach, power and speed, its
// own moves on top, and per move the derived bits (launch directions, reach
// box for the bots, shot defaults).
//
// scale: reach/power multiply the normals; slow = extra ticks on smashes,
// heavy = extra ticks on tilts and aerials; land = change of landing lag.
import { ACT, NORMALS, hitDir, isSmash, isAerial } from './brawl-moves.js';
import { STAT_DEFAULTS, SHOT_DEFAULTS, SHOT_KINDS, SELF_KINDS, SHOT } from './brawl-effects.js';

const SCALE_DEFAULTS = { reach: 1, power: 1, slow: 0, heavy: 0, land: 0 };
const shiftHit = (h, d) => ({ ...h, f0: Math.max(0, h.f0 + d), f1: Math.max(1, h.f1 + d) });

// A shared normal, fitted to fighter f (stats + scale).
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
  const out = { ...m, act, hits: Object.freeze(hits) };
  if (m.shot) out.shot = Object.freeze({ ...SHOT_DEFAULTS, ...m.shot, k: SHOT_KINDS.indexOf(m.shot.kind), ...hitDir({ ang: m.shot.ang ?? 0 }) });
  if (m.hook) out.peg = Object.freeze({ ...SHOT_DEFAULTS, kind: 'hook', k: SHOT.HOOK, ux: 1, uy: 0 });
  if (m.cmdHit) out.cmdHit = Object.freeze({ ...m.cmdHit, ...hitDir(m.cmdHit) });
  if (m.buff) out.buff = Object.freeze({ ...m.buff, k: SELF_KINDS.indexOf(m.buff.kind) });
  out.reach = reachOf(hits, out.shot);
  return Object.freeze(out);
}

// The box all hit circles of a move cover (x forward), and the first active
// tick: the bots plan with it. A shot reaches as far as it flies (at most 14).
function reachOf(hits, shot) {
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
  if (shot && shot.kind !== 'hook') {
    const far = Math.min(14, shot.x + Math.abs(shot.vx) * shot.life / 30);
    r.x0 = Math.min(r.x0, shot.x - shot.r);
    r.x1 = Math.max(r.x1, far + shot.r);
    r.y0 = Math.min(r.y0, shot.y - shot.r - (shot.grav ? 2.5 : 0));
    r.y1 = Math.max(r.y1, shot.y + shot.r + (shot.vy > 0 ? 2 : 0));
    r.start = Math.min(r.start, shot.at);
  }
  if (r.start === Infinity) r.start = 0;
  if (r.x0 === Infinity) r.x0 = r.x1 = r.y0 = r.y1 = 0; // reaches nothing (a buff, a peg, …)
  return Object.freeze(r);
}

// What a buff does per kind (1 = nothing): [_, speed, power, shield].
function buffMul(moves) {
  const out = [1, 1, 1, 1];
  for (const m of moves) if (m && m.buff) out[m.buff.k] = m.buff.mul;
  return Object.freeze(out);
}

// def: the default export of a fighter file; index: its place in the roster.
export function buildFighter(def, index) {
  const stats = { ...STAT_DEFAULTS, ...def.stats };
  const scale = { ...SCALE_DEFAULTS, ...def.scale };
  const f = { ...stats, ...scale };
  const moves = [];
  for (const [key, b] of Object.entries(NORMALS)) moves[Number(key)] = seal(Number(key), scaled(Number(key), b, f));
  for (const [key, m] of Object.entries(def.moves)) moves[Number(key)] = seal(Number(key), m);
  Object.freeze(moves);
  return Object.freeze({
    ...f, id: def.id, name: def.name, line: def.line, index, moves, buffMul: buffMul(moves),
    bot: Object.freeze({ prefer: {}, routes: {}, ...def.bot }),
  });
}
