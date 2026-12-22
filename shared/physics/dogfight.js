// Plane movement for Luchtgevecht. Runs on the server (authoritative) and on
// the client (prediction), so it is deterministic: only + - * /, Math.sqrt and
// Math.round, no trigonometry at runtime.
//
// The model is true 3D with an arcade energy budget: pushing the nose down
// trades height for speed, climbing costs speed, level flight settles at
// cruise. The sea and the ceiling are soft limits (the plane levels out by
// itself); mountains are cones you can fly around or over, never through.
//
// The state is exact on the wire, so reconciling never drifts:
//   x, y  multiples of 1/32 (u16 in the snapshot)
//   z     altitude above the sea, a multiple of 1/32 (13 bits)
//   h     heading as an integer 0..4095 (direction table below)
//   p     pitch as an integer -PITCH_MAX..PITCH_MAX, in steps of PITCH_UNIT headings (+ = nose up)
//   v     speed along the nose, a multiple of 1/32 (11 bits)
//   gun   ticks until the guns may fire again
//   roll  ticks left of the evasive roll + its cooldown, rdir its side
export const HEADINGS = 4096;
const QUARTER = HEADINGS / 4;

export const PLANE = {
  DT: 1 / 30,
  RADIUS: 4.5, // body radius for mountains
  V_MIN: 34, // never slower, however steep the climb
  V_CRUISE: 54, // level flight
  V_MAX: 82, // never faster, however steep the dive
  V_FLOOR: 20, // lowest speed the wire can carry
  DRAG: 0.5, // per second, pulls the speed back to cruise
  GRAVITY: 19, // speed won (dive) or lost (climb) per second, × sin(pitch)
  PITCH_MAX: 120, // ≈ 42°
  PITCH_RATE: 5, // pitch steps per tick towards the stick (≈ 53°/s)
  PITCH_EASE: 5, // the last bit goes slower: 1/PITCH_EASE of the difference per tick
  PITCH_LEVEL: 2, // steps per tick back to level with the stick centred
  PULL_RATE: 11, // forced levelling near the sea and the ceiling
  EDGE_GAIN: 3, // allowed pitch steps per unit of height left to sea or ceiling
  TURN_STEPS: 30, // heading steps per tick at full stick (≈ 1.4 rad/s at cruise)
  TURN_SLOW_BONUS: 0.35, // slow turns this much tighter …
  TURN_FAST_MALUS: 0.2, // … top speed this much wider
  FIRE_TICKS: 4, // 7.5 shots per second
  ROLL_TICKS: 96, // roll + cooldown (3.2 s)
  ROLL_ACTIVE: 15, // the first 0.5 s of it is the actual roll (dodges bullets)
  ROLL_SPEED: 46, // sideways speed while rolling
  MUZZLE: 6, // bullets start this far in front of the plane centre
};

// The arena: a circle in a 1600 × 1600 world. Outside ARENA_R the plane turns
// back by itself; it can never leave the WALL square.
export const WORLD = 1600;
export const CENTER = WORLD / 2;
export const ARENA_R = 720;
export const WALL = 16;
// Altitude limits: just above the waves (and the palms) up to well over the highest peak.
export const Z_MIN = 14;
export const Z_MAX = 180;
export const Z_SPAWN = 60;

// Direction table: cos/sin of 2πi/4096, built by rotating with literal
// constants (no Math.cos at runtime), so every engine gets the same bits.
export const DIR_X = new Float32Array(HEADINGS);
export const DIR_Y = new Float32Array(HEADINGS);
{
  const C = 0.9999988234517019; // cos(2π/4096)
  const S = 0.0015339801862847655; // sin(2π/4096)
  let c = 1;
  let s = 0;
  for (let i = 0; i < QUARTER; i++) {
    DIR_X[i] = c;
    DIR_Y[i] = s;
    DIR_X[i + QUARTER] = 0 - s;
    DIR_Y[i + QUARTER] = c;
    DIR_X[i + 2 * QUARTER] = 0 - c;
    DIR_Y[i + 2 * QUARTER] = 0 - s;
    DIR_X[i + 3 * QUARTER] = s;
    DIR_Y[i + 3 * QUARTER] = 0 - c;
    const nc = c * C - s * S;
    s = c * S + s * C;
    c = nc;
  }
}

// Pitch uses the same table, in coarser steps.
export const PITCH_UNIT = 4;
export const pitchCos = (p) => DIR_X[(p * PITCH_UNIT) & (HEADINGS - 1)];
export const pitchSin = (p) => DIR_Y[(p * PITCH_UNIT) & (HEADINGS - 1)];
export const pitchToAngle = (p) => ((p * PITCH_UNIT) / HEADINGS) * Math.PI * 2; // rendering and bots only
export const angleToPitch = (a) => Math.round((a / (Math.PI * 2)) * (HEADINGS / PITCH_UNIT));

// Heading index → radians (rendering only) and back (spawns, bots).
export const headingToAngle = (h) => (h / HEADINGS) * Math.PI * 2;
export const angleToHeading = (a) => ((Math.round((a / (Math.PI * 2)) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS;
// Signed difference b - a in heading steps (-2048..2047).
export const headingDiff = (a, b) => ((b - a + HEADINGS / 2) & (HEADINGS - 1)) - HEADINGS / 2;

export const STEP = { FIRED: 1, CRASH: 2, ROLLED: 4 };

const q32 = (v) => Math.round(v * 32) / 32;
const clampInt = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createPlaneState(x = CENTER, y = CENTER, h = 0, z = Z_SPAWN) {
  return { x, y, z, h, p: 0, v: PLANE.V_CRUISE, gun: 0, roll: 0, rdir: 0 };
}

export function copyPlaneState(d, s) {
  d.x = s.x; d.y = s.y; d.z = s.z; d.h = s.h; d.p = s.p; d.v = s.v; d.gun = s.gun; d.roll = s.roll; d.rdir = s.rdir;
  return d;
}

// Is the plane in the dodging part of its roll?
export const isRolling = (s) => s.roll > PLANE.ROLL_TICKS - PLANE.ROLL_ACTIVE;

// The next pitch: the stick sets a target angle (up = nose up), a centred
// stick levels out gently, and the sea and the ceiling win from the stick.
function stepPitch(s, ay) {
  const P = PLANE;
  let p = s.p;
  const want = Math.round(-ay * P.PITCH_MAX);
  if (want === 0) p = p > 0 ? Math.max(0, p - P.PITCH_LEVEL) : Math.min(0, p + P.PITCH_LEVEL);
  else if (want !== p) {
    const d = want - p;
    const ease = Math.round(d / P.PITCH_EASE);
    p += ease === 0 ? (d > 0 ? 1 : -1) : clampInt(ease, -P.PITCH_RATE, P.PITCH_RATE);
  }
  const lowest = -Math.floor((s.z - Z_MIN) * P.EDGE_GAIN);
  const highest = Math.floor((Z_MAX - s.z) * P.EDGE_GAIN);
  if (p < lowest) p = Math.min(lowest, s.p + P.PULL_RATE);
  else if (p > highest) p = Math.max(highest, s.p - P.PULL_RATE);
  s.p = clampInt(p, -P.PITCH_MAX, P.PITCH_MAX) + 0; // + 0: never a negative zero
}

// One tick. ax: stick left/right, ay: stick up/down (-1 = nose up), both
// -1..1 and quantized; buttons: BTN bits (A = guns, B = roll). cones: flat
// array of mountains, CONE_STRIDE floats each (see makeCones).
// Returns STEP bits: FIRED (a bullet leaves this tick), CRASH (hit a mountain), ROLLED.
export function stepPlane(s, ax, ay, buttons, cones) {
  const P = PLANE;
  let out = 0;

  stepPitch(s, ay);
  const cp = pitchCos(s.p);
  const sp = pitchSin(s.p);

  // Energy: gravity along the nose against drag towards cruise speed.
  const v = s.v + ((P.V_CRUISE - s.v) * P.DRAG - sp * P.GRAVITY) * P.DT;
  s.v = q32(v < P.V_MIN ? P.V_MIN : v > P.V_MAX ? P.V_MAX : v);

  // Turn: tighter when slow. Outside the arena the plane turns home by itself.
  const speedT = (s.v - P.V_MIN) / (P.V_MAX - P.V_MIN);
  const factor = 1 + P.TURN_SLOW_BONUS - speedT * (P.TURN_SLOW_BONUS + P.TURN_FAST_MALUS);
  let steps = Math.round(ax * P.TURN_STEPS * factor);
  let hx = DIR_X[s.h];
  let hy = DIR_Y[s.h];
  const cx = CENTER - s.x;
  const cy = CENTER - s.y;
  const d2 = cx * cx + cy * cy;
  if (d2 > ARENA_R * ARENA_R) {
    const d = Math.sqrt(d2);
    if ((hx * cx + hy * cy) / d < 0.6) steps = hx * cy - hy * cx >= 0 ? P.TURN_STEPS : -P.TURN_STEPS;
  }
  s.h = (s.h + steps) & (HEADINGS - 1);
  hx = DIR_X[s.h];
  hy = DIR_Y[s.h];

  // Evasive roll (hold Shift: rolls whenever it is ready).
  if (s.roll > 0) {
    s.roll--;
    if (s.roll === 0) s.rdir = 0; // the wire leaves both out when idle
  } else if (buttons & 2) {
    s.roll = P.ROLL_TICKS;
    s.rdir = ax < 0 ? 1 : 0;
    out |= STEP.ROLLED;
  }

  const flat = s.v * cp * P.DT;
  pos.x = s.x + hx * flat;
  pos.y = s.y + hy * flat;
  pos.z = s.z + sp * s.v * P.DT;
  if (isRolling(s)) {
    // Sideways: right of the heading is (-hy, hx).
    const side = s.rdir ? -P.ROLL_SPEED * P.DT : P.ROLL_SPEED * P.DT;
    pos.x += -hy * side;
    pos.y += hx * side;
  }

  // A plane that touches a mountain crashes; it is pushed out along the slope
  // so the prediction (and a shielded plane) never ends up inside the rock.
  if (pushOut(pos, cones, P.RADIUS)) out |= STEP.CRASH;
  s.x = q32(pos.x < WALL ? WALL : pos.x > WORLD - WALL ? WORLD - WALL : pos.x);
  s.y = q32(pos.y < WALL ? WALL : pos.y > WORLD - WALL ? WORLD - WALL : pos.y);
  s.z = q32(pos.z < Z_MIN ? Z_MIN : pos.z > Z_MAX ? Z_MAX : pos.z);

  // Guns: a shot every FIRE_TICKS while the trigger is held (not mid-roll).
  if (s.gun > 0) s.gun--;
  if (buttons & 1 && s.gun === 0 && !isRolling(s)) {
    s.gun = P.FIRE_TICKS;
    out |= STEP.FIRED;
  }
  return out;
}
const pos = { x: 0, y: 0, z: 0 }; // scratch: stepping allocates nothing

// ---------------------------------------------------------------------------
// Mountains: upright cones standing in the sea
// ---------------------------------------------------------------------------
// Per cone: x, y, base radius at sea level, peak height, and the outward
// normal of the slope (horizontal part, vertical part).
export const CONE_STRIDE = 6;
export function makeCones(list) {
  const out = new Float32Array(list.length * CONE_STRIDE);
  list.forEach((c, i) => {
    const len = Math.sqrt(c.r * c.r + c.peak * c.peak);
    out.set([c.x, c.y, c.r, c.peak, c.peak / len, c.r / len], i * CONE_STRIDE);
  });
  return out;
}

// Push the sphere (p, radius) out of every cone it touches. True when it touched one.
function pushOut(p, cones, radius) {
  let hit = false;
  for (let i = 0; i < cones.length; i += CONE_STRIDE) {
    const ox = p.x - cones[i];
    const oy = p.y - cones[i + 1];
    const reach = cones[i + 2] + radius * 2;
    const o2 = ox * ox + oy * oy;
    if (o2 >= reach * reach) continue;
    const d = Math.sqrt(o2);
    const up = p.z - cones[i + 3]; // above the peak
    const nh = cones[i + 4];
    const nz = cones[i + 5];
    let gap; // distance to the rock, and the direction away from it
    let gh = nh;
    let gz = nz;
    if (d * nz <= up * nh) { // the peak itself is the nearest rock
      gap = Math.sqrt(o2 + up * up);
      gh = gap > 0 ? d / gap : 0;
      gz = gap > 0 ? up / gap : 1;
    } else gap = d * nh + up * nz;
    if (gap >= radius) continue;
    hit = true;
    const push = radius - gap;
    p.x += (d > 0 ? ox / d : 1) * gh * push;
    p.y += (d > 0 ? oy / d : 0) * gh * push;
    p.z += gz * push;
  }
  return hit;
}

// How far along (dx, dy, dz) a ray from (x, y, z) gets before it hits a
// mountain, in multiples of that vector; `max` when nothing is in the way.
export function rayCones(x, y, z, dx, dy, dz, max, cones) {
  let best = max;
  const flat2 = dx * dx + dy * dy;
  for (let i = 0; i < cones.length; i += CONE_STRIDE) {
    const ox = x - cones[i];
    const oy = y - cones[i + 1];
    const slope = cones[i + 2] / cones[i + 3];
    const k2 = slope * slope;
    const down = cones[i + 3] - z; // below the peak
    // Inside the double cone where |o + t·d|² < k²(down - t·dz)²; only the half below the peak is rock.
    const c = ox * ox + oy * oy - k2 * down * down;
    if (c < 0 && down > 0) return 0;
    const a = flat2 - k2 * dz * dz;
    const b = ox * dx + oy * dy + k2 * down * dz;
    let t0;
    let t1;
    if (a < 1e-9 && a > -1e-9) {
      if (b === 0) continue;
      t0 = t1 = -c / (2 * b);
    } else {
      const disc = b * b - a * c;
      if (disc < 0) continue;
      const q = Math.sqrt(disc);
      t0 = (-b - q) / a;
      t1 = (-b + q) / a;
    }
    if (t0 >= 0 && t0 < best && down - t0 * dz > 0) best = t0;
    if (t1 >= 0 && t1 < best && down - t1 * dz > 0) best = t1;
  }
  return best;
}
