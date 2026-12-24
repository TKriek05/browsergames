// Rammelrand: rules, the knockback formula, DI, stale moves, hit tests and the
// snapshot format.
//
// Snapshot body (one per living human, one shared by all the others):
//   u8 head: phase | slow << 2 | item << 3 | n(3) << 4 | shots << 7
//   item: u8 kind(3) | pad(3) << 3 | lit << 6
//   n × fighter: u16 slot(3) alive(1) act(6) t(6)        dead: act 0, t = ticks to go / 2
//        alive: u8 plat(3) safe(1) full(1) face(1) buff(2), u8 damage %
//               in hitstun or held: u8 hits in the combo so far
//               others: 3 bytes x(12) y(12) on 1/64
//               your own: x, y exact + everything the prediction needs (23 bytes more,
//               plus the rarely used parts: air dashes, wall jumps, glide, buff, peg, …)
//   shots: u8 count, count × record (new or changed shots, ends; brawl-shots.js);
//        with a slow section in PLAY: every live shot (none = there are none)
//   slow (once a second or on a change): u16 seconds left × 10, u8 stage | mode << 3,
//        n × [u8 slot | team << 3, u8 fighter(4) | lives(4) << 4, i8 score],
//        mode COURSE: the course part (readCourse in brawl-course.js)
// The stage clock is the tick in the snapshot header, and an attack follows
// from (action, tick) and the frame data: neither costs a byte.
import { ACT, MAX_FIGHTERS } from './brawl-fighters.js';
import { NONE, createFighter, q } from '../physics/brawl.js';
import { readShot, createShot } from './brawl-shots.js';
import { readCourse } from './brawl-course.js';

export const BRAWL = {
  MODE: { LIVES: 0, TIME: 1, TRAINING: 2, COURSE: 3 }, // COURSE: Parcours, see brawl-course.js
  PICK_S: 9, // first countdown: choose your fighter
  END_S: 4,
  LIVES_LIMIT_S: 420, // a match on lives never takes longer
  TRAINING_S: 900,
  BOTS_ONLY_S: 20, // only bots left: finish soon
  RESPAWN_T: 45, SAFE_T: 60, // ticks
  CREDIT_S: 6, // whoever hit you last within this time gets the point
  MAX_PCT: 255,
  MAX_BEHIND: 10, // ticks a fighter's own clock may lag before the server steps for it
  HAZARD_COOL: 30,
  STUN: 0.5, STUN_MIN: 4, STUN_MAX: 40, // hitstun ticks per unit of launch speed
  MAX_SPEED: 110,
  DI: 0.27, // tan(15°): how far holding a direction bends a launch
  RAGE: 1 / 1500, RAGE_CAP: 150, // your own damage adds up to +10% knockback
  ARMOR_KB: 32, // armour shrugs off launches slower than this
  HOLD_T: 34, HOLD_PCT: 0.35, HOLD_MAX: 100, MASH: 4, MASH_GAP: 3, // grabs: how long, what a press takes off, ticks between presses
};
// Stale moves: the more often a move hit in your last 9 hits, the less it does.
export const STALE = [1, 0.92, 0.85, 0.79, 0.74, 0.7, 0.67, 0.65, 0.63, 0.62];
export const STALE_N = 9;

export const ITEM = { NONE: 0, TAPE: 1, HAMMER: 2, WRAP: 3, BOMB: 4, STAR: 5 };
export const BUFF = { NONE: 0, HAMMER: 1, WRAP: 2, STAR: 3 };
export const ITEMS = {
  EVERY_S: 8, FIRST_S: 6, STAY_S: 12, R: 1.1,
  TAPE_HEAL: 35, BUFF_T: 240, STAR_T: 150,
  HAMMER_KB: 1.3, HAMMER_DMG: 1.2, WRAP_KB: 0.6,
  // Chance weights per kind; healing weighs more when the fighters are hurt.
  WEIGHT: [0, 26, 22, 22, 20, 8],
  BOMB_FUSE_S: 6, BOMB_LIT_S: 2, BOMB_R: 3.2, BOMB_DMG: 16, BOMB_KB: 15, BOMB_KG: 0.22,
};
export const ITEM_NAMES = ['', 'Plakband', 'Hamer', 'Bubbeltjesplastic', 'Bom', 'Ster'];

// Launch speed (units/s) of a hit on someone who now has `pct` damage.
export function knockback(h, pct, charge, weight, mult = 1) {
  const c = 1 + 0.35 * (charge / 30);
  return (h.kb + h.kg * pct) * c * (200 / (100 + weight)) * mult;
}
export const chargeDamage = (dmg, charge) => dmg * (1 + 0.4 * (charge / 30));
export const stunTicks = (speed) => Math.max(BRAWL.STUN_MIN, Math.min(BRAWL.STUN_MAX, Math.round(speed * BRAWL.STUN)));
export const rage = (pct) => 1 + Math.min(BRAWL.RAGE_CAP, pct) * BRAWL.RAGE;

// DI: the victim's stick bends the launch direction (ux, uy) by up to 15°,
// only with the part of the stick across the launch. Writes into out.
export function applyDI(ux, uy, ax, ay, out) {
  const len = Math.sqrt(ax * ax + ay * ay);
  if (len < 0.3) {
    out.ux = ux;
    out.uy = uy;
    return out;
  }
  const sx = ax / (len > 1 ? len : 1);
  const sy = -ay / (len > 1 ? len : 1); // stick y < 0 = up
  const across = sx * -uy + sy * ux; // the stick along the perpendicular (-uy, ux)
  const nx = ux + -uy * across * BRAWL.DI;
  const ny = uy + ux * across * BRAWL.DI;
  const n = Math.sqrt(nx * nx + ny * ny);
  out.ux = nx / n;
  out.uy = ny / n;
  return out;
}

// How much a move still does after the moves in `recent` (act ids, newest
// last; 0 = empty).
export function staleFactor(recent, act) {
  let n = 0;
  for (let i = 0; i < recent.length; i++) if (recent[i] === act) n++;
  return STALE[Math.min(STALE.length - 1, n)];
}

// The centre of hit circle h at action tick t (moving circles slide from x/y to x1/y1).
export function hitCentre(h, t, out) {
  const span = h.f1 - h.f0 - 1;
  const u = span > 0 ? Math.max(0, Math.min(1, (t - h.f0) / span)) : 0;
  out.x = h.x1 === undefined ? h.x : h.x + (h.x1 - h.x) * u;
  out.y = h.y1 === undefined ? h.y : h.y + (h.y1 - h.y) * u;
  return out;
}
const hc = { x: 0, y: 0 };

// Hit circle h of an attacker (feet at ax, ay, facing dir, at action tick t)
// against a body (feet at bx, by).
export function circleHits(h, t, ax, ay, dir, bx, by, F) {
  hitCentre(h, t, hc);
  if (touches(ax + dir * hc.x, ay + hc.y, h.r, bx, by, F)) return true;
  return !!h.both && touches(ax - dir * hc.x, ay + hc.y, h.r, bx, by, F);
}
function touches(cx, cy, r, bx, by, F) {
  const nx = cx < bx - F.w ? bx - F.w : cx > bx + F.w ? bx + F.w : cx;
  const ny = cy < by ? by : cy > by + F.h ? by + F.h : cy;
  const dx = nx - cx;
  const dy = ny - cy;
  return dx * dx + dy * dy <= r * r;
}
// Is hit circle h active at tick t, and does it hit again now (every n ticks)?
export const hitActive = (h, t) => t >= h.f0 && t < h.f1;
export const hitFresh = (h, t) => t === h.f0 || (h.every !== undefined && (t - h.f0) % h.every === 0);

// The view time rides along in the input's aim field, as an integer modulo
// 65535 ms (encodeInput keeps any k in -32767..32767 exactly).
const MOD = 65535;
export function viewToAim(ms) {
  const k = ((Math.round(ms) % MOD) + MOD) % MOD;
  return ((k - 32767) * Math.PI) / 32767;
}
export function aimToView(aim, now) {
  const k = Math.round((aim / Math.PI) * 32767) + 32767;
  const back = (((Math.round(now) - k) % MOD) + MOD) % MOD;
  return back > MOD / 2 ? now : now - back; // slightly in the future = now
}

// --- Snapshot -----------------------------------------------------------------------
const Y0 = -20;
const u12 = (v) => (v < 0 ? 0 : v > 4095 ? 4095 : v);
const hasCombo = (act) => act === ACT.HURT || act === ACT.HELD;

// e: server entity { player, alive, respawn, s, pct, safe, buff, combo }; ack ≥ 0: full state.
export function writeFighter(w, e, tick, ack) {
  const s = e.s;
  const act = e.alive ? s.act : 0;
  const t = e.alive ? s.t : Math.min(63, e.respawn >> 1);
  w.u16(e.player.slot | (e.alive ? 8 : 0) | (act << 4) | (t << 10));
  if (!e.alive) return;
  const full = ack >= 0;
  w.u8(s.plat | (e.safe > 0 ? 8 : 0) | (full ? 16 : 0) | (s.face > 0 ? 32 : 0) | (e.buff << 6));
  w.u8(Math.min(BRAWL.MAX_PCT, Math.round(e.pct)));
  if (hasCombo(act)) w.u8(Math.min(255, e.combo));
  if (!full) {
    const x = u12(Math.round((s.x + 32) * 64));
    const y = u12(Math.round((s.y - Y0) * 64));
    w.u8(x & 255).u8((x >> 8) | ((y & 15) << 4)).u8(y >> 4);
    return;
  }
  w.i16(Math.round(s.x * 256)).i16(Math.round(s.y * 256)).i16(Math.round(s.vx * 256)).i16(Math.round(s.vy * 256));
  w.u16(ack & 0xffff).i8(Math.max(-127, Math.min(127, s.k - tick)));
  w.u8(s.stun).u8(s.shield).u8(s.hold);
  w.u8(s.cool | (s.coy << 6)).u8(s.prev | (s.jb << 6));
  w.u8(s.jumps | (s.once << 2) | (s.fast << 6) | (s.hit << 7));
  w.u8(s.hb | (s.hbt << 3)).u8(s.ch | (s.drop << 5)).u8(s.tb | (s.tl << 3));
  w.u8(s.ll).u8((s.tap + 8) | ((s.pax + 1) << 4));
  // The rarely used parts: a mask, then only what is not zero.
  const a = s.ad | (s.wj << 2) | (s.bk << 4) | (s.hk << 6);
  const ws = s.wc + 3 + (s.st << 3);
  const mask = (a ? 1 : 0) | (s.gl ? 2 : 0) | (s.cl ? 4 : 0) | (s.bt ? 8 : 0) | (ws !== 3 ? 16 : 0);
  w.u8(mask);
  if (a) w.u8(a);
  if (s.gl) w.u8(Math.min(255, s.gl));
  if (s.cl) w.u8(Math.min(255, s.cl));
  if (s.bt) w.u8(s.bt);
  if (ws !== 3) w.u8(ws);
  if (s.hk) w.i16(Math.round(s.hx * 256)).i16(Math.round(s.hy * 256));
}

export function readFighter(r, tick) {
  const a = r.u16();
  const e = {
    slot: a & 7, alive: (a & 8) !== 0, act: (a >> 4) & 63, t: a >> 10, x: 0, y: 0, face: 1,
    plat: NONE, safe: false, buff: 0, pct: 0, combo: 0, full: null, ack: 0,
  };
  if (!e.alive) return e;
  const b = r.u8();
  e.plat = b & 7;
  e.safe = (b & 8) !== 0;
  e.face = b & 32 ? 1 : -1;
  e.buff = b >> 6;
  e.pct = r.u8();
  if (hasCombo(e.act)) e.combo = r.u8();
  if (!(b & 16)) {
    const b0 = r.u8();
    const b1 = r.u8();
    e.x = (b0 | ((b1 & 15) << 8)) / 64 - 32;
    e.y = ((b1 >> 4) | (r.u8() << 4)) / 64 + Y0;
    return e;
  }
  const s = createFighter();
  s.x = q(r.i16() / 256);
  s.y = q(r.i16() / 256);
  s.vx = q(r.i16() / 256);
  s.vy = q(r.i16() / 256);
  e.ack = r.u16();
  s.k = tick + r.i8();
  s.stun = r.u8();
  s.shield = r.u8();
  s.hold = r.u8();
  let c = r.u8();
  s.cool = c & 63;
  s.coy = c >> 6;
  c = r.u8();
  s.prev = c & 63;
  s.jb = c >> 6;
  c = r.u8();
  s.jumps = c & 3;
  s.once = (c >> 2) & 15;
  s.fast = (c >> 6) & 1;
  s.hit = c >> 7;
  c = r.u8();
  s.hb = c & 7;
  s.hbt = c >> 3;
  c = r.u8();
  s.ch = c & 31;
  s.drop = c >> 5;
  c = r.u8();
  s.tb = c & 7;
  s.tl = c >> 3;
  s.ll = r.u8();
  c = r.u8();
  s.tap = (c & 15) - 8;
  s.pax = (c >> 4) - 1;
  const mask = r.u8();
  c = mask & 1 ? r.u8() : 0;
  s.ad = c & 3;
  s.wj = (c >> 2) & 3;
  s.bk = (c >> 4) & 3;
  s.hk = (c >> 6) & 1;
  s.gl = mask & 2 ? r.u8() : 0;
  s.cl = mask & 4 ? r.u8() : 0;
  s.bt = mask & 8 ? r.u8() : 0;
  c = mask & 16 ? r.u8() : 3;
  s.wc = (c & 7) - 3;
  s.st = c >> 3;
  if (s.hk) {
    s.hx = q(r.i16() / 256);
    s.hy = q(r.i16() / 256);
  }
  s.act = e.act;
  s.t = e.t;
  s.face = e.face;
  s.plat = e.plat;
  e.x = s.x;
  e.y = s.y;
  e.full = s;
  return e;
}

// Decodes a whole snapshot body: { time, tick, phase, item, ents, shots, ended, slow }.
// shots: new or changed shots (state at this tick); ended: ids that are gone.
export function readSnapshot(r, tick, time) {
  const head = r.u8();
  const L = { time, tick, phase: head & 3, item: null, ents: [], shots: [], ended: [], slow: null };
  if (head & 8) {
    const it = r.u8();
    L.item = { kind: it & 7, pad: (it >> 3) & 7, lit: (it & 64) !== 0 };
  }
  const n = (head >> 4) & 7;
  for (let i = 0; i < n; i++) L.ents.push(readFighter(r, tick));
  if (head & 128) {
    const count = r.u8();
    for (let i = 0; i < count; i++) {
      const sh = createShot();
      if (readShot(r, sh)) L.shots.push(sh);
      else L.ended.push(sh.id);
    }
  }
  if (head & 4) {
    const left = r.u16() / 10;
    const m = r.u8();
    L.slow = { left, stage: m & 7, mode: (m >> 3) & 3, rows: [] };
    for (let i = 0; i < n; i++) {
      const a = r.u8();
      const b = r.u8();
      L.slow.rows.push({ slot: a & 7, team: (a >> 3) & 3, fighter: Math.min(MAX_FIGHTERS - 1, b & 15), lives: b >> 4, score: r.i8() });
    }
    if (L.slow.mode === BRAWL.MODE.COURSE) L.slow.course = readCourse(r, n);
  }
  return L;
}
