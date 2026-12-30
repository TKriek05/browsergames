// Kermisknokkers physics: one deterministic step per input (30 Hz), the same
// on the server and in the owner's prediction. Only + - * / (and rounding to
// 1/256): positions and speeds fit the snapshot exactly.
//
// Here: walking, jumping, crouching, blocking, starting and finishing
// attacks, the input buffer, cancels after a hit, and how a special moves
// its owner (rush, rise, teleport, charging). Not here: hits, damage,
// hitstun, knockdowns, shots, healing, slowing, pushing bodies apart. The
// server decides those and writes the outcome into the state (hurt, launch,
// blockHit, confirm, knockOut), so the prediction carries on from there.
//
// Buttons: A light, B heavy, L special, X jump (stick up too), Y block.
// ox = the other fighter's x (to face them; the server passes the real one,
// the prediction the last snapshot's).
//
// Pushing bodies apart stays on the server on purpose: the prediction does
// not know the other one's height or stance, and the server splits the
// overlap between both. Walking into the other one is therefore corrected
// by the next snapshot (a few hundredths of a unit, smoothed by Predictor).
// Everything a fighter does on its own is predicted exactly
// (test/duel.test.js, 'prediction: …').
import { BTN } from '../messages.js';
import { DUEL, ACT, PRESS, isAttack, moveTotal } from '../games/duel.js';

const BUTTONS = BTN.A | BTN.B | BTN.X | BTN.Y | BTN.L;
export const q = (v) => Math.fround(Math.round(v * 256) / 256) + 0; // + 0: never -0
const LIM = q(DUEL.WALL - DUEL.HW);

// sh = 1 while an own shot flies (no second one until then). Not a field on the
// wire: the client reads it from the shots in the same snapshot.
export function createFighter() {
  return { x: 0, y: 0, vx: 0, vy: 0, face: 1, act: ACT.IDLE, t: 0, stun: 0, prev: 0, hb: 0, hbt: 0, hit: 0, ch: 0, sl: 0, cd: 0, once: 0, sh: 0 };
}
export const STATE_KEYS = Object.keys(createFighter());
export function copyFighter(d, s) {
  d.x = s.x; d.y = s.y; d.vx = s.vx; d.vy = s.vy; d.face = s.face; d.act = s.act; d.t = s.t; d.stun = s.stun;
  d.prev = s.prev; d.hb = s.hb; d.hbt = s.hbt; d.hit = s.hit; d.ch = s.ch; d.sl = s.sl; d.cd = s.cd; d.once = s.once; d.sh = s.sh;
}

export function placeFighter(s, x, face) {
  Object.assign(s, createFighter());
  s.x = q(x);
  s.face = face;
}

const setAct = (s, act) => {
  s.act = act;
  s.t = 0;
};
const keepAct = (s, act) => {
  if (s.act !== act) setAct(s, act);
};

// --- Outcomes, written by the server ----------------------------------------------
// Hit on the ground: slide back (vx) and stand stunned for `stun` ticks.
export function hurt(s, vx, stun) {
  setAct(s, ACT.HURT);
  s.vx = q(vx);
  s.stun = Math.max(1, Math.min(255, Math.round(stun)));
  s.hb = s.hbt = s.ch = 0;
}
// Knocked into the air: falls and lies down when it lands.
export function launch(s, vx, vy) {
  setAct(s, ACT.AIRHURT);
  s.vx = q(vx);
  s.vy = q(vy);
  s.y = q(s.y + 0.01);
  s.hb = s.hbt = s.ch = s.stun = 0;
}
export function knockOut(s, vx, vy) {
  launch(s, vx, vy);
  s.act = ACT.KO;
}
// Hit on the block: slide back and hold the block for `stun` ticks.
export function blockHit(s, vx, stun) {
  const crouch = s.act === ACT.CBLOCK || s.act === ACT.CBSTUN;
  setAct(s, crouch ? ACT.CBSTUN : ACT.BSTUN);
  s.vx = q(vx);
  s.stun = Math.max(1, Math.min(255, Math.round(stun)));
}
// The attacker touched someone (hit or block): cancels open up, no second hit.
export function confirm(s) {
  s.hit = 1;
}
export function cheer(s) {
  if (s.act !== ACT.KO) {
    setAct(s, ACT.WIN);
    s.vx = 0;
  }
}

function startAttack(s, act) {
  setAct(s, act);
  s.hit = 0;
  s.hb = s.hbt = 0;
}

// The special can start: cooled down, and no own shot in the air.
export const specialReady = (s) => s.cd === 0 && !s.sh;

function startSpecial(s, F) {
  startAttack(s, ACT.SPEC);
  s.cd = F.special.cd;
  s.ch = 0;
  s.vx = 0;
}

// Free to act on the ground: face the other one, then attack, jump, block, crouch or walk.
function neutral(s, F, side, down, up, block, ox) {
  if (ox !== s.x) s.face = ox > s.x ? 1 : -1;
  const slow = s.sl > 0 ? DUEL.SLOW_MUL : 1;
  if (s.hb === PRESS.SPECIAL && specialReady(s)) return startSpecial(s, F);
  if (s.hb === PRESS.LIGHT || s.hb === PRESS.HEAVY) {
    const heavy = s.hb === PRESS.HEAVY;
    startAttack(s, down ? (heavy ? ACT.CHP : ACT.CLP) : heavy ? ACT.HP : ACT.LP);
    s.vx = 0;
    return;
  }
  if (up) {
    setAct(s, ACT.JUMP);
    s.vy = q(F.jump);
    s.vx = q(side * F.jx * slow);
    s.once = 0;
    return;
  }
  if (block) {
    keepAct(s, down ? ACT.CBLOCK : ACT.BLOCK);
    s.vx = 0;
  } else if (down) {
    keepAct(s, ACT.CROUCH);
    s.vx = 0;
  } else if (side) {
    keepAct(s, ACT.WALK);
    s.vx = q(side * F.walk * (side === s.face ? 1 : DUEL.BACK_MUL) * slow);
  } else {
    keepAct(s, ACT.IDLE);
    s.vx = 0;
  }
}

// An attack runs: cancels after a hit, the special's own movement, and its end.
function attacking(s, F, side, down, ox) {
  const act = s.act;
  if (s.hit && (act === ACT.LP || act === ACT.CLP) && s.hb !== PRESS.NONE) {
    const m = F.moves[act];
    if (s.hb === PRESS.SPECIAL && specialReady(s)) return startSpecial(s, F);
    if (s.hb === PRESS.HEAVY) return startAttack(s, down ? ACT.CHP : ACT.HP);
    if (s.hb === PRESS.LIGHT && s.t >= m.s + m.a) return startAttack(s, down ? ACT.CLP : ACT.LP);
  }
  if (act === ACT.SPEC) {
    const sp = F.special;
    if (sp.kind === 'shot' && s.t === sp.s) s.sh = 1; // the server lets it fly (_spawnShot)
    if (sp.kind === 'rush') s.vx = s.t >= sp.s && s.t < sp.s + sp.a ? q(s.face * sp.vx) : 0;
    else if (sp.kind === 'rise' && s.t === sp.s) {
      s.vy = q(sp.vy);
      s.vx = q(s.face * sp.vx);
    } else if (sp.kind === 'tele' && s.t === sp.s) {
      s.x = q(Math.max(-LIM, Math.min(LIM, ox + s.face * sp.d)));
      if ((s.x - ox) * s.face > 0) s.face = -s.face;
      else s.x = q(ox - s.face / 256); // the other one is against the fence: no room behind, stay in front
    }
  }
  if (s.t >= moveTotal(F, act)) {
    if (act === ACT.JLP || act === ACT.JHP) setAct(s, ACT.JUMP);
    else setAct(s, ACT.IDLE);
  }
}

// One tick. ax/ay: -1..1 (ay > 0 = down), buttons: BTN bits.
export function stepFighter(s, F, ax, ay, buttons, ox) {
  const press = buttons & ~s.prev & BUTTONS;
  s.prev = buttons & BUTTONS;
  if (s.sl > 0) s.sl--;
  if (s.cd > 0) s.cd--;
  const kind = press & BTN.L ? PRESS.SPECIAL : press & BTN.B ? PRESS.HEAVY : press & BTN.A ? PRESS.LIGHT : PRESS.NONE;
  if (kind) {
    s.hb = kind;
    s.hbt = DUEL.BUF;
  } else if (s.hbt > 0 && --s.hbt === 0) s.hb = 0;
  const side = ax > 0.5 ? 1 : ax < -0.5 ? -1 : 0;
  const down = ay > 0.5;
  const up = ay < -0.5 || (buttons & BTN.X) !== 0;
  const block = (buttons & BTN.Y) !== 0;

  // A charging hammer keeps t at 0 while the button is held.
  const sp = F.special;
  if (s.act === ACT.SPEC && sp.kind === 'charge' && s.t === 0 && buttons & BTN.L && s.ch < sp.max) s.ch++;
  else if (s.t < 255) s.t++;

  switch (s.act) {
    case ACT.HURT:
      if (--s.stun <= 0) setAct(s, ACT.IDLE);
      break;
    case ACT.BSTUN:
    case ACT.CBSTUN:
      if (--s.stun <= 0) setAct(s, s.act === ACT.CBSTUN ? ACT.CBLOCK : ACT.BLOCK);
      break;
    case ACT.DOWN:
      if (s.t >= DUEL.DOWN_T) setAct(s, ACT.RISE);
      break;
    case ACT.RISE:
      if (s.t >= DUEL.RISE_T) setAct(s, ACT.IDLE);
      break;
    case ACT.LAND:
      if (s.t >= s.stun) setAct(s, ACT.IDLE);
      break;
    case ACT.JUMP:
      if ((s.hb === PRESS.LIGHT || s.hb === PRESS.HEAVY) && !s.once) {
        startAttack(s, s.hb === PRESS.HEAVY ? ACT.JHP : ACT.JLP);
        s.once = 1;
      }
      break;
    default:
      if (isAttack(s.act) && s.t > 0) attacking(s, F, side, down, ox);
  }
  if (s.act <= ACT.CBLOCK && s.act !== ACT.JUMP && s.act !== ACT.LAND) neutral(s, F, side, down, up, block, ox);

  // --- Move
  const airborne = s.y > 0 || s.vy > 0;
  // Attacks slide too: the server pushes an attacker back when the other one is against the fence.
  if (!airborne && (s.act === ACT.HURT || s.act === ACT.BSTUN || s.act === ACT.CBSTUN || s.act === ACT.DOWN || s.act === ACT.KO || s.act === ACT.RISE || (isAttack(s.act) && s.act !== ACT.SPEC))) {
    s.vx = q(s.vx * DUEL.FRICTION);
    if (s.vx < DUEL.STOP && s.vx > -DUEL.STOP) s.vx = 0; // rounding would keep 2/256 sliding forever
  }
  s.x = q(s.x + s.vx);
  if (s.x > LIM) s.x = LIM;
  else if (s.x < -LIM) s.x = -LIM;
  if (airborne) {
    s.y = q(s.y + s.vy);
    s.vy = q(s.vy - DUEL.GRAV);
    if (s.y <= 0) land(s, F);
  }
}

function land(s, F) {
  s.y = 0;
  s.vy = 0;
  switch (s.act) {
    case ACT.AIRHURT:
      setAct(s, ACT.DOWN);
      s.vx = q(s.vx * 0.5);
      break;
    case ACT.KO:
      s.vx = q(s.vx * 0.5);
      break;
    case ACT.SPEC:
      setAct(s, ACT.LAND);
      s.stun = F.special.land ?? DUEL.LAND_LAG;
      s.vx = 0;
      break;
    case ACT.JUMP:
    case ACT.JLP:
    case ACT.JHP:
      setAct(s, ACT.LAND);
      s.stun = DUEL.LAND_LAG;
      s.vx = 0;
      break;
    default:
      break;
  }
}
