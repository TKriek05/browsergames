// De Grote Klok: inside a clock tower, everything in time. Hour, minute and
// second hands over the dial, a gallery of pendulums, cogs that slide past
// each other. The hardest course.
import { HZ } from '../../physics/tumble.js';

export function klok(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // The dial: a slow hour hand and a fast second hand, both low.
  const dy = C.y;
  B.floor(26, { w: 17, look: 'dial' });
  const d = B.sign();
  B.hazard({ cy: dy + 13, L: 8.2, P: B.period(3), dir: d, off: B.offset(90), look: 'minutehand' });
  B.hazard({ cy: dy + 13, L: 6, z0: 2.4, zh: 0.8, P: B.period(5), dir: -d, off: B.offset(150), look: 'hourhand' });
  B.route(d * 4.5, dy + 13);
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // The gallery: four pendulums in a wave over a narrow beam.
  const gy = C.y;
  B.floor(34, { w: 5.6, look: 'beam' });
  const pP = B.period(2.4);
  const pOff = B.offset(pP);
  for (let i = 0; i < 4; i++) {
    B.hazard({ type: HZ.HAMMER, cy: gy + 6 + i * 7.5, cz: 9.6, L: 8.2, r: 1.1, w: 0.5, amp: 0.15, P: pP, off: pOff + Math.round((i * pP) / 4), look: 'pendulum' });
  }
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // Cogs: two rows sliding against each other, then a step up each time.
  const cP = B.period(3);
  const cOff = B.offset(cP);
  for (let i = 0; i < 5; i++) {
    B.gap(1.7);
    B.box({ cy: C.y + 1.9, hx: 2.6, hy: 1.9, z: i * 0.5, mx: i % 2 ? 2.6 : -2.6, P: cP, off: cOff, look: 'cog' });
    B.route(0, C.y + 1.9);
    C.y += 3.8;
  }
  B.gap(1.7);
  B.checkpoint(8, { w: 12, z: 2.5 });
  // The escapement: pallets rocking in turn.
  for (let i = 0; i < 2; i++) {
    B.gap(1.7);
    const P = B.period(3.4);
    B.box({ cy: C.y + 3.4, hy: 3.4, hx: 4, z: 2.5, tilt: 0.36, P, off: B.offset(P), look: 'pallet' });
    B.route(0, C.y + 3.4);
    C.y += 6.8;
  }
  B.gap(1.7);
  // The striking train: a wheel with four spokes and a low second hand.
  const wy = C.y;
  B.floor(26, { w: 12, z: 2.5, look: 'brass' });
  B.hazard({ type: HZ.WHEEL, cy: wy + 8, cz: 8, L: 5.2, r: 0.5, w: 0.5, arms: 2, P: B.period(3.4), dir: B.sign(), off: B.offset(102), look: 'spokes' });
  B.hazard({ cy: wy + 19, L: 5.6, z0: 2.6, P: B.period(2.3), dir: -d, off: B.offset(69), look: 'minutehand' });
  B.route(0, wy + 13);
  B.route(d * 3.4, wy + 19);
  B.route(0, C.y - 1);
  B.finish(14, { z: 2.5 });
}
