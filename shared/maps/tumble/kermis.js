// Kermiskolder: a merry-go-round, dodgems that shove you aside, a bouncy
// castle, drop towers and a big wheel.
import { HZ } from '../../physics/tumble.js';

export function kermis(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // The merry-go-round: three arms, slow but always one coming.
  const my = C.y;
  B.floor(22, { w: 17, look: 'carousel' });
  B.hazard({ cy: my + 11, L: 8, arms: 2, P: B.period(5.2), dir: B.sign(), off: B.offset(156), look: 'horses' });
  const s = B.sign();
  B.route(s * 4, my + 11);
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // Dodgems driving to and fro: they do not knock you over, they shove.
  const dy = C.y;
  B.floor(28, { w: 13, look: 'dodgemfloor' });
  const dP = B.period(3.4);
  const dOff = B.offset(dP);
  for (let i = 0; i < 4; i++) {
    B.box({ cy: dy + 5 + i * 6, hx: 1.7, hy: 1, z: 1.2, th: 1.1, mx: 4.6, P: dP, off: dOff + Math.round((i * dP) / 4), look: 'dodgem' });
  }
  B.route(0, C.y - 1);
  // The bouncy castle.
  for (let i = 0; i < 3; i++) {
    B.gap(1.8);
    const x = i % 2 ? 1.4 * s : -1.4 * s;
    B.box({ cx: x, cy: C.y + 2, hy: 2, hx: 3.2, z: 0, bounce: 12.5, look: 'bouncy' });
    B.route(x, C.y + 2);
    C.y += 4;
  }
  B.gap(1.8);
  B.checkpoint(8, { w: 12 });
  // Drop towers: step on when they are down.
  const tP = B.period(3.6);
  const tOff = B.offset(tP);
  for (let i = 0; i < 2; i++) {
    B.gap(1.5);
    B.box({ cy: C.y + 2.4, hy: 2.4, hx: 3.4, z: 0.7 + i * 0.9, mz: 1.3, P: tP, off: tOff + i * (tP >> 2), look: 'droptower' });
    B.route(0, C.y + 2.4);
    C.y += 4.8;
  }
  B.gap(1.5);
  // The big wheel turning across the boardwalk, then the tea cups.
  const wy = C.y;
  B.floor(28, { w: 12, z: 1.6, look: 'boardwalk' });
  B.hazard({ type: HZ.WHEEL, cy: wy + 8, cz: 7.1, L: 5.1, r: 0.6, w: 0.6, arms: 2, P: B.period(4.4), dir: B.sign(), off: B.offset(132), look: 'bigwheel' });
  B.hazard({ cx: -3, cy: wy + 20, L: 2.6, z0: 1.7, P: B.period(2), dir: 1, off: B.offset(60), look: 'teacup' });
  B.hazard({ cx: 3, cy: wy + 20, L: 2.6, z0: 1.7, P: B.period(2), dir: -1, off: B.offset(60), look: 'teacup' });
  B.route(0, wy + 13);
  B.route(0, C.y - 1);
  B.finish(14, { z: 1.6 });
}
