// Koraalkloof: under water, so you jump high and sink slowly. Currents push
// you along or aside, jellyfish bounce you, sea mines swing on their chains.
import { HZ, TB } from '../../physics/tumble.js';

export const WATER_G = TB.G * 0.68;

export function koraal(B) {
  const { C } = B;
  C.g = WATER_G;
  B.checkpoint(14, { look: 'start' });
  // A current from the side through the sea grass.
  const s = B.sign();
  const ry = C.y;
  B.floor(18, { w: 11, look: 'seabed', cvx: 3 * s });
  B.route(-s * 2.4, ry + 9);
  B.route(-s * 1.4, C.y - 1);
  // Jellyfish over the trench.
  for (let i = 0; i < 4; i++) {
    B.gap(2.8);
    const x = i % 2 ? 1.6 * s : -1.6 * s;
    B.box({ cx: x, cy: C.y + 1.8, hx: 2.6, hy: 1.8, z: 0.3, mz: 0.4, P: 90 + i * 12, off: B.offset(90), bounce: 12.5, look: 'jellyfish' });
    B.route(x, C.y + 1.8);
    C.y += 3.6;
  }
  B.gap(2.8);
  B.checkpoint(8, { w: 12 });
  // A fast current forward between coral walls, with a starfish and mines.
  const cy = C.y;
  B.floor(34, { w: 11, look: 'current', cvy: 3.6 });
  B.rails(cy, 34, 11, 0, 'coralwall');
  B.hazard({ cy: cy + 9, L: 5.2, P: B.period(3.2), dir: B.sign(), off: B.offset(96), look: 'starfish' });
  const mP = B.period(3);
  const mOff = B.offset(mP);
  for (let i = 0; i < 2; i++) {
    B.hazard({ type: HZ.HAMMER, cy: cy + 19 + i * 8, cz: 9.4, L: 8, r: 1.1, w: 1.1, amp: 0.14, P: mP, off: mOff + i * (mP >> 1), look: 'seamine' });
  }
  B.route(s * 3, cy + 9);
  B.route(0, C.y - 1);
  // Clams opening and closing: rising and sinking shells, far apart.
  const kP = B.period(3.4);
  const kOff = B.offset(kP);
  for (let i = 0; i < 4; i++) {
    B.gap(2.8);
    const x = i % 2 ? -1.8 * s : 1.8 * s;
    B.box({ cx: x, cy: C.y + 1.9, hx: 2.3, hy: 1.9, z: 0.5 + i * 0.5, mz: 0.9, P: kP, off: kOff + Math.round((i * kP) / 4), look: 'clam' });
    B.route(x, C.y + 1.9);
    C.y += 3.8;
  }
  B.gap(2.8);
  B.checkpoint(8, { w: 12, z: 2 });
  // The deck of a sunken ship with a turning propeller.
  const wy = C.y;
  B.floor(20, { w: 12, z: 2, look: 'wreck' });
  B.hazard({ type: HZ.WHEEL, cy: wy + 10, cz: 7.7, L: 5.2, r: 0.55, w: 0.5, arms: 2, P: B.period(3.8), dir: B.sign(), off: B.offset(114), look: 'propeller' });
  B.route(0, C.y - 1);
  B.finish(14, { z: 2 });
}
