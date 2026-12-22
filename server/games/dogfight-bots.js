// Luchtgevecht bots. Cheap per tick: a target choice a few times per second,
// then steering in 3D: lead aiming with heading and pitch, feelers that go
// around or over the mountains, and a fire cone. They see what a pilot sees:
// no shooting through mountains, and they only fire when the target is inside
// their cone. They fly with the same stick input as humans (stepPlane), so
// they cannot cheat the physics.
import {
  DIR_X, DIR_Y, PLANE, CENTER, ARENA_R, CONE_STRIDE, PITCH_UNIT,
  pitchCos, pitchSin, angleToHeading, angleToPitch, headingDiff,
} from '../../shared/physics/dogfight.js';
import { DOG_RULES as R, clearLine } from '../../shared/games/dogfight.js';
import { BTN } from '../../shared/messages.js';

const LEVELS = {
  //        think s  lead  fire cone (heading steps)  range  turn gain  wobble  rockets  roll chance
  easy: { think: 1.1, lead: 0.15, cone: 150, range: 170, gain: 0.55, wobble: 0.35, rockets: false, roll: 0 },
  normal: { think: 0.6, lead: 0.7, cone: 95, range: 200, gain: 0.85, wobble: 0.12, rockets: true, roll: 0.45 },
  hard: { think: 0.3, lead: 1, cone: 60, range: 215, gain: 1, wobble: 0.03, rockets: true, roll: 0.9 },
};

const AVOID_MARGIN = 24; // keep this far from the mountains
const CLEAR_ABOVE = 16; // … and this far above a peak we fly over
const LOOK_S = 1.6; // feeler length in seconds of flight
const LOW = 30; // below this height a bot stops diving
const SLOW = 40; // below this speed it stops climbing steeply
const PATROL_LOW = 50; // patrol height without a target: PATROL_LOW + 0..PATROL_BAND
const PATROL_BAND = 80;

export function createDogBot() {
  return {
    think: 0, target: null, wobble: 0, wobbleP: 0, wobbleT: 0, rollWant: false, jink: 0, cruiseZ: 80,
    out: { ax: 0, ay: 0, buttons: 0 },
  };
}

const clamp1 = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);

// Returns the reused { ax, ay, buttons } input for this tick.
export function stepDogBot(e, game, dt, rng) {
  const b = e.bot;
  const L = LEVELS[e.player.botLevel] ?? LEVELS.normal;
  const s = e.s;
  const out = b.out;
  const cones = game.cones;

  b.think -= dt;
  if (b.think <= 0) {
    b.think = L.think * (0.8 + rng() * 0.4);
    b.target = pickTarget(e, game, cones);
    const danger = L.roll > 0 && threatened(e, game);
    b.rollWant = danger && rng() < L.roll;
    // Chased: also break up or down for a moment.
    b.jink = danger ? (s.z > 100 || rng() < 0.4 ? -0.8 : 0.8) : 0;
    b.cruiseZ = PATROL_LOW + ((e.player.slot * 37) % PATROL_BAND);
  }
  b.wobbleT -= dt;
  if (b.wobbleT <= 0) {
    b.wobbleT = 0.4 + rng() * 0.6;
    b.wobble = (rng() * 2 - 1) * L.wobble;
    b.wobbleP = (rng() * 2 - 1) * L.wobble * 0.4;
  }

  let want = s.h;
  let climb = 0; // wanted pitch, -1..1 of PITCH_MAX
  let fire = false;
  let rocket = false;
  // The target may have left the room (or been shot down) since we chose it.
  const t = b.target && b.target.alive && game.ents.includes(b.target) ? b.target : null;
  if (t) {
    const ts = t.s;
    const dx = ts.x - s.x;
    const dy = ts.y - s.y;
    const dz = ts.z - s.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    // Lead: where the target will be when a bullet gets there.
    const lt = (dist / R.BULLET_SPEED) * L.lead * ts.v;
    const flat = pitchCos(ts.p) * lt;
    const ax = dx + DIR_X[ts.h] * flat;
    const ay = dy + DIR_Y[ts.h] * flat;
    const az = dz + pitchSin(ts.p) * lt;
    want = angleToHeading(Math.atan2(ay, ax));
    const wantP = angleToPitch(Math.atan2(az, Math.sqrt(ax * ax + ay * ay)));
    climb = wantP / PLANE.PITCH_MAX;
    const offH = headingDiff(s.h, want);
    const offP = (wantP - s.p) * PITCH_UNIT;
    fire = offH * offH + offP * offP < L.cone * L.cone && dist < L.range && clearLine(s, ts, cones);
    // Rockets: once the server reports a full lock.
    if (L.rockets && e.rocketCd <= 0 && e.lockTarget === t && e.lockTicks >= R.LOCK_TICKS) rocket = true;
  } else {
    // Nobody in sight: patrol towards the middle in wide circles.
    want = angleToHeading(Math.atan2(CENTER - s.y, CENTER - s.x) + 0.9);
    climb = (b.cruiseZ - s.z) / 60;
  }
  if (!fire && b.jink !== 0) climb = b.jink;
  // Energy and height: no steep climb when slow, no dive into the waves.
  if (s.v < SLOW && climb > 0.3) climb = 0.3;
  if (s.z < LOW && climb < 0) climb = 0;

  let ax = (headingDiff(s.h, want) / 60) * L.gain + b.wobble;
  climb = clamp1(climb) + b.wobbleP;

  // Feelers: the nearest mountain on our course wins over everything else.
  const hx = DIR_X[s.h];
  const hy = DIR_Y[s.h];
  const rise = pitchSin(s.p) / pitchCos(s.p);
  const look = s.v * LOOK_S + 30;
  let danger = 0;
  let side = 0;
  let over = false;
  for (let i = 0; i < cones.length; i += CONE_STRIDE) {
    const ox = cones[i] - s.x;
    const oy = cones[i + 1] - s.y;
    const along = ox * hx + oy * hy;
    const reach = cones[i + 2] + AVOID_MARGIN;
    if (along < -reach || along > look + reach) continue;
    // The width of the rock at the lowest height we will have on the way there.
    const peak = cones[i + 3];
    const zThere = s.z + Math.min(0, rise) * Math.max(0, along);
    if (zThere > peak + CLEAR_ABOVE) continue;
    const r = cones[i + 2] * Math.max(0, 1 - (zThere - CLEAR_ABOVE) / peak) + AVOID_MARGIN * 0.6 + PLANE.RADIUS;
    const perp = ox * -hy + oy * hx; // > 0: the mountain is to our right
    if (along < -r || along > look + r || Math.abs(perp) > r) continue;
    const urgency = 1 - Math.max(0, along - r * 0.5) / (look + r);
    if (urgency > danger) {
      danger = urgency;
      side = perp >= 0 ? -1 : 1;
      // Nearly at the top already: go over it instead of around it.
      over = s.z + Math.max(0, along) * 0.6 > peak + CLEAR_ABOVE;
    }
  }
  if (danger > 0) {
    ax = over ? side * 0.4 : side;
    climb = 1;
    if (danger > 0.3) fire = false;
  }

  // Arena edge: head home well before the auto-turn kicks in.
  const cx = CENTER - s.x;
  const cy = CENTER - s.y;
  if (cx * cx + cy * cy > (ARENA_R - 50) * (ARENA_R - 50) && danger === 0) {
    const home = angleToHeading(Math.atan2(cy, cx));
    ax = headingDiff(s.h, home) / 40;
  }

  out.ax = Math.round(clamp1(ax) * 127) / 127;
  out.ay = Math.round(clamp1(-climb) * 127) / 127;
  out.buttons = (fire ? BTN.A : 0) | (b.rollWant ? BTN.B : 0) | (rocket ? BTN.X : 0);
  if (b.rollWant && s.roll > 0) b.rollWant = false;
  return out;
}

// The best visible enemy: close and in front counts most.
function pickTarget(e, game, cones) {
  const s = e.s;
  const flat = pitchCos(s.p);
  const hx = DIR_X[s.h] * flat;
  const hy = DIR_Y[s.h] * flat;
  const hz = pitchSin(s.p);
  let best = null;
  let bestScore = Infinity;
  for (const o of game.ents) {
    if (o === e || !o.alive) continue;
    const dx = o.s.x - s.x;
    const dy = o.s.y - s.y;
    const dz = o.s.z - s.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const front = (dx * hx + dy * hy + dz * hz) / d;
    let score = d * (1.6 - front * 0.6);
    if (!clearLine(s, o.s, cones)) score *= 2.5; // hidden: only if nothing better
    if (o.shield > 0) score *= 1.5;
    if (score < bestScore) { bestScore = score; best = o; }
  }
  return best;
}

// Someone has (almost) locked a rocket on us, or a rocket chases us.
function threatened(e, game) {
  for (const o of game.ents) if (o !== e && o.lockTarget === e && o.lockTicks > R.LOCK_TICKS / 2) return true;
  for (const r of game.rockets.list) if (r.on && r.target === e) return true;
  return false;
}
