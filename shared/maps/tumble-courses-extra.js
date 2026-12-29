// Tuimelrace: the second set of courses (built with the course builder from
// tumble-courses.js). Each one leans on its own trick: ice with little grip,
// swinging logs and a river current, trampolines in low gravity.
import { HZ, TB } from '../physics/tumble.js';

// --- Glibbergletsjer: slippery ice rinks, drifting floes, icicles, a snowball mill ---------------
export function ijs(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // An ice rink between snow banks with two snow ploughs turning against each other.
  const rinkY = C.y;
  B.floor(30, { look: 'ice', ice: true });
  B.rails(rinkY, 30, 14, 0, 'snowbank');
  const d = B.sign();
  B.hazard({ cy: rinkY + 9, L: 7.4, P: B.period(3.6), dir: d, off: B.offset(108), look: 'plough' });
  B.hazard({ cy: rinkY + 21, L: 7.4, P: B.period(3.2), dir: -d, off: B.offset(96), look: 'plough' });
  B.route(0, C.y - 1);
  // Ice floes drifting sideways over the water, rows out of step (slippery too).
  const fP = B.period(3.6);
  const fOff = B.offset(fP);
  for (let i = 0; i < 3; i++) {
    B.gap(1.4);
    B.box({ cy: C.y + 2.4, hy: 2.4, hx: 3.2, mx: 3.2, P: fP, off: fOff + Math.round((i * fP) / 3), ice: true, look: 'floe' });
    B.route(0, C.y + 2.4);
    C.y += 4.8;
  }
  B.gap(1.4);
  B.checkpoint(10);
  // A wooden bridge under three icicle pendulums.
  const brY = C.y;
  B.floor(26, { w: 7, look: 'plank' });
  const iP = B.period(2.6);
  const iOff = B.offset(iP);
  for (let i = 0; i < 3; i++) {
    B.hazard({ type: HZ.HAMMER, cy: brY + 5 + i * 8, cz: 9.4, L: 8, r: 0.9, w: 0.9, amp: 0.15, P: iP, off: iOff + Math.round((i * iP) / 3), look: 'icicle' });
  }
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // Icy steps up to the summit (careful: they are slippery).
  for (let i = 1; i <= 4; i++) B.floor(3, { w: 12, z: i * 0.5, ice: true, look: 'icestep' });
  // The summit: a snowball mill turning across a slippery floor.
  const topY = C.y;
  B.floor(22, { w: 12, z: 2, ice: true, look: 'ice' });
  B.rails(topY, 22, 12, 2, 'snowbank');
  B.hazard({ type: HZ.WHEEL, cy: topY + 11, cz: 7.2, L: 5, r: 0.7, w: 0.7, arms: 1, P: B.period(4), dir: B.sign(), off: B.offset(120), look: 'snowmill' });
  B.route(0, C.y - 1);
  B.finish(14, { z: 2, look: 'finish' });
}

// --- Junglerunie: swinging logs, a river that drags you to the edge, temple stairs and totems ---
export function jungle(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // A narrow rope bridge under three swinging logs.
  const brY = C.y;
  B.floor(26, { w: 7, look: 'rope' });
  const lP = B.period(3.2);
  const lOff = B.offset(lP);
  for (let i = 0; i < 3; i++) {
    B.hazard({ type: HZ.HAMMER, cy: brY + 5 + i * 8, cz: 9.8, L: 8.4, r: 0.8, w: 1.3, amp: 0.15, P: lP, off: lOff + Math.round((i * lP) / 3), look: 'log' });
  }
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // A shallow river: the current drags you sideways towards the open edge.
  const rvY = C.y;
  const flow = B.sign();
  B.floor(20, { w: 12, look: 'river', cvx: 3.4 * flow });
  // Reed only on the upstream bank: downstream the river runs off the edge.
  B.box({ cx: -flow * 6.35, cy: rvY + 10, hx: 0.35, hy: 10, z: 1.3, th: 2.6, look: 'reed' });
  B.route(-flow * 2.5, rvY + 10);
  B.route(-flow * 1.5, C.y - 1);
  // Stepping stones bobbing in the deeper water.
  const sP = B.period(2.6);
  const sOff = B.offset(sP);
  for (let i = 0; i < 3; i++) {
    const x = i % 2 ? 2 : -2;
    B.gap(1.6);
    B.box({ cx: x, cy: C.y + 1.8, hx: 2, hy: 1.8, z: 0.3, mz: 0.8, P: sP, off: sOff + Math.round((i * sP) / 3), look: 'mossy' });
    B.route(x, C.y + 1.8);
    C.y += 3.6;
  }
  B.gap(1.6);
  B.checkpoint(8, { w: 12 });
  // Temple stairs and a stone wheel rolling over the landing.
  for (let i = 1; i <= 4; i++) B.floor(2.5, { w: 12, z: i * 0.5, look: 'templestep' });
  const tY = C.y;
  B.floor(18, { w: 12, z: 2, look: 'temple' });
  B.rails(tY, 18, 12, 2, 'ruinwall');
  B.hazard({ type: HZ.WHEEL, cy: tY + 9, cz: 7.4, L: 5, r: 0.8, w: 0.8, arms: 1, P: B.period(3.2), dir: B.sign(), off: B.offset(96), look: 'stonewheel' });
  B.route(0, C.y - 1);
  B.checkpoint(6, { w: 12, z: 2 });
  // Broken pillars: jump from top to top.
  for (let i = 0; i < 3; i++) {
    B.gap(2.2);
    B.floor(4, { w: 4.6, cx: i === 1 ? 1.5 : -1.5, z: 2, look: 'pillar' });
    B.route(i === 1 ? 1.5 : -1.5, C.y - 2);
  }
  B.gap(2.2);
  // The temple court with two spinning totems.
  const cY = C.y;
  B.floor(22, { w: 14, z: 2, look: 'temple' });
  B.hazard({ cy: cY + 7, L: 5.6, z0: 2.1, arms: 2, P: B.period(3.8), dir: B.sign(), off: B.offset(114), look: 'totem' });
  B.hazard({ cy: cY + 16, L: 5.6, z0: 2.1, P: B.period(2.8), dir: B.sign(), off: B.offset(84), look: 'totem' });
  // Around the totem poles, not into them.
  B.route(-3.5, cY + 7);
  B.route(3.5, cY + 16);
  B.route(0, C.y - 1);
  B.finish(14, { z: 2, look: 'finish' });
}

// --- Sterrenstation: low gravity, trampolines over the void, lasers, a rotating arm --------------
export const SPACE_G = TB.G * 0.62;

export function ruimte(B) {
  const { C } = B;
  C.g = SPACE_G;
  B.checkpoint(14, { look: 'start' });
  // Three trampolines over the void.
  for (let i = 0; i < 3; i++) {
    B.gap(3);
    B.box({ cy: C.y + 1.6, hy: 1.6, hx: 3, bounce: 14, look: 'tramp' });
    B.route(0, C.y + 1.6);
    C.y += 3.2;
  }
  B.gap(3);
  B.checkpoint(8);
  // A corridor with laser bars: a low one to jump, a high one to stay under.
  const lzY = C.y;
  B.floor(28, { w: 10, look: 'deck' });
  B.rails(lzY, 28, 10, 0, 'panel');
  B.hazard({ cy: lzY + 8, L: 5, r: 0.25, z0: 0.3, zh: 0.5, P: B.period(3), dir: B.sign(), off: B.offset(90), look: 'laser' });
  B.hazard({ cy: lzY + 19, L: 5, r: 0.25, z0: 2.3, zh: 0.5, arms: 2, P: B.period(4.2), dir: B.sign(), off: B.offset(126), look: 'laser' });
  B.route(0, C.y - 1);
  // Hover pads drifting up and down and sideways over the void.
  const hP = B.period(3.8);
  const hOff = B.offset(hP);
  for (let i = 0; i < 3; i++) {
    B.gap(2.6);
    const x = i % 2 ? 1.5 : -1.5;
    B.box({ cx: x, cy: C.y + 2, hx: 2.4, hy: 2, z: 0.6, mx: 2.2, mz: 0.6, P: hP, off: hOff + Math.round((i * hP) / 3), look: 'pad' });
    B.route(x, C.y + 2);
    C.y += 4;
  }
  B.gap(2.6);
  B.checkpoint(8, { w: 12 });
  // The rotating station arm sweeping the deck.
  const aY = C.y;
  B.floor(20, { w: 12, look: 'deck' });
  B.hazard({ type: HZ.WHEEL, cy: aY + 10, cz: 6.4, L: 5.6, r: 0.6, w: 0.6, arms: 2, P: B.period(4.4), dir: B.sign(), off: B.offset(132), look: 'arm' });
  B.route(0, C.y - 1);
  // Trampolines up to the top deck: each one higher than the last.
  for (let i = 0; i < 2; i++) {
    B.gap(2.4);
    B.box({ cy: C.y + 1.6, hy: 1.6, hx: 3, z: i * 2, bounce: 15, look: 'tramp' });
    B.route(0, C.y + 1.6);
    C.y += 3.2;
  }
  B.gap(2.6);
  B.finish(14, { z: 4.5, look: 'finish' });
}
