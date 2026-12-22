// Rammelrand physics: one deterministic step per input (30 Hz), the same on
// the server and in the owner's prediction. Only + - * / and Math.sqrt.
// Positions and speeds are kept on 1/256 and fit the snapshot exactly.
//
// Every fighter has its own stage clock s.k (+1 per step), so your prediction
// meets moving platforms and the gush exactly like the server does.
// Hits, damage, knockback and power-ups are not here: the server alone
// decides those and writes the outcome (hurt / block) into the state.
import { BTN } from '../messages.js';
import { ACT, isAttack, isCharge } from '../games/brawl-fighters.js';
import { HAZ, platX, platY, gushAt } from '../maps/brawl-stages.js';

export const DT = 1 / 30;
export const NONE = 7; // s.plat: in the air
export const BR = {
  FALL: 21, FAST_FALL: 30, // top falling speed (units/s)
  GROUND_ACC: 0.3, AIR_ACC: 0.14, // part of the difference with your wish, per tick
  FRICTION: 0.78,
  HURT_DRAG: 0.972, HURT_DI: 0.32, // steering while you fly away
  COYOTE: 3, JUMP_BUF: 3, HIT_BUF: 5,
  DROP: 6, // ticks you ignore one-way platforms after dropping
  LEDGE_HOP: 18, LEDGE_REACH: 3.2, // pressing into the edge just below the top
  SHIELD: 200, SHIELD_DRAIN: 2, SHIELD_REGEN: 1, SHIELD_MIN: 40,
  BLOCK_T: 7, DIZZY_T: 50,
  ROLL_T: 12, ROLL_V: 13, DODGE_T: 13, DODGE_V: 11, DODGE_COOL: 22, SAFE_FROM: 1, SAFE_TO: 9,
  CHARGE_MAX: 30,
};
export const EV = { JUMP: 1, AIRJUMP: 2, LAND: 4, SWING: 8, SMASH: 16, DODGE: 32, HOP: 64, POUND: 128, BREAK: 256, SHIELD: 512 };
const BUTTONS = BTN.A | BTN.B | BTN.X | BTN.Y;

export const q = (v) => Math.fround(Math.round(v * 256) / 256) + 0; // + 0: never -0

export function createFighter() {
  return {
    x: 0, y: 0, vx: 0, vy: 0, face: 1, k: 0, act: ACT.IDLE, t: 0, stun: 0, plat: NONE,
    jumps: 0, up: 0, dodge: 0, hop: 0, // left / used in this flight
    jb: 0, hb: 0, coy: 0, drop: 0, cool: 0, // buffers and timers; hb: 1..5 light, 6..10 heavy
    ch: 0, shield: BR.SHIELD, prev: 0, fast: 0,
  };
}
export const STATE_KEYS = Object.keys(createFighter());
export function copyFighter(d, s) {
  d.x = s.x; d.y = s.y; d.vx = s.vx; d.vy = s.vy; d.face = s.face; d.k = s.k; d.act = s.act; d.t = s.t;
  d.stun = s.stun; d.plat = s.plat; d.jumps = s.jumps; d.up = s.up; d.dodge = s.dodge; d.hop = s.hop;
  d.jb = s.jb; d.hb = s.hb; d.coy = s.coy; d.drop = s.drop; d.cool = s.cool; d.ch = s.ch;
  d.shield = s.shield; d.prev = s.prev; d.fast = s.fast;
}

export function placeFighter(s, F, x, y, face, k) {
  s.x = q(x);
  s.y = q(y);
  s.vx = s.vy = 0;
  s.face = face;
  s.k = k;
  s.act = ACT.IDLE;
  s.t = s.stun = s.jb = s.hb = s.coy = s.drop = s.cool = s.ch = s.up = s.dodge = s.hop = s.prev = s.fast = 0;
  s.plat = NONE;
  s.jumps = F.airJumps;
  s.shield = BR.SHIELD;
}

export const isSafe = (s) => (s.act === ACT.ROLL || s.act === ACT.AIRDODGE) && s.t >= BR.SAFE_FROM && s.t < BR.SAFE_TO;

// Server: a hit launches the fighter with speed (vx, vy) for `stun` ticks.
export function launch(s, vx, vy, stun) {
  s.vx = q(vx);
  s.vy = q(vy);
  s.act = ACT.HURT;
  s.t = 0;
  s.stun = stun;
  s.hb = s.jb = s.ch = s.coy = s.fast = 0;
  s.plat = NONE;
  s.hop = 0; // a new chance at the edge
  if (vy > 0) s.y = q(s.y + 0.05);
}
// Server: a hit on the shield.
export function block(s, dir, cost) {
  s.shield = Math.max(0, Math.round(s.shield - cost));
  s.act = ACT.BLOCK;
  s.t = 0;
  s.vx = q(dir * 5);
}

function setAct(s, act) {
  s.act = act;
  s.t = 0;
}

function land(s, F, plat) {
  s.plat = plat;
  s.vy = 0;
  s.jumps = F.airJumps;
  s.up = s.dodge = s.hop = s.fast = 0;
  s.coy = BR.COYOTE;
}

const g = { on: false, warn: false, x: 0, dir: 1 };

// One tick. ax/ay: -1..1 (ay < 0 = up), buttons: BTN bits. Returns EV bits.
export function stepFighter(s, S, F, ax, ay, buttons) {
  let ev = 0;
  const k0 = s.k++;
  const nSolid = S.solids.length;
  const press = buttons & ~s.prev & BUTTONS;
  s.prev = buttons & BUTTONS;

  // --- Buffers and timers
  if (press & BTN.X) s.jb = BR.JUMP_BUF;
  else if (s.jb > 0) s.jb--;
  if (press & BTN.B) s.hb = 5 + BR.HIT_BUF;
  else if (press & BTN.A) s.hb = BR.HIT_BUF;
  else if (s.hb > 0) s.hb = s.hb === 6 ? 0 : s.hb - 1;
  if (s.drop > 0) s.drop--;
  if (s.cool > 0) s.cool--;
  if (s.act !== ACT.SHIELD && s.act !== ACT.BLOCK && s.shield < BR.SHIELD) s.shield += BR.SHIELD_REGEN;

  // --- The current action runs on
  if (s.act !== ACT.IDLE) {
    if (s.t < 63) s.t++;
    ev |= progress(s, F, buttons);
  }

  // --- New actions
  const air = s.plat === NONE;
  if (s.act === ACT.IDLE && (press & BTN.Y || (!air && buttons & BTN.Y))) {
    if (air) {
      if (press & BTN.Y && !s.dodge && s.cool === 0) {
        setAct(s, ACT.AIRDODGE);
        s.dodge = 1;
        s.vx = ax * BR.DODGE_V;
        s.vy = -ay * BR.DODGE_V;
        ev |= EV.DODGE;
      }
    } else if (s.shield >= BR.SHIELD_MIN) {
      setAct(s, ACT.SHIELD);
      ev |= EV.SHIELD;
    }
  }
  if (s.act === ACT.SHIELD && s.cool === 0 && (ax > 0.5 || ax < -0.5)) {
    setAct(s, ACT.ROLL);
    s.vx = ax > 0 ? BR.ROLL_V : -BR.ROLL_V;
    s.cool = BR.ROLL_T + BR.DODGE_COOL;
    ev |= EV.DODGE;
  }
  if (s.act === ACT.IDLE && s.hb > 0) ev |= attack(s, F, air, ax, ay);
  if (s.jb > 0 && (s.act === ACT.IDLE || s.act === ACT.SHIELD)) {
    if (!air || s.coy > 0) {
      if (s.act === ACT.SHIELD) setAct(s, ACT.IDLE);
      s.vy = F.jump;
      s.plat = NONE;
      s.jb = s.coy = 0;
      ev |= EV.JUMP;
    } else if (s.jumps > 0) {
      s.jumps--;
      s.vy = F.jump2;
      s.vx = ax * F.air;
      s.jb = s.fast = 0;
      ev |= EV.AIRJUMP;
    }
  }

  // --- Speed
  if (s.plat !== NONE) {
    if (s.act === ACT.IDLE) {
      s.vx += (ax * F.run - s.vx) * BR.GROUND_ACC;
      if (ax > 0.25) s.face = 1;
      else if (ax < -0.25) s.face = -1;
      // Hold down on a one-way platform: drop through it.
      if (s.plat >= nSolid && ay > 0.6 && !s.hb) {
        if (--s.coy <= 0) {
          s.coy = 0;
          s.drop = BR.DROP;
          s.plat = NONE;
          s.vy = -4;
        }
      } else s.coy = BR.COYOTE;
    } else if (s.act !== ACT.ROLL) s.vx *= BR.FRICTION;
  } else {
    if (s.coy > 0) s.coy--;
    if (s.act === ACT.HURT) {
      s.vx = s.vx * BR.HURT_DRAG + ax * BR.HURT_DI;
      if (s.vy > 0) s.vy *= BR.HURT_DRAG;
    } else if (s.act !== ACT.AIRDODGE && s.act !== ACT.DIZZY) s.vx += (ax * F.air - s.vx) * BR.AIR_ACC;
    if (s.act === ACT.AIRDODGE && s.t < BR.SAFE_TO) {
      s.vx *= 0.94;
      s.vy *= 0.94;
    } else {
      if (ay > 0.6 && s.vy < 0 && s.act !== ACT.HURT) s.fast = 1;
      const cap = s.act === ACT.A_DOWN ? 34 : s.fast ? BR.FAST_FALL : BR.FALL;
      s.vy -= F.grav * (s.fast ? 1.5 : 1);
      if (s.vy < -cap) s.vy = -cap;
    }
  }
  if (S.hazard.type === HAZ.GUSH && s.y < S.hazard.h && s.y > -0.5) {
    gushAt(S.hazard, k0, g);
    const d = s.x - g.x;
    if (g.on && d < S.hazard.hw && d > -S.hazard.hw && s.vx * g.dir < S.hazard.max) s.vx += g.dir * S.hazard.push;
  }

  // --- Move and collide
  ev |= move(s, S, F, k0, ax);
  s.x = q(s.x);
  s.y = q(s.y);
  s.vx = q(s.vx);
  s.vy = q(s.vy);
  return ev;
}

// The running action at its new tick s.t.
function progress(s, F, buttons) {
  const a = s.act;
  if (a === ACT.HURT) {
    if (--s.stun <= 0) {
      s.stun = 0;
      setAct(s, ACT.IDLE);
    }
  } else if (a === ACT.SHIELD) {
    s.shield -= BR.SHIELD_DRAIN;
    if (s.shield <= 0) return dizzy(s);
    if (!(buttons & BTN.Y) || s.plat === NONE) setAct(s, ACT.IDLE);
  } else if (a === ACT.BLOCK) {
    if (s.shield <= 0) return dizzy(s);
    if (s.t >= BR.BLOCK_T) setAct(s, buttons & BTN.Y && s.plat !== NONE ? ACT.SHIELD : ACT.IDLE);
  } else if (a === ACT.DIZZY) {
    if (s.t >= BR.DIZZY_T) setAct(s, ACT.IDLE);
  } else if (a === ACT.ROLL) {
    if (s.t >= BR.ROLL_T) setAct(s, ACT.IDLE);
  } else if (a === ACT.AIRDODGE) {
    if (s.t >= BR.DODGE_T || (s.plat !== NONE && s.t >= BR.SAFE_TO)) setAct(s, ACT.IDLE);
  } else if (isCharge(a)) {
    if (s.plat === NONE) setAct(s, ACT.IDLE);
    else if ((s.t >= 2 && !(buttons & BTN.B)) || s.t >= BR.CHARGE_MAX) {
      s.ch = s.t >= BR.CHARGE_MAX ? BR.CHARGE_MAX : s.t - 2;
      setAct(s, a - ACT.CHARGE_S + ACT.H_SIDE);
      return EV.SMASH;
    }
  } else if (isAttack(a)) {
    const m = F.moves[a];
    if (s.t === m.start) {
      if (m.vx) s.vx = s.face * m.vx;
      if (m.vy) {
        s.vy = m.vy;
        if (m.vy > 0) s.plat = NONE;
      }
    }
    if (s.t >= m.total) setAct(s, ACT.IDLE);
  }
  return 0;
}

function dizzy(s) {
  setAct(s, ACT.DIZZY);
  s.shield = BR.SHIELD_MIN * 2;
  return EV.BREAK;
}

function attack(s, F, air, ax, ay) {
  const heavy = s.hb > BR.HIT_BUF;
  const wide = ax < 0 ? -ax : ax;
  const tall = ay < 0 ? -ay : ay;
  const dir = tall > 0.4 && tall > wide * 1.2 ? (ay < 0 ? 1 : 2) : 0; // side, up, down
  if (ax > 0.25) s.face = 1;
  else if (ax < -0.25) s.face = -1;
  s.hb = 0;
  s.ch = 0;
  if (!heavy) {
    setAct(s, ACT.L_SIDE + dir);
    return EV.SWING;
  }
  if (!air) {
    setAct(s, ACT.CHARGE_S + dir);
    return 0;
  }
  if (dir === 1) {
    if (s.up) {
      setAct(s, ACT.L_UP); // the rising blow works once per flight
      return EV.SWING;
    }
    s.up = 1;
  }
  setAct(s, ACT.A_SIDE + dir);
  return EV.SMASH;
}

function move(s, S, F, k0, ax) {
  const solids = S.solids;
  const plats = S.plats;
  const n = solids.length;
  const px = s.x;
  const py = s.y;
  // Standing: ride along, walk, and see whether there is still ground.
  if (s.plat !== NONE) {
    s.x += s.vx * DT;
    if (s.plat < n) {
      const b = solids[s.plat];
      s.y = b.y;
      if (s.x < b.x0 - F.w * 0.5 || s.x > b.x1 + F.w * 0.5) s.plat = NONE;
    } else {
      const p = plats[s.plat - n];
      const nx = platX(p, k0 + 1);
      s.x += nx - platX(p, k0);
      s.y = platY(p, k0 + 1);
      if (s.x < nx - p.hw - F.w * 0.5 || s.x > nx + p.hw + F.w * 0.5) s.plat = NONE;
    }
    if (s.plat === NONE) s.vy = 0;
    return 0;
  }
  s.x += s.vx * DT;
  s.y += s.vy * DT;
  // One-way platforms: only from above, only when falling.
  if (s.drop === 0) {
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      const y1 = platY(p, k0 + 1);
      if (s.y > y1) continue;
      const y0 = platY(p, k0);
      if (py < y0 - 0.01 || s.vy > 0) continue;
      const d = s.x - platX(p, k0 + 1);
      if (d > p.hw + F.w * 0.5 || d < -p.hw - F.w * 0.5) continue;
      s.y = y1;
      return touch(s, F, n + i);
    }
  }
  for (let i = 0; i < n; i++) {
    const b = solids[i];
    if (s.y >= b.y || s.y + F.h <= b.b) continue;
    if (s.x + F.w <= b.x0 || s.x - F.w >= b.x1) continue;
    if (py >= b.y - 0.01 && s.vy <= 0) {
      if (s.x < b.x0 - F.w * 0.5 || s.x > b.x1 + F.w * 0.5) continue; // slides past the corner
      s.y = b.y;
      return touch(s, F, i);
    }
    if (py + F.h <= b.b + 0.01 && s.vy > 0) {
      s.y = b.b - F.h;
      s.vy = 0;
      continue;
    }
    // Against the side: push out, and hop up when you press into the edge.
    const left = px < (b.x0 + b.x1) / 2;
    s.x = left ? b.x0 - F.w : b.x1 + F.w;
    const into = left ? ax > 0.3 : ax < -0.3;
    if (s.act === ACT.HURT) s.vx *= -0.5;
    else if (s.vx > 0 === left) s.vx = 0;
    if (into && !s.hop && s.vy < 6 && s.y > b.y - BR.LEDGE_REACH && s.act !== ACT.HURT && s.act !== ACT.DIZZY) {
      s.hop = 1;
      s.vy = BR.LEDGE_HOP;
      s.fast = 0;
      if (s.act !== ACT.IDLE) setAct(s, ACT.IDLE);
      return EV.HOP;
    }
  }
  return 0;
}

function touch(s, F, i) {
  if (s.act === ACT.HURT && s.vy < -14 && s.stun > 4) {
    s.vy *= -0.6; // slammed into the ground: bounce
    return EV.LAND;
  }
  land(s, F, i);
  if (s.act === ACT.A_DOWN) {
    setAct(s, ACT.POUND);
    return EV.LAND | EV.POUND;
  }
  return EV.LAND;
}
