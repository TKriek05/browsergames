// Plane movement for Luchtgevecht. Runs on the server (authoritative) and on
// the client (prediction), so it is deterministic: only + - * /, Math.sqrt and
// Math.round, no trigonometry at runtime.
//
// The model is a fixed altitude band: every plane flies in the same horizontal
// layer (the world is 2D x/y, drawn as 3D x/FLY_Y/y). That keeps the netcode,
// the hit tests and the bots simple and cheap, and it makes the islands real
// obstacles you have to fly around instead of over.
//
// The state is exact on the wire, so reconciling never drifts:
//   x, y  multiples of 1/32 (u16 in the snapshot)
//   h     heading as an integer 0..4095 (direction table below)
//   v     speed, a multiple of 1/4 (u8 in the snapshot)
//   gun   ticks until the guns may fire again
//   roll  ticks left of the evasive roll + its cooldown, rdir its side
export const HEADINGS = 4096;
const QUARTER = HEADINGS / 4;

export const PLANE = {
  DT: 1 / 30,
  RADIUS: 4.5, // body radius for islands
  V_MIN: 34, // full brake
  V_CRUISE: 52,
  V_MAX: 78, // full throttle
  V_FLOOR: 20, // lowest speed the wire can carry
  ACCEL: 26, // per second, towards the throttle target
  DECEL: 34,
  TURN_STEPS: 30, // heading steps per tick at full stick (≈ 1.4 rad/s at cruise)
  TURN_SLOW_BONUS: 0.35, // braking turns this much tighter …
  TURN_FAST_MALUS: 0.2, // … full throttle this much wider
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
export const FLY_Y = 30; // flight altitude (3D only)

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

// Heading index → radians (rendering only) and back (spawns, bots).
export const headingToAngle = (h) => (h / HEADINGS) * Math.PI * 2;
export const angleToHeading = (a) => ((Math.round((a / (Math.PI * 2)) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS;
// Signed difference b - a in heading steps (-2048..2047).
export const headingDiff = (a, b) => ((b - a + HEADINGS / 2) & (HEADINGS - 1)) - HEADINGS / 2;

export const STEP = { FIRED: 1, CRASH: 2, ROLLED: 4 };

const q32 = (v) => Math.round(v * 32) / 32;
const q4 = (v) => Math.round(v * 4) / 4;

export function createPlaneState(x = CENTER, y = CENTER, h = 0) {
  return { x, y, h, v: PLANE.V_CRUISE, gun: 0, roll: 0, rdir: 0 };
}

export function copyPlaneState(d, s) {
  d.x = s.x; d.y = s.y; d.h = s.h; d.v = s.v; d.gun = s.gun; d.roll = s.roll; d.rdir = s.rdir;
  return d;
}

// Is the plane in the dodging part of its roll?
export const isRolling = (s) => s.roll > PLANE.ROLL_TICKS - PLANE.ROLL_ACTIVE;

// One tick. ax: stick left/right (-1..1, quantized), ay: stick up = throttle
// (negative = faster), buttons: BTN bits (A = guns, B = roll). obstacles: flat
// array [x, y, r, …] of mountain circles at flight altitude.
// Returns STEP bits: FIRED (a bullet leaves this tick), CRASH (hit a mountain), ROLLED.
export function stepPlane(s, ax, ay, buttons, obstacles) {
  const P = PLANE;
  let out = 0;

  // Throttle: up = faster, down = brake, centre = cruise.
  let target = ay < 0 ? P.V_CRUISE - ay * (P.V_MAX - P.V_CRUISE) : P.V_CRUISE - ay * (P.V_CRUISE - P.V_MIN);
  target = q4(target);
  let v = s.v;
  if (v < target) v = v + P.ACCEL * P.DT > target ? target : v + P.ACCEL * P.DT;
  else if (v > target) v = v - P.DECEL * P.DT < target ? target : v - P.DECEL * P.DT;
  s.v = q4(v);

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
  if (s.roll > 0) s.roll--;
  else if (buttons & 2) {
    s.roll = P.ROLL_TICKS;
    s.rdir = ax < 0 ? 1 : 0;
    out |= STEP.ROLLED;
  }

  let x = s.x + hx * s.v * P.DT;
  let y = s.y + hy * s.v * P.DT;
  if (isRolling(s)) {
    // Sideways: right of the heading is (-hy, hx).
    const side = s.rdir ? -P.ROLL_SPEED * P.DT : P.ROLL_SPEED * P.DT;
    x += -hy * side;
    y += hx * side;
  }

  // Mountains: a plane that touches one crashes; push it out so the
  // prediction never ends up inside the rock.
  for (let i = 0; i < obstacles.length; i += 3) {
    const ox = x - obstacles[i];
    const oy = y - obstacles[i + 1];
    const r = obstacles[i + 2] + P.RADIUS;
    const o2 = ox * ox + oy * oy;
    if (o2 >= r * r) continue;
    out |= STEP.CRASH;
    const od = Math.sqrt(o2) || 1;
    x = obstacles[i] + (ox / od) * r;
    y = obstacles[i + 1] + (oy / od) * r;
  }
  s.x = q32(x < WALL ? WALL : x > WORLD - WALL ? WORLD - WALL : x);
  s.y = q32(y < WALL ? WALL : y > WORLD - WALL ? WORLD - WALL : y);

  // Guns: a shot every FIRE_TICKS while the trigger is held (not mid-roll).
  if (s.gun > 0) s.gun--;
  if (buttons & 1 && s.gun === 0 && !isRolling(s)) {
    s.gun = P.FIRE_TICKS;
    out |= STEP.FIRED;
  }
  return out;
}
