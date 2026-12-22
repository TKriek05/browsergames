// Verstoppertje (shared): rules, prop types, deterministic movement and the
// decoy spots of a round. Pure module: client and server both import it.
//
// The world is 2D (x, y) with heights only for drawing, line of sight and
// pointing. Every round a seed places M "spots": props (chair, plant, vase …)
// with a type, position and angle. Hiders never add a prop to the world: a
// hider takes the place of one spot (same type, same pose) and from then on
// IS that prop. So the seeker always sees exactly the M props of the seed;
// only movement (by hiders, or by the "haunting" that moves random props of
// all kinds, hiders included) changes a pose.
//
// Determinism: positions are quantized to 1/Q units after every step (exact
// in float32), movement uses only + - * / and Math.sqrt.
import { createRng } from '../rng.js';

export const HD = Object.freeze({
  DT: 1 / 30,
  Q: 64, // positions on a 1/64 unit grid (u16 on the wire: max 1023 units)
  SEEK_SPEED: 52, // units/s (1 unit ≈ 10 cm)
  RUN_SPEED: 78, // seeker with Shift
  GHOST_SPEED: 66, // hiders roaming in the hide phase
  PROP_SPEED: 20, // a prop sliding over the floor (hider or haunting)
  SEEK_R: 3.2, // the seeker against walls and furniture
  SEEK_PROP_R: 1.6, // … and against props: slim, so two props never close off a passage
  PROP_GAP: 3.6, // free floor between two props (> 2 × SEEK_PROP_R), at the start and after sliding
  WALL_GAP: 1.1, // a sliding prop stays this far from walls (corners stick out of the round footprint)
  GHOST_R: 2.6,
  EYE: 16,
  POKE_RANGE: 30, // from the eye to the prop's edge
  POKE_SLACK: 6, // the server allows this much lag / rounding
  POKE_COOLDOWN: 0.7,
  MISS_PENALTY: 5, // seconds off the seek clock for poking a decoy
  SNAP_DIST: 14, // a roaming hider can take the place of a spot this close
  MAX_PITCH: 1.2,
  LOS_HEIGHT: 14, // solids at least this tall block sight and pointing
});

export const HIDE_PHASE = Object.freeze({ HIDE: 0, SEEK: 1, REVEAL: 2, END: 3 });
export const HIDER_MODE = Object.freeze({ ROAM: 0, SET: 1, FOUND: 2 });
export const NO_SPOT = 255;

// Scoring (server) – documented here so the HUD can explain it.
export const HIDE_SCORE = Object.freeze({
  FIND: 5, // seeker, per hider found
  ALL_FOUND: 3, // seeker bonus
  SURVIVE_EVERY: 15, // hider: +1 per this many seconds unfound in the seek phase
  SURVIVE_END: 3, // hider: still hidden when the time is up
  TAUNT: 1, // hider: a voluntary wobble (cooldown TAUNT_COOLDOWN)
  TAUNT_COOLDOWN: 12,
});

// Haunting: random props (decoys AND hiders, uniformly) wobble or shift.
// A hider moves the same way: one push ("shove") of SHIFT_S in the direction
// they choose, at PROP_SPEED, one step per tick, then SHOVE_COOLDOWN rest.
// Restless props wobble now and then in the rhythm of a taunting hider.
export const HAUNT = Object.freeze({
  WOBBLES_PER_S: 0.35, // over the whole house
  SHIFTS_PER_S: 0.12,
  SHIFT_S: [0.4, 1.1], // how long a shift slides
  SHOVE_COOLDOWN: 1.6,
  RESTLESS: 3, // props per round that wobble like a taunting hider
  TAUNT_DECOYS: 2, // a taunt also wobbles this many other random props in the same tick
});

// Prop types: r = footprint radius (collision + pointing), h = height.
// Names are Dutch UI text.
export const PROP_TYPES = Object.freeze([
  { key: 'chair', name: 'stoel', r: 3.4, h: 15 },
  { key: 'plant', name: 'plant', r: 3, h: 14 },
  { key: 'vase', name: 'vaas', r: 2, h: 8 },
  { key: 'chest', name: 'kist', r: 4, h: 7 },
  { key: 'lamp', name: 'lamp', r: 2.6, h: 18 },
  { key: 'books', name: 'boekenstapel', r: 2.6, h: 6 },
  { key: 'barrel', name: 'ton', r: 3.4, h: 10 },
  { key: 'stool', name: 'krukje', r: 2.4, h: 7 },
  { key: 'can', name: 'gieter', r: 2.2, h: 6 },
  { key: 'gnome', name: 'tuinkabouter', r: 2.2, h: 9 },
  { key: 'pumpkin', name: 'pompoen', r: 3, h: 6 },
  { key: 'clock', name: 'staande klok', r: 3, h: 20 },
]);
export const PROP = Object.freeze(Object.fromEntries(PROP_TYPES.map((t, i) => [t.key, i])));

export const quant = (v) => Math.round(v * HD.Q) / HD.Q;
export const yawOf = (step) => (step / 16) * Math.PI * 2;
// O(1), also for absurd inputs (a loop would never end for 1e300).
export const wrapAngle = (a) => {
  if (a >= -Math.PI && a <= Math.PI) return a;
  if (!Number.isFinite(a)) return 0;
  return a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
};

// ---------------------------------------------------------------------------
// Spots of a round: deterministic from (map, seed). Ids = indices, in a
// shuffled order (not the order of the zones), so an id says nothing.
// ---------------------------------------------------------------------------
export function generateSpots(map, seed) {
  const rng = createRng(seed);
  const list = [];
  for (const z of map.zones) {
    for (let n = 0; n < z.n; n++) {
      const type = z.types[Math.floor(rng() * z.types.length)];
      const r = PROP_TYPES[type].r;
      for (let tries = 0; tries < 40; tries++) {
        const x = quant(z.x0 + r + rng() * (z.x1 - z.x0 - 2 * r));
        const y = quant(z.y0 + r + rng() * (z.y1 - z.y0 - 2 * r));
        if (!freeAt(map, list, x, y, r)) continue;
        list.push({ type, x, y, yaw: Math.floor(rng() * 16), r });
        break;
      }
    }
  }
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = list[i];
    list[i] = list[j];
    list[j] = t;
  }
  const m = Math.min(250, list.length);
  const t = { count: m, type: new Uint8Array(m), yaw: new Uint8Array(m), x: new Float32Array(m), y: new Float32Array(m), hx: new Float32Array(m), hy: new Float32Array(m), r: new Float32Array(m) };
  for (let i = 0; i < m; i++) {
    const s = list[i];
    t.type[i] = s.type;
    t.yaw[i] = s.yaw;
    t.x[i] = t.hx[i] = s.x;
    t.y[i] = t.hy[i] = s.y;
    t.r[i] = s.r;
  }
  return t;
}

function freeAt(map, list, x, y, r) {
  for (const s of map.solids) {
    if (circleBox(x, y, r + 1.5, s)) return false;
  }
  if (inKeepClear(map, x, y, r)) return false;
  for (const o of list) {
    const dx = o.x - x;
    const dy = o.y - y;
    const min = o.r + r + HD.PROP_GAP + 0.1;
    if (dx * dx + dy * dy < min * min) return false;
  }
  return true;
}

// Doorways and the seeker's start: no prop may ever stand (or slide) there.
export function inKeepClear(map, x, y, r) {
  for (const k of map.keepClear ?? []) if (circleBox(x, y, r, k)) return true;
  return false;
}

// May a sliding prop with radius r stand at (x, y)? Not in a doorway and not
// squeezed between two walls.
export function propFits(map, x, y, r) {
  for (const s of map.solids) if (circleBox(x, y, r + HD.WALL_GAP - 0.05, s)) return false;
  return !inKeepClear(map, x, y, r);
}

// Would prop k at (x, y) leave PROP_GAP to every other prop? (The seeker must
// fit through; a push away from one prop or a wall can end too close to another.)
export function keepsGap(t, k, x, y) {
  for (let i = 0; i < t.count; i++) {
    if (i === k) continue;
    const dx = t.x[i] - x;
    const dy = t.y[i] - y;
    const min = t.r[i] + t.r[k] + HD.PROP_GAP - 0.05;
    if (dx * dx + dy * dy < min * min) return false;
  }
  return true;
}

const circleBox = (x, y, r, b) => {
  const cx = x < b.x0 ? b.x0 : x > b.x1 ? b.x1 : x;
  const cy = y < b.y0 ? b.y0 : y > b.y1 ? b.y1 : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < r * r;
};

// ---------------------------------------------------------------------------
// Movement: s = { x, y } moves by the world vector (ax, ay) (length ≤ 1) at
// `speed`, collides with the solids, optionally with the props of table `t`
// (skipping prop `skip`, with radius `pr`), stays inside the map, and ends on
// the 1/Q grid. Walls go last: a prop can never push someone into a wall.
// ---------------------------------------------------------------------------
export function stepMover(s, ax, ay, speed, dt, map, r, t = null, skip = -1, pr = r) {
  let len = ax * ax + ay * ay;
  if (len > 1) {
    len = Math.sqrt(len);
    ax /= len;
    ay /= len;
  }
  s.x += ax * speed * dt;
  s.y += ay * speed * dt;
  for (let pass = 0; pass < 2; pass++) {
    if (t) pushOutProps(s, pr, t, skip);
    for (let i = 0; i < map.solids.length; i++) pushOutBox(s, r, map.solids[i]);
  }
  if (s.x < r) s.x = r;
  if (s.y < r) s.y = r;
  if (s.x > map.width - r) s.x = map.width - r;
  if (s.y > map.height - r) s.y = map.height - r;
  s.x = quant(s.x);
  s.y = quant(s.y);
}

function pushOutBox(s, r, b) {
  if (s.x + r <= b.x0 || s.x - r >= b.x1 || s.y + r <= b.y0 || s.y - r >= b.y1) return;
  const cx = s.x < b.x0 ? b.x0 : s.x > b.x1 ? b.x1 : s.x;
  const cy = s.y < b.y0 ? b.y0 : s.y > b.y1 ? b.y1 : s.y;
  const dx = s.x - cx;
  const dy = s.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    s.x = cx + (dx / d) * r;
    s.y = cy + (dy / d) * r;
    return;
  }
  // Centre inside the box: out along the shortest way.
  const l = s.x - b.x0, rr = b.x1 - s.x, u = s.y - b.y0, dn = b.y1 - s.y;
  const m = Math.min(l, rr, u, dn);
  if (m === l) s.x = b.x0 - r;
  else if (m === rr) s.x = b.x1 + r;
  else if (m === u) s.y = b.y0 - r;
  else s.y = b.y1 + r;
}

function pushOutProps(s, r, t, skip) {
  for (let i = 0; i < t.count; i++) {
    if (i === skip) continue;
    const dx = s.x - t.x[i];
    const dy = s.y - t.y[i];
    const min = r + t.r[i];
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) continue;
    if (d2 < 1e-9) {
      s.x = t.x[i] + min;
      continue;
    }
    const d = Math.sqrt(d2);
    s.x = t.x[i] + (dx / d) * min;
    s.y = t.y[i] + (dy / d) * min;
  }
}

// ---------------------------------------------------------------------------
// Sight and pointing.
// ---------------------------------------------------------------------------
// True when a tall solid blocks the segment (x0, y0) → (x1, y1).
export function blocked(map, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  for (const b of map.solids) {
    if (b.h < HD.LOS_HEIGHT) continue;
    SLAB[0] = 0;
    SLAB[1] = 1;
    if (slab(x0, dx, b.x0, b.x1) && slab(y0, dy, b.y0, b.y1)) return true;
  }
  return false;
}

// Does furniture hide the point at distance `d` along a ray from the eye? Tall
// solids always do, low ones where the ray passes below their top.
function covered(map, ex, ey, ez, dx, dy, dz, d) {
  for (const b of map.solids) {
    SLAB[0] = 0;
    SLAB[1] = d;
    if (!slab(ex, dx, b.x0, b.x1) || !slab(ey, dy, b.y0, b.y1)) continue;
    if (b.h >= HD.LOS_HEIGHT || ez + dz * (dz < 0 ? SLAB[1] : SLAB[0]) < b.h) return true;
  }
  return false;
}

const SLAB = [0, 1]; // [t0, t1] of the segment inside the current box
function slab(p, d, lo, hi) {
  if (Math.abs(d) < 1e-9) return p > lo && p < hi;
  let a = (lo - p) / d;
  let c = (hi - p) / d;
  if (a > c) {
    const tmp = a;
    a = c;
    c = tmp;
  }
  if (a > SLAB[0]) SLAB[0] = a;
  if (c < SLAB[1]) SLAB[1] = c;
  return SLAB[0] <= SLAB[1];
}

// The first prop the ray from the eye (ex, ey, ez) along (yaw, pitch) hits
// within `range` (props are upright cylinders), or -1.
export function rayProp(t, map, ex, ey, ez, yaw, pitch, range) {
  const c = Math.cos(pitch);
  const dx = Math.cos(yaw) * c;
  const dy = Math.sin(yaw) * c;
  const dz = Math.sin(pitch);
  let best = -1;
  let bestT = range;
  for (let i = 0; i < t.count; i++) {
    const r = t.r[i];
    const ox = t.x[i] - ex;
    const oy = t.y[i] - ey;
    const a = dx * dx + dy * dy;
    if (a < 1e-9) continue;
    const b = ox * dx + oy * dy;
    const cc = ox * ox + oy * oy - r * r;
    const disc = b * b - a * cc;
    if (disc < 0) continue;
    const sq = Math.sqrt(disc);
    let hit = (b - sq) / a;
    if (hit < 0) hit = cc < 0 ? 0 : (b + sq) / a;
    if (hit < 0 || hit >= bestT) {
      // From above: the ray may come down onto the top of the prop.
      continue;
    }
    const z = ez + dz * hit;
    const h = PROP_TYPES[t.type[i]].h;
    if (z > h) {
      // Passes over the side: maybe it lands on the top disc.
      if (dz >= 0) continue;
      const tt = (h - ez) / dz;
      const px = ex + dx * tt - t.x[i];
      const py = ey + dy * tt - t.y[i];
      if (tt < 0 || tt >= bestT || px * px + py * py > r * r) continue;
      hit = tt;
    } else if (z < 0) continue;
    if (covered(map, ex, ey, ez, dx, dy, dz, hit)) continue;
    best = i;
    bestT = hit;
  }
  return best;
}

// Server check of a poke: is prop k (current pose) within reach of the seeker
// at (x, y) and roughly where they looked (yaw)? Lenient for lag.
export function pokeReach(t, map, k, x, y, yaw) {
  if (k < 0 || k >= t.count) return false;
  const dx = t.x[k] - x;
  const dy = t.y[k] - y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const r = t.r[k] + HD.POKE_SLACK;
  if (d > HD.POKE_RANGE + r) return false;
  if (d > r) {
    const off = Math.abs(wrapAngle(Math.atan2(dy, dx) - yaw));
    if (off > Math.atan2(r, d) + 0.25) return false;
  }
  if (!blocked(map, x, y, t.x[k], t.y[k])) return true;
  // The middle is behind a corner, but a side that sticks out may be pointed at.
  const sx = d > 0 ? (-dy / d) * t.r[k] * 0.95 : 0;
  const sy = d > 0 ? (dx / d) * t.r[k] * 0.95 : 0;
  return !blocked(map, x, y, t.x[k] + sx, t.y[k] + sy) || !blocked(map, x, y, t.x[k] - sx, t.y[k] - sy);
}

// Nearest free spot (not in `taken`) within `reach` of (x, y); prefers `type`
// when given (any type only when `anyType`). Returns -1 when none.
export function nearestSpot(t, x, y, reach, taken, type = -1, anyType = true) {
  let best = -1;
  let bestD = reach * reach;
  let bestTyped = false;
  for (let i = 0; i < t.count; i++) {
    if (taken[i]) continue;
    const dx = t.x[i] - x;
    const dy = t.y[i] - y;
    const d = dx * dx + dy * dy;
    if (d > reach * reach) continue;
    const typed = t.type[i] === type;
    if (!typed && !anyType) continue;
    if ((typed && !bestTyped) || ((typed === bestTyped) && d < bestD)) {
      best = i;
      bestD = d;
      bestTyped = typed;
    }
  }
  return best;
}
