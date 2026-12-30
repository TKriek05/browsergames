// Tuimelrace: obstacle course physics that client and server share.
//
// Every obstacle is a pure function of (course, k), where k is an integer
// course tick (30 per second since the start of the course). A runner carries
// its own course clock `s.k` in its state: each applied input advances it by
// one, so the owner's prediction and the server see exactly the same obstacle
// positions for the same input, no matter when the server gets the input.
//
// Determinism: only + - * /, Math.sqrt, Math.floor and Math.round on doubles
// (IEEE, no FMA in JS), angles in turns through our own sine polynomial (no
// Math.sin). All runner state is quantized at the end of a step (1/256 of a
// unit, ticks as integers), so it is exact in float32 and travels exactly in
// the snapshot as integers.
//
// World: x = sideways, y = along the course (forward = +y), z = height.
export const TB = {
  DT: 1 / 30,
  R: 0.8, // runner radius
  H: 2, // runner height
  RUN: 9, // run speed (units/s)
  ACCEL: 70, // on the ground
  AIR_ACCEL: 22,
  STUN_GROUND: 20, // a stunned runner slides to a stop this slowly …
  STUN_AIR: 3, // … and keeps flying
  G: 32,
  JUMP_V: 11.6,
  STEP_UP: 0.6, // walk up a ledge this high
  SNAP: 0.5, // stay glued to a floor that drops away this far per tick
  COYOTE: 4, // ticks after leaving a ledge you can still jump
  JUMP_BUFFER: 5, // ticks a jump press is remembered before landing
  PUSH_COOL: 36, // ticks between pushes
  PUSH_LUNGE: 3,
  PUSH_REACH: 2.7, // server: centre distance of a push hit
  PUSH_SPEED: 13,
  PUSH_UP: 4,
  PUSH_STUN: 14,
  SLIDE: 30, // acceleration down a tilted floor per unit of slope
  KNOCK: 9, // obstacle knockback (plus the obstacle's own speed)
  KNOCK_UP: 6.5,
  HIT_STUN: 20,
  KILL_Z: -14,
  SPEED_MAX: 60,
  ICE_ACCEL: 9, // steering on an ice floor (box.ice)
  ICE_STUN: 4, // a stunned runner on ice barely slows down
  BOUNCE_BOOST: 4.5, // a jump pressed as you land on a trampoline (box.bounce) adds this
};

export const NONE = 255; // no platform
export const BIT = { PREV_A: 1, PREV_B: 2 };
export const EV = { JUMP: 1, HIT: 2, RESPAWN: 4, CHECKPOINT: 8, PUSH: 16, LAND: 32, BOUNCE: 64 };
export const HZ = { SWEEP: 0, WHEEL: 1, HAMMER: 2 };
// Buttons as the realtime input sends them (BTN.A, BTN.B).
const BTN_JUMP = 1;
const BTN_PUSH = 2;

const TWO_PI = 6.283185307179586;
const q = (v) => Math.round(v * 256) / 256;
const qy = (v) => Math.round(v * 128) / 128; // y travels as u16 at 1/128
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// sin(2π·u) for u in turns. Range reduction by symmetry, then a Taylor
// polynomial up to x^11 on [0, π/2] (error < 1e-8).
export function sinTurn(u) {
  u -= Math.floor(u);
  let sign = 1;
  if (u >= 0.5) {
    u -= 0.5;
    sign = -1;
  }
  if (u > 0.25) u = 0.5 - u;
  const x = u * TWO_PI;
  const x2 = x * x;
  return sign * x * (1 - (x2 / 6) * (1 - (x2 / 20) * (1 - (x2 / 42) * (1 - (x2 / 72) * (1 - x2 / 110)))));
}
export const cosTurn = (u) => sinTurn(u + 0.25);

// Phase in [0, 1) of a cycle of P ticks shifted by off ticks. k may be
// fractional for rendering; for integer k it is exact and periodic.
export function phase(k, P, off) {
  const t = (k + off) % P;
  return (t < 0 ? t + P : t) / P;
}

// --- Boxes (floors, walls, moving/tilting/conveyor platforms) -----------------------
// b: { cx, cy, z (top), hx, hy, th, mx, my, mz, tilt, P, off, cvx, cvy, cp, finish, ice, bounce }
// ice: slippery (little grip); bounce > 0: a trampoline that launches you
// upwards at that speed the moment you touch it. A course may set its own
// gravity C.g (low gravity in space); default TB.G.
const OFF = { x: 0, y: 0, z: 0 };
export function boxOffset(b, k, out = OFF) {
  if (!b.P) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return out;
  }
  const s = sinTurn(phase(k, b.P, b.off));
  out.x = b.mx * s;
  out.y = b.my * s;
  out.z = b.mz * s;
  return out;
}

// Slope (dz/dx) of a tilting box at tick k.
export const boxTilt = (b, k) => (b.tilt ? b.tilt * sinTurn(phase(k, b.P, b.off + (b.P >> 2))) : 0);

// --- Hazards ------------------------------------------------------------------------------
// h: { type, cx, cy, cz, L, r, w, z0, zh, P, off, dir, amp, arms }
// SWEEP: a bar rotating about a vertical axis (cx, cy), between heights z0 and z0 + zh.
// WHEEL: arms rotating about the y axis at (cx, y = cy, z = cz): a windmill across the path.
// HAMMER: a pendulum hanging from (cx, cy, cz), arm L, swinging sideways by ±amp turns.
export function hazardAngle(h, k) {
  if (h.type === HZ.HAMMER) return h.amp * sinTurn(phase(k, h.P, h.off));
  return phase(k, h.P, h.off) * h.dir;
}

// --- Course queries -------------------------------------------------------------------------
export function bucketOf(C, y) {
  const b = Math.floor((y - C.y0) / C.bucket);
  return b < 0 ? 0 : b >= C.nb ? C.nb - 1 : b;
}

const o0 = { x: 0, y: 0, z: 0 };
const o1 = { x: 0, y: 0, z: 0 };
const cp1 = { x: 0, y: 0 };
const seg = { d2: 0, s: 0, t: 0 };

// Highest floor under (x, y) at tick k with its top at most `maxZ`.
// Writes the box index into out.i (NONE when there is none) and returns the top.
export function groundAt(C, x, y, k, maxZ, out) {
  const list = C.boxBuckets[bucketOf(C, y)];
  let best = -1e9;
  out.i = NONE;
  for (let n = 0; n < list.length; n++) {
    const i = list[n];
    const b = C.boxes[i];
    boxOffset(b, k, o1);
    const lx = x - (b.cx + o1.x);
    const ly = y - (b.cy + o1.y);
    const m = TB.R * 0.45; // you stand on a floor until your centre is almost over the edge
    if (lx < -b.hx - m || lx > b.hx + m || ly < -b.hy - m || ly > b.hy + m) continue;
    const top = b.z + o1.z + (b.tilt ? lx * boxTilt(b, k) : 0);
    if (top <= maxZ && top > best) {
      best = top;
      out.i = i;
    }
  }
  return best;
}

// Push the runner out of boxes that are too high to step onto.
function walls(s, C, k) {
  const list = C.boxBuckets[bucketOf(C, s.y)];
  const R = TB.R;
  for (let n = 0; n < list.length; n++) {
    const b = C.boxes[list[n]];
    boxOffset(b, k, o1);
    const cx = b.cx + o1.x;
    const cy = b.cy + o1.y;
    const lx = s.x - cx;
    const ly = s.y - cy;
    if (lx <= -b.hx - R || lx >= b.hx + R || ly <= -b.hy - R || ly >= b.hy + R) continue;
    const px = clamp(lx, -b.hx, b.hx);
    const py = clamp(ly, -b.hy, b.hy);
    const top = b.z + o1.z + (b.tilt ? px * boxTilt(b, k) : 0);
    if (top <= s.z + TB.STEP_UP || top - b.th >= s.z + TB.H) continue;
    let dx = lx - px;
    let dy = ly - py;
    const d2 = dx * dx + dy * dy;
    if (d2 > 1e-9) {
      if (d2 >= R * R) continue;
      const d = Math.sqrt(d2);
      dx /= d;
      dy /= d;
      s.x = cx + px + dx * R;
      s.y = cy + py + dy * R;
    } else {
      // Centre inside the box: out along the shortest way.
      const ex = b.hx - (lx < 0 ? -lx : lx);
      const ey = b.hy - (ly < 0 ? -ly : ly);
      if (ex < ey) {
        dx = lx < 0 ? -1 : 1;
        dy = 0;
        s.x = cx + dx * (b.hx + R);
      } else {
        dx = 0;
        dy = ly < 0 ? -1 : 1;
        s.y = cy + dy * (b.hy + R);
      }
    }
    const into = s.vx * dx + s.vy * dy;
    if (into < 0) {
      s.vx -= into * dx;
      s.vy -= into * dy;
    }
  }
}

// Closest points of two 2D segments p1-q1 and p2-q2 (Ericson). Writes seg.d2/s/t.
function segSeg(p1x, p1y, q1x, q1y, p2x, p2y, q2x, q2y) {
  const d1x = q1x - p1x, d1y = q1y - p1y;
  const d2x = q2x - p2x, d2y = q2y - p2y;
  const rx = p1x - p2x, ry = p1y - p2y;
  const a = d1x * d1x + d1y * d1y;
  const e = d2x * d2x + d2y * d2y;
  const f = d2x * rx + d2y * ry;
  let s = 0;
  let t = 0;
  if (a <= 1e-12 && e <= 1e-12) {
    s = 0;
    t = 0;
  } else if (a <= 1e-12) {
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry;
    if (e <= 1e-12) {
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y;
      const den = a * e - b * b;
      s = den > 1e-12 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  const dx = p1x + d1x * s - (p2x + d2x * t);
  const dy = p1y + d1y * s - (p2y + d2y * t);
  seg.d2 = dx * dx + dy * dy;
  seg.s = s;
  seg.t = t;
}

// Hit test of one hazard at tick k; on a hit: push out, knock away, stun.
function hazard(s, h, k) {
  const R = TB.R;
  const turnsPerSec = 1 / (h.P * TB.DT);
  if (h.type === HZ.SWEEP) {
    if (s.z >= h.z0 + h.zh || s.z + TB.H <= h.z0) return false;
    const u = hazardAngle(h, k);
    let hit = false;
    for (let a = 0; a < h.arms; a++) {
      const ua = u + a / (2 * h.arms);
      const c = cosTurn(ua);
      const sn = sinTurn(ua);
      const lx = s.x - h.cx;
      const ly = s.y - h.cy;
      const t = clamp(lx * c + ly * sn, -h.L, h.L);
      let dx = lx - t * c;
      let dy = ly - t * sn;
      const d2 = dx * dx + dy * dy;
      const min = R + h.r;
      if (d2 >= min * min) continue;
      // Contact point speed: ω × r (ω in rad/s, sign = direction of rotation).
      const w = TWO_PI * turnsPerSec * h.dir;
      const vcx = -sn * t * w;
      const vcy = c * t * w;
      let d = Math.sqrt(d2);
      if (d < 1e-6) {
        // Exactly on the bar: out the way the bar moves.
        const vl = Math.sqrt(vcx * vcx + vcy * vcy);
        dx = vl > 1e-6 ? vcx / vl : -sn;
        dy = vl > 1e-6 ? vcy / vl : c;
        d = 1;
      } else {
        dx /= d;
        dy /= d;
      }
      s.x = h.cx + t * c + dx * min;
      s.y = h.cy + t * sn + dy * min;
      s.vx = dx * TB.KNOCK + vcx;
      s.vy = dy * TB.KNOCK + vcy;
      s.vz = TB.KNOCK_UP;
      hit = true;
      break;
    }
    return hit;
  }
  if (h.type === HZ.WHEEL) {
    const dy0 = s.y - h.cy;
    if (dy0 >= h.w + R || dy0 <= -h.w - R) return false;
    const u = hazardAngle(h, k);
    for (let a = 0; a < h.arms; a++) {
      const ua = u + a / (2 * h.arms);
      const c = cosTurn(ua);
      const sn = sinTurn(ua);
      // Arm from end to end (x, z) against the runner's axis (x, z+R … z+H-R).
      segSeg(h.cx - c * h.L, h.cz - sn * h.L, h.cx + c * h.L, h.cz + sn * h.L, s.x, s.z + R, s.x, s.z + TB.H - R);
      const min = R + h.r;
      if (seg.d2 >= min * min) continue;
      const along = (seg.s * 2 - 1) * h.L; // distance of the contact point from the axle
      const w = TWO_PI * turnsPerSec * h.dir;
      const vx = -sn * along * w;
      const vz = c * along * w;
      const px = h.cx + c * along;
      let nx = s.x - px;
      nx = nx > 0.05 ? 1 : nx < -0.05 ? -1 : vx >= 0 ? 1 : -1;
      s.x = px + nx * min;
      s.vx = nx * TB.KNOCK + vx * 0.6;
      s.vy = (dy0 >= 0 ? 1 : -1) * 3;
      s.vz = TB.KNOCK_UP + (vz > 0 ? vz * 0.4 : 0);
      return true;
    }
    return false;
  }
  // HAMMER
  const dy0 = s.y - h.cy;
  if (dy0 >= h.w + R || dy0 <= -h.w - R) return false;
  const ph = phase(k, h.P, h.off);
  const ang = h.amp * sinTurn(ph);
  const hx = h.cx + h.L * sinTurn(ang);
  const hz = h.cz - h.L * cosTurn(ang);
  // Head (a drum along y) against the runner's axis.
  segSeg(hx, hz, hx, hz, s.x, s.z + R, s.x, s.z + TB.H - R);
  const min = R + h.r;
  if (seg.d2 >= min * min) return false;
  // Head speed (sideways): dφ/dt · L · cos φ, dφ/dt = 2π·amp·2π/P·cos(2π·phase).
  const dphi = TWO_PI * h.amp * TWO_PI * turnsPerSec * cosTurn(ph);
  const vx = dphi * h.L * cosTurn(ang);
  let nx = s.x - hx;
  nx = nx > 0.05 ? 1 : nx < -0.05 ? -1 : vx >= 0 ? 1 : -1;
  s.x = hx + nx * min;
  s.vx = nx * TB.KNOCK + vx * 0.7;
  s.vy = (dy0 >= 0 ? 1 : -1) * 2;
  s.vz = TB.KNOCK_UP + 1;
  return true;
}

function hazards(s, C, k) {
  const list = C.hazBuckets[bucketOf(C, s.y)];
  for (let n = 0; n < list.length; n++) {
    if (hazard(s, C.hazards[list[n]], k)) return true;
  }
  return false;
}

// --- Runner -------------------------------------------------------------------------------------
export function createRunner(lane = 0) {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx: 0, fy: 1, k: 0, stun: 0, cool: 0, air: 0, jb: 0, plat: NONE, cp: 0, bits: 0, lane };
}

// Spawn spot of a lane at a checkpoint (lanes spread sideways).
export function spawnPoint(C, cp, lane, out) {
  const c = C.checkpoints[cp];
  out.x = q(c.x + (lane - 2.5) * c.spread);
  out.y = qy(c.y);
  out.z = q(c.z);
  return out;
}

export function placeRunner(s, C, cp, k) {
  spawnPoint(C, cp, s.lane, cp1);
  s.x = cp1.x;
  s.y = cp1.y;
  s.z = cp1.z;
  s.vx = 0;
  s.vy = 0;
  s.vz = 0;
  s.fx = 0;
  s.fy = 1;
  s.stun = 0;
  s.air = 0;
  s.jb = 0;
  s.plat = C.checkpoints[cp].box;
  s.cp = cp;
  s.k = k;
}

const gnd = { i: NONE };

// One tick. (wx, wy): wanted direction in world space (|w| ≤ 1, forward = +y),
// btn: jump (1) and push (2) bits. Returns EV bits.
export function stepRunner(s, C, wx, wy, btn) {
  const P = TB;
  const DT = P.DT;
  let ev = 0;
  const k0 = s.k;
  const k1 = k0 + 1;
  let ground = s.plat !== NONE;
  const ice = ground && C.boxes[s.plat].ice;

  // 1. The floor you stand on carries you (moving, conveyor) or lets you slide (tilting).
  if (ground) {
    const b = C.boxes[s.plat];
    if (b.P && (b.mx || b.my || b.mz)) {
      boxOffset(b, k0, o0);
      boxOffset(b, k1, o1);
      s.x += o1.x - o0.x;
      s.y += o1.y - o0.y;
      s.z += o1.z - o0.z;
    }
    if (b.cvx || b.cvy) {
      s.x += b.cvx * DT;
      s.y += b.cvy * DT;
    }
    if (b.tilt) s.vx -= boxTilt(b, k1) * P.SLIDE * DT;
  }

  // 2. Timers and button edges.
  if (s.stun > 0) s.stun--;
  if (s.cool > 0) s.cool--;
  if (s.jb > 0) s.jb--;
  const a = (btn & BTN_JUMP) !== 0;
  const pb = (btn & BTN_PUSH) !== 0;
  if (a && !(s.bits & BIT.PREV_A)) s.jb = P.JUMP_BUFFER;

  // 3. Steering: approach the wanted velocity.
  let m = Math.sqrt(wx * wx + wy * wy);
  if (m > 1) {
    wx /= m;
    wy /= m;
    m = 1;
  }
  if (m > 0.15 && s.stun === 0) {
    s.fx = Math.round((wx / m) * 127) / 127;
    s.fy = Math.round((wy / m) * 127) / 127;
  }
  const control = s.stun === 0;
  const tx = control ? wx * P.RUN : 0;
  const ty = control ? wy * P.RUN : 0;
  const acc = (control ? (ground ? (ice ? P.ICE_ACCEL : P.ACCEL) : P.AIR_ACCEL) : ground ? (ice ? P.ICE_STUN : P.STUN_GROUND) : P.STUN_AIR) * DT;
  const dvx = tx - s.vx;
  const dvy = ty - s.vy;
  const dv = Math.sqrt(dvx * dvx + dvy * dvy);
  if (dv <= acc) {
    s.vx = tx;
    s.vy = ty;
  } else {
    s.vx += (dvx / dv) * acc;
    s.vy += (dvy / dv) * acc;
  }

  // 4. Jump (with a jump buffer and coyote time) and push.
  if (s.jb > 0 && control && (ground || s.air <= P.COYOTE)) {
    s.vz = P.JUMP_V;
    s.jb = 0;
    s.air = P.COYOTE + 1;
    ground = false;
    s.plat = NONE;
    ev |= EV.JUMP;
  }
  if (pb && !(s.bits & BIT.PREV_B) && s.cool === 0 && control) {
    s.cool = P.PUSH_COOL;
    s.vx += s.fx * P.PUSH_LUNGE;
    s.vy += s.fy * P.PUSH_LUNGE;
    ev |= EV.PUSH;
  }
  s.bits = (a ? BIT.PREV_A : 0) | (pb ? BIT.PREV_B : 0);

  // 5. Move: sideways against walls, then up/down onto floors.
  s.x += s.vx * DT;
  s.y += s.vy * DT;
  walls(s, C, k1);
  const zPrev = s.z;
  if (!ground) s.vz -= (C.g ?? P.G) * DT;
  s.z += s.vz * DT;
  const top = groundAt(C, s.x, s.y, k1, (zPrev > s.z ? zPrev : s.z) + P.STEP_UP, gnd);
  const wasGround = s.plat !== NONE;
  if (gnd.i !== NONE && s.vz <= 0 && (s.z <= top || (ground && top >= s.z - P.SNAP))) {
    if (!wasGround && s.vz < -4) ev |= EV.LAND;
    s.z = top;
    s.vz = 0;
    s.plat = gnd.i;
    s.air = 0;
    const bounce = C.boxes[gnd.i].bounce;
    if (bounce) {
      // Trampoline: straight back up (higher with a jump pressed just now).
      s.vz = bounce + (s.jb > 0 && control ? P.BOUNCE_BOOST : 0);
      s.jb = 0;
      s.plat = NONE;
      s.air = P.COYOTE + 1;
      ev |= EV.BOUNCE;
    }
  } else {
    s.plat = NONE;
    if (ground) s.vz = 0; // walked off a ledge: start falling from rest
    if (s.air < 31) s.air++;
  }

  // 6. Obstacles hit you, at the same tick as the floors.
  if (hazards(s, C, k1)) {
    s.stun = P.HIT_STUN;
    s.plat = NONE;
    s.air = P.COYOTE + 1;
    ev |= EV.HIT;
  }

  // 7. Checkpoints, falling out of the course.
  if (s.plat !== NONE) {
    const cp = C.boxes[s.plat].cp;
    if (cp > s.cp) {
      s.cp = cp;
      ev |= EV.CHECKPOINT;
    }
  }
  if (s.z < P.KILL_Z) {
    placeRunner(s, C, s.cp, k1);
    ev |= EV.RESPAWN;
  }

  s.k = k1;
  quantize(s);
  return ev;
}

// Input packet → world direction (stick up = forward = +y).
export const stepInput = (s, C, input) => stepRunner(s, C, input.ax, -input.ay, input.buttons);

export function quantize(s) {
  const V = TB.SPEED_MAX;
  s.x = q(clamp(s.x, -120, 120));
  s.y = qy(clamp(s.y, -16, 490));
  s.z = q(clamp(s.z, -60, 120));
  s.vx = q(clamp(s.vx, -V, V));
  s.vy = q(clamp(s.vy, -V, V));
  s.vz = q(clamp(s.vz, -V, V));
}

// Knock a runner away (push by another runner; server only, then predicted
// by its owner through the snapshot).
export function knock(s, dx, dy, speed, up, stun) {
  s.vx = dx * speed;
  s.vy = dy * speed;
  s.vz = up;
  s.stun = stun > s.stun ? stun : s.stun;
  s.plat = NONE;
  s.air = TB.COYOTE + 1;
  quantize(s);
}
