// Snoepsprint: the shortest course. Fast liquorice belts, jelly to bounce on,
// a wafer bridge under swinging gumballs. Meant to be run flat out.
import { HZ } from '../../physics/tumble.js';

export function snoep(B) {
  const { C } = B;
  B.checkpoint(12, { look: 'start' });
  // A liquorice belt that pulls you forward, one lollipop to jump.
  const by = C.y;
  B.floor(26, { w: 12, look: 'licorice', cvy: 4 });
  B.rails(by, 26, 12, 0, 'candycane');
  B.hazard({ cy: by + 16, L: 6, P: B.period(3), dir: B.sign(), off: B.offset(90), look: 'lolly' });
  B.route(-3, by + 16);
  B.route(0, C.y - 1);
  // Two jelly puddings: bounce on.
  for (let i = 0; i < 2; i++) {
    B.gap(2.4);
    B.box({ cy: C.y + 2, hy: 2, hx: 4, bounce: 12.5, look: 'jelly' });
    B.route(0, C.y + 2);
    C.y += 4;
  }
  B.gap(2.4);
  B.checkpoint(8, { w: 12 });
  // The wafer bridge.
  const wy = C.y;
  B.floor(20, { w: 7, look: 'wafer' });
  const P = B.period(2.6);
  const off = B.offset(P);
  for (let i = 0; i < 2; i++) {
    B.hazard({ type: HZ.HAMMER, cy: wy + 6 + i * 8, cz: 9.4, L: 8, r: 1, w: 1, amp: 0.15, P, off: off + i * (P >> 1), look: 'gumball' });
  }
  B.route(0, C.y - 1);
  // Biscuits sliding over the chocolate milk.
  const sP = B.period(3);
  const sOff = B.offset(sP);
  for (let i = 0; i < 2; i++) {
    B.gap(1.6);
    B.box({ cy: C.y + 2.2, hy: 2.2, hx: 3.2, mx: 3, P: sP, off: sOff + i * (sP >> 1), look: 'biscuit' });
    B.route(0, C.y + 2.2);
    C.y += 4.4;
  }
  B.gap(1.6);
  B.finish(12);
}
