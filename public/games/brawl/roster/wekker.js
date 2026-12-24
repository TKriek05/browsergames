// Wekker (client): its model (facing +x, feet at y = 0), what it hits
// with (the clapper) and its icon. See docs/brawl-roster.md.
import { lathe, bar, TAU, INK } from '../model-kit.js';

export default {
  id: 'wekker',
  body(m) {
    const cy = 1.02;
    m.color('#ffffff', { tint: 1 }).wheel(0, cy, 0, 0.78, 0.7, 22, '#fff4d8');
    m.color('#d9b25a').wheel(0, cy, 0, 0.82, 0.12, 22);
    for (const s of [-1, 1]) {
      // Hour marks and the two hands (they double as eyebrows).
      const z = 0.355 * s;
      m.color(INK);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        m.box(Math.cos(a) * 0.65, cy + Math.sin(a) * 0.65 - 0.03, z, i % 3 ? 0.04 : 0.09, i % 3 ? 0.05 : 0.09, 0.03);
      }
      bar(m, [0.02, cy + 0.3, z * 1.12], [0.34, cy + 0.42, z * 1.12], 0.035, 4);
      bar(m, [-0.02, cy + 0.3, z * 1.12], [-0.3, cy + 0.44, z * 1.12], 0.035, 4);
      m.color('#fffdf6').sphere(0.2, cy + 0.13, z, 0.15, 9, 6).sphere(-0.17, cy + 0.13, z, 0.15, 9, 6);
      m.color(INK).sphere(0.27, cy + 0.12, z + 0.1 * s, 0.075, 6, 5).sphere(-0.1, cy + 0.12, z + 0.1 * s, 0.075, 6, 5);
      m.color('#a33a2c').box(0.08, cy - 0.32, z, 0.3, 0.1, 0.05);
    }
    // Bells with the clapper between them.
    for (const s of [-1, 1]) {
      bar(m.color('#8d7a4a'), [s * 0.36, cy + 0.66, 0], [s * 0.48, cy + 0.98, 0], 0.05);
      lathe(m.color('#e8c566'), s * 0.5, cy + 0.86, 0, [[0.33, 0], [0.31, 0.12], [0.2, 0.25], [0, 0.31]], 14);
    }
    bar(m.color('#5d5548'), [0, cy + 0.7, 0], [0, cy + 1.05, 0], 0.045);
    m.sphere(0, cy + 1.08, 0, 0.1, 7, 5);
    m.color('#8d7a4a').wheel(-0.86, cy, 0, 0.2, 0.08, 8); // winding key
  },
  striker(m) {
    bar(m.color('#8d7a4a'), [-0.1, 0, 0], [0.8, 0, 0], 0.055);
    m.color('#e8c566').sphere(0.92, 0, 0, 0.27, 10, 7);
  },
  // About 20 units high around (0, 0); d: { dot, shape, color, INK, roundRect }.
  icon(ctx, d) {
    const { dot, shape, color, INK, roundRect } = d;
    dot(-5, -6, 3.4, '#e8c566');
    dot(5, -6, 3.4, '#e8c566');
    dot(0, 1, 8, color);
    dot(0, 1, 5.8, '#fff4d8');
    ctx.beginPath();
    ctx.moveTo(0, -2.6);
    ctx.lineTo(0, 1);
    ctx.lineTo(3, 2.4);
    ctx.stroke();
  },
};
