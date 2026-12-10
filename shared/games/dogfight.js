// Luchtgevecht: rules, the island map (from a seed), bullets and wire helpers
// that the server and the client share.
//
// Bullets are never in the snapshot. The server sends each new shot once as a
// compact record (slot, start, heading, tick) and both sides fly it with
// bulletAt(): a straight line at BULLET_SPEED, cut short by the first
// mountain on its path (bulletRange()).
import { createRng } from '../rng.js';
import { DIR_X, DIR_Y, PLANE, WORLD, CENTER, ARENA_R, HEADINGS, angleToHeading } from '../physics/dogfight.js';

export const DOG_RULES = {
  HP: 10,
  BULLET_DAMAGE: 1,
  BULLET_SPEED: 230,
  BULLET_LIFE_S: 0.95,
  HIT_RADIUS: 5.2, // plane hitbox for bullets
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

// Islands: { x, y, r (beach radius), peak (mountain height, 0 = flat),
// obstacle (radius at flight altitude, 0 = you can fly over it), kind }.
// kind: 0 = flat with palms, 1 = mountain, 2 = volcano-ish double peak, 3 = rock spire.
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
    if (dist(x, y, CENTER, CENTER) > ARENA_R - 60) continue;
    const r = 38 + big * 72;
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
    let peak = 0;
    let obstacle = 0;
    if (kind === 3) {
      // A narrow rock spire: small but tall.
      peak = 70 + rng() * 30;
      obstacle = Math.round(r * 0.32);
    } else if (kind !== 0) {
      peak = 55 + rng() * 45;
      // A cone: its cross-section at flight altitude (a bit forgiving).
      obstacle = Math.round(r * 0.78 * (1 - 30 / peak) * 0.92);
    }
    islands.push({ x: Math.round(x), y: Math.round(y), r: Math.round(r), peak: Math.round(peak), obstacle, kind, seed: (rng() * 65536) | 0 });
  }
  return islands;
}

function dist(ax, ay, bx, by) {
  return Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
}

// Flat [x, y, r, …] of the mountains at flight altitude, for the physics.
export function obstaclesOf(islands) {
  const out = [];
  for (const i of islands) if (i.obstacle > 0) out.push(i.x, i.y, i.obstacle);
  return Float32Array.from(out);
}

// ---------------------------------------------------------------------------
// Bullets
// ---------------------------------------------------------------------------
// Where a shot starts: the muzzle in front of the plane (quantized like the wire).
export function muzzleOf(s, out) {
  out.x = Math.round((s.x + DIR_X[s.h] * PLANE.MUZZLE) * 32) / 32;
  out.y = Math.round((s.y + DIR_Y[s.h] * PLANE.MUZZLE) * 32) / 32;
  out.h = s.h;
  return out;
}

const MAX_RANGE = DOG_RULES.BULLET_SPEED * DOG_RULES.BULLET_LIFE_S;

// How far a bullet from (x, y) along heading h flies before a mountain stops it.
export function bulletRange(x, y, h, obstacles) {
  const dx = DIR_X[h];
  const dy = DIR_Y[h];
  let best = MAX_RANGE;
  for (let i = 0; i < obstacles.length; i += 3) {
    const ox = obstacles[i] - x;
    const oy = obstacles[i + 1] - y;
    const r = obstacles[i + 2];
    const t = ox * dx + oy * dy; // along the ray
    if (t < -r) continue;
    const perp2 = ox * ox + oy * oy - t * t;
    if (perp2 > r * r) continue;
    const hit = t - Math.sqrt(r * r - perp2);
    if (hit < best) best = hit < 0 ? 0 : hit;
  }
  return best;
}

// Position of a bullet `age` seconds after it left (x, y) along h. Returns
// false when it is gone (too old or stopped by a mountain at `range`).
export function bulletAt(x, y, h, range, age, out) {
  const dist = age * DOG_RULES.BULLET_SPEED;
  if (age < 0 || dist > range) return false;
  out.x = x + DIR_X[h] * dist;
  out.y = y + DIR_Y[h] * dist;
  return true;
}

// Distance² from point (px, py) to the segment (ax, ay) → (bx, by).
export function segDist2(ax, ay, bx, by, px, py) {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = ax + vx * t - px;
  const dy = ay + vy * t - py;
  return dx * dx + dy * dy;
}

// Is the straight line between two points free of mountains? (bots, lock-on)
export function clearLine(x0, y0, x1, y1, obstacles) {
  for (let i = 0; i < obstacles.length; i += 3) {
    const r = obstacles[i + 2];
    if (segDist2(x0, y0, x1, y1, obstacles[i], obstacles[i + 1]) < r * r) return false;
  }
  return true;
}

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
  return now - back;
}

export const posToU16 = (v) => Math.round(v * 32);
export const u16ToPos = (v) => v / 32;
export const speedToU8 = (v) => Math.max(0, Math.min(255, Math.round((v - PLANE.V_FLOOR) * 4)));
export const u8ToSpeed = (b) => PLANE.V_FLOOR + b / 4;

// Mode setting → DOG_MODE.
export const modeOf = (key) => Math.max(0, DOG_MODE_KEYS.indexOf(key));

// Spawn heading towards the centre for an arbitrary point (respawns).
export const headingToCentre = (x, y) => angleToHeading(Math.atan2(CENTER - y, CENTER - x));

export { WORLD, CENTER, ARENA_R };
