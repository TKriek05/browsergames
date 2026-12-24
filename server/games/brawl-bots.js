// Rammelrand bots: they press the same buttons as you. They think every few
// ticks, know the others only through BotEyes (everything about them is as old
// as the bot's reaction time, like for a human), and are cheap: moves come
// from frame-data tables (brawl-bot-moves.js), no simulation ahead.
//
// easy: single blows, hardly defends. normal: short combos, shields and
// dodges, some DI and tech. hard: combo routes, DI, tech, mashes out of grabs,
// and varies how it gets back on the stage (brawl-bot-recover.js). In training
// they are punching bags: they only walk back to their spot and recover.
// Shots: they see one after their reaction time and shield, dodge or reflect
// it; they use their own from afar and keep away from mines.
import { BTN } from '../../shared/messages.js';
import { ACT, isAttack, isSmash } from '../../shared/games/brawl-moves.js';
import { SHOT, PLACED } from '../../shared/games/brawl-effects.js';
import { HAZ, lampAt, stampAt, trainAt } from '../../shared/maps/brawl-stages.js';
import { NONE, DT, isSafe, canAct } from '../../shared/physics/brawl.js';
import { INPUT, pickMove, planFor, fighterOf } from './brawl-bot-moves.js';
import { recover } from './brawl-bot-recover.js';

// think: ticks between decisions, delay: reaction (ms), attack/defend: how
// eager, combo: chance to follow up a hit (steps: how many in a row),
// recover: chance per try to do the right thing over the edge.
const LEVELS = {
  easy: { think: 8, delay: 330, attack: 0.35, defend: 0.05, combo: 0.15, steps: 1, tech: 0, di: 0, mash: 0.25, recover: 0.6, smash: 0.2, grab: 0.08, special: 0.12, hazard: 0.1 },
  normal: { think: 5, delay: 220, attack: 0.55, defend: 0.25, combo: 0.5, steps: 2, tech: 0.35, di: 0.5, mash: 0.5, recover: 0.9, smash: 0.3, grab: 0.15, special: 0.22, hazard: 0.5 },
  hard: { think: 3, delay: 130, attack: 0.8, defend: 0.5, combo: 0.9, steps: 4, tech: 0.8, di: 0.9, mash: 0.9, recover: 1, smash: 0.4, grab: 0.22, special: 0.28, hazard: 0.9 },
};

const NO_SHOTS = [];

// Reaction time in whole ticks (rounded up: never faster than `delay`).
export const reactTicks = (level) => Math.ceil((LEVELS[level] ?? LEVELS.normal).delay / (DT * 1000));

// What could be seen of every fighter during the last ticks. Preallocated;
// record() once per tick after moving, look() gives an index into the arrays.
const FRAMES = 12;
const SLOTS = 8;
const SEEN = { ALIVE: 1, PROTECTED: 2, UNTOUCHABLE: 4 };
export class BotEyes {
  constructor() {
    const n = FRAMES * SLOTS;
    this.head = 0;
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.pct = new Float32Array(n);
    this.act = new Uint8Array(n);
    this.t = new Uint8Array(n);
    this.face = new Int8Array(n);
    this.flags = new Uint8Array(n); // 0 = not there
  }

  record(ents, roster) {
    this.head = (this.head + 1) % FRAMES;
    const row = this.head * SLOTS;
    this.flags.fill(0, row, row + SLOTS);
    for (const e of ents) {
      if (!e.alive) continue;
      const i = row + e.player.slot;
      this.x[i] = e.s.x;
      this.y[i] = e.s.y;
      this.pct[i] = e.pct;
      this.act[i] = e.s.act;
      this.t[i] = e.s.t;
      this.face[i] = e.s.face;
      this.flags[i] = SEEN.ALIVE | (e.safe > 0 ? SEEN.PROTECTED : 0) | (e.safe > 0 || isSafe(e.s, roster?.[e.fighter]) || e.buff === 3 ? SEEN.UNTOUCHABLE : 0);
    }
  }

  // The fighter in this slot, `ticks` ago (1 = the newest record); -1 = not there.
  look(slot, ticks) {
    const i = ((this.head - ticks + 1 + FRAMES) % FRAMES) * SLOTS + slot;
    return this.flags[i] ? i : -1;
  }

  // Someone left: whoever takes the slot next has no past.
  forget(slot) {
    for (let f = 0; f < FRAMES; f++) this.flags[f * SLOTS + slot] = 0;
  }
}

export function createBrawlBot(level, dummy = false) {
  return {
    cfg: LEVELS[level] ?? LEVELS.normal, react: reactTicks(level), dummy,
    wait: 0, press: 0, target: null, retarget: 0, ax: 0, ay: 0, buttons: 0,
    chain: 0, follow: -1, lastHit: -1, home: null, teched: false,
    seq: 0, seqDir: 0, aimAct: -1, aimX: 0, aimY: 0, full: null,
  };
}

const hz = { x: 0, y: 0, a: 0, warn: false, hot: false, on: false, dir: 1 };

// Is there a solid floor under x?
export function solidUnder(S, x, margin = 0) {
  for (const b of S.solids) if (x > b.x0 - margin && x < b.x1 + margin) return b;
  return null;
}
// Decide this tick's input; returns the bot ({ ax, ay, buttons }).
export function stepBrawlBot(e, game) {
  const b = e.bot;
  const s = e.s;
  if (b.home === null) b.home = s.x;
  // Things that cannot wait for the next think.
  if (s.act === ACT.HELD) return b.dummy ? still(b) : mash(b, game.rng);
  if (s.act === ACT.HURT) return hurt(b, e, game);
  b.teched = false;
  if (s.act === ACT.HOLD) return throwIt(b, e, game);
  if (b.seq > 0) {
    // A double tap (air dash): stick out, back, out.
    const n = b.seq--;
    b.ax = n === 3 || n === 1 ? b.seqDir : 0;
    b.buttons = b.press = 0;
    return b;
  }
  if (b.aimAct >= 0) {
    // Steering a move that goes where the stick points (a teleport).
    if (s.act === b.aimAct) {
      b.ax = b.aimX;
      b.ay = b.aimY;
      if (b.press > 0 && --b.press === 0) b.buttons = 0;
      return b; // nothing else until it has gone
    }
    if (s.act !== ACT.IDLE) b.aimAct = -1;
  }
  if (!b.dummy && s.hit && b.follow < 0 && b.chain < b.cfg.steps && isAttack(s.act) && s.act !== b.lastHit) {
    b.lastHit = s.act;
    const route = planFor(fighterOf(game, e)).routes[s.act];
    if (route && game.rng() < b.cfg.combo) {
      const [act, jump] = route[Math.floor(game.rng() * route.length)];
      b.follow = act;
      b.chain++;
      if (jump) push(b, BTN.X, 1);
      b.wait = 0;
    }
  }
  if (b.follow >= 0 && b.press === 0) {
    if (followUp(b, e, game)) return b;
  }
  if (!s.hit && s.act === ACT.IDLE) {
    b.chain = 0;
    b.lastHit = -1;
  }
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
  if (air && (s.y < -0.2 || !solidUnder(S, s.x, 0.2)) && s.y < 7) recover(b, e, game);
  else if (b.dummy) idle(b, s, S);
  else fight(b, e, game, air);
  return b;
}

function push(b, buttons, ticks = 2) {
  b.buttons = buttons;
  b.press = ticks;
}

function stick(b, F, s, act) {
  const [btn, fx, fy] = INPUT[act];
  b.ax = fx * s.face;
  b.ay = fy;
  return btn;
}

// The next move of a combo route, as soon as the running move can be cancelled.
function followUp(b, e, game) {
  const s = e.s;
  const F = fighterOf(game, e);
  const air = s.plat === NONE;
  const act = b.follow;
  const groundOnly = act === ACT.FTILT || act === ACT.UTILT || act === ACT.GRAB || act === ACT.FSMASH || act === ACT.JAB1 || act === ACT.DASHATK;
  if ((groundOnly && air) || (!groundOnly && act !== ACT.USPEC && !air && act >= ACT.NAIR && act <= ACT.DAIR)) {
    if (s.act === ACT.IDLE && !air && act >= ACT.NAIR) push(b, BTN.X, 1); // jump first
    if (s.act === ACT.IDLE && game.rng() < 0.2) b.follow = -1;
    return false;
  }
  if (!canAct(s, F, 0) && !(s.act === ACT.JAB1 || s.act === ACT.JAB2)) return s.act !== ACT.IDLE; // wait for the window
  b.follow = -1;
  if (act === ACT.DASHATK) return false;
  // Turn to the target first (as seen, so no cheating).
  const i = b.target ? game.eyes.look(b.target.player.slot, b.react) : -1;
  const btn = stick(b, F, s, act);
  if (i >= 0 && act !== ACT.BAIR && INPUT[act][1] === 0) {
    const want = game.eyes.x[i] > s.x ? 1 : -1;
    if (want !== s.face && !air) b.ax = want * 0.4;
  }
  push(b, btn, isSmash(act) ? 3 : 2);
  return true;
}

function idle(b, s) {
  const d = b.home - s.x;
  b.ax = d > 0.8 ? 0.6 : d < -0.8 ? -0.6 : 0;
}

// Held: mash out. cfg.mash = the chance per tick of a new press (stick to the other side,
// now and then a button), so the level sets the pace.
function mash(b, rng) {
  b.press = 0;
  b.buttons = 0;
  if (rng() >= b.cfg.mash) return b;
  b.ax = b.ax > 0 ? -1 : 1;
  if (rng() < 0.5) b.buttons = BTN.A;
  return b;
}

// A training dummy just hangs there.
function still(b) {
  b.ax = b.ay = b.buttons = b.press = 0;
  return b;
}

// In hitstun: DI (in towards the stage and up), and tech the floor.
function hurt(b, e, game) {
  const s = e.s;
  const c = b.cfg;
  b.buttons = 0;
  b.press = 0;
  if (b.dummy) {
    b.ax = b.ay = 0;
    return b;
  }
  if (s.t <= 1) {
    if (game.rng() < c.di) {
      b.ax = s.x > 0 ? -1 : 1;
      b.ay = -1;
    } else b.ax = b.ay = 0;
  }
  // Floor coming: press shield once, a few ticks before.
  if (!b.teched && s.vy < 0 && solidUnder(game.stage, s.x, 0) && s.y > 0 && s.y + s.vy * DT * 3 < 0.2) {
    b.teched = true;
    if (game.rng() < c.tech) b.buttons = BTN.Y;
  }
  return b;
}

// Holding someone: pick a throw (up/down to start combos when they are fresh).
function throwIt(b, e, game) {
  const s = e.s;
  b.buttons = 0;
  if (s.t < 4 + Math.floor(game.rng() * 4)) {
    b.ax = b.ay = 0;
    return b;
  }
  const v = e.holding;
  const pct = v ? v.pct : 0;
  const r = game.rng();
  const toEdge = s.x * s.face > 0; // facing the nearer edge
  const act = pct < 70 && r < b.cfg.combo ? (r < 0.5 ? ACT.DTHROW : ACT.UTHROW) : toEdge ? ACT.FTHROW : ACT.BTHROW;
  stick(b, fighterOf(game, e), s, act);
  b.follow = -1;
  b.chain = 0;
  b.lastHit = -1;
  return b;
}

function fight(b, e, game, air) {
  const s = e.s;
  const S = game.stage;
  const c = b.cfg;
  const rng = game.rng;
  const eyes = game.eyes;
  if (dodgeHazard(b, s, S, rng, air)) return;
  const F = fighterOf(game, e);
  const plan = planFor(F);
  if (incoming(b, e, game, plan, air)) return;

  // Whom? The nearest, looked at again now and then.
  let i = b.target ? eyes.look(b.target.player.slot, b.react) : -1;
  if (i < 0 || --b.retarget <= 0) {
    b.target = null;
    i = -1;
    b.retarget = 12;
    let bestD = Infinity;
    for (const o of game.ents) {
      if (o === e || (e.team && o.team === e.team)) continue;
      const n = eyes.look(o.player.slot, b.react);
      if (n < 0) continue;
      const d = Math.abs(eyes.x[n] - s.x) + Math.abs(eyes.y[n] - s.y) * 1.3 - eyes.pct[n] * 0.02 + (eyes.flags[n] & SEEN.PROTECTED ? 8 : 0);
      if (d < bestD) {
        bestD = d;
        i = n;
        b.target = o;
      }
    }
  }
  if (!b.target) {
    b.ax = s.x > 3 ? -0.5 : s.x < -3 ? 0.5 : 0;
    return;
  }
  const act = eyes.act[i];
  const dx = eyes.x[i] - s.x;
  const dy = eyes.y[i] - s.y;
  const ad = Math.abs(dx);
  const dir = dx > 0 ? 1 : -1;
  const floor = solidUnder(S, s.x, 0);

  // Someone close is swinging at us: shield, spot dodge, roll or jump away.
  if (isAttack(act) && act !== ACT.GRAB && ad < 3.4 && Math.abs(dy) < 2.6 && eyes.face[i] === -dir && rng() < c.defend) {
    const r = rng();
    if (plan.counter >= 0 && !air && r < 0.25 * c.defend) {
      push(b, stick(b, F, s, plan.counter), 2); // a counter
    } else if (air) push(b, BTN.Y, 2);
    else if (r < 0.45) push(b, BTN.Y, 8);
    else if (r < 0.65) {
      b.ay = 1;
      push(b, BTN.Y, 3);
    } else if (r < 0.85 && !(floor && !solidUnder(S, s.x - dir * 5, 0))) {
      b.ax = -dir; // roll away, never off the shelf
      push(b, BTN.Y, 3);
    } else push(b, BTN.X);
    return;
  }

  // Attack when a move reaches.
  if (rng() < c.attack && !(eyes.flags[i] & SEEN.UNTOUCHABLE) && canAct(s, F, 0)) {
    const fx = dx * s.face;
    if (!b.full) b.full = (a) => ownShots(game, e, a) >= fighterOf(game, e).moves[a].shot.max;
    let pick = pickMove(F, air, fx, dy, eyes.pct[i], c, rng, s.once, b.full);
    if (pick < 0 && !air) {
      // Turned the wrong way: try facing the target.
      pick = pickMove(F, air, ad, dy, eyes.pct[i], c, rng, s.once, b.full);
      if (pick >= 0 && dir !== s.face) {
        const [btn, , fy] = INPUT[pick];
        b.ax = dir;
        b.ay = fy;
        push(b, btn, isSmash(pick) ? 2 + Math.floor(rng() * 8) : 2);
        return;
      }
    }
    if (pick >= 0) {
      if (pick === ACT.SSPEC && air && !solidUnder(S, s.x + s.face * 7, 0)) pick = ACT.NAIR; // would carry you off
      const btn = stick(b, F, s, pick);
      push(b, btn, isSmash(pick) ? 2 + Math.floor(rng() * (eyes.pct[i] > 80 ? 12 : 5)) : 2);
      b.chain = 0;
      return;
    }
  }

  // Far away: buff yourself when you can.
  if (plan.buff >= 0 && !air && ad > 7 && s.bk === 0 && canAct(s, F, 0) && rng() < c.special) {
    push(b, stick(b, F, s, plan.buff), 2);
    return;
  }

  // Get closer; fetch a power-up when it is nearer than the fight (never the bomb).
  let tx = eyes.x[i];
  let ty = eyes.y[i];
  if (game.item && game.item !== 4 && ad > 4 && (game.time - game.itemAt) * 1000 >= c.delay) {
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
  if (b.ax && mineNear(game, e, ahead, s.y)) {
    push(b, BTN.X); // jump over a mine
    return;
  }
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
  } else if (H.type === HAZ.TRAIN && !air && s.y < 1) {
    trainAt(H, s.k + 6, hz);
    if ((hz.warn || hz.on) && Math.abs(hz.x - s.x) < 7 && (hz.x - s.x) * hz.dir < 0 && rng() < b.cfg.hazard) {
      push(b, BTN.X, 3); // jump the train
      return true;
    }
  }
  return false;
}

// How many shots of this move e has out now.
function ownShots(game, e, act) {
  let n = 0;
  for (const sh of game.shots ?? NO_SHOTS) if (sh.on && sh.owner === e && sh.act === act) n++;
  return n;
}

// Someone else's armed mine or snare lies here.
function mineNear(game, e, x, y) {
  for (const sh of game.shots ?? NO_SHOTS) {
    if (!sh.on || !PLACED(sh.kind) || sh.kind === SHOT.HOOK || sh.owner === e || (e.team && sh.owner.team === e.team)) continue;
    if (Math.abs(sh.x - x) < 1.3 && Math.abs(sh.y - y) < 1) return true;
  }
  return false;
}

// A shot flying at us (seen after the reaction time): reflect, shield or dodge it.
function incoming(b, e, game, plan, air) {
  const s = e.s;
  for (const sh of game.shots ?? NO_SHOTS) {
    if (!sh.on || PLACED(sh.kind) || sh.owner === e || (e.team && sh.owner.team === e.team) || sh.age < b.react) continue;
    const dx = s.x - sh.x;
    if (dx * sh.vx <= 0 || Math.abs(dx) > 5 || Math.abs(sh.y - (s.y + 1)) > 1.8) continue;
    if (game.rng() > b.cfg.defend * 1.5) return false;
    const F = fighterOf(game, e);
    if (plan.reflect >= 0 && canAct(s, F, 0) && game.rng() < 0.6) push(b, stick(b, F, s, plan.reflect), 2);
    else if (air) push(b, BTN.Y, 2);
    else if (game.rng() < 0.7) push(b, BTN.Y, 8);
    else push(b, BTN.X);
    return true;
  }
  return false;
}
