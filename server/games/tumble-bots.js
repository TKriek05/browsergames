// Tuimelrace bots. A bot follows the course's route (waypoints) and every few
// ticks picks the best of a handful of candidate inputs (directions around the
// next waypoint, with and without a jump, or standing still) by simulating
// each a short while ahead with the shared physics. Obstacles are a function
// of the tick, so the simulation sees exactly when a hammer swings past or a
// ferry arrives: bots wait for a gap and time their jumps like a player.
// Cost is bounded: at most MAX_DECISIONS per server tick over all bots.
import { stepRunner, createRunner, groundAt, EV, NONE } from '../../shared/physics/tumble.js';

const LEVELS = {
  easy: { every: 8, horizon: 12, mistake: 0.2, push: 0.02, speed: 0.78 },
  normal: { every: 5, horizon: 18, mistake: 0.05, push: 0.04, speed: 0.93 },
  hard: { every: 3, horizon: 24, mistake: 0, push: 0.07, speed: 1 },
};
const ANGLES = [0, 0.55, -0.55, 1.15, -1.15];
const COS = ANGLES.map(Math.cos);
const SIN = ANGLES.map(Math.sin);
const MAX_DECISIONS = 3; // per server tick, over all bots
const STUCK_TICKS = 120;
const IDLE_TICKS = 240; // standing still this long (afraid of every way through) also counts as stuck
const WANDER_TICKS = 24;
const PUSH_RANGE = 2.3;
const FALL_TICKS = 36; // keep simulating a flight this long after the horizon
const REACHED = 2.5; // a waypoint this close counts as reached
const HOLD = 8; // a walking candidate walks this many ticks, then stops

const sim = createRunner();
const gnd = { i: NONE };

export function createTumbleBot(level = 'normal') {
  return { L: LEVELS[level] ?? LEVELS.normal, wx: 0, wy: 1, next: 0, best: -1e9, since: 0, wander: 0, side: 3 };
}

let budget = 0;
export const beginBotTick = () => {
  budget = MAX_DECISIONS;
};

function copy(d, s) {
  d.x = s.x; d.y = s.y; d.z = s.z; d.vx = s.vx; d.vy = s.vy; d.vz = s.vz; d.fx = s.fx; d.fy = s.fy;
  d.k = s.k; d.stun = s.stun; d.cool = s.cool; d.air = s.air; d.jb = s.jb; d.plat = s.plat; d.cp = s.cp; d.bits = s.bits; d.lane = s.lane;
}

// Score of a candidate: walk in (wx, wy) for `hold` ticks and then stop, or
// jump and keep steering until you land. After the horizon the simulation
// goes on while airborne, so a jump into a pit is seen for what it is.
function evaluate(s, C, tx, ty, wx, wy, jump, ticks, hold) {
  copy(sim, s);
  sim.bits = 0;
  let pen = 0;
  for (let t = 0; t < ticks + FALL_TICKS; t++) {
    const flying = sim.plat === NONE;
    if (t >= ticks && !flying) break;
    const go = jump ? true : t < hold;
    const ev = stepRunner(sim, C, go ? wx : 0, go ? wy : 0, jump && t === 0 ? 1 : 0);
    if (ev & EV.RESPAWN) return -1e6 + t;
    if (ev & EV.HIT) pen += 40;
    if (ev & EV.BOUNCE) break; // a trampoline counts as a landing: the next decision steers the flight
  }
  if (sim.plat === NONE && groundAt(C, sim.x, sim.y, sim.k, sim.z + 0.6, gnd) < sim.z - 12) pen += 400;
  const dx = tx - sim.x;
  const dy = ty - sim.y;
  return -Math.sqrt(dx * dx + dy * dy) - pen;
}

function target(C, s) {
  const r = C.route;
  for (let i = 0; i < r.length; i++) {
    const dx = r[i].x - s.x;
    const dy = r[i].y - s.y;
    if (dy > 0.6 && dx * dx + dy * dy > REACHED * REACHED) return r[i];
  }
  return r[r.length - 1];
}

// One tick for bot entity e (e.s runner, e.bot brain). Returns the button bits.
export function stepTumbleBot(e, C, others, rng) {
  const b = e.bot;
  const s = e.s;
  const L = b.L;
  // Progress watchdog: trying to move without getting anywhere → prefer a
  // sideways way around for a while (still never a deadly one).
  if (s.y > b.best + 0.5) {
    b.best = s.y;
    b.since = 0;
  } else if (++b.since > (b.wx || b.wy ? STUCK_TICKS : IDLE_TICKS)) {
    b.since = 0;
    b.best = s.y;
    b.wander = WANDER_TICKS;
    b.side = rng() < 0.5 ? 3 : 4;
  }
  if (b.wander > 0) b.wander--;
  let btn = 0;
  if (s.k >= b.next && budget > 0 && s.stun === 0) {
    budget--;
    b.next = s.k + L.every;
    const T = target(C, s);
    const dx = T.x - s.x;
    const dy = T.y - s.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    let best = evaluate(s, C, T.x, T.y, 0, 0, false, L.horizon, 0) + 0.2;
    let bx = 0;
    let by = 0;
    let bj = false;
    for (let i = 0; i < ANGLES.length; i++) {
      const wx = (ux * COS[i] - uy * SIN[i]) * L.speed;
      const wy = (ux * SIN[i] + uy * COS[i]) * L.speed;
      for (let j = 0; j < 2; j++) {
        const jump = j === 1;
        let sc = evaluate(s, C, T.x, T.y, wx, wy, jump, L.horizon, HOLD);
        if (!jump) sc += 0.05;
        if (b.wander > 0 && i === b.side) sc += 4;
        if (wx === b.wx && wy === b.wy) sc += 0.3;
        if (sc > best) {
          best = sc;
          bx = wx;
          by = wy;
          bj = jump;
        }
      }
    }
    if (L.mistake && rng() < L.mistake) {
      const i = Math.floor(rng() * ANGLES.length);
      bx = (ux * COS[i] - uy * SIN[i]) * L.speed;
      by = (ux * SIN[i] + uy * COS[i]) * L.speed;
      bj = rng() < 0.3;
    }
    b.wx = bx;
    b.wy = by;
    if (bj) btn |= 1;
    // Someone just ahead? Give them a shove now and then.
    if (s.cool === 0 && rng() < L.push) {
      for (const o of others) {
        if (o === e || o.done) continue;
        const ox = o.s.x - s.x;
        const oy = o.s.y - s.y;
        const oz = o.s.z - s.z;
        if (oy > -0.5 && ox * ox + oy * oy < PUSH_RANGE * PUSH_RANGE && oz < 1.5 && oz > -1.5) {
          const od = Math.sqrt(ox * ox + oy * oy) || 1;
          b.wx = ox / od;
          b.wy = oy / od;
          btn |= 2;
          break;
        }
      }
    }
  }
  return btn;
}
