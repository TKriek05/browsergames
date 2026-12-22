// Rammelrand: rules, the knockback formula, hit tests and the snapshot format.
//
// Snapshot body (one per living human, one shared by all the others):
//   u8 head: phase | slow << 2 | item << 3 | n << 4
//   item: u8 kind | pad << 4
//   n × fighter: u16 slot(3) alive(1) face(1) act(5) t(6)      dead: t = ticks to go / 2
//        alive: u8 plat(3) safe(1) strong(1) armour(1) full(1), u8 damage %
//               others: 3 bytes x(12) y(12) on 1/64
//               your own: x, y exact + everything the prediction needs (18 bytes more)
//   slow (once a second or on a change): u16 seconds left × 10, u8 stage | mode << 2,
//        n × [u8 slot | fighter << 3 | team << 5, u8 lives, i8 score]
// The stage clock is the tick in the snapshot header, so it costs nothing.
import { FIGHTERS } from './brawl-fighters.js';
import { NONE, createFighter, q } from '../physics/brawl.js';

export const BRAWL = {
  MODE: { LIVES: 0, TIME: 1 },
  PICK_S: 9, // first countdown: choose your fighter
  END_S: 4,
  LIVES_LIMIT_S: 420, // a match on lives never takes longer
  BOTS_ONLY_S: 20, // only bots left: finish soon
  RESPAWN_T: 45, SAFE_T: 60, // ticks
  CREDIT_S: 6, // whoever hit you last within this time gets the point
  MAX_PCT: 255,
  MAX_BEHIND: 10, // ticks a fighter's own clock may lag before the server steps for it
  HAZARD_COOL: 30,
};
export const ITEM = { NONE: 0, TAPE: 1, SPRING: 2, WRAP: 3 };
export const ITEMS = {
  EVERY_S: 9, FIRST_S: 6, STAY_S: 12, R: 1.1,
  TAPE_HEAL: 35, BUFF_T: 240, SPRING_KB: 1.3, WRAP_KB: 0.6,
};
export const ITEM_NAMES = ['', 'Plakband', 'Springveer', 'Bubbeltjesplastic'];

// Launch speed (units/s) of a hit on someone who now has `pct` damage.
export function knockback(move, pct, charge, weight) {
  const c = 1 + 0.35 * (charge / 30);
  return (move.base + move.grow * pct) * c * (200 / (100 + weight));
}
export const chargeDamage = (dmg, charge) => dmg * (1 + 0.4 * (charge / 30));
export const stunTicks = (speed) => Math.max(5, Math.min(40, Math.round(speed * 0.55)));

// Hit circle of a move against a body (feet at x, y). dir = facing.
export function moveHits(m, ax, ay, dir, bx, by, F) {
  if (circleHits(ax + dir * m.x, ay + m.y, m.r, bx, by, F)) return true;
  return m.both && circleHits(ax - dir * m.x, ay + m.y, m.r, bx, by, F);
}
function circleHits(cx, cy, r, bx, by, F) {
  const nx = cx < bx - F.w ? bx - F.w : cx > bx + F.w ? bx + F.w : cx;
  const ny = cy < by ? by : cy > by + F.h ? by + F.h : cy;
  const dx = nx - cx;
  const dy = ny - cy;
  return dx * dx + dy * dy <= r * r;
}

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

// e: server entity { player, alive, respawn, s, pct, safe, strong, armour }; ack ≥ 0: full state.
export function writeFighter(w, e, tick, ack) {
  const s = e.s;
  const t = e.alive ? s.t : Math.min(63, e.respawn >> 1);
  w.u16(e.player.slot | (e.alive ? 8 : 0) | (s.face > 0 ? 16 : 0) | (s.act << 5) | (t << 10));
  if (!e.alive) return;
  const full = ack >= 0;
  w.u8(s.plat | (e.safe > 0 ? 8 : 0) | (e.strong > 0 ? 16 : 0) | (e.armour > 0 ? 32 : 0) | (full ? 64 : 0));
  w.u8(Math.min(BRAWL.MAX_PCT, Math.round(e.pct)));
  if (!full) {
    const x = u12(Math.round((s.x + 32) * 64));
    const y = u12(Math.round((s.y - Y0) * 64));
    w.u8(x & 255).u8((x >> 8) | ((y & 15) << 4)).u8(y >> 4);
    return;
  }
  w.i16(Math.round(s.x * 256)).i16(Math.round(s.y * 256)).i16(Math.round(s.vx * 256)).i16(Math.round(s.vy * 256));
  w.u16(ack & 0xffff).i8(Math.max(-127, Math.min(127, s.k - tick)));
  w.u8(s.stun).u8(s.shield).u8(s.cool | (s.coy << 6));
  w.u16(s.prev | (s.jumps << 4) | (s.up << 6) | (s.dodge << 7) | (s.hop << 8) | (s.fast << 9) | (s.jb << 10) | (s.hb << 12));
  w.u8(s.drop | (s.ch << 3));
}

export function readFighter(r, tick) {
  const a = r.u16();
  const e = {
    slot: a & 7, alive: (a & 8) !== 0, act: (a >> 5) & 31, t: a >> 10, x: 0, y: 0, face: a & 16 ? 1 : -1,
    plat: NONE, safe: false, strong: false, armour: false, pct: 0, full: null, ack: 0,
  };
  if (!e.alive) return e;
  const b = r.u8();
  e.plat = b & 7;
  e.safe = (b & 8) !== 0;
  e.strong = (b & 16) !== 0;
  e.armour = (b & 32) !== 0;
  e.pct = r.u8();
  if (!(b & 64)) {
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
  const c = r.u8();
  s.cool = c & 63;
  s.coy = c >> 6;
  const f = r.u16();
  s.prev = f & 15;
  s.jumps = (f >> 4) & 3;
  s.up = (f >> 6) & 1;
  s.dodge = (f >> 7) & 1;
  s.hop = (f >> 8) & 1;
  s.fast = (f >> 9) & 1;
  s.jb = (f >> 10) & 3;
  s.hb = f >> 12;
  const d = r.u8();
  s.drop = d & 7;
  s.ch = d >> 3;
  s.act = e.act;
  s.t = e.t;
  s.face = e.face;
  s.plat = e.plat;
  e.x = s.x;
  e.y = s.y;
  e.full = s;
  return e;
}

// Decodes a whole snapshot body: { time, tick, phase, item, ents, slow }.
export function readSnapshot(r, tick, time) {
  const head = r.u8();
  const L = { time, tick, phase: head & 3, item: null, ents: [], slow: null };
  if (head & 8) {
    const it = r.u8();
    L.item = { kind: it & 15, pad: it >> 4 };
  }
  const n = head >> 4;
  for (let i = 0; i < n; i++) L.ents.push(readFighter(r, tick));
  if (head & 4) {
    const left = r.u16() / 10;
    const m = r.u8();
    L.slow = { left, stage: m & 3, mode: m >> 2, rows: [] };
    for (let i = 0; i < n; i++) {
      const a = r.u8();
      L.slow.rows.push({ slot: a & 7, fighter: Math.min(FIGHTERS.length - 1, (a >> 3) & 3), team: a >> 5, lives: r.u8(), score: r.i8() });
    }
  }
  return L;
}
