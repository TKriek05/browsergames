// Rammelrand bots: they press the same buttons as you. They think every few
// ticks, see the others with a delay (like a human: through the position
// history), and are cheap: a handful of comparisons, no simulation ahead.
import { BTN } from '../../shared/messages.js';
import { ACT, FIGHTERS, isAttack, isCharge } from '../../shared/games/brawl-fighters.js';
import { HAZ, lampAt, stampAt } from '../../shared/maps/brawl-stages.js';
import { NONE } from '../../shared/physics/brawl.js';

// think: ticks between decisions, delay: reaction (ms), attack/defend: how
// eager, recover: chance per try to do the right thing over the edge.
const LEVELS = {
  easy: { think: 9, delay: 330, attack: 0.3, defend: 0.05, recover: 0.55, smash: 0.2, hazard: 0.1 },
  normal: { think: 6, delay: 220, attack: 0.55, defend: 0.25, recover: 0.9, smash: 0.35, hazard: 0.5 },
  hard: { think: 3, delay: 130, attack: 0.8, defend: 0.5, recover: 1, smash: 0.5, hazard: 0.9 },
};

export function createBrawlBot(level) {
  return { cfg: LEVELS[level] ?? LEVELS.normal, wait: 0, press: 0, target: null, retarget: 0, ax: 0, ay: 0, buttons: 0 };
}

const seen = { x: 0, y: 0, z: 0 };
const hz = { x: 0, y: 0, a: 0, warn: false, hot: false };

// Is there a solid floor under x?
export function solidUnder(S, x, margin = 0) {
  for (const b of S.solids) if (x > b.x0 - margin && x < b.x1 + margin) return b;
  return null;
}
function nearestSolid(S, x) {
  let best = S.solids[0];
  let bestD = Infinity;
  for (const b of S.solids) {
    const d = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

// Decide this tick's input; returns the bot ({ ax, ay, buttons }).
export function stepBrawlBot(e, game) {
  const b = e.bot;
  const s = e.s;
  // A press lasts `press` ticks, then the button is up for at least one tick.
  if (b.press > 0 && --b.press === 0) {
    b.buttons = 0;
    b.wait = Math.max(1, b.wait);
  }
  if (b.wait > 0) {
    b.wait--;
    return b;
  }
  if (b.press > 0) return b;
  b.wait = b.cfg.think - 1;
  b.ay = 0;
  b.buttons = 0;
  const S = game.stage;
  const air = s.plat === NONE;
  if (air && (s.y < -0.2 || !solidUnder(S, s.x, 0.2)) && s.y < 7) recover(b, s, S, game.rng);
  else fight(b, e, game, air);
  return b;
}

function push(b, buttons, ticks = 2) {
  b.buttons = buttons;
  b.press = ticks;
}

// Over the edge: back to the nearest floor.
function recover(b, s, S, rng) {
  b.wait = Math.min(b.wait, 2);
  const f = nearestSolid(S, s.x);
  if (s.y < f.b && s.x > f.x0 - 1.2 && s.x < f.x1 + 1.2) b.ax = s.x < (f.x0 + f.x1) / 2 ? -1 : 1; // under the shelf: out first
  else b.ax = s.x < (f.x0 + f.x1) / 2 ? 1 : -1;
  if (s.act === ACT.HURT || s.act === ACT.DIZZY || s.vy > 3) return;
  const gap = s.x < f.x0 ? f.x0 - s.x : s.x > f.x1 ? s.x - f.x1 : 0;
  if (s.y > 1.5 && gap < 5) return; // drifting is enough for now
  if (rng() > b.cfg.recover) return;
  if (s.jumps > 0) push(b, BTN.X);
  else if (!s.up && (s.y < 0.5 || gap > 6)) {
    b.ay = -1;
    b.ax *= 0.5; // still counts as "up", and turns towards the shelf
    push(b, BTN.B);
  } else if (s.up && !s.dodge && s.y < -1 && gap > 0.5) {
    b.ay = -0.7;
    push(b, BTN.Y);
  }
}

function fight(b, e, game, air) {
  const s = e.s;
  const S = game.stage;
  const c = b.cfg;
  const rng = game.rng;
  const now = game.room.now();
  if (dodgeHazard(b, s, S, rng, air)) return;

  // Whom? The nearest, looked at again now and then.
  if (!b.target || !b.target.alive || --b.retarget <= 0) {
    b.target = null;
    b.retarget = 12;
    let bestD = Infinity;
    for (const o of game.ents) {
      if (o === e || !o.alive || (e.team && o.team === e.team)) continue;
      const d = Math.abs(o.s.x - s.x) + Math.abs(o.s.y - s.y) * 1.3 - o.pct * 0.02 + (o.safe > 0 ? 8 : 0);
      if (d < bestD) {
        bestD = d;
        b.target = o;
      }
    }
  }
  const o = b.target;
  if (!o || !game.history.positionAt(o.player.slot + 1, now - c.delay, seen)) {
    b.ax = s.x > 3 ? -0.5 : s.x < -3 ? 0.5 : 0;
    return;
  }
  const F = FIGHTERS[e.fighter];
  const dx = seen.x - s.x;
  const dy = seen.y - s.y;
  const ad = Math.abs(dx);
  const dir = dx > 0 ? 1 : -1;
  const floor = solidUnder(S, s.x, 0);

  // Someone close is swinging: shield, roll or dodge.
  const threat = isAttack(o.s.act) || isCharge(o.s.act);
  if (threat && ad < 3.2 && Math.abs(dy) < 2.6 && o.s.t * 33 > c.delay * 0.4 && rng() < c.defend) {
    b.ax = !air && rng() < 0.35 ? -dir : 0;
    if (floor && !solidUnder(S, s.x + b.ax * 5, 0)) b.ax = 0; // do not roll off the shelf
    push(b, BTN.Y, air ? 2 : 8);
    return;
  }

  // Attack when in reach.
  const reach = 1.9 * F.reach + 0.5;
  const kill = e.strong > 0 || o.pct > 70 || o.s.act === ACT.DIZZY;
  if (rng() < c.attack && seen.z === 0) {
    const heavy = rng() < (kill ? c.smash * 1.5 : c.smash * 0.4);
    if (ad < reach && Math.abs(dy) < 1.7) {
      b.ax = dir;
      if (heavy && air && !solidUnder(S, s.x + dir * 6, 0)) push(b, BTN.A); // a lunge would carry you off
      else push(b, heavy ? BTN.B : BTN.A, heavy && !air ? 2 + Math.floor(rng() * 10) : 2);
      return;
    }
    if (ad < 1.5 && dy >= 1.7 && dy < 4.4) {
      b.ax = 0;
      b.ay = -1;
      push(b, heavy && floor ? BTN.B : BTN.A, 2);
      return;
    }
    if (air && floor && ad < 1.2 && dy < -1.6 && rng() < c.smash) {
      b.ax = 0;
      b.ay = 1;
      push(b, BTN.B);
      return;
    }
  }

  // Get closer; fetch a power-up when it is nearer than the fight.
  let tx = seen.x;
  let ty = seen.y;
  if (game.item && ad > 4) {
    const p = S.pads[game.itemPad];
    if (Math.abs(p.x - s.x) < ad) {
      tx = p.x;
      ty = p.y;
    }
  }
  const gx = tx - s.x;
  b.ax = Math.abs(gx) < 0.9 ? 0 : gx > 0 ? 1 : -1;
  if (air) {
    if (s.vy < 2 && s.jumps > 0 && ty > s.y + 1.5 && rng() < 0.4) push(b, BTN.X);
    return;
  }
  const ahead = s.x + b.ax * 1.4;
  if (b.ax && floor && !solidUnder(S, ahead, 0)) {
    // The end of this floor: jump when there is one behind it, otherwise wait here.
    if (solidUnder(S, s.x + b.ax * 7, 0)) push(b, BTN.X);
    else b.ax = 0;
    return;
  }
  if (ty > s.y + 2 && Math.abs(gx) < 5 && rng() < 0.6) push(b, BTN.X);
  else if (ty < s.y - 1.5 && s.plat >= S.solids.length && solidUnder(S, s.x, -0.5)) {
    b.ay = 1; // drop through
    b.wait = Math.max(b.wait, 4);
  } else if (rng() < 0.05) push(b, BTN.X);
}

function dodgeHazard(b, s, S, rng, air) {
  const H = S.hazard;
  if (H.type === HAZ.LAMP) {
    lampAt(H, s.k + 8, hz);
    const dx = hz.x - s.x;
    const dy = hz.y - (s.y + 1);
    if (dx * dx + dy * dy > 4.5 || rng() > b.cfg.hazard) return false;
    if (!air) push(b, BTN.Y, 8);
    b.ax = air ? (dx > 0 ? -1 : 1) : 0;
    return true;
  }
  if (H.type === HAZ.STAMP) {
    for (let i = 0; i < H.xs.length; i++) {
      if (Math.abs(s.x - H.xs[i]) > H.hw + 1.4) continue;
      stampAt(H, i, s.k, hz);
      if (!hz.warn || rng() > b.cfg.hazard) continue;
      b.ax = H.xs[i] > 0 ? -1 : 1;
      return true;
    }
  } else if (H.type === HAZ.GUSH) return false; // water only pushes; recover() deals with the rest
  return false;
}
