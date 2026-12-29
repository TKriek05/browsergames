// Tuimelrace: the second set of courses (built with the course builder from
// tumble-courses.js). Each one leans on its own trick: ice with little grip,
// swinging logs and a river current, trampolines in low gravity.
import { HZ } from '../physics/tumble.js';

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
