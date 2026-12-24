// Rammelrand actions: how a running action goes on, which new action an input
// starts (attacks by direction, specials, grabs, throws, dodges) and when a
// running attack may be cancelled. Part of the shared deterministic step.
import { BTN } from '../messages.js';
import { ACT, isAttack, isAerial } from '../games/brawl-moves.js';

export const NONE = 7; // s.plat: in the air
export const KIND = { NONE: 0, ATTACK: 1, SPECIAL: 2, GRAB: 3, SMASH: 4 };
export const BR = {
  FALL: 21, FAST_FALL: 30, DIVE: 30, DIVE_CAP: 34, // falling speeds (units/s)
  GROUND_ACC: 0.3, AIR_ACC: 0.14, HELPLESS_AIR: 0.5,
  FRICTION: 0.78,
  HURT_DRAG: 0.972, HURT_DI: 0.26, // drifting while you fly away
  COYOTE: 3, JUMP_BUF: 3, HIT_BUF: 4, TAP: 7, // input buffers (ticks)
  DROP: 6,
  LEDGE_HOP: 18, LEDGE_REACH: 3.2,
  SHIELD: 200, SHIELD_DRAIN: 2, SHIELD_REGEN: 1, SHIELD_MIN: 40,
  BLOCK_T: 7, DIZZY_T: 50,
  ROLL_T: 12, ROLL_V: 13, SPOT_T: 11, DODGE_T: 13, DODGE_V: 11, DODGE_COOL: 22, SAFE_FROM: 1, SAFE_TO: 9,
  CHARGE_MAX: 30,
  DASH_T: 8, DASH_MUL: 1.55,
  TECH_WIN: 6, TECH_LOCK: 20, TECH_T: 12, TECH_SAFE: 10, TECH_V: 11,
  DOWN_T: 20, DOWN_SAFE: 6, DOWN_FROM: 12, // knocked down: lie, then get up
  FALL_LAND: 8, // landing lag after a helpless fall
  HOLD_MIN: 3, // ticks you hold someone before you can throw
};
export const EV = {
  JUMP: 1, AIRJUMP: 2, LAND: 4, SWING: 8, SMASH: 16, DODGE: 32, HOP: 64, POUND: 128, BREAK: 256,
  SHIELD: 512, TECH: 1024, SPECIAL: 2048, GRAB: 4096, DASH: 8192, THROW: 16384,
};
export const NEW_ATTACK = EV.SWING | EV.SMASH | EV.POUND | EV.SPECIAL | EV.GRAB | EV.THROW;

export function setAct(s, act) {
  s.act = act;
  s.t = 0;
  s.hit = 0;
}

// 0 side, 1 up, 2 down (stick mostly up or down), and turning towards the stick.
export function stickDir(ax, ay) {
  const wide = ax < 0 ? -ax : ax;
  const tall = ay < 0 ? -ay : ay;
  return tall > 0.4 && tall > wide * 1.2 ? (ay < 0 ? 1 : 2) : 0;
}
const turn = (s, ax) => {
  if (ax > 0.3) s.face = 1;
  else if (ax < -0.3) s.face = -1;
};

// May a running action be interrupted by something of this sort?
// what: 0 = an attack, 1 = a jump, 2 = a dash, 3 = shield or dodge.
export function canAct(s, F, what) {
  const a = s.act;
  if (a === ACT.IDLE) return true;
  if (a === ACT.DASH) return what !== 2;
  if (a === ACT.SHIELD) return what === 0 || what === 1;
  if (!isAttack(a)) return false;
  const m = F.moves[a];
  if (m.iasa !== undefined && s.t >= m.iasa) return true;
  if (!s.hit) return false;
  if (what === 0) return m.cancel !== undefined && s.t >= m.cancel;
  if (what === 1) return m.jc !== undefined && s.t >= m.jc;
  if (what === 2) return m.dc !== undefined && s.t >= m.dc;
  return false;
}

// The running action at its next tick. Returns EV bits.
export function progress(s, F, ax, ay, buttons, press) {
  const a = s.act;
  if (a === ACT.HELD) return 0; // the server places you
  if (s.t < 63) s.t++;
  switch (a) {
    case ACT.HURT:
      if (--s.stun <= 0) {
        s.stun = 0;
        setAct(s, ACT.IDLE);
      }
      return 0;
    case ACT.SHIELD:
      s.shield -= BR.SHIELD_DRAIN;
      if (s.shield <= 0) return dizzy(s);
      if (!(buttons & BTN.Y) || s.plat === NONE) setAct(s, ACT.IDLE);
      return 0;
    case ACT.BLOCK:
      if (s.shield <= 0) return dizzy(s);
      if (s.t >= BR.BLOCK_T) setAct(s, buttons & BTN.Y && s.plat !== NONE ? ACT.SHIELD : ACT.IDLE);
      return 0;
    case ACT.DIZZY: return end(s, BR.DIZZY_T);
    case ACT.ROLL: return end(s, BR.ROLL_T);
    case ACT.SPOT: return end(s, BR.SPOT_T);
    case ACT.TECH: return end(s, BR.TECH_T);
    case ACT.DOWN: return end(s, BR.DOWN_T);
    case ACT.LAND: return end(s, s.ll);
    case ACT.DASH: return end(s, BR.DASH_T);
    case ACT.FALL: return 0;
    case ACT.AIRDODGE:
      if (s.t >= BR.DODGE_T || (s.plat !== NONE && s.t >= BR.SAFE_TO)) setAct(s, ACT.IDLE);
      return 0;
    case ACT.HOLD: return holding(s, ax, ay, press);
    default: return attackTick(s, F, buttons);
  }
}

function end(s, n) {
  if (s.t >= n) setAct(s, ACT.IDLE);
  return 0;
}

function dizzy(s) {
  setAct(s, ACT.DIZZY);
  s.shield = BR.SHIELD_MIN * 2;
  return EV.BREAK;
}

// Holding someone: throw with a direction or attack, let go when time runs out.
function holding(s, ax, ay, press) {
  if (s.hold > 0) s.hold--;
  if (s.hold <= 0) {
    setAct(s, ACT.IDLE);
    return 0;
  }
  if (s.t < BR.HOLD_MIN) return 0;
  const side = ax > 0.5 ? 1 : ax < -0.5 ? -1 : 0;
  const d = stickDir(ax, ay);
  if (!side && !d && !(press & (BTN.A | BTN.L | BTN.R | BTN.B))) return 0;
  const act = d === 1 ? ACT.UTHROW : d === 2 ? ACT.DTHROW : side === -s.face ? ACT.BTHROW : ACT.FTHROW;
  setAct(s, act);
  return EV.THROW;
}

function attackTick(s, F, buttons) {
  const m = F.moves[s.act];
  // Charging a smash: the tick holds while the button is held.
  if (m.charge !== undefined && s.t === m.charge + 1 && s.ch < BR.CHARGE_MAX && buttons & (BTN.A | BTN.R)) {
    s.t = m.charge;
    s.ch++;
    return 0;
  }
  if (m.dive !== undefined && s.t >= m.dive) {
    if (s.plat !== NONE) return grounded(s, m);
    s.t = m.dive; // falls until it lands
    if (s.vy > -BR.DIVE) s.vy = -BR.DIVE;
  }
  if (m.imp) {
    for (const [t, vx, vy] of m.imp) {
      if (t !== s.t) continue;
      if (vx !== null) s.vx = s.face * vx;
      if (vy !== null) {
        s.vy = vy;
        if (vy > 0) s.plat = NONE;
      }
    }
  }
  if (s.t >= m.total) setAct(s, m.helpless && s.plat === NONE ? ACT.FALL : ACT.IDLE);
  return 0;
}

// A dive that reached its diving tick while standing.
function grounded(s, m) {
  if (m.pound) {
    setAct(s, ACT.POUND);
    return EV.POUND;
  }
  landLag(s, m.land ?? 4);
  return 0;
}

export function landLag(s, n) {
  setAct(s, ACT.LAND);
  s.ll = n;
}

// Start what the buffered input asks for. kind: KIND.*. Returns EV bits or 0.
export function startAction(s, F, kind, ax, ay, air, shield) {
  const d = stickDir(ax, ay);
  const a = s.act;
  // Jab 1 → 2 → 3 when attack is pressed again in time (no direction needed to hit).
  if (kind === KIND.ATTACK && !air && (a === ACT.JAB1 || a === ACT.JAB2) && d === 0 && !(ax > 0.3 || ax < -0.3)) {
    const m = F.moves[a];
    if (m.chain && s.t >= m.chain[1]) return go(s, m.chain[0], EV.SWING);
  }
  if (!canAct(s, F, 0)) return -1;
  if ((a === ACT.SHIELD || shield) && kind === KIND.ATTACK) kind = KIND.GRAB; // shield + attack = grab
  if (kind === KIND.GRAB) {
    if (air) return -1;
    turn(s, ax);
    return go(s, ACT.GRAB, EV.GRAB);
  }
  if (kind === KIND.SPECIAL) {
    const act = d === 1 ? ACT.USPEC : d === 2 ? ACT.DSPEC : ax > 0.3 || ax < -0.3 ? ACT.SSPEC : ACT.NSPEC;
    const m = F.moves[act];
    if (m.once && s.once & m.once) return -1;
    if (act === ACT.SSPEC || !air) turn(s, ax);
    s.once |= m.once ?? 0;
    return go(s, act, EV.SPECIAL);
  }
  if (air) {
    const fwd = ax * s.face;
    const act = d === 1 ? ACT.UAIR : d === 2 ? ACT.DAIR : fwd > 0.3 ? ACT.FAIR : fwd < -0.3 ? ACT.BAIR : ACT.NAIR;
    return go(s, act, EV.SWING);
  }
  turn(s, ax);
  if (kind === KIND.SMASH) return go(s, d === 1 ? ACT.USMASH : d === 2 ? ACT.DSMASH : ACT.FSMASH, EV.SMASH);
  if (a === ACT.DASH) return go(s, ACT.DASHATK, EV.SWING);
  const side = ax > 0.3 || ax < -0.3;
  return go(s, d === 1 ? ACT.UTILT : d === 2 ? ACT.DTILT : side ? ACT.FTILT : ACT.JAB1, EV.SWING);
}

function go(s, act, ev) {
  setAct(s, act);
  s.ch = 0;
  return ev;
}

// Landing on a floor during an action. Returns EV bits; the caller has set
// plat, vy and the jumps already.
export function landAction(s, F, ax) {
  const a = s.act;
  if (a === ACT.HURT) {
    if (s.tb > 0) {
      setAct(s, ACT.TECH); // caught yourself
      s.stun = s.tb = 0;
      s.vx = ax > 0.5 ? BR.TECH_V : ax < -0.5 ? -BR.TECH_V : 0;
      return EV.TECH;
    }
    if (s.stun > 3 && s.vy < -8) {
      setAct(s, ACT.DOWN);
      s.stun = 0;
      s.vx *= 0.3;
      return EV.POUND;
    }
    return 0;
  }
  if (a === ACT.FALL) {
    landLag(s, BR.FALL_LAND);
    return 0;
  }
  if (!isAttack(a)) return 0;
  const m = F.moves[a];
  if (m.pound) {
    setAct(s, ACT.POUND);
    return EV.POUND;
  }
  if (m.land !== undefined && (isAerial(a) || m.helpless || m.once || m.dive !== undefined)) landLag(s, m.land);
  return 0;
}

export const isSafe = (s) => {
  const a = s.act;
  if (a === ACT.ROLL || a === ACT.AIRDODGE) return s.t >= BR.SAFE_FROM && s.t < BR.SAFE_TO;
  if (a === ACT.SPOT) return s.t >= 1 && s.t < BR.SPOT_T - 2;
  if (a === ACT.TECH) return s.t < BR.TECH_SAFE;
  if (a === ACT.DOWN) return s.t >= BR.DOWN_T - BR.DOWN_SAFE;
  return false;
};
