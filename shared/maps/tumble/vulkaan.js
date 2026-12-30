// Lavakloof: basalt pistons, tipping slabs, magma ferries and a rolling
// boulder. One of the hard ones: hardly any rails.
import { HZ } from '../../physics/tumble.js';

export function vulkaan(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // A narrow ridge under two fireballs.
  const ry = C.y;
  B.floor(22, { w: 6, look: 'ridge' });
  const fP = B.period(2.6);
  const fOff = B.offset(fP);
  for (let i = 0; i < 2; i++) {
    B.hazard({ type: HZ.HAMMER, cy: ry + 6 + i * 9, cz: 9.6, L: 8, r: 1.1, w: 1, amp: 0.16, P: fP, off: fOff + i * (fP >> 1), look: 'fireball' });
  }
  B.route(0, C.y - 1);
  // Basalt columns pumping up and down.
  const pP = B.period(2.9);
  const pOff = B.offset(pP);
  const side = B.sign();
  for (let i = 0; i < 5; i++) {
    const x = side * (i % 2 ? 1.7 : -1.7);
    B.gap(1.6);
    B.box({ cx: x, cy: C.y + 1.9, hx: 2, hy: 1.9, z: 0.2, mz: 1, th: 3, P: pP, off: pOff + Math.round((i * pP) / 5), look: 'basalt' });
    B.route(x, C.y + 1.9);
    C.y += 3.8;
  }
  B.gap(1.6);
  B.checkpoint(8, { w: 12 });
  // Cooling slabs that tip into the lava.
  for (let i = 0; i < 3; i++) {
    B.gap(1.7);
    const P = B.period(3.7);
    B.box({ cy: C.y + 3.6, hy: 3.6, hx: 4.4, tilt: 0.36, P, off: B.offset(P), look: 'slab' });
    B.route(0, C.y + 3.6);
    C.y += 7.2;
  }
  B.gap(1.7);
  B.checkpoint(8, { w: 12, route: false });
  B.route(-3.4, C.y - 0.6);
  // Two magma ferries, out of step.
  const my = C.y;
  const mP = B.period(4.4);
  const mOff = B.offset(mP);
  for (const s of [-1, 1]) {
    B.box({ cx: s * 3.4, cy: my + 8.5, hx: 2.6, hy: 2.6, my: 5.7, P: mP, off: mOff + (s > 0 ? mP >> 1 : 0), look: 'magmaraft' });
  }
  C.y += 17;
  B.checkpoint(8, { w: 12 });
  // The crater floor: a boulder on a chain, a jet of flame turning round a vent.
  for (let i = 1; i <= 3; i++) B.floor(2.4, { w: 12, z: i * 0.5, look: 'ashstep' });
  const cy = C.y;
  B.floor(28, { w: 12, z: 1.5, look: 'ash' });
  B.hazard({ type: HZ.WHEEL, cy: cy + 8, cz: 7, L: 5, r: 0.8, w: 0.8, arms: 1, P: B.period(3.2), dir: B.sign(), off: B.offset(96), look: 'boulder' });
  B.hazard({ cy: cy + 20, L: 5.6, z0: 1.6, arms: 2, P: B.period(3.8), dir: B.sign(), off: B.offset(114), look: 'flame' });
  B.route(0, cy + 13);
  B.route(side * 3.4, cy + 20);
  B.route(0, C.y - 1);
  B.finish(14, { z: 1.5 });
}
