// Tuimelrace: game rules and the snapshot format both sides share.
//
// Snapshot body (one per recipient, see viewOf in server/games/tumble.js):
//   u8 phase | course idx << 4, u16 phase time left (1/10 s), u8 num | (total - 1) << 4,
//   u16 seed, u16 course tick, u8 score slot, u8 score points, u8 score place,
//   u8 n × runner.
// A runner is 10 bytes (slot, flags, x, y, z, facing); your own runner also
// carries its full predicted state (+15 bytes) so you can reconcile. Obstacles
// are never sent: they follow from (course, seed, tick).
import { NONE, BIT } from '../physics/tumble.js';

export const TUMBLE = {
  LIMIT_S: 120, // per course (setting)
  LIMIT_MIN_S: 60,
  LIMIT_MAX_S: 300,
  FINISH_WINDOW_S: 25, // after the first finisher the rest gets at most this long
  ROUND_END_S: 5,
  POINTS: [10, 7, 5, 3, 2, 1], // by finishing place
  MAX_BEHIND: 30, // ticks a runner's own clock may lag behind the course clock
  TOUR_LENGTH: 3, // setting 'tour': this many different courses (setting 'alles': every course)
};

export const TF = { BOT: 1, CONNECTED: 2, DONE: 4, STUN: 8, AIR: 16, PREV_A: 32, PREV_B: 64, FULL: 128 };

const Q = 256;
const QY = 128;

export function writeHeader(w, phase, left, idx, num, total, seed, tick) {
  w.u8((phase & 15) | ((idx & 15) << 4)).u16(Math.min(65535, Math.max(0, Math.ceil(left * 10))));
  w.u8((num & 15) | (((total - 1) & 15) << 4)); // up to 16 courses in a row
  w.u16(seed & 0xffff).u16(Math.min(65535, tick));
}

export function readHeader(r, out) {
  const p = r.u8();
  out.phase = p & 15;
  out.course = p >> 4;
  out.left = r.u16() / 10;
  const c = r.u8();
  out.num = c & 15;
  out.total = (c >> 4) + 1;
  out.seed = r.u16();
  out.tick = r.u16();
  return out;
}

// flags: TF.BOT/CONNECTED/DONE (the rest is filled in here). ack ≥ 0: full state.
export function writeRunner(w, slot, flags, s, ack) {
  const full = ack >= 0;
  flags |= (s.stun > 0 ? TF.STUN : 0) | (s.plat === NONE ? TF.AIR : 0) | (full ? TF.FULL : 0);
  flags |= (s.bits & BIT.PREV_A ? TF.PREV_A : 0) | (s.bits & BIT.PREV_B ? TF.PREV_B : 0);
  w.u8(slot).u8(flags);
  w.i16(Math.round(s.x * Q)).u16(Math.round((s.y + 16) * QY)).i16(Math.round(s.z * Q));
  w.i8(Math.round(s.fx * 127)).i8(Math.round(s.fy * 127));
  if (!full) return;
  w.u16(ack & 0xffff);
  w.i16(Math.round(s.vx * Q)).i16(Math.round(s.vy * Q)).i16(Math.round(s.vz * Q));
  w.u16(s.k).u8(s.stun).u8(s.cool).u8((s.air & 31) | ((s.jb & 7) << 5)).u8(s.plat).u8(s.cp);
}

export function readRunner(r) {
  const e = { slot: r.u8(), flags: r.u8(), x: 0, y: 0, z: 0, fx: 0, fy: 0, full: false };
  e.x = r.i16() / Q;
  e.y = r.u16() / QY - 16;
  e.z = r.i16() / Q;
  e.fx = r.i8() / 127;
  e.fy = r.i8() / 127;
  e.done = (e.flags & TF.DONE) !== 0;
  e.stunned = (e.flags & TF.STUN) !== 0;
  e.airborne = (e.flags & TF.AIR) !== 0;
  if (e.flags & TF.FULL) {
    e.full = true;
    e.ack = r.u16();
    e.vx = r.i16() / Q;
    e.vy = r.i16() / Q;
    e.vz = r.i16() / Q;
    e.k = r.u16();
    e.stun = r.u8();
    e.cool = r.u8();
    const aj = r.u8();
    e.air = aj & 31;
    e.jb = aj >> 5;
    e.plat = r.u8();
    e.cp = r.u8();
    e.bits = (e.flags & TF.PREV_A ? BIT.PREV_A : 0) | (e.flags & TF.PREV_B ? BIT.PREV_B : 0);
  }
  return e;
}

// Final standing: points, then finishes, then total finishing time.
export function standings(list) {
  return [...list].sort((a, b) => b.pts - a.pts || b.finishes - a.finishes || a.time - b.time);
}
