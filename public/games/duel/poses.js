// Kermisknokkers: a pose per action for the puppet in rig.js. Angles from
// straight down, positive = forward (see rig.js). legs: [back, front] as
// [hip angle, knee bend]; arms: [front, back] as [shoulder angle, elbow bend].
import { ACT } from '../../../shared/games/duel.js';

const P = Math.PI;
const STAND_LEGS = [[-0.22, 0.12], [0.22, 0.12]];
const CROUCH_LEGS = [[0.5, 1.9], [1.0, 1.9]];
const GUARD = [[0.7, 1.7], [0.4, 1.9]];

const lerp = (a, b, k) => a + (b - a) * k;
function mix(out, a, b, k) {
  for (let i = 0; i < 2; i++) {
    out[i][0] = lerp(a[i][0], b[i][0], k);
    out[i][1] = lerp(a[i][1], b[i][1], k);
  }
  return out;
}
const pair = () => [[0, 0], [0, 0]];

// How far an attack is extended at tick t: wind up, strike, pull back.
function ext(s, a, r, t) {
  if (t < s) return (t / s) * 0.35;
  if (t < s + a) return 1;
  return Math.max(0, 1 - (t - s - a) / Math.max(1, r));
}

export function createPose() {
  return { legs: pair(), arms: pair(), lean: 0, hip: undefined, rot: 0, dx: 0, hurt: false, item: true, reach: 0, glow: false, spin: false, rocket: false, alpha: 1 };
}

// Fill `o` for fighter F in state s (act, t, ch, vy …); time in seconds; walk = distance walked (for the stride).
export function poseFor(o, F, s, time, walk) {
  o.lean = 0.08;
  o.hip = undefined;
  o.rot = 0;
  o.dx = 0;
  o.hurt = false;
  o.item = true;
  o.reach = 0;
  o.glow = false;
  o.spin = false;
  o.rocket = F.id === 'vonk' && s.act === ACT.SPEC && s.t < F.special.s;
  o.alpha = 1;
  const bob = Math.sin(time * 5) * 0.03;
  mix(o.legs, STAND_LEGS, STAND_LEGS, 0);
  mix(o.arms, GUARD, GUARD, 0);
  o.arms[0][0] += bob;
  const t = s.t;
  switch (s.act) {
    case ACT.WALK: {
      const w = Math.sin(walk * 3.2) * 0.45;
      o.legs[0][0] = -w;
      o.legs[1][0] = w;
      o.legs[0][1] = o.legs[1][1] = 0.25 + Math.abs(w) * 0.4;
      break;
    }
    case ACT.CROUCH:
      mix(o.legs, CROUCH_LEGS, CROUCH_LEGS, 0);
      o.lean = 0.45;
      break;
    case ACT.JUMP:
    case ACT.JLP:
    case ACT.JHP: {
      const tuck = s.vy > 0 ? 0.8 : 0.5;
      o.legs[0][0] = 0.2;
      o.legs[0][1] = 1.4 * tuck;
      o.legs[1][0] = 0.8;
      o.legs[1][1] = 1.6 * tuck;
      o.hip = 0.75;
      if (s.act === ACT.JLP) {
        const e = ext(F.moves[ACT.JLP].s, F.moves[ACT.JLP].a, 4, t);
        o.legs[1][0] = lerp(0.8, 1.4, e);
        o.legs[1][1] = lerp(1.3, 0.5, e);
      } else if (s.act === ACT.JHP) {
        const m = F.moves[ACT.JHP];
        const e = ext(m.s, m.a, 4, t);
        o.arms[0][0] = lerp(2.6, 1.2, e);
        o.arms[0][1] = lerp(0.6, 0, e);
        o.arms[1][0] = lerp(2.4, 1.0, e);
        o.lean = lerp(-0.1, 0.4, e);
      }
      break;
    }
    case ACT.LAND:
    case ACT.RISE:
      mix(o.legs, STAND_LEGS, CROUCH_LEGS, 0.5);
      o.lean = 0.3;
      break;
    case ACT.BLOCK:
    case ACT.BSTUN:
      o.arms[0][0] = 1.1; o.arms[0][1] = 1.9;
      o.arms[1][0] = 1.0; o.arms[1][1] = 2.1;
      o.lean = -0.05;
      o.dx = s.act === ACT.BSTUN ? -0.05 : 0;
      break;
    case ACT.CBLOCK:
    case ACT.CBSTUN:
      mix(o.legs, CROUCH_LEGS, CROUCH_LEGS, 0);
      o.arms[0][0] = 1.2; o.arms[0][1] = 1.9;
      o.arms[1][0] = 1.1; o.arms[1][1] = 2.1;
      o.lean = 0.35;
      break;
    case ACT.HURT:
      o.lean = -0.35;
      o.arms[0][0] = 0.3; o.arms[0][1] = 0.6;
      o.arms[1][0] = -0.4; o.arms[1][1] = 0.5;
      o.hurt = true;
      break;
    case ACT.AIRHURT:
    case ACT.KO:
      o.hurt = true;
      o.item = false;
      if (s.y > 0.05 || s.vy > 0) {
        o.rot = -0.6 - Math.min(0.9, s.t * 0.05);
        o.legs[0][0] = -0.3; o.legs[1][0] = 0.4;
        o.arms[0][0] = 2.2; o.arms[1][0] = 2.6;
        o.hip = 0.95;
      } else lying(o);
      break;
    case ACT.DOWN:
      o.hurt = true;
      o.item = false;
      lying(o);
      break;
    case ACT.WIN:
      o.arms[0][0] = 2.7; o.arms[0][1] = 0.3;
      o.arms[1][0] = 2.5; o.arms[1][1] = 0.4;
      o.lean = -0.05 + bob;
      break;
    case ACT.LP: {
      const m = F.moves[ACT.LP];
      const e = ext(m.s, m.a, m.r, t);
      o.arms[0][0] = lerp(0.7, P / 2, e);
      o.arms[0][1] = lerp(1.7, 0, e);
      o.lean = lerp(0.08, 0.22, e);
      break;
    }
    case ACT.HP: {
      // A front kick.
      const m = F.moves[ACT.HP];
      const e = ext(m.s, m.a, m.r, t);
      o.legs[1][0] = lerp(0.22, 1.55, e);
      o.legs[1][1] = lerp(0.12, 0.05, e) + (1 - e) * 0.8 * (t < m.s ? 1 : 0);
      o.legs[0][0] = lerp(-0.22, -0.05, e);
      o.lean = lerp(0.08, -0.25, e);
      o.hip = 0.95 * 0.98;
      break;
    }
    case ACT.CLP: {
      const m = F.moves[ACT.CLP];
      const e = ext(m.s, m.a, m.r, t);
      mix(o.legs, CROUCH_LEGS, CROUCH_LEGS, 0);
      o.lean = 0.45;
      o.arms[0][0] = lerp(0.9, 1.25, e);
      o.arms[0][1] = lerp(1.5, 0, e);
      break;
    }
    case ACT.CHP: {
      // A low sweep along the ground.
      const m = F.moves[ACT.CHP];
      const e = ext(m.s, m.a, m.r, t);
      o.legs[0][0] = 0.4; o.legs[0][1] = 2.1;
      o.legs[1][0] = lerp(1.0, 1.5, e);
      o.legs[1][1] = lerp(1.9, 0.05, e);
      o.hip = 0.48;
      o.lean = lerp(0.45, 0.1, e);
      o.arms[1][0] = -0.3;
      break;
    }
    case ACT.SPEC:
      special(o, F, s, time);
      break;
    default:
      break;
  }
  return o;
}

function lying(o) {
  o.rot = -P / 2;
  o.hip = 0.95;
  o.legs[0][0] = -0.1; o.legs[1][0] = 0.15;
  o.arms[0][0] = 2.8; o.arms[1][0] = 2.4;
  o.dx = 0;
}

function special(o, F, s, time) {
  const sp = F.special;
  const t = s.t;
  switch (sp.kind) {
    case 'shot': {
      const e = ext(sp.s, 3, sp.r, t);
      o.arms[0][0] = t < sp.s ? lerp(0.7, -0.6, t / sp.s) : lerp(-0.6, 1.7, Math.min(1, e + 0.2));
      o.arms[0][1] = t < sp.s ? 1.2 : 0.2;
      o.lean = t < sp.s ? -0.15 : 0.25;
      o.item = t < sp.s;
      break;
    }
    case 'rush': {
      const on = t >= sp.s && t < sp.s + sp.a;
      o.lean = on ? 0.9 : t < sp.s ? -0.1 : 0.3;
      o.arms[0][0] = on ? 1.4 : 0.5; o.arms[0][1] = on ? 0.2 : 1.6;
      o.arms[1][0] = on ? 1.3 : 0.3;
      if (on) {
        const w = Math.sin(time * 30) * 0.6;
        o.legs[0][0] = -w; o.legs[1][0] = w;
      }
      break;
    }
    case 'rise':
      o.spin = true;
      o.arms[0][0] = 2.8; o.arms[0][1] = 0.2;
      o.arms[1][0] = t < sp.s + sp.a ? 1.5 + Math.sin(time * 25) : 0.3;
      o.legs[1][0] = 0.7; o.legs[1][1] = 1.2;
      o.lean = -0.1;
      break;
    case 'counter': {
      const on = t >= sp.win[0] && t < sp.win[1];
      o.arms[0][0] = 1.3; o.arms[0][1] = 0.6;
      o.arms[1][0] = 1.1; o.arms[1][1] = 0.9;
      o.glow = on;
      o.lean = s.hit ? 0.4 : 0;
      break;
    }
    case 'grab': {
      const e = ext(sp.s, sp.a, sp.r, t);
      o.arms[0][0] = P / 2; o.arms[0][1] = 0;
      o.reach = e * (sp.hit.x1 - 0.65);
      o.lean = 0.15;
      break;
    }
    case 'tele': {
      const k = t < sp.s ? 1 - t / sp.s : Math.min(1, (t - sp.s) / 4);
      o.alpha = Math.max(0.08, k);
      o.arms[0][0] = 2.4; o.arms[0][1] = 0.3;
      break;
    }
    case 'heal':
      o.arms[0][0] = 2.2 + Math.sin(time * 14) * 0.15; o.arms[0][1] = 1.5;
      o.item = t < sp.s;
      o.lean = -0.05;
      break;
    case 'charge': {
      if (t === 0) {
        // Winding up: the mallet behind the head, shaking when it is full.
        const full = s.ch >= sp.max;
        o.arms[0][0] = 2.9 + (full ? Math.sin(time * 40) * 0.05 : 0); o.arms[0][1] = 0.4;
        o.lean = -0.25;
        o.glow = full;
      } else {
        const e = ext(sp.s, sp.a, sp.r, t);
        o.arms[0][0] = lerp(2.9, 1.0, e); o.arms[0][1] = lerp(0.4, 0, e);
        o.lean = lerp(-0.25, 0.5, e);
      }
      o.legs[1][0] = 0.4; o.legs[0][0] = -0.35;
      break;
    }
    default:
      break;
  }
}
