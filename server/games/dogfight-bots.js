// Luchtgevecht bots. Cheap per tick: a target choice a few times per second,
// then steering with feelers around the mountains, lead aiming and a fire
// cone. They see what a pilot sees: no shooting through mountains, and they
// only fire when the target is inside their cone. They fly with the same
// stick input as humans (stepPlane), so they cannot cheat the physics.
import { DIR_X, DIR_Y, PLANE, CENTER, ARENA_R, angleToHeading, headingDiff } from '../../shared/physics/dogfight.js';
import { DOG_RULES as R, clearLine } from '../../shared/games/dogfight.js';
import { BTN } from '../../shared/messages.js';

const LEVELS = {
  //        think s  lead  fire cone (heading steps)  range  turn gain  wobble  rockets  roll chance
  easy: { think: 1.1, lead: 0.15, cone: 150, range: 170, gain: 0.55, wobble: 0.35, rockets: false, roll: 0 },
  normal: { think: 0.6, lead: 0.7, cone: 95, range: 200, gain: 0.85, wobble: 0.12, rockets: true, roll: 0.45 },
  hard: { think: 0.3, lead: 1, cone: 60, range: 215, gain: 1, wobble: 0.03, rockets: true, roll: 0.9 },
};

const AVOID_MARGIN = 22; // keep this far from the mountains
const LOOK_S = 1.5; // feeler length in seconds of flight

export function createDogBot() {
  return { think: 0, target: null, wobble: 0, wobbleT: 0, rollWant: false, out: { ax: 0, ay: 0, buttons: 0 } };
}

const clamp1 = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);

// Returns the reused { ax, ay, buttons } input for this tick.
export function stepDogBot(e, game, dt, rng) {
  const b = e.bot;
  const L = LEVELS[e.player.botLevel] ?? LEVELS.normal;
  const s = e.s;
  const out = b.out;
  const obstacles = game.obstacles;
  const hx = DIR_X[s.h];
  const hy = DIR_Y[s.h];

  b.think -= dt;
  if (b.think <= 0) {
    b.think = L.think * (0.8 + rng() * 0.4);
    b.target = pickTarget(e, game, obstacles);
    b.rollWant = L.roll > 0 && threatened(e, game) && rng() < L.roll;
  }
  b.wobbleT -= dt;
  if (b.wobbleT <= 0) {
    b.wobbleT = 0.4 + rng() * 0.6;
    b.wobble = (rng() * 2 - 1) * L.wobble;
  }

  let want = s.h;
  let throttle = 0;
  let fire = false;
  let rocket = false;
  // The target may have left the room (or been shot down) since we chose it.
  const t = b.target && b.target.alive && game.ents.includes(b.target) ? b.target : null;
  if (t) {
    const ts = t.s;
    const dx = ts.x - s.x;
    const dy = ts.y - s.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    // Lead: where the target will be when a bullet gets there.
    const lt = (dist / R.BULLET_SPEED) * L.lead;
    const ax = ts.x + DIR_X[ts.h] * ts.v * lt;
    const ay = ts.y + DIR_Y[ts.h] * ts.v * lt;
    want = angleToHeading(Math.atan2(ay - s.y, ax - s.x));
    const ahead = (dx * hx + dy * hy) / dist;
    if (ahead > 0.5 && dist > 160) throttle = -1;
    else if (ahead > 0.5 && dist < 60) throttle = 0.8;
    else if (ahead < -0.2 && dist < 120) throttle = -1;
    const off = Math.abs(headingDiff(s.h, want));
    fire = off < L.cone && dist < L.range && clearLine(s.x, s.y, ts.x, ts.y, obstacles);
    // Rockets: once the server reports a full lock.
    if (L.rockets && e.rocketCd <= 0 && e.lockTarget === t && e.lockTicks >= R.LOCK_TICKS) rocket = true;
  } else {
    // Nobody in sight: patrol towards the middle in wide circles.
    want = angleToHeading(Math.atan2(CENTER - s.y, CENTER - s.x) + 0.9);
  }

  let ax = (headingDiff(s.h, want) / 60) * L.gain + b.wobble;

  // Feelers: the nearest mountain on our course wins over everything else.
  const look = s.v * LOOK_S + 30;
  let danger = 0;
  let side = 0;
  for (let i = 0; i < obstacles.length; i += 3) {
    const ox = obstacles[i] - s.x;
    const oy = obstacles[i + 1] - s.y;
    const r = obstacles[i + 2] + PLANE.RADIUS + AVOID_MARGIN;
    const along = ox * hx + oy * hy;
    if (along < -r || along > look + r) continue;
    const perp = ox * -hy + oy * hx; // > 0: the mountain is to our right
    if (Math.abs(perp) > r) continue;
    const urgency = 1 - Math.max(0, along) / (look + r);
    if (urgency > danger) {
      danger = urgency;
      side = perp >= 0 ? -1 : 1;
    }
  }
  if (danger > 0) {
    ax = side;
    throttle = danger > 0.45 ? 1 : throttle; // brake: turns tighter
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
  out.ay = Math.round(clamp1(throttle) * 127) / 127;
  out.buttons = (fire ? BTN.A : 0) | (b.rollWant ? BTN.B : 0) | (rocket ? BTN.X : 0);
  if (b.rollWant && s.roll > 0) b.rollWant = false;
  return out;
}

// The best visible enemy: close and in front counts most.
function pickTarget(e, game, obstacles) {
  const s = e.s;
  const hx = DIR_X[s.h];
  const hy = DIR_Y[s.h];
  let best = null;
  let bestScore = Infinity;
  for (const o of game.ents) {
    if (o === e || !o.alive) continue;
    const dx = o.s.x - s.x;
    const dy = o.s.y - s.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const front = (dx * hx + dy * hy) / d;
    let score = d * (1.6 - front * 0.6);
    if (!clearLine(s.x, s.y, o.s.x, o.s.y, obstacles)) score *= 2.5; // hidden: only if nothing better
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
