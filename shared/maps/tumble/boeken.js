// Boekenberg: a climb through a library, from the reading table to the top
// shelf. Every pile of books is a jump up; falling costs height.
import { HZ } from '../../physics/tumble.js';

export function boeken(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // Piles of books: each one a jump higher.
  const s = B.sign();
  for (let i = 1; i <= 4; i++) {
    const x = (i % 2 ? s : -s) * 1.2;
    B.gap(0.8);
    B.floor(4.6, { w: 6, cx: x, z: i * 1.1, th: 1.8, look: 'book' });
    B.route(x, C.y - 2.3);
  }
  B.gap(0.8);
  B.checkpoint(8, { w: 12, z: 4.6 });
  // A ruler to the next shelf, pencils rolling round.
  const ry = C.y;
  B.floor(20, { w: 4, z: 4.6, th: 0.5, look: 'ruler' });
  B.hazard({ cx: 0, cy: ry + 10, L: 3.6, z0: 4.7, P: B.period(3), dir: B.sign(), off: B.offset(90), look: 'pencil' });
  B.route(s * 1.4, ry + 10);
  B.route(0, C.y - 1);
  // Open books flapping: they tip left and right.
  for (let i = 0; i < 2; i++) {
    B.gap(1.5);
    const P = B.period(4);
    B.box({ cy: C.y + 3.5, hy: 3.5, hx: 4.8, z: 4.8 + i * 0.6, tilt: 0.26, P, off: B.offset(P), look: 'openbook' });
    B.route(0, C.y + 3.5);
    C.y += 7;
  }
  B.gap(1.5);
  B.checkpoint(8, { w: 12, z: 5.8 });
  // The library lift: three platforms, each stopping higher.
  const lP = B.period(3.6);
  const lOff = B.offset(lP);
  for (let i = 0; i < 3; i++) {
    B.gap(1.3);
    B.box({ cy: C.y + 2.3, hy: 2.3, hx: 3.2, z: 6.8 + i * 1.3, mz: 1.1, P: lP, off: lOff + Math.round((i * lP) / 3), look: 'trolley' });
    B.route(0, C.y + 2.3);
    C.y += 4.6;
  }
  B.gap(1.3);
  B.checkpoint(8, { w: 12, z: 9.8 });
  // The top shelf: magnifying glasses on a string, a page that turns.
  const ty = C.y;
  B.floor(28, { w: 9, z: 9.8, look: 'shelf' });
  const gP = B.period(2.7);
  const gOff = B.offset(gP);
  for (let i = 0; i < 2; i++) {
    B.hazard({ type: HZ.HAMMER, cy: ty + 5 + i * 7, cz: 19.4, L: 8.2, r: 1.1, w: 0.5, amp: 0.14, P: gP, off: gOff + i * (gP >> 1), look: 'glass' });
  }
  B.hazard({ cy: ty + 22, L: 4.4, z0: 9.9, P: B.period(3), dir: B.sign(), off: B.offset(90), look: 'pencil' });
  B.route(0, ty + 16);
  B.route(-s * 2.8, ty + 22);
  B.route(0, C.y - 1);
  B.finish(14, { w: 14, z: 9.8 });
}
