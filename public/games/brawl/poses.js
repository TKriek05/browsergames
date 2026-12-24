// Rammelrand poses: how a fighter stands, runs and hits, from the action and
// its tick (both in the snapshot) and the frame data. Pure numbers; scene.js
// puts the parts there.
import { ACT, isAttack } from '../../../shared/games/brawl-fighters.js';
import { BR } from '../../../shared/physics/brawl.js';

const TAU = Math.PI * 2;
// Attacks swing the arm from a0 (wound up) to a1 (through); angles from +x up.
// lean = how far the body goes along, spin = turns of the body, len = arm,
// legs = kick (the shoes go along), flip = somersault in the air.
const SWING = {
  [ACT.JAB1]: { a0: 0.6, a1: -0.05, len: 1.0, lean: -0.12 },
  [ACT.JAB2]: { a0: 0.2, a1: 0.15, len: 1.05, lean: -0.16, off: true },
  [ACT.JAB3]: { a0: 1.4, a1: -0.25, len: 1.15, lean: -0.3 },
  [ACT.DASHATK]: { a0: 0.6, a1: -0.1, len: 1.2, lean: -0.7, legs: 1 },
  [ACT.FTILT]: { a0: 1.1, a1: -0.15, len: 1.12, lean: -0.24 },
  [ACT.UTILT]: { a0: -0.4, a1: 2.1, len: 1.1, lean: 0.15 },
  [ACT.DTILT]: { a0: 0.3, a1: -0.85, len: 1.05, lean: -0.3, crouch: 0.75 },
  [ACT.FSMASH]: { a0: 2.7, a1: -0.45, len: 1.3, lean: -0.42 },
  [ACT.USMASH]: { a0: -0.9, a1: 2.35, len: 1.3, lean: 0.2 },
  [ACT.DSMASH]: { a0: 1.9, a1: -0.55, len: 1.3, lean: -0.15, spin: 1, crouch: 0.85 },
  [ACT.NAIR]: { a0: 0.9, a1: -0.9, len: 1.1, lean: 0, spin: 1, legs: 1 },
  [ACT.FAIR]: { a0: 2.2, a1: -0.4, len: 1.2, lean: -0.6 },
  [ACT.BAIR]: { a0: 0.4, a1: 3.0, len: 1.15, lean: 0.5, legs: 1 },
  [ACT.UAIR]: { a0: 0.2, a1: 2.6, len: 1.15, lean: 0.3, flip: -1 },
  [ACT.DAIR]: { a0: 1.6, a1: -1.5, len: 1.0, lean: 0.1, legs: 1 },
  [ACT.NSPEC]: { a0: 0.8, a1: 0.1, len: 1.15, lean: -0.1 },
  [ACT.SSPEC]: { a0: 1.6, a1: -0.1, len: 1.25, lean: -0.8 },
  [ACT.USPEC]: { a0: -1.2, a1: 1.6, len: 1.2, lean: 0, spin: 2 },
  [ACT.DSPEC]: { a0: 1.6, a1: -1.4, len: 1.0, lean: 0.05, crouch: 0.85 },
  [ACT.GRAB]: { a0: 0.4, a1: 0.05, len: 1.25, lean: -0.25, off: true },
  [ACT.FTHROW]: { a0: 0.3, a1: -0.4, len: 1.2, lean: -0.35, off: true },
  [ACT.BTHROW]: { a0: 0.3, a1: 3.0, len: 1.2, lean: 0.4, spin: 0.5, off: true },
  [ACT.UTHROW]: { a0: 0.1, a1: 2.3, len: 1.25, lean: 0.12, off: true },
  [ACT.DTHROW]: { a0: 0.4, a1: -1.2, len: 1.15, lean: -0.3, crouch: 0.8, off: true },
  [ACT.POUND]: { a0: -1.2, a1: -0.7, len: 1, lean: 0 },
};
const REST = -0.35; // resting arm angle
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const mix = (a, b, u) => a + (b - a) * u;

export const createPose = () => ({ arm: REST, len: 0.75, off: -0.5, offLen: 0.7, lean: 0, turn: 0, up: 0, squash: 1, legs: 0, kick: 0, trail: 0, tilt: 0, charge: 0 });

// o: { act, t (fractional ticks), move, run (0..1), phase, air, vy, spin, time, calm (reduced motion), ch (charge 0..1) }
export function pose(p, o) {
  p.arm = REST;
  p.len = 0.75;
  p.off = -0.7;
  p.offLen = 0.7;
  p.lean = 0;
  p.turn = 0;
  p.up = 0;
  p.squash = 1;
  p.legs = 0;
  p.kick = 0;
  p.trail = 0;
  p.tilt = 0;
  p.charge = 0;
  const { act, t } = o;
  const sw = SWING[act];
  if (sw && o.move && isAttack(act)) return attack(p, o, sw, o.move, t);
  switch (act) {
    case ACT.HURT:
      p.arm = 2.2 + Math.sin(o.time * 21) * 0.5;
      p.off = 0.6 - Math.sin(o.time * 19) * 0.5;
      p.lean = o.calm ? 0.5 : o.spin;
      p.legs = 0.6;
      break;
    case ACT.HELD:
      p.arm = 1.9 + Math.sin(o.time * 15) * 0.4;
      p.off = 1.6 - Math.sin(o.time * 13) * 0.4;
      p.squash = 0.92;
      p.tilt = o.calm ? 0.1 : Math.sin(o.time * 12) * 0.12;
      break;
    case ACT.HOLD:
      p.arm = p.off = 0.1;
      p.len = p.offLen = 1.15;
      p.lean = -0.18;
      break;
    case ACT.SHIELD:
    case ACT.BLOCK:
      p.squash = act === ACT.BLOCK ? 0.8 : 0.88;
      p.arm = 0.7;
      p.off = 0.4;
      p.len = p.offLen = 0.6;
      break;
    case ACT.ROLL:
      p.lean = -TAU * ease(t / BR.ROLL_T);
      p.squash = 0.8;
      p.len = p.offLen = 0.5;
      break;
    case ACT.SPOT:
      p.squash = 0.72 + 0.28 * Math.abs(Math.cos((t / BR.SPOT_T) * Math.PI));
      p.turn = Math.PI * ease(t / BR.SPOT_T);
      p.len = p.offLen = 0.5;
      break;
    case ACT.AIRDODGE:
      p.turn = TAU * ease(t / BR.SAFE_TO);
      p.len = p.offLen = 0.5;
      p.legs = 0.3;
      break;
    case ACT.TECH:
      p.lean = o.vx ? -TAU * ease(t / BR.TECH_T) : 0;
      p.squash = t < 3 ? 0.7 : 0.7 + 0.3 * ease((t - 3) / 6);
      p.len = p.offLen = 0.55;
      break;
    case ACT.DOWN: {
      const up = ease((t - BR.DOWN_FROM) / (BR.DOWN_T - BR.DOWN_FROM));
      p.lean = mix(1.45, 0, up);
      p.squash = mix(0.85, 1, up);
      p.arm = p.off = mix(2.6, REST, up);
      break;
    }
    case ACT.LAND:
      p.squash = 0.7 + 0.3 * ease(t / Math.max(2, o.ll ?? 6));
      p.arm = -0.9;
      p.off = -1.1;
      break;
    case ACT.FALL:
      p.arm = 2.6 + (o.calm ? 0 : Math.sin(o.time * 9) * 0.25);
      p.off = 2.3 - (o.calm ? 0 : Math.sin(o.time * 8) * 0.25);
      p.tilt = o.calm ? 0 : Math.sin(o.time * 5) * 0.1;
      p.legs = 0.6;
      break;
    case ACT.DASH:
      p.lean = -0.45;
      p.arm = -1.2;
      p.off = 0.6;
      p.legs = 1;
      p.up = 0.06;
      break;
    case ACT.CROUCH:
      p.squash = 0.68;
      p.lean = -0.12;
      p.arm = 0.2;
      p.off = -0.2;
      p.len = p.offLen = 0.6;
      break;
    case ACT.AIRDASH:
      p.lean = -0.7;
      p.arm = -1.4;
      p.off = -1.6;
      p.legs = 0.8;
      p.squash = 0.92;
      break;
    case ACT.DIZZY:
      p.tilt = Math.sin(o.time * 5) * 0.22;
      p.lean = Math.cos(o.time * 4) * 0.16;
      p.arm = p.off = -1.3;
      break;
    default:
      if (o.air) {
        p.arm = o.vy > 0 ? -0.9 : 0.9;
        p.off = o.vy > 0 ? -1.2 : 1.2;
        p.lean = o.vy > 0 ? -0.1 : 0.08;
        p.squash = o.vy > 6 ? 1.08 : 1;
        p.legs = 0.45;
      } else {
        const s = Math.sin(o.phase);
        p.arm = mix(REST + (o.calm ? 0 : Math.sin(o.time * 2.4) * 0.08), -0.8 + s * 0.9, o.run);
        p.off = mix(-0.7, -0.8 - s * 0.9, o.run);
        p.lean = -0.24 * o.run;
        p.up = Math.abs(Math.cos(o.phase)) * 0.12 * o.run;
        p.legs = o.run;
        if (!o.calm) p.squash = 1 + Math.sin(o.time * 2.4) * 0.012 * (1 - o.run);
      }
  }
  return p;
}

// An attack: wind up until the first hit, swing through while it hits, come back.
function attack(p, o, sw, m, t) {
  let f0 = Infinity;
  let f1 = 0;
  for (const h of m.hits) {
    if (h.throw && !(o.act >= ACT.FTHROW)) continue;
    f0 = Math.min(f0, h.f0);
    f1 = Math.max(f1, h.f1);
  }
  if (m.counter) f0 = Math.min(f0, m.counter[0]);
  const hold = m.dive !== undefined; // a dive holds its pose until it lands
  const wind = ease(t / Math.max(1, f0));
  const hit = ease((t - f0 + 1) / (hold ? 3 : Math.max(1, Math.min(6, f1 - f0))));
  const back = hold ? 0 : ease((t - f1) / Math.max(1, m.total - f1));
  p.arm = t < f0 ? mix(REST, sw.a0, wind) : mix(mix(sw.a0, sw.a1, hit), REST, back);
  p.len = mix(0.75, sw.len, t < f0 ? wind : 1 - back);
  p.lean = t < f0 ? -sw.lean * 0.5 * wind : sw.lean * (1 - back);
  if (sw.spin) p.turn = TAU * sw.spin * ease((t - f0) / Math.max(1, f1 - f0));
  if (sw.flip && o.air) p.lean += sw.flip * TAU * ease((t - f0 + 2) / Math.max(1, f1 - f0 + 2)) * (1 - back);
  if (sw.crouch) p.squash = mix(1, sw.crouch, t < f0 ? wind : 1 - back);
  if (o.act === ACT.POUND) p.squash = mix(0.62, 1, ease(t / m.total));
  // A smash being charged trembles and glows.
  if (m.charge !== undefined && t <= m.charge + 0.5 && o.ch > 0) {
    p.charge = o.ch;
    p.squash = 1 - 0.1 * o.ch;
    p.tilt = o.calm ? 0 : Math.sin(o.time * 40) * 0.04 * o.ch;
  }
  p.off = sw.off ? p.arm + 0.25 : p.arm + 2.4;
  if (sw.off) p.offLen = p.len;
  p.trail = t >= f0 - 0.5 && t < f1 + 1 ? 1 - Math.max(0, t - f1 + 1) / 2 : 0;
  p.legs = o.air ? 0.5 : 0.35;
  if (sw.legs) p.kick = t < f0 ? 0 : 1 - back;
  return p;
}
