// Bezem (client): its model (facing +x, feet at y = 0), what it hits
// with (the dustpan) and its icon. See docs/brawl-roster.md.
import { lathe, bar, eyes, TAU } from '../model-kit.js';

export default {
  id: 'bezem',
  body(m) {
    // Bristles as the skirt, a wooden head with a face, the stick on top.
    const seg = 20;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU;
      const r = 0.6 + (i % 3) * 0.06;
      bar(m.color(i % 2 ? '#e3bd62' : '#cfa14a'), [Math.cos(a) * r * 1.05, 0.16 + (i % 4) * 0.04, Math.sin(a) * r * 0.75], [Math.cos(a) * 0.36, 1.05, Math.sin(a) * 0.28], 0.1, 5);
    }
    lathe(m.color('#c08f3e'), 0, 0.3, 0, [[0.44, 0], [0.36, 0.7]], 12);
    lathe(m.color('#ffffff', { tint: 1 }), 0, 0.92, 0, [[0.42, 0], [0.45, 0.1], [0.42, 0.2]], 14);
    lathe(m.color('#a9713e'), 0, 1.1, 0, [[0.4, 0], [0.43, 0.28], [0.34, 0.54], [0.12, 0.66]], 14);
    bar(m.color('#c48a4f'), [0, 1.7, 0], [-0.06, 2.75, 0], 0.095, 8);
    m.color('#ffffff', { tint: 1 }).sphere(-0.06, 2.78, 0, 0.13, 8, 6);
    bar(m, [-0.03, 2.05, 0], [-0.04, 2.2, 0], 0.13, 8);
    eyes(m, 0.18, 1.42, 0.29, 0.14);
    m.color('#6e3f1f').sphere(0.44, 1.3, 0, 0.11, 7, 5);
  },
  striker(m) {
    bar(m.color('#5b6673'), [-0.2, 0, 0], [0.42, 0, 0], 0.075);
    m.color('#ffffff', { tint: 0.8 }).box(0.8, -0.34, 0, 0.75, 0.68, 0.06);
    m.color('#e9edf0').box(0.46, -0.36, 0, 0.08, 0.72, 0.34).box(0.82, -0.38, 0.1, 0.72, 0.06, 0.22).box(0.82, 0.32, 0.1, 0.72, 0.06, 0.22);
  },
  // About 20 units high around (0, 0); d: { dot, shape, color, INK, roundRect }.
  icon(ctx, d) {
    const { dot, shape, color, INK, roundRect } = d;
    ctx.fillStyle = '#c48a4f';
    ctx.fillRect(-1.2, -13, 2.4, 13);
    ctx.strokeRect(-1.2, -13, 2.4, 13);
    shape([[-7, 10], [7, 10], [4, 2], [-4, 2]], '#e3bd62');
    shape([[-4.5, 3], [4.5, 3], [3.5, -3], [-3.5, -3]], color);
  },
};
