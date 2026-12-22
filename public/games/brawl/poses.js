// Rammelrand poses: how a fighter stands, runs and hits, from the action and
// its tick (both in the snapshot). Pure numbers; scene.js puts the parts there.
import { ACT, isCharge } from '../../../shared/games/brawl-fighters.js';
import { BR } from '../../../shared/physics/brawl.js';

const TAU = Math.PI * 2;
// Attacks swing the arm from a0 (wound up) to a1 (through); angles from +x up.
// lean = how far the body goes along, spin = turns of the body, len = arm.
const SWING = {
  [ACT.L_SIDE]: { a0: 1.1, a1: -0.1, len: 1.05, lean: -0.22 },
  [ACT.L_UP]: { a0: 0, a1: 1.9, len: 1.05, lean: 0.12 },
  [ACT.L_DOWN]: { a0: 0.3, a1: -0.85, len: 1.05, lean: -0.25 },
  [ACT.H_SIDE]: { a0: 2.7, a1: -0.45, len: 1.25, lean: -0.42 },
  [ACT.H_UP]: { a0: -0.9, a1: 2.3, len: 1.3, lean: 0.2 },
  [ACT.H_DOWN]: { a0: 1.9, a1: -0.55, len: 1.3, lean: -0.15, spin: 1 },
  [ACT.A_SIDE]: { a0: 2.2, a1: 0.05, len: 1.2, lean: -0.95 },
  [ACT.A_UP]: { a0: -1.2, a1: 1.6, len: 1.25, lean: 0, spin: 2 },
  [ACT.A_DOWN]: { a0: 1.6, a1: -1.5, len: 0.9, lean: 0 },
  [ACT.POUND]: { a0: -1.2, a1: -0.7, len: 1, lean: 0 },
};
const CHARGE = { [ACT.CHARGE_S]: SWING[ACT.H_SIDE], [ACT.CHARGE_U]: SWING[ACT.H_UP], [ACT.CHARGE_D]: SWING[ACT.H_DOWN] };
const REST = -0.35; // resting arm angle
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const mix = (a, b, u) => a + (b - a) * u;

export const createPose = () => ({ arm: REST, len: 0.75, off: -0.5, offLen: 0.7, lean: 0, turn: 0, up: 0, squash: 1, legs: 0, trail: 0, tilt: 0 });

// o: { act, t (fractional ticks), move, run (0..1), phase, air, vy, spin, time, calm (reduced motion) }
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
  p.trail = 0;
  p.tilt = 0;
  const { act, t } = o;
  const sw = SWING[act];
  if (sw && o.move) {
    const m = o.move;
    const wind = ease(t / Math.max(1, m.start));
    // The dive holds its pose; the others follow through and come back.
    const hold = act === ACT.A_DOWN;
    const hit = ease((t - m.start + 1) / (hold ? 3 : Math.max(1, m.end - m.start)));
    const back = hold ? 0 : ease((t - m.end) / Math.max(1, m.total - m.end));
    p.arm = t < m.start ? mix(REST, sw.a0, wind) : mix(mix(sw.a0, sw.a1, hit), REST, back);
    p.len = mix(0.75, sw.len, t < m.start ? wind : 1 - back);
    p.lean = t < m.start ? -sw.lean * 0.5 * wind : sw.lean * (1 - back);
    if (sw.spin) p.turn = TAU * sw.spin * ease((t - m.start) / Math.max(1, m.end - m.start));
    if (act === ACT.POUND) p.squash = mix(0.62, 1, ease(t / m.total));
    p.off = p.arm + 2.4;
    p.trail = t >= m.start - 0.5 && t < m.end + 1 ? 1 - Math.max(0, t - m.end + 1) / 2 : 0;
    p.legs = o.air ? 0.5 : 0.35;
    return p;
  }
  if (isCharge(act)) {
    const c = CHARGE[act];
    const k = ease(t / 6);
    p.arm = mix(REST, c.a0, k);
    p.len = 1;
    p.off = 0.3;
    p.lean = 0.14 * k;
    p.squash = 1 - 0.12 * k;
    p.tilt = o.calm ? 0 : Math.sin(t * 2.6) * 0.05 * (t / BR.CHARGE_MAX);
    p.legs = 0.4;
    return p;
  }
  switch (act) {
    case ACT.HURT:
      p.arm = 2.2 + Math.sin(o.time * 21) * 0.5;
      p.off = 0.6 - Math.sin(o.time * 19) * 0.5;
      p.lean = o.calm ? 0.5 : o.spin;
      p.legs = 0.6;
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
    case ACT.AIRDODGE:
      p.turn = TAU * ease(t / BR.SAFE_TO);
      p.len = p.offLen = 0.5;
      p.legs = 0.3;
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
