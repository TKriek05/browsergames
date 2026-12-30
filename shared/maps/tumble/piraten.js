// Piratenbaai: gangplanks, ships with a swinging boom, barrels in the surf,
// rafts that tip over and a ship's wheel.
import { HZ } from '../../physics/tumble.js';

export function piraten(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // A narrow gangplank under an anchor.
  const gy = C.y;
  B.floor(16, { w: 4.4, look: 'gangplank' });
  B.hazard({ type: HZ.HAMMER, cy: gy + 9, cz: 9.6, L: 8.2, r: 1, w: 0.6, amp: 0.16, P: B.period(3), off: B.offset(90), look: 'anchor' });
  B.route(0, C.y - 1);
  // The first ship: the boom turns round the mast, cargo in the way.
  const sy = C.y;
  B.floor(26, { w: 13, look: 'shipdeck' });
  B.hazard({ cy: sy + 9, L: 6, P: B.period(3.4), dir: B.sign(), off: B.offset(102), look: 'boom' });
  const side = B.sign();
  B.box({ cx: side * 2.9, cy: sy + 19, hx: 3.2, hy: 1.1, z: 2.6, th: 2.6, look: 'crates' });
  B.route(-side * 3.4, sy + 9);
  B.route(-side * 3.6, sy + 19);
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // Barrels bobbing in the surf.
  const bP = B.period(2.5);
  const bOff = B.offset(bP);
  for (let i = 0; i < 4; i++) {
    const x = (i % 2 ? 2.1 : -2.1) * side;
    B.gap(1.7);
    B.box({ cx: x, cy: C.y + 1.7, hx: 1.8, hy: 1.7, z: 0.1, mz: 0.7, P: bP, off: bOff + Math.round((i * bP) / 4), look: 'barrel' });
    B.route(x, C.y + 1.7);
    C.y += 3.4;
  }
  // Two rafts that tip over.
  for (let i = 0; i < 2; i++) {
    B.gap(1.7);
    const P = B.period(4);
    B.box({ cy: C.y + 4, hy: 4, hx: 5, tilt: 0.28, P, off: B.offset(P), look: 'raft' });
    B.route(0, C.y + 4);
    C.y += 8;
  }
  B.gap(1.7);
  B.checkpoint(8, { w: 12 });
  // The pirate ship: up the steps, past the wheel, over the poop deck.
  for (let i = 1; i <= 3; i++) B.floor(2.6, { w: 11, z: i * 0.5, look: 'shipstep' });
  const wy = C.y;
  B.floor(24, { w: 11, z: 1.5, look: 'shipdeck' });
  B.hazard({ type: HZ.WHEEL, cy: wy + 8, cz: 6.9, L: 5, r: 0.45, w: 0.4, arms: 2, P: B.period(4), dir: B.sign(), off: B.offset(120), look: 'shipwheel' });
  B.hazard({ cy: wy + 18, L: 5.2, z0: 1.6, P: B.period(2.8), dir: B.sign(), off: B.offset(84), look: 'boom' });
  B.route(0, wy + 12);
  B.route(-side * 3, wy + 18);
  B.route(0, C.y - 1);
  // Walk the plank to the treasure island.
  B.floor(8, { w: 2.6, z: 1.5, look: 'gangplank' });
  B.route(0, C.y - 0.5);
  B.gap(3);
  B.finish(14, { z: 1 });
}
