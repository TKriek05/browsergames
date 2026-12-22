// Verstoppertje bots (server). Light: a new target costs one grid search
// (hide-nav.js), every other tick is a few comparisons.
//
// The seeker bot plays fair: it only gets the PUBLIC view (`pub`): the prop
// poses (what every seeker sees), which props were found, which props it
// poked already and how much each prop moved lately. It never sees which
// prop is a player. Hider bots may see the other hiders (like human hiders).
import { HD, PROP_TYPES, pokeReach } from '../../shared/games/hide.js';
import { NAV_FAR } from './hide-nav.js';

// Per level: walking speed factor, reaction (s), how much a moved prop
// attracts the seeker, chance to skip a prop it looked at.
const SEEK_LEVEL = {
  easy: { run: false, think: 0.9, suspicion: 0.4, skip: 0.45, wander: 0.5 },
  normal: { run: false, think: 0.55, suspicion: 2, skip: 0.2, wander: 0.2 },
  hard: { run: true, think: 0.3, suspicion: 5, skip: 0.05, wander: 0 },
};
const HIDE_LEVEL = {
  easy: { far: 0, delay: [1, 3], taunt: 0, maxTaunts: 0 },
  normal: { far: 0.5, delay: [2, 6], taunt: 1 / 60, maxTaunts: 1 },
  hard: { far: 1, delay: [3, 9], taunt: 1 / 30, maxTaunts: 2 },
};
const TOP = 8; // a hider bot picks at random among its best TOP props (no predictable corner)
const topK = new Int16Array(TOP);
const topS = new Float64Array(TOP);

export function createHideBot(nav) {
  return { field: nav.newField(), target: -1, skip: new Uint8Array(256), think: 0, wait: 0, dir: { x: 0, y: 0 }, stuck: 0, lastX: 0, lastY: 0, out: { ax: 0, ay: 0, run: false, yaw: 0, pitch: 0, poke: -1, settle: false, taunt: false } };
}

export function resetBot(b) {
  b.target = -1;
  b.skip.fill(0);
  b.think = 0;
  b.wait = 0;
  b.stuck = 0;
}

// ---------------------------------------------------------------------------
// Seeker: walk to the most promising prop that was not checked yet, look at
// it and poke it. Uses only `pub`.
// ---------------------------------------------------------------------------
export function stepSeekBot(b, e, pub, nav, level, dt, rng) {
  const L = SEEK_LEVEL[level] ?? SEEK_LEVEL.normal;
  const o = b.out;
  o.ax = 0;
  o.ay = 0;
  o.poke = -1;
  o.run = L.run;
  o.pitch = -0.35;
  const t = pub.t;
  b.think -= dt;
  if (b.target < 0 || b.skip[b.target] || pub.checked[b.target] || pub.found[b.target]) {
    if (b.think > 0) return o;
    b.target = pickTarget(b, e, pub, L, rng);
    b.think = L.think;
    if (b.target < 0) {
      b.skip.fill(0); // seen everything: have another look at what it passed over
      return o;
    }
    nav.field(b.field, t.x[b.target], t.y[b.target], true, t.r[b.target] + HD.SEEK_R + 4);
    b.stuck = 0;
    b.wait = 0;
  }
  const k = b.target;
  const dx = t.x[k] - e.x;
  const dy = t.y[k] - e.y;
  const d = Math.hypot(dx, dy);
  const yaw = Math.atan2(dy, dx);
  // Close enough, and not on the other side of a wall.
  if (d < HD.POKE_RANGE * 0.55 + t.r[k] && pokeReach(t, pub.map, k, e.x, e.y, yaw)) {
    o.yaw = yaw;
    o.pitch = Math.atan2(PROP_TYPES[t.type[k]].h * 0.5 - HD.EYE, d);
    b.wait += dt;
    if (b.wait < L.think * 0.6 || e.pokeCd > 0) return o;
    b.wait = 0;
    if (rng() < L.skip) b.skip[k] = 1; // looked, but did not poke
    else o.poke = k;
    return o;
  }
  const steps = nav.steer(b.field, e.x, e.y, b.dir);
  if (steps >= NAV_FAR || (b.dir.x === 0 && b.dir.y === 0)) {
    o.ax = dx / (d || 1);
    o.ay = dy / (d || 1);
  } else {
    o.ax = b.dir.x;
    o.ay = b.dir.y;
  }
  o.yaw = Math.atan2(o.ay, o.ax);
  // Stuck against something: give up on this prop for now.
  if (Math.abs(e.x - b.lastX) + Math.abs(e.y - b.lastY) < 0.05) b.stuck += dt;
  else b.stuck = 0;
  b.lastX = e.x;
  b.lastY = e.y;
  if (b.stuck > 1.5) {
    b.skip[k] = 1;
    b.target = -1;
  }
  return o;
}

function pickTarget(b, e, pub, L, rng) {
  const t = pub.t;
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < t.count; i++) {
    if (b.skip[i] || pub.checked[i] || pub.found[i]) continue;
    const d = Math.hypot(t.x[i] - e.x, t.y[i] - e.y);
    const moved = Math.hypot(t.x[i] - t.hx[i], t.y[i] - t.hy[i]);
    const score = d - L.suspicion * (moved * 2 + pub.motion[i] * 6) + rng() * 60 * L.wander;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Hider: pick a free prop (far from the seeker on harder levels), float
// there as a ghost, take its place and keep still. Harder bots taunt now
// and then when the seeker is far away.
// ---------------------------------------------------------------------------
export function stepHiderBot(b, e, game, nav, level, dt, rng) {
  const L = HIDE_LEVEL[level] ?? HIDE_LEVEL.normal;
  const o = b.out;
  o.ax = 0;
  o.ay = 0;
  o.settle = false;
  o.taunt = false;
  const t = game.t;
  if (e.mode === 1 /* SET */) {
    // Rarely, and a few times per round at most (a busy prop would stand out).
    if (game.seeking && e.taunts < L.maxTaunts && e.tauntCd <= 0) {
      const s = game.seekerEnt;
      const far = s ? Math.hypot(s.x - e.x, s.y - e.y) : 999;
      if (far > 90 && rng() < L.taunt * dt) o.taunt = true;
    }
    return o;
  }
  if (b.wait === 0) b.wait = L.delay[0] + rng() * (L.delay[1] - L.delay[0]);
  b.think += dt;
  if (b.think < b.wait * 0.3) return o; // look around a moment first
  if (b.target < 0 || game.taken[b.target]) {
    b.target = pickSpot(e, game, L, rng);
    if (b.target < 0) return o;
    nav.field(b.field, t.x[b.target], t.y[b.target], false);
  }
  const k = b.target;
  const dx = t.x[k] - e.x;
  const dy = t.y[k] - e.y;
  const d = Math.hypot(dx, dy);
  if (d < HD.SNAP_DIST * 0.5) {
    e.type = t.type[k];
    if (b.think >= b.wait || game.hideLeft() < 2) o.settle = true;
    return o;
  }
  nav.steer(b.field, e.x, e.y, b.dir);
  o.ax = b.dir.x || dx / (d || 1);
  o.ay = b.dir.y || dy / (d || 1);
  e.yaw = Math.atan2(o.ay, o.ax);
  return o;
}

function pickSpot(e, game, L, rng) {
  const t = game.t;
  const sp = game.map.seekerSpawn;
  topS.fill(-Infinity);
  topK.fill(-1);
  for (let i = 0; i < t.count; i++) {
    if (game.taken[i]) continue;
    const fromSeeker = Math.hypot(t.x[i] - sp.x, t.y[i] - sp.y);
    const fromMe = Math.hypot(t.x[i] - e.x, t.y[i] - e.y);
    // Not next to another hider: one find should not give away the next.
    let crowd = 0;
    for (const o of game.ents) {
      if (o !== e && o.spot !== 255) crowd += Math.max(0, 30 - Math.hypot(t.x[o.spot] - t.x[i], t.y[o.spot] - t.y[i]));
    }
    const score = fromSeeker * L.far - fromMe * (1 - L.far) * 0.5 - crowd + rng() * 40;
    let j = TOP - 1;
    if (score <= topS[j]) continue;
    while (j > 0 && topS[j - 1] < score) {
      topS[j] = topS[j - 1];
      topK[j] = topK[j - 1];
      j--;
    }
    topS[j] = score;
    topK[j] = i;
  }
  let n = 0;
  while (n < TOP && topK[n] >= 0) n++;
  return n ? topK[Math.floor(rng() * n)] : -1;
}

// Out of time in the hide phase (or AFK), or joining late: a free prop chosen
// at random with the secret stream, NOT the nearest one to the public spawn.
// Never one that was poked already: nobody would look there again (a round is
// too short to poke every prop, so there always is another one).
export function snapSpot(game) {
  const { t, taken, brng } = game;
  const { checked } = game.pub;
  for (const fresh of [true, false]) {
    let free = 0;
    for (let i = 0; i < t.count; i++) if (!taken[i] && !(fresh && checked[i])) free++;
    if (!free) continue;
    let pick = Math.floor(brng() * free);
    for (let i = 0; i < t.count; i++) {
      if (taken[i] || (fresh && checked[i])) continue;
      if (pick-- === 0) return i;
    }
  }
  return -1;
}
