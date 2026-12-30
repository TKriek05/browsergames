// Zandstormwoestijn: a sandstorm that blows you off the dunes from changing
// sides, quicksand, a pyramid with blades inside.
import { HZ } from '../../physics/tumble.js';

export function woestijn(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // Three dunes with the wind from the left, the right, the left (or mirrored).
  const s = B.sign();
  for (let i = 0; i < 3; i++) {
    const w = (i % 2 ? -s : s);
    const y = C.y;
    B.floor(12, { w: 10, look: 'dune', cvx: 3.6 * w });
    B.route(-w * 2, y + 6);
    B.route(-w * 1.5, C.y - 0.8);
    B.gap(2);
  }
  B.checkpoint(8, { w: 12 });
  // Quicksand flows back; obelisks give a zigzag.
  const qy = C.y;
  B.floor(26, { w: 12, look: 'quicksand', cvy: -3.4 });
  for (let i = 0; i < 3; i++) {
    const x = (i % 2 ? -s : s) * 2.7;
    B.box({ cx: x, cy: qy + 5 + i * 8, hx: 2.9, hy: 0.8, z: 3, th: 3, look: 'fallen' });
    B.route(-x * 1.4, qy + 5 + i * 8);
  }
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // Up the pyramid.
  for (let i = 1; i <= 6; i++) B.floor(2.2, { w: 13 - i * 0.6, z: i * 0.5, look: 'pyramid' });
  // The burial corridor: three blades.
  const ty = C.y;
  B.floor(26, { w: 8, z: 3, look: 'tomb' });
  B.rails(ty, 26, 8, 3, 'tombwall');
  const bP = B.period(2.3);
  const bOff = B.offset(bP);
  for (let i = 0; i < 3; i++) {
    B.hazard({ type: HZ.HAMMER, cy: ty + 5 + i * 8, cz: 12.4, L: 8.2, r: 1.1, w: 0.4, amp: 0.13, P: bP, off: bOff + Math.round((i * bP) / 3), look: 'blade' });
  }
  B.route(0, C.y - 1);
  B.checkpoint(6, { w: 12, z: 3 });
  // Down over floating carpets.
  const cP = B.period(3.6);
  const cOff = B.offset(cP);
  for (let i = 0; i < 4; i++) {
    B.gap(1.9);
    B.box({ cy: C.y + 2.1, hy: 2.1, hx: 2.5, z: 2.6 - i * 0.6, th: 0.4, mx: 2.8, mz: 0.3, P: cP, off: cOff + Math.round((i * cP) / 4), look: 'carpet' });
    B.route(0, C.y + 2.1);
    C.y += 4.2;
  }
  B.gap(1.9);
  B.finish(14);
}
