// Poldermarathon: more than twice as long as any other course. Tulips, cows
// on the path, windmills, ferries, a frozen canal, a drawbridge, rolling
// cheeses, wind on the dyke. No part is very hard; keeping it up is.
import { HZ } from '../../physics/tumble.js';

export function polder(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // The tulip path, with cows crossing (they shove, they do not hit).
  const cy = C.y;
  B.floor(30, { w: 11, look: 'path' });
  B.rails(cy, 30, 11, 0, 'tulips');
  const cP = B.period(5);
  const cOff = B.offset(cP);
  for (let i = 0; i < 3; i++) {
    B.box({ cy: cy + 7 + i * 8, hx: 1.6, hy: 0.8, z: 1.5, th: 1.5, mx: 3.3, P: cP, off: cOff + Math.round((i * cP) / 3), look: 'cow' });
  }
  B.route(0, C.y - 1);
  // Over the ditch on posts.
  const s = B.sign();
  const dP = B.period(2.8);
  const dOff = B.offset(dP);
  for (let i = 0; i < 4; i++) {
    const x = (i % 2 ? s : -s) * 1.8;
    B.gap(1.6);
    B.box({ cx: x, cy: C.y + 1.8, hx: 2, hy: 1.8, z: 0.1, mz: 0.5, P: dP, off: dOff + Math.round((i * dP) / 4), look: 'post' });
    B.route(x, C.y + 1.8);
    C.y += 3.6;
  }
  B.gap(1.6);
  B.checkpoint(8, { w: 12 });
  // Two windmills.
  const my = C.y;
  B.floor(32, { w: 11, look: 'path' });
  const d = B.sign();
  for (let i = 0; i < 2; i++) {
    B.hazard({ type: HZ.WHEEL, cy: my + 9 + i * 13, cz: 5.6, L: 5.1, r: 0.55, w: 0.4, arms: 2, P: B.period(4), dir: i ? -d : d, off: B.offset(120), look: 'mill' });
  }
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12, route: false });
  B.route(-3.4, C.y - 0.6);
  // The ferries.
  const fy = C.y;
  const fP = B.period(4.6);
  const fOff = B.offset(fP);
  for (const q of [-1, 1]) {
    B.box({ cx: q * 3.4, cy: fy + 9, hx: 2.7, hy: 2.7, my: 6.2, P: fP, off: fOff + (q > 0 ? fP >> 1 : 0), look: 'ferry' });
  }
  C.y += 18;
  B.checkpoint(8, { w: 12 });
  // The frozen canal.
  const iy = C.y;
  B.floor(40, { w: 13, ice: true, look: 'canal' });
  B.rails(iy, 40, 13, 0, 'quay');
  B.hazard({ cy: iy + 12, L: 6.6, P: B.period(3.6), dir: d, off: B.offset(108), look: 'skate' });
  B.hazard({ cy: iy + 28, L: 6.6, P: B.period(3.4), dir: -d, off: B.offset(102), look: 'skate' });
  B.route(s * 3, iy + 12);
  B.route(-s * 3, iy + 28);
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // The drawbridge: leaves that tip.
  for (let i = 0; i < 3; i++) {
    B.gap(1.6);
    const P = B.period(4.4);
    B.box({ cy: C.y + 4, hy: 4, hx: 5, tilt: 0.26, P, off: B.offset(P), look: 'bridgeleaf' });
    B.route(0, C.y + 4);
    C.y += 8;
  }
  B.gap(1.6);
  B.checkpoint(8, { w: 12 });
  // The cheese market: cheeses swinging from the scales, then a turnstile.
  const ky = C.y;
  B.floor(28, { w: 12, look: 'market' });
  B.hazard({ type: HZ.HAMMER, cy: ky + 7, cz: 9.6, L: 8.2, r: 1.2, w: 0.9, amp: 0.15, P: B.period(2.9), off: B.offset(87), look: 'cheese' });
  B.hazard({ type: HZ.HAMMER, cy: ky + 14, cz: 9.6, L: 8.2, r: 1.2, w: 0.9, amp: 0.15, P: B.period(2.9), off: B.offset(87), look: 'cheese' });
  B.hazard({ cy: ky + 21.5, L: 5.4, P: B.period(3.2), dir: B.sign(), off: B.offset(96), look: 'skate' });
  B.route(0, ky + 17);
  B.route(s * 3, ky + 21.5);
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // Hay bales to bounce on, up to the dyke.
  for (let i = 0; i < 3; i++) {
    B.gap(2);
    B.box({ cy: C.y + 1.8, hy: 1.8, hx: 3.4, z: i * 0.7, bounce: 12.5, look: 'hay' });
    B.route(0, C.y + 1.8);
    C.y += 3.6;
  }
  B.gap(2);
  B.checkpoint(8, { w: 12, z: 2 });
  // The dyke in a gale: the wind changes sides.
  for (let i = 0; i < 2; i++) {
    const w = i ? -s : s;
    const y = C.y;
    B.floor(14, { w: 9, z: 2, look: 'dyke', cvx: 3.2 * w });
    B.route(-w * 1.8, y + 7);
    B.route(-w * 1.2, C.y - 1);
  }
  B.checkpoint(8, { w: 12, z: 2 });
  // The last stretch: one more turnstile, one more mill, the line.
  const ly = C.y;
  B.floor(30, { w: 11, z: 2, look: 'path' });
  B.hazard({ cy: ly + 8, L: 5.2, z0: 2.1, P: B.period(3), dir: d, off: B.offset(90), look: 'skate' });
  B.hazard({ type: HZ.WHEEL, cy: ly + 20, cz: 7.6, L: 5.1, r: 0.55, w: 0.4, arms: 2, P: B.period(3.8), dir: -d, off: B.offset(114), look: 'mill' });
  B.route(s * 3, ly + 8);
  B.route(0, C.y - 1);
  B.finish(14, { z: 2 });
}
