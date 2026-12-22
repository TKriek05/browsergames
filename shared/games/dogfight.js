// Luchtgevecht: rules, the island map (from a seed), bullets and wire helpers
// that the server and the client share.
//
// Bullets are never in the snapshot. The server sends each new shot once as a
// compact record (slot, start, heading, pitch, tick) and both sides fly it
// with bulletAt(): a straight line at BULLET_SPEED, cut short by the first
// mountain or the sea on its path (bulletRange()).
import { createRng } from '../rng.js';
import {
  DIR_X, DIR_Y, PLANE, WORLD, CENTER, ARENA_R, HEADINGS, pitchCos, pitchSin, makeCones, rayCones,
} from '../physics/dogfight.js';

export const DOG_RULES = {
  HP: 10,
  BULLET_DAMAGE: 1,
  BULLET_SPEED: 230,
  BULLET_LIFE_S: 0.95,
  HIT_RADIUS: 6, // plane hitbox (a sphere) for bullets
  RESPAWN_S: 3,
  SPAWN_SHIELD_S: 2,
  LIVES: 3,
  KILL_GOAL: 10,
  ASSIST_S: 6, // a crash within this time of a hit counts for the attacker
  // Rocket with lock-on
  LOCK_RANGE: 330,
  LOCK_COS: 0.94, // ≈ 20° cone in front of the plane
  LOCK_TICKS: 27, // 0.9 s on target
  ROCKET_COOLDOWN_S: 7,
  ROCKET_SPEED: 125,
  ROCKET_TURN: 2.1, // rad/s
  ROCKET_LIFE_S: 4.5,
  ROCKET_DAMAGE: 5,
  ROCKET_RADIUS: 7,
};

export const DOG_MODE = { TIME: 0, KILLS: 1, LIVES: 2 };
export const DOG_MODE_KEYS = ['tijd', 'kills', 'levens'];

// Per-plane flag bits in the snapshot (the low 3 bits are the slot).
export const DOG_FLAG = { ALIVE: 8, CONNECTED: 16, SHIELD: 32, ROCKET: 64, BOT: 128 };

// Island density setting → how many islands.
export const ISLAND_COUNTS = { weinig: 5, normaal: 8, veel: 11 };

// ---------------------------------------------------------------------------
// Map: islands from a 16-bit seed
// ---------------------------------------------------------------------------
// Spawns: six points on a ring, facing the centre (deterministic, no rng).
export const SPAWN_RING = 600;
export function spawnPoints() {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const h = Math.round((i * HEADINGS) / 6);
    out.push({ x: CENTER + DIR_X[h] * SPAWN_RING, y: CENTER + DIR_Y[h] * SPAWN_RING, h: (h + HEADINGS / 2) % HEADINGS });
  }
  return out;
}

// Islands: { x, y, r (beach radius), peak (highest point, 0 = flat), kind,
// cones: [{ x, y, r (radius at sea level), peak }] (the rock you can hit) }.
// kind: 0 = flat with palms, 1 = mountain, 2 = mountain with a side peak, 3 = rock spire.
// The drawn terrain is 1/CONE_FIT wider, so the rock is a bit forgiving.
export const CONE_FIT = 0.95;
// The side peak sits on a vertex of the client's terrain grid (ring 6 of 16, 20°), so it is drawn sharp.
const SIDE_X = 0.42991;
const SIDE_Y = 0.15648;
export function makeIslands(seed, count = ISLAND_COUNTS.normaal) {
  const rng = createRng((seed * 2654435761) >>> 0);
  const spawns = spawnPoints();
  const islands = [];
  let tries = 0;
  while (islands.length < count && tries++ < 4000) {
    // Rejection sampling in the arena circle (no trigonometry: every engine
    // must build exactly the same map).
    const x = CENTER + (rng() * 2 - 1) * (ARENA_R - 60);
    const y = CENTER + (rng() * 2 - 1) * (ARENA_R - 60);
    const big = rng();
    const r = 38 + big * 72;
    // Rock stays inside the arena: the auto-turn at the edge never steers you into it.
    if (dist(x, y, CENTER, CENTER) > ARENA_R - 10 - r * 0.9) continue;
    // Keep the spawns and the first stretch of their flight free.
    let ok = true;
    for (const sp of spawns) {
      for (let k = 0; k <= 4 && ok; k++) {
        const px = sp.x + DIR_X[sp.h] * k * 45;
        const py = sp.y + DIR_Y[sp.h] * k * 45;
        if (dist(px, py, x, y) < r + 55) ok = false;
      }
    }
    for (const o of islands) if (ok && dist(o.x, o.y, x, y) < o.r + r + 70) ok = false;
    if (!ok) continue;
    const roll = rng();
    const kind = islands.length === 0 ? 1 : roll < 0.3 ? 0 : roll < 0.75 ? 1 : roll < 0.88 ? 2 : 3;
    const isl = { x: Math.round(x), y: Math.round(y), r: Math.round(r), peak: 0, kind, cones: [], seed: 0 };
    if (kind === 3) {
      // A narrow rock spire: small but tall.
      isl.peak = Math.round(85 + rng() * 40);
      isl.cones.push({ x: isl.x, y: isl.y, r: r * 0.42 * CONE_FIT, peak: isl.peak });
    } else if (kind !== 0) {
      // Up to 130 high, but small islands get no needles.
      isl.peak = Math.round(Math.min(70 + rng() * 60, 60 + r * 0.8));
      isl.cones.push({ x: isl.x, y: isl.y, r: r * 0.78 * CONE_FIT, peak: isl.peak });
      if (kind === 2) isl.cones.push({ x: isl.x + r * SIDE_X, y: isl.y + r * SIDE_Y, r: r * 0.4 * CONE_FIT, peak: Math.round(isl.peak * 0.6) });
    }
    isl.seed = (rng() * 65536) | 0;
    islands.push(isl);
  }
  return islands;
}

function dist(ax, ay, bx, by) {
  return Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
}

// Every mountain as a flat array for the physics.
export const conesOf = (islands) => makeCones(islands.flatMap((i) => i.cones));

// ---------------------------------------------------------------------------
// Bullets
// ---------------------------------------------------------------------------
// Where a shot starts: the muzzle in front of the plane (quantized like the wire).
const q8 = (v) => Math.round(v * 8) / 8;
export function muzzleOf(s, out) {
  const flat = pitchCos(s.p) * PLANE.MUZZLE;
  out.x = q8(s.x + DIR_X[s.h] * flat);
  out.y = q8(s.y + DIR_Y[s.h] * flat);
  out.z = q8(s.z + pitchSin(s.p) * PLANE.MUZZLE);
  out.h = s.h;
  out.p = s.p;
  return out;
}

const MAX_RANGE = DOG_RULES.BULLET_SPEED * DOG_RULES.BULLET_LIFE_S;

// How far a bullet from (x, y, z) along heading h and pitch p flies before a mountain or the sea stops it.
export function bulletRange(x, y, z, h, p, cones) {
  const flat = pitchCos(p);
  const dz = pitchSin(p);
  const max = dz < 0 && z / -dz < MAX_RANGE ? z / -dz : MAX_RANGE;
  return rayCones(x, y, z, DIR_X[h] * flat, DIR_Y[h] * flat, dz, max, cones);
}

// Position of a bullet `age` seconds after it left (x, y, z). Returns false
// when it is gone (too old or stopped at `range`).
export function bulletAt(x, y, z, h, p, range, age, out) {
  const dist = age * DOG_RULES.BULLET_SPEED;
  if (age < 0 || dist > range) return false;
  const flat = pitchCos(p) * dist;
  out.x = x + DIR_X[h] * flat;
  out.y = y + DIR_Y[h] * flat;
  out.z = z + pitchSin(p) * dist;
  return true;
}

// Distance² from point (px, py, pz) to the segment (ax, ay, az) → (bx, by, bz).
export function segDist2(ax, ay, az, bx, by, bz, px, py, pz) {
  const vx = bx - ax;
  const vy = by - ay;
  const vz = bz - az;
  const len2 = vx * vx + vy * vy + vz * vz;
  let t = len2 > 0 ? ((px - ax) * vx + (py - ay) * vy + (pz - az) * vz) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = ax + vx * t - px;
  const dy = ay + vy * t - py;
  const dz = az + vz * t - pz;
  return dx * dx + dy * dy + dz * dz;
}

// Is the straight line between two planes free of mountains? (bots, lock-on)
export const clearLine = (a, b, cones) => rayCones(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, 1, cones) >= 1;

// ---------------------------------------------------------------------------
// Wire helpers
// ---------------------------------------------------------------------------
// The shooter's view time (server clock, ms) travels in the input's `aim`
// field: encodeInput() sends aim as round(aim / π × 32767), so any integer
// k in -32767..32767 survives exactly. We send the time modulo 65535.
const MOD = 65535;
export function viewTimeToAim(ms) {
  const k = ((Math.round(ms) % MOD) + MOD) % MOD;
  return ((k - 32767) * Math.PI) / 32767;
}
export function aimToViewTime(aim, now) {
  const k = Math.round((aim / Math.PI) * 32767) + 32767;
  const back = (((Math.round(now) - k) % MOD) + MOD) % MOD;
  // A view time slightly in the future wraps to a huge `back`: treat it as now.
  return back > MOD / 2 ? now : now - back;
}

// The snapshot carries only the low byte of an acknowledged input. Its owner
// has at most a few seconds (< 256 inputs) under way, so its own newest
// sequence number gives the rest.
export const expandAck = (low, newest) => (newest - ((newest - low) & 255)) & 0xffff;

export const posToU16 = (v) => Math.round(v * 32);
export const u16ToPos = (v) => v / 32;
export const speedToU11 = (v) => Math.max(0, Math.min(2047, Math.round((v - PLANE.V_FLOOR) * 32)));
export const u11ToSpeed = (b) => PLANE.V_FLOOR + b / 32;

// Shots and rockets travel as two u32 with positions in 1/8 (up to 2047 wide, 255 high).
//   shot:   x14 y14 slot3 back(low bit)      | h12 z11 p8 back(high bit)
//   rocket: x14 y14 owner3                   | h8  z11 p8 target+1 3
const pack8 = (v, max) => Math.max(0, Math.min(max, Math.round(v * 8)));
export function writeShot(w, slot, x, y, z, h, p, back) {
  w.u32(pack8(x, 16383) + pack8(y, 16383) * 2 ** 14 + slot * 2 ** 28 + (back & 1) * 2 ** 31);
  w.u32(h + pack8(z, 2047) * 2 ** 12 + (p + 128) * 2 ** 23 + (back >> 1) * 2 ** 31);
}
export function readShot(r) {
  const a = r.u32();
  const b = r.u32();
  return {
    slot: (a >>> 28) & 7, back: (a >>> 31) | ((b >>> 31) << 1),
    x: (a & 16383) / 8, y: ((a >>> 14) & 16383) / 8, z: ((b >>> 12) & 2047) / 8,
    h: b & 4095, p: ((b >>> 23) & 255) - 128,
  };
}
// heading and pitch in radians; target: slot or -1.
export function writeRocket(w, owner, target, x, y, z, heading, pitch) {
  w.u32(pack8(x, 16383) + pack8(y, 16383) * 2 ** 14 + owner * 2 ** 28);
  const h = Math.round((heading / (Math.PI * 2)) * 256) & 255;
  const p = Math.round((pitch / Math.PI) * 254) + 128;
  w.u32(h + pack8(z, 2047) * 2 ** 8 + p * 2 ** 19 + (target + 1) * 2 ** 27);
}
export function readRocket(r) {
  const a = r.u32();
  const b = r.u32();
  return {
    owner: (a >>> 28) & 7, target: ((b >>> 27) & 7) - 1,
    x: (a & 16383) / 8, y: ((a >>> 14) & 16383) / 8, z: ((b >>> 8) & 2047) / 8,
    a: ((b & 255) / 256) * Math.PI * 2, pitch: ((((b >>> 19) & 255) - 128) / 254) * Math.PI,
  };
}

// Mode setting → DOG_MODE.
export const modeOf = (key) => Math.max(0, DOG_MODE_KEYS.indexOf(key));

export { WORLD, CENTER, ARENA_R };
