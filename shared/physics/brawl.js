// Rammelrand physics: one deterministic step per input (30 Hz), the same on
// the server and in the owner's prediction. Only + - * / and Math.sqrt.
// Positions and speeds are kept on 1/256 and fit the snapshot exactly.
//
// Every fighter has its own stage clock s.k (+1 per step), so your prediction
// meets moving platforms, wind and water exactly like the server does.
// Hits, damage, knockback, grabs connecting and power-ups are not here: the
// server alone decides those and writes the outcome into the state
// (launch / block / confirm / grabbed / holdOn / release / countered).
//
// Buttons: A attack, B special, X jump (hold: glide, for who can), Y shield
// (dodge in the air, tech when you land in hitstun), L grab, R smash.
// How a fighter moves comes from its stats (F, see brawl-effects.js).
import { BTN } from '../messages.js';
import { ACT, ONCE, isAttack } from '../games/brawl-moves.js';
import { SELF } from '../games/brawl-effects.js';
import { HAZ, gushAt, windAt } from '../maps/brawl-stages.js';
import { BR, EV, KIND, NONE, setAct, progress, startAction, canAct } from './brawl-act.js';
import { move } from './brawl-move.js';

export { BR, EV, NONE, NEW_ATTACK, KIND, isSafe, canAct, stickDir } from './brawl-act.js';
export const DT = 1 / 30;
const BUTTONS = BTN.A | BTN.B | BTN.X | BTN.Y | BTN.L | BTN.R;

export const q = (v) => Math.fround(Math.round(v * 256) / 256) + 0; // + 0: never -0

export function createFighter() {
  return {
    x: 0, y: 0, vx: 0, vy: 0, face: 1, k: 0, act: ACT.IDLE, t: 0, stun: 0, plat: NONE,
    jumps: 0, once: 0, // jumps left, ONCE bits used in this flight
    jb: 0, hb: 0, hbt: 0, coy: 0, drop: 0, cool: 0, // buffers (hb = KIND, hbt = ticks left) and timers
    ch: 0, shield: BR.SHIELD, prev: 0, fast: 0,
    hit: 0, tb: 0, tl: 0, ll: 0, hold: 0, tap: 0, pax: 0, // hit confirmed, tech window/lockout, landing lag, hold time, double tap
    ad: 0, wj: 0, gl: 0, cl: 0, wc: 0, // per flight: air dashes, wall jumps, glide and climb ticks; wall contact (± ticks, + = wall on the right)
    st: 0, bk: 0, bt: 0, hk: 0, hx: 0, hy: 0, // stored charge, self buff kind/ticks, own peg (on?, where)
  };
}
export const STATE_KEYS = Object.keys(createFighter());
export function copyFighter(d, s) {
  d.x = s.x; d.y = s.y; d.vx = s.vx; d.vy = s.vy; d.face = s.face; d.k = s.k; d.act = s.act; d.t = s.t;
  d.stun = s.stun; d.plat = s.plat; d.jumps = s.jumps; d.once = s.once;
  d.jb = s.jb; d.hb = s.hb; d.hbt = s.hbt; d.coy = s.coy; d.drop = s.drop; d.cool = s.cool; d.ch = s.ch;
  d.shield = s.shield; d.prev = s.prev; d.fast = s.fast;
  d.hit = s.hit; d.tb = s.tb; d.tl = s.tl; d.ll = s.ll; d.hold = s.hold; d.tap = s.tap; d.pax = s.pax;
  d.ad = s.ad; d.wj = s.wj; d.gl = s.gl; d.cl = s.cl; d.wc = s.wc;
  d.st = s.st; d.bk = s.bk; d.bt = s.bt; d.hk = s.hk; d.hx = s.hx; d.hy = s.hy;
}

export function placeFighter(s, F, x, y, face, k) {
  s.x = q(x);
  s.y = q(y);
  s.vx = s.vy = 0;
  s.face = face;
  s.k = k;
  s.act = ACT.IDLE;
  s.t = s.stun = s.jb = s.hb = s.hbt = s.coy = s.drop = s.cool = s.ch = s.once = s.prev = s.fast = 0;
  s.hit = s.tb = s.tl = s.ll = s.hold = s.tap = s.pax = 0;
  s.ad = s.wj = s.gl = s.cl = s.wc = s.st = s.bk = s.bt = s.hk = s.hx = s.hy = 0;
  s.plat = NONE;
  s.jumps = F.airJumps;
  s.shield = BR.SHIELD;
}

// --- Outcomes, written by the server ------------------------------------------------
// A hit launches the fighter with speed (vx, vy) for `stun` ticks.
export function launch(s, vx, vy, stun) {
  s.vx = q(vx);
  s.vy = q(vy);
  setAct(s, ACT.HURT);
  s.stun = stun;
  s.hb = s.hbt = s.jb = s.ch = s.coy = s.fast = s.hold = 0;
  s.plat = NONE;
  s.once = s.ad = s.wj = s.gl = s.cl = s.wc = 0; // a new chance to recover
  if (vy > 0) s.y = q(s.y + 0.05);
}
// A hit on the shield.
export function block(s, dir, cost) {
  s.shield = Math.max(0, Math.round(s.shield - cost));
  setAct(s, ACT.BLOCK);
  s.vx = q(dir * 5);
}
// The attacker's move touched someone: cancels open up.
export function confirm(s) {
  s.hit = 1;
}
// Grabs: the holder holds for `ticks`, the one held hangs still.
export function holdOn(s, ticks) {
  setAct(s, ACT.HOLD);
  s.hold = Math.max(1, Math.min(255, Math.round(ticks)));
  s.vx = 0;
}
export function grabbed(s) {
  setAct(s, ACT.HELD);
  s.vx = s.vy = 0;
  s.hb = s.hbt = s.jb = s.ch = s.fast = 0;
}
// Let go of (or slip out of) a grab: a small push apart.
export function release(s, dir) {
  setAct(s, ACT.IDLE);
  s.hold = 0;
  s.vx = q(dir * 7);
}
// A counter that caught a blow: straight to its strike.
export function countered(s, t) {
  s.t = t;
  s.hit = 1;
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
  const kind = press & BTN.R ? KIND.SMASH : press & BTN.A ? KIND.ATTACK : press & BTN.B ? KIND.SPECIAL : press & BTN.L ? KIND.GRAB : KIND.NONE;
  if (kind) {
    s.hb = kind;
    s.hbt = BR.HIT_BUF;
  } else if (s.hbt > 0 && --s.hbt === 0) s.hb = 0;
  // Tech: press shield just before you hit the floor in hitstun; mashing locks it.
  if (press & BTN.Y && s.tl === 0 && s.plat === NONE && (s.act === ACT.HURT || s.act === ACT.HELD)) {
    s.tb = BR.TECH_WIN;
    s.tl = BR.TECH_LOCK;
  } else {
    if (s.tb > 0) s.tb--;
    if (s.tl > 0) s.tl--;
  }
  // Double tap left or right: dash.
  const side = ax > 0.5 ? 1 : ax < -0.5 ? -1 : 0;
  let dash = 0;
  if (side && side !== s.pax) {
    if (s.tap * side > 0) {
      dash = side;
      s.tap = 0;
    } else s.tap = side * BR.TAP;
  } else if (s.tap > 0) s.tap--;
  else if (s.tap < 0) s.tap++;
  s.pax = side;
  if (s.drop > 0) s.drop--;
  if (s.cool > 0) s.cool--;
  if (s.wc > 0) s.wc--;
  else if (s.wc < 0) s.wc++;
  if (s.bt > 0 && --s.bt === 0) s.bk = 0;
  if (s.act !== ACT.SHIELD && s.act !== ACT.BLOCK && s.shield < BR.SHIELD) s.shield += BR.SHIELD_REGEN;

  // --- The current action runs on
  if (s.act !== ACT.IDLE) ev |= progress(s, S, F, ax, ay, buttons, press);

  // --- New actions
  const air = s.plat === NONE;
  if (s.act === ACT.HELD) return finish(s, ev);
  if ((s.act === ACT.IDLE || s.act === ACT.DASH || s.act === ACT.CROUCH) && !s.hb && (press & BTN.Y || (!air && buttons & BTN.Y))) {
    if (air) {
      if (press & BTN.Y && !(s.once & ONCE.DODGE) && s.cool === 0) {
        setAct(s, ACT.AIRDODGE);
        s.once |= ONCE.DODGE;
        s.vx = ax * BR.DODGE_V;
        s.vy = -ay * BR.DODGE_V;
        ev |= EV.DODGE;
      }
    } else if (s.shield >= BR.SHIELD_MIN) {
      setAct(s, ACT.SHIELD);
      ev |= EV.SHIELD;
    }
  }
  if (s.act === ACT.SHIELD && s.cool === 0 && !s.hb) {
    if (ax > 0.5 || ax < -0.5) {
      setAct(s, ACT.ROLL);
      s.vx = ax > 0 ? BR.ROLL_V : -BR.ROLL_V;
      s.cool = BR.ROLL_T + BR.DODGE_COOL;
      ev |= EV.DODGE;
    } else if (ay > 0.6) {
      setAct(s, ACT.SPOT);
      s.cool = BR.SPOT_T + BR.DODGE_COOL;
      ev |= EV.DODGE;
    }
  }
  if (s.hb) {
    const r = startAction(s, F, s.hb, ax, ay, air, !air && buttons & BTN.Y);
    if (r >= 0) {
      s.hb = s.hbt = 0;
      ev |= r;
    }
  }
  if (dash && canAct(s, F, 2)) {
    if (!air) {
      setAct(s, ACT.DASH);
      s.face = dash;
      s.vx = dash * F.run * F.dashMul;
      ev |= EV.DASH;
    } else if (s.ad < F.airDash) {
      setAct(s, ACT.AIRDASH);
      s.face = dash;
      s.vx = dash * F.airDashV;
      s.vy = 0;
      s.ad++;
      s.fast = 0;
      ev |= EV.DASH;
    }
  }
  if (s.jb > 0 && canAct(s, F, 1)) {
    if (!air || s.coy > 0) {
      if (s.act !== ACT.IDLE) setAct(s, ACT.IDLE);
      s.vy = F.jump;
      s.plat = NONE;
      s.jb = s.coy = 0;
      ev |= EV.JUMP;
    } else if (s.wc !== 0 && s.wj < F.wallJump) {
      // Off the wall you touch, away from it.
      const side = s.wc > 0 ? 1 : -1;
      if (s.act !== ACT.IDLE) setAct(s, ACT.IDLE);
      s.wj++;
      s.vx = -side * F.wallJumpV[0];
      s.vy = F.wallJumpV[1];
      s.face = -side;
      s.jb = s.fast = s.wc = 0;
      ev |= EV.WALL;
    } else if (s.jumps > 0) {
      if (s.act !== ACT.IDLE) setAct(s, ACT.IDLE);
      s.jumps--;
      s.vy = F.jump2;
      s.vx = ax * F.air;
      s.jb = s.fast = 0;
      ev |= EV.AIRJUMP;
    }
  }

  // --- Speed
  const m = isAttack(s.act) ? F.moves[s.act] : null;
  const quick = s.bk === SELF.SPEED ? F.buffMul[SELF.SPEED] : 1;
  if (s.plat !== NONE) {
    if (s.act === ACT.IDLE && F.crouch > 0 && ay > 0.6 && s.plat < nSolid && !s.hb) setAct(s, ACT.CROUCH);
    if (s.act === ACT.IDLE) {
      s.vx += (ax * F.run * quick - s.vx) * F.acc;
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
    } else if (s.act !== ACT.ROLL && s.act !== ACT.DASH && s.act !== ACT.TECH && !(m && m.imp)) s.vx *= F.friction;
    else if (m) s.vx *= 0.94;
  } else {
    if (s.coy > 0) s.coy--;
    const a = s.act;
    const floating = m && m.float && s.t >= m.float[0] && s.t < m.float[1];
    const diving = m && m.dive !== undefined && s.t >= m.dive;
    if (a === ACT.HURT) {
      s.vx = s.vx * BR.HURT_DRAG + ax * BR.HURT_DI;
      if (s.vy > 0) s.vy *= BR.HURT_DRAG;
    } else if (a === ACT.FALL) s.vx += (ax * F.air * quick * BR.HELPLESS_AIR - s.vx) * F.airAcc;
    else if (a !== ACT.AIRDODGE && a !== ACT.DIZZY && a !== ACT.AIRDASH && !floating && !diving) s.vx += (ax * F.air * quick - s.vx) * F.airAcc;
    if (a === ACT.AIRDODGE && s.t < BR.SAFE_TO) {
      s.vx *= 0.94;
      s.vy *= 0.94;
    } else if (a === ACT.AIRDASH) s.vy = 0;
    else if (floating) s.vy *= 0.9;
    else {
      if (ay > 0.6 && s.vy < 0 && a !== ACT.HURT) s.fast = 1;
      if (F.glide > 0 && !s.fast && s.vy <= 0 && s.gl < F.glide && buttons & BTN.X && (a === ACT.IDLE || a === ACT.FALL)) {
        // Gliding: float down slowly while jump is held (a limited time per flight).
        s.gl++;
        s.vy -= F.grav;
        if (s.vy < -F.glideFall) s.vy = -F.glideFall;
      } else {
        const cap = diving ? BR.DIVE_CAP : s.fast ? F.fastFall : F.fall;
        s.vy -= F.grav * (s.fast ? 1.5 : 1);
        if (s.vy < -cap) s.vy = -cap;
      }
    }
  }
  const H = S.hazard;
  if (H.type === HAZ.GUSH && s.y < H.h && s.y > -0.5) {
    gushAt(H, k0, g);
    const d = s.x - g.x;
    if (g.on && d < H.hw && d > -H.hw && s.vx * g.dir < H.max) s.vx += g.dir * H.push;
  } else if (H.type === HAZ.WIND && s.y > H.y0) {
    windAt(H, k0, g);
    if (g.on && s.vx * g.dir < H.max) s.vx += g.dir * (s.plat === NONE ? H.push : H.push * 0.45);
  }

  // --- Move and collide
  ev |= move(s, S, F, k0, ax);
  return finish(s, ev);
}

function finish(s, ev) {
  s.x = q(s.x);
  s.y = q(s.y);
  s.vx = q(s.vx);
  s.vy = q(s.vy);
  return ev;
}
