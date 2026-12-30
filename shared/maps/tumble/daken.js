// Dakenrace: over the roofs of a town at sunset. Jumps between roofs of
// different heights, awnings to bounce on, window-cleaner lifts and a
// wrecking ball.
import { HZ } from '../../physics/tumble.js';

export function daken(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // Roof to roof: up a bit, down a bit, chimneys to run round.
  const s = B.sign();
  const roofs = [[9, 0.8, 2.6, s], [8, 1.7, 2.6, -s], [9, 0.6, 3.2, s]];
  for (const [len, z, gap, side] of roofs) {
    B.gap(gap);
    const y = C.y;
    B.floor(len, { w: 9, z, look: 'roof' });
    B.box({ cx: side * 2.2, cy: y + len * 0.6, hx: 0.8, hy: 0.8, z: z + 2.4, th: 2.4, look: 'chimney' });
    B.route(-side * 1.6, y + len * 0.6);
    B.route(-side * 1, C.y - 0.8);
  }
  B.gap(2.8);
  // The flat roof with a turning aerial.
  const ay = C.y;
  B.floor(18, { w: 12, look: 'flatroof' });
  B.hazard({ cy: ay + 9, L: 5.8, P: B.period(2.9), dir: B.sign(), off: B.offset(87), look: 'aerial' });
  B.route(s * 3, ay + 9);
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // Awnings bounce you up to the higher roofs.
  for (let i = 0; i < 2; i++) {
    B.gap(2.2);
    B.box({ cy: C.y + 1.8, hy: 1.8, hx: 3.6, z: i * 1.6, bounce: 14.5, look: 'awning' });
    B.route(0, C.y + 1.8);
    C.y += 3.6;
  }
  B.gap(2);
  B.checkpoint(8, { w: 12, z: 3 });
  // Window-cleaner cradles sway along the wall.
  const lP = B.period(3.4);
  const lOff = B.offset(lP);
  for (let i = 0; i < 3; i++) {
    B.gap(1.6);
    B.box({ cy: C.y + 1.9, hy: 1.9, hx: 3, z: 3, mx: 2.2, mz: 0.6, P: lP, off: lOff + Math.round((i * lP) / 3), look: 'cradle' });
    B.route(0, C.y + 1.9);
    C.y += 3.8;
  }
  B.gap(1.6);
  // Scaffolding with two wrecking balls.
  const wy = C.y;
  B.floor(24, { w: 6.4, z: 3, look: 'scaffold' });
  const wP = B.period(2.9);
  const wOff = B.offset(wP);
  for (let i = 0; i < 2; i++) {
    B.hazard({ type: HZ.HAMMER, cy: wy + 7 + i * 10, cz: 12.8, L: 8.4, r: 1.2, w: 1.2, amp: 0.15, P: wP, off: wOff + i * (wP >> 1), look: 'wrecking' });
  }
  B.route(0, C.y - 1);
  // The last leap, down to the square.
  B.gap(3.4);
  B.finish(14, { z: 2 });
}
