// Gieter (client): its model (facing +x, feet at y = 0), what it hits
// with (a plant sprayer) and its icon. See docs/brawl-roster.md.
import { lathe, bar, eyes, INK } from '../model-kit.js';

export default {
  id: 'gieter',
  body(m) {
    // A zinc watering can: a drum, a long spout with a rose, handles at the back and top.
    lathe(m.color('#ffffff', { tint: 1 }), 0, 0.2, 0, [[0.62, 0], [0.76, 0.1], [0.78, 0.9], [0.66, 1.3]], 16);
    lathe(m.color('#9fb0ba'), 0, 0.2, 0, [[0.77, 0.55], [0.79, 0.62], [0.77, 0.7]], 16);
    lathe(m.color('#7d909c'), 0, 1.5, 0, [[0.68, -0.2], [0.7, 0], [0.5, 0.1], [0.34, 0.1], [0, 0.05]], 16);
    m.color('#5b6a74').cylinder(0.14, 1.52, 0, 0.19, 0.12, 8);
    bar(m.color('#ffffff', { tint: 1 }), [0.62, 0.55, 0], [1.34, 1.64, 0], 0.15, 8);
    lathe(m.color('#7d909c'), 1.36, 1.6, 0, [[0.1, 0], [0.34, 0.2], [0.3, 0.3], [0, 0.34]], 12);
    m.color(INK).sphere(1.44, 1.78, 0, 0.07, 5, 4).sphere(1.3, 1.82, 0.1, 0.05, 5, 4).sphere(1.3, 1.82, -0.1, 0.05, 5, 4);
    m.color('#3f5a4a');
    let prev = null;
    for (let i = 0; i <= 10; i++) {
      const a = -0.5 + (i / 10) * 2.3;
      const c = [-0.82 - Math.cos(a) * 0.38 + 0.38, 0.75 + Math.sin(a) * 0.62, 0];
      if (prev) bar(m, prev, c, 0.06, 5);
      prev = c;
    }
    bar(m, [-0.5, 1.45, 0], [0.5, 1.6, 0], 0.06, 5);
    eyes(m, 0.28, 0.98, 0.7, 0.15);
    for (const s of [-1, 1]) bar(m.color(INK), [0.1, 1.2, 0.76 * s], [0.5, 1.12, 0.74 * s], 0.045, 5);
  },
  striker(m) {
    bar(m.color('#7ec4a0'), [-0.25, 0, 0], [0.45, 0, 0], 0.1, 8);
    m.color('#e9edf0').box(0.55, -0.06, 0, 0.5, 0.28, 0.26);
    bar(m.color('#e9edf0'), [0.78, 0, 0], [1.0, 0, 0], 0.07, 6);
    m.color('#5b6a74').sphere(1.04, 0, 0, 0.11, 7, 5);
    bar(m.color('#d44a3a'), [0.3, -0.2, 0], [0.18, -0.46, 0], 0.045, 5);
    m.color('#cfe9f5').sphere(1.22, 0.04, 0, 0.1, 6, 4).sphere(1.34, 0.1, 0.05, 0.06, 5, 4);
  },
  // About 20 units high around (0, 0); d: { dot, shape, color, INK, roundRect }.
  icon(ctx, d) {
    const { dot, shape, color, INK, roundRect } = d;
    // Watering can: drum, long spout with a rose, handle at the back.
    ctx.beginPath();
    ctx.arc(-7.5, 1, 5, -1.9, 1.6);
    ctx.stroke();
    shape([[3, 1], [11, -10], [13, -8], [5, 6]], color);
    shape([[10, -11], [15, -7], [13, -5.5], [8.5, -9]], '#9fb0ba');
    shape([[-7, 10], [7, 10], [8, -4], [-8, -4]], color);
    shape([[-8, -4], [8, -4], [6, -7], [-6, -7]], '#9fb0ba');
    dot(-1, 2, 1.6, INK);
    dot(3, 2, 1.6, INK);
  },
};
