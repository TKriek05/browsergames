// Krochtkruipers bots: play like a decent partner. Every few ticks a bot
// tries nine directions (eight and standing still) and takes the best spot:
// the right distance for its class, away from blasts and shots, towards a
// friend who is down. Skills have one simple rule each.
import { CLASSES, UPGRADES, FOES, FOE, FOE_STATE as ST, ZONE, HELPER } from '../../shared/games/crypt.js';
import { T } from '../../shared/maps/crypt-rooms.js';
import { stepRunner, tileAt, clearLine } from '../../shared/physics/crypt.js';
import { quantizeAxis } from '../../shared/binary.js';
import { BTN } from '../../shared/messages.js';
import { createField, fillField, followField, stepsTo } from './crypt-nav.js';

// think: ticks between decisions; noise: aim error (radians); care: how much
// danger weighs; dodge: chance to roll away; skill: chance per decision to use a skill that fits.
const LEVELS = {
  easy: { think: 9, noise: 0.24, care: 0.55, dodge: 0.25, skill: 0.25 },
  normal: { think: 5, noise: 0.11, care: 0.9, dodge: 0.6, skill: 0.6 },
  hard: { think: 3, noise: 0.05, care: 1.1, dodge: 0.95, skill: 0.95 },
};
const WANT = [135, 150, 24, 120, 125, 66]; // distance each class likes to keep
const STEP = 22; // how far ahead a direction is judged
const DIRS = [[0, 0]];
for (let i = 0; i < 8; i++) DIRS.push([Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
const way = { x: 0, y: 0 };

export function createCryptBot(level) {
  return { L: LEVELS[level] ?? LEVELS.normal, wait: 0, dir: 0, target: null, off: 0, field: createField(), dodge: false, press: 0 };
}

// Prefers the upgrades of its own class, otherwise anything.
export function botUpgrade(e, rng) {
  const own = e.offer.findIndex((u) => UPGRADES[u].cls !== undefined);
  return own >= 0 && rng() < 0.6 ? own : Math.floor(rng() * e.offer.length);
}

function pickFoe(e, g) {
  let best = null;
  let bestD = Infinity;
  for (const f of g.foes) {
    if (!f.on) continue;
    let d = Math.hypot(f.x - e.s.x, f.y - e.s.y);
    if (!clearLine(g.map.tiles, e.s.x, e.s.y, f.x, f.y)) d += 200;
    if (f === e.bot.target) d -= 25; // stick to it
    if (f.type === FOE.SPUWER) d -= 20;
    if (d < bestD) { bestD = d; best = f; }
  }
  return best;
}

// How good is it to stand at (x, y)?
function judge(e, g, x, y, goal, sees) {
  const b = e.bot;
  const f = b.target;
  let score = 0;
  if (goal) score -= Math.hypot(goal.x - x, goal.y - y) * 0.35;
  else if (f && sees) score -= Math.abs(Math.hypot(f.x - x, f.y - y) - WANT[e.cls]) * 0.12;
  const melee = e.cls === 2;
  for (const o of g.foes) {
    if (!o.on) continue;
    const d = Math.hypot(o.x - x, o.y - y) - FOES[o.type].r;
    if (melee) {
      if (o.state === ST.WINDUP && d < 16) score -= o.type === FOE.ZWELBUIK ? 14 * b.L.care : 2;
    } else if (d < 48) score -= (48 - d) * 0.16 * b.L.care;
    if (o.type === FOE.ZWELBUIK && o.state === ST.WINDUP && d < 40) score -= 12 * b.L.care;
  }
  for (const z of g.zones) {
    const d = Math.hypot(z.x - x, z.y - y);
    if (z.kind === ZONE.SLAM && d < z.r + 10) score -= (22 + (z.r - d) * 0.2) * b.L.care;
    else if (z.kind === ZONE.HEART && e.hp < e.max * 0.7) score -= Math.min(100, d) * 0.12;
    else if (z.kind === ZONE.HEAL && e.hp < e.max * 0.8) score += Math.max(0, z.r - d) * 0.12;
  }
  for (const p of g.shots) {
    if (p.owner) continue;
    // Closest it gets to (x, y) in the next half second.
    const v2 = p.vx * p.vx + p.vy * p.vy;
    const t = Math.max(0, Math.min(15, ((x - p.x) * p.vx + (y - p.y) * p.vy) / v2));
    if (Math.hypot(p.x + p.vx * t - x, p.y + p.vy * t - y) < 13) score -= 9 * b.L.care;
  }
  return score;
}

function think(e, g, rng) {
  const b = e.bot;
  const { tiles } = g.map;
  const { x, y } = e.s;
  b.target = pickFoe(e, g);
  b.off = (rng() + rng() - 1) * b.L.noise * 2;
  const friend = g.ents.find((o) => o !== e && o.down);
  const f = b.target;
  const sees = !!f && clearLine(tiles, x, y, f.x, f.y);
  // Walk along the field when the goal is behind a wall.
  const goal = friend ? friend.s : null;
  let lead = null;
  const far = goal ?? (f && !sees ? f : null);
  if (far && !clearLine(tiles, x, y, far.x, far.y, true)) {
    fillField(b.field, tiles, far.x, far.y);
    if (stepsTo(b.field, x, y) > 0 && followField(b.field, x, y, way)) lead = way;
  }
  let best = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < DIRS.length; i++) {
    const [dx, dy] = DIRS[i];
    const nx = x + dx * STEP;
    const ny = y + dy * STEP;
    if (i && (tileAt(tiles, nx, ny) !== T.FLOOR || tileAt(tiles, x + dx * 11, y + dy * 11) !== T.FLOOR)) continue;
    let s = judge(e, g, nx, ny, lead ? null : goal, sees) + (i === b.dir ? 0.6 : 0) + rng() * 0.4;
    if (lead) {
      const m = Math.hypot(lead.x, lead.y) || 1;
      s += ((dx * lead.x + dy * lead.y) / m) * 9;
    }
    if (s > bestScore) { bestScore = s; best = i; }
  }
  b.dir = best;
  // Roll out of a blast that is about to land.
  b.dodge = false;
  if (e.s.cd === 0 && rng() < b.L.dodge) {
    for (const z of g.zones) if (z.kind === ZONE.SLAM && z.t < 12 && Math.hypot(z.x - x, z.y - y) < z.r + 5) b.dodge = true;
    for (const o of g.foes) if (o.on && o.type === FOE.ZWELBUIK && o.state === ST.WINDUP && Math.hypot(o.x - x, o.y - y) < 40) b.dodge = true;
  }
  b.press = rng() < b.L.skill ? skills(e, g, f, sees) : 0;
}

function near(g, x, y, r) {
  let n = 0;
  for (const f of g.foes) if (f.on && Math.hypot(f.x - x, f.y - y) < r + FOES[f.type].r) n += f.type >= FOE.STEENLOMP ? 3 : 1;
  return n;
}

// Bits for stepHero: 2 = first skill, 4 = second.
function skills(e, g, f, sees) {
  if (!f) return 0;
  const { x, y } = e.s;
  const d = Math.hypot(f.x - x, f.y - y);
  switch (e.cls) {
    case 0: {
      const mine = g.helpers.filter((h) => h.owner === e && h.kind === HELPER.KNEKEL);
      const pop = mine.reduce((n, h) => n + near(g, h.x, h.y, 38), 0);
      const old = mine.some((h) => h.hp < h.max * 0.5 || h.life < 120);
      return (mine.length < 3 || e.cd2 <= 0 ? 2 : 0) | ((old && pop >= 1) || pop >= 3 || (!mine.length && near(g, x, y, 34)) ? 4 : 0);
    }
    case 1: return (sees && d < 220 ? 2 : 0) | (near(g, x, y, 78) >= 2 ? 4 : 0);
    case 2: return (near(g, x, y, 34) >= 2 ? 2 : 0) | (near(g, x, y, 60) >= 2 ? 4 : 0);
    case 3: {
      let rot = 0;
      for (const o of g.foes) if (o.on && Math.hypot(o.x - x, o.y - y) < 115) rot += Math.min(o.hp, o.rot);
      return (sees && d < 150 && e.hp > e.max * 0.3 ? 2 : 0) | (rot > (e.hp < e.max * 0.6 ? 25 : 60) ? 4 : 0);
    }
    case 4: {
      const hurt = g.ents.some((o) => !o.down && o.hp < o.max * 0.7 && Math.hypot(o.s.x - x, o.s.y - y) < 60);
      return (hurt || e.hp < e.max * 0.6 ? 2 : 0) | (sees && d < 170 ? 4 : 0);
    }
    default: return (sees && d < 95 ? 2 : 0) | (near(g, x, y, 90) >= 2 ? 4 : 0);
  }
}

export function stepCryptBot(e, g, rng) {
  const b = e.bot;
  if (e.down) {
    e.fire = 0;
    return;
  }
  if (--b.wait <= 0) {
    b.wait = b.L.think;
    think(e, g, rng);
  } else b.dodge = false;
  const [dx, dy] = DIRS[b.dir];
  stepRunner(e.s, quantizeAxis(dx), quantizeAxis(dy), b.dodge ? BTN.Y : 0, g.map.tiles);
  e.view = g._now;
  const f = b.target;
  e.fire = b.press;
  if (!f?.on) return;
  const B = CLASSES[e.cls].basic;
  const d = Math.hypot(f.x - e.s.x, f.y - e.s.y);
  e.aim = Math.atan2(f.y - e.s.y, f.x - e.s.x) + b.off;
  if (e.aim < 0) e.aim += Math.PI * 2;
  if (d < B.range + FOES[f.type].r && clearLine(g.map.tiles, e.s.x, e.s.y, f.x, f.y)) e.fire |= 1;
}
