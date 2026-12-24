// Checks one Rammelrand fighter file (the default export of
// shared/games/brawl-roster/<id>.js) against the format of docs/brawl-roster.md.
// Returns a list of problems (empty = fine). Used by brawl-roster.test.js.
import { ACT, ONCE, SPECIALS, isAerial, isThrow } from '../shared/games/brawl-moves.js';
import {
  STAT_DEFAULTS, STAT_RANGE, MOVE_KEYS, HIT_KEYS, SHOT_KEYS, LUCK_KEYS, SHOT_KINDS, SELF_KINDS, SHOT_MAX_EACH,
} from '../shared/games/brawl-effects.js';

const TOP = new Set(['id', 'name', 'line', 'stats', 'scale', 'moves', 'bot']);
const SCALE = { reach: [0.6, 1.6], power: [0.6, 1.5], slow: [-3, 3], heavy: [-3, 3], land: [-4, 6] };
const BOT = new Set(['prefer', 'routes']);
const OWN_ACTS = new Set(Object.values(ACT).filter((a) => a >= ACT.POUND));
const ONCE_BITS = new Set(Object.values(ONCE));
const int = (v) => Number.isInteger(v);
const num = (v) => typeof v === 'number' && Number.isFinite(v);

export function checkFighterFile(def, file = def?.id) {
  const bad = [];
  const say = (msg) => bad.push(`${file}: ${msg}`);
  if (!def || typeof def !== 'object') return [`${file}: no default export`];
  for (const k of Object.keys(def)) if (!TOP.has(k)) say(`unknown key ${k}`);
  if (typeof def.id !== 'string' || !/^[a-z]+$/.test(def.id)) say('id: lower case letters only');
  if (typeof def.name !== 'string' || !def.name || def.name.length > 14) say('name: 1 to 14 characters');
  if (typeof def.line !== 'string' || def.line.length > 34) say('line: a short line (≤ 34 characters)');
  for (const [k, v] of Object.entries(def.stats ?? {})) {
    if (!(k in STAT_DEFAULTS)) say(`stats: unknown ${k}`);
    else if (k === 'wallJumpV') {
      if (!Array.isArray(v) || v.length !== 2 || !v.every(num)) say('stats.wallJumpV: [vx, vy]');
    } else if (k === 'dashAgain') {
      if (typeof v !== 'boolean') say('stats.dashAgain: true or false');
    } else if (!num(v) || v < STAT_RANGE[k][0] || v > STAT_RANGE[k][1]) say(`stats.${k}: ${v} not in ${STAT_RANGE[k]}`);
  }
  if (def.stats?.airJumps !== undefined && !int(def.stats.airJumps)) say('stats.airJumps: a whole number');
  for (const [k, v] of Object.entries(def.scale ?? {})) {
    if (!(k in SCALE)) say(`scale: unknown ${k}`);
    else if (!num(v) || v < SCALE[k][0] || v > SCALE[k][1]) say(`scale.${k}: ${v} not in ${SCALE[k]}`);
  }
  const moves = def.moves ?? {};
  if (typeof moves !== 'object') return [...bad, `${file}: moves missing`];
  const specials = Object.keys(moves).map(Number).filter((a) => SPECIALS.includes(a));
  if (specials.length !== 4) say(`needs exactly its 4 specials (has ${specials.length})`);
  for (const [key, m] of Object.entries(moves)) {
    const act = Number(key);
    if (!OWN_ACTS.has(act)) say(`moves: ${key} is not an attack id`);
    else checkMove(act, m, (msg) => say(`act ${act}: ${msg}`));
  }
  const up = moves[ACT.USPEC];
  if (up && !(up.imp?.some(([, , vy]) => vy !== null && vy > 12) || (up.tele && up.tele.d >= 4) || up.zip)) say('up special must recover (rise, teleport or zip)');
  for (const k of Object.keys(def.bot ?? {})) if (!BOT.has(k)) say(`bot: unknown ${k}`);
  for (const [k, v] of Object.entries(def.bot?.prefer ?? {})) {
    if (!OWN_ACTS.has(Number(k)) || !num(v) || Math.abs(v) > 3) say(`bot.prefer.${k}: an attack id with a bonus within ±3`);
  }
  for (const [k, list] of Object.entries(def.bot?.routes ?? {})) {
    if (!OWN_ACTS.has(Number(k)) || !Array.isArray(list)) say(`bot.routes.${k}: an attack id with a list`);
    else for (const r of list) if (!Array.isArray(r) || !OWN_ACTS.has(r[0]) || (r[1] !== 0 && r[1] !== 1)) say(`bot.routes.${k}: [act, 0 | 1]`);
  }
  return bad;
}

function win(w, total) {
  return Array.isArray(w) && w.length === 2 && int(w[0]) && int(w[1]) && w[0] >= 0 && w[0] < w[1] && w[1] <= total;
}

function checkMove(act, m, say) {
  if (!m || typeof m !== 'object') return say('not a move');
  for (const k of Object.keys(m)) if (!MOVE_KEYS.has(k)) say(`unknown key ${k}`);
  const T = m.total;
  if (!int(T) || T < 1 || T > 63) return say('total: 1..63 ticks (6 bits on the wire)');
  if (!Array.isArray(m.hits)) return say('hits: a list');
  const utility = !!(m.buff || m.hook || m.zip || m.tele || m.reflect || m.counter || m.shot || m.field);
  if (!m.hits.length && !utility) say('no hit circles and no effect');
  for (const h of m.hits) {
    for (const k of Object.keys(h)) if (!HIT_KEYS.has(k)) say(`hit: unknown key ${k}`);
    if (!int(h.f0) || !int(h.f1) || h.f0 < 0 || h.f0 >= h.f1 || h.f1 > T) say(`hit window ${h.f0}..${h.f1} not within 0..${T}`);
    if (!(h.r > 0) || !(h.kb >= 0) || !(h.kg >= 0) || !num(h.ang) || !num(h.x) || !num(h.y)) say('hit: x, y, r > 0, kb ≥ 0, kg ≥ 0, ang');
    if (!h.grab && !h.cmd && !(h.dmg > 0)) say('hit: damage > 0 (or a grab)');
    if (h.every !== undefined && !(int(h.every) && h.every >= 2 && h.every < h.f1 - h.f0)) say('hit.every: 2.. and shorter than the window');
    if (h.burn !== undefined && !(Array.isArray(h.burn) && h.burn.length === 3 && h.burn.every((v) => v > 0) && int(h.burn[0]) && int(h.burn[1]))) say('hit.burn: [times, every n ticks, damage]');
    if (h.cmd && !m.cmdHit) say('a cmd circle needs cmdHit');
  }
  for (const k of ['cancel', 'jc', 'dc', 'iasa', 'charge', 'dive', 'land']) if (m[k] !== undefined && !(int(m[k]) && m[k] >= 0 && (k === 'land' || m[k] < T))) say(`${k}: a tick within the move`);
  for (const k of ['float', 'armor', 'counter', 'intang', 'reflect']) if (m[k] !== undefined && !win(m[k], T)) say(`${k}: [from, to] within the move`);
  if (m.imp && !m.imp.every(([t, vx, vy]) => int(t) && t >= 0 && t < T && (vx === null || num(vx)) && (vy === null || num(vy)))) say('imp: [[tick, vx|null, vy|null], …]');
  if (m.chain && !(OWN_ACTS.has(m.chain[0]) && int(m.chain[1]) && m.chain[1] < T)) say('chain: [act, tick within the move]');
  if (m.once !== undefined && !ONCE_BITS.has(m.once)) say('once: one of ONCE');
  if (isAerial(act) && !(m.land >= 2)) say('aerials need landing lag ≥ 2');
  if (isThrow(act) && m.hits.filter((h) => h.throw).length !== 1) say('a throw lets go once');
  if (m.counter && m.hits.length && m.counter[1] > m.hits[0].f0) say('the counter strikes after its window');
  if (m.charge !== undefined && m.hits.length && !(m.charge < m.hits[0].f0)) say('charges before it hits');
  const at = (k, e) => (e && !(int(e.at) && e.at >= 0 && e.at < T) ? say(`${k}.at: a tick within the move`) : undefined);
  if (m.shot) {
    const P = m.shot;
    at('shot', P);
    for (const k of Object.keys(P)) if (!SHOT_KEYS.has(k)) say(`shot: unknown key ${k}`);
    if (!SHOT_KINDS.includes(P.kind) || P.kind === 'hook') say(`shot.kind: ${SHOT_KINDS.slice(0, 5).join(', ')}`);
    if (P.max !== undefined && !(int(P.max) && P.max >= 1 && P.max <= SHOT_MAX_EACH)) say(`shot.max: 1..${SHOT_MAX_EACH}`);
    if (P.life !== undefined && !(int(P.life) && P.life >= 1 && P.life <= 255)) say('shot.life: 1..255 ticks');
    if (P.bounces !== undefined && !(int(P.bounces) && P.bounces >= 0 && P.bounces <= 3)) say('shot.bounces: 0..3');
    if (P.r !== undefined && !(P.r > 0 && P.r < 3)) say('shot.r: 0..3');
    if (!(P.dmg > 0) && P.kind !== 'snare') say('shot.dmg > 0');
    if (m.charge !== undefined && !(P.at > m.charge)) say('shot.at comes after the charge');
    if (Math.abs(P.x ?? 1) > 4 || Math.abs(P.y ?? 1) > 4) say('shot.x/y: within 4 units of the feet');
  }
  if (m.store && (m.charge === undefined || !SPECIALS.includes(act))) say('store: only on a special that charges');
  if (m.rapid && !(Array.isArray(m.rapid) && m.rapid.length === 3 && int(m.rapid[0]) && m.rapid[0] < m.rapid[1] && m.rapid[1] < T && m.rapid[2] >= 1 && m.rapid[2] <= 31)) say('rapid: [from, to, times ≤ 31]');
  if (m.tele) {
    at('tele', m.tele);
    if (!(m.tele.d > 0 && m.tele.d <= 12)) say('tele.d: 0..12 units');
  }
  if (m.hook) {
    at('hook', m.hook);
    if (!num(m.hook.x) || !num(m.hook.y)) say('hook: x and y');
  }
  if (m.zip) {
    at('zip', m.zip);
    if (!(m.zip.v > 0 && m.zip.v <= 40)) say('zip.v: 0..40');
  }
  if (m.buff) {
    at('buff', m.buff);
    if (!SELF_KINDS.includes(m.buff.kind) || !m.buff.kind) say('buff.kind: speed, power or shield');
    if (!(int(m.buff.t) && m.buff.t >= 1 && m.buff.t <= 255)) say('buff.t: 1..255 ticks');
    if (!(m.buff.mul > 0 && m.buff.mul < 3)) say('buff.mul: 0..3');
  }
  if (m.field && !(win([m.field.f0, m.field.f1], T) && m.field.r > 0 && m.field.r <= 8 && num(m.field.force) && m.field.force !== 0)) say('field: { f0, f1, r ≤ 8, force ≠ 0 }');
  if (m.luck) {
    if (!Array.isArray(m.luck) || !m.luck.length) say('luck: a list of outcomes');
    else for (const l of m.luck) {
      for (const k of Object.keys(l)) if (!LUCK_KEYS.has(k)) say(`luck: unknown key ${k}`);
      if (!(l.w > 0)) say('luck.w > 0');
    }
  }
  if (m.cmdHit) {
    at('cmdHit', m.cmdHit);
    if (!m.hits.some((h) => h.cmd)) say('cmdHit needs a hit circle with cmd');
    if (!(m.cmdHit.dmg > 0) || !(m.cmdHit.kb >= 0) || !num(m.cmdHit.ang)) say('cmdHit: dmg, kb, kg, ang');
  }
  return undefined;
}
