// Fluitketel (client): its model (facing +x, feet at y = 0), what it hits
// with (a soup ladle) and its icon. See docs/brawl-roster.md.
import { lathe, bar, eyes, INK } from '../model-kit.js';

export default {
  id: 'ketel',
  body(m) {
    const p = [[0.6, 0], [0.84, 0.16], [0.9, 0.5], [0.78, 0.88], [0.5, 1.1]];
    lathe(m.color('#ffffff', { tint: 1 }), 0, 0.26, 0, p, 18);
    lathe(m.color('#f4efe2'), 0, 0.6, 0, [[0.905, 0], [0.915, 0.08], [0.905, 0.16]], 18);
    lathe(m.color('#ffffff', { tint: 0.75 }), 0, 1.34, 0, [[0.54, 0], [0.5, 0.08], [0.2, 0.22], [0, 0.24]], 16);
    m.color(INK).sphere(0, 1.66, 0, 0.12, 8, 6);
    // Spout in front with a dark mouth.
    bar(m.color('#ffffff', { tint: 1 }), [0.7, 0.82, 0], [1.2, 1.3, 0], 0.19, 10);
    bar(m, [1.17, 1.27, 0], [1.26, 1.36, 0], 0.23, 10);
    m.color(INK).sphere(1.27, 1.37, 0, 0.13, 7, 5);
    // Handle over the top.
    m.color('#3f2a1e');
    let prev = null;
    for (let i = 0; i <= 10; i++) {
      const a = 0.12 + (i / 10) * (Math.PI - 0.24);
      const c = [Math.cos(a) * 0.72, 1.18 + Math.sin(a) * 0.82, 0];
      if (prev) bar(m, prev, c, i > 3 && i < 9 ? 0.09 : 0.05, 6);
      prev = c;
    }
    eyes(m, 0.42, 1.06, 0.62, 0.15);
    for (const s of [-1, 1]) bar(m.color(INK), [0.24, 1.3, 0.66 * s], [0.62, 1.2, 0.62 * s], 0.045, 5); // cross eyebrows
  },
  striker(m) {
    bar(m.color('#aeb8c2'), [-0.25, 0, 0], [0.75, 0, 0], 0.06);
    lathe(m.color('#c9d1d8'), 1.0, -0.2, 0, [[0, 0], [0.24, 0.07], [0.33, 0.26], [0.34, 0.36]], 12);
    lathe(m.color('#6f7a86'), 1.0, -0.2, 0, [[0.34, 0.36], [0, 0.2]], 12);
  },
  // About 20 units high around (0, 0); d: { dot, shape, color, INK, roundRect }.
  icon(ctx, d) {
    const { dot, shape, color, INK, roundRect } = d;
    ctx.beginPath();
    ctx.arc(0, -3, 7, Math.PI, 0);
    ctx.stroke();
    shape([[6, 1], [12, -5], [10, -7], [5, -2]], color);
    ctx.fillStyle = color;
    roundRect(ctx, -8, -4, 16, 13, 5);
    ctx.fill();
    ctx.stroke();
    dot(0, -5, 1.6, INK);
  },
};
