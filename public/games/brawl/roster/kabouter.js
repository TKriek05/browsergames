// Kabouter (client): its model (facing +x, feet at y = 0), what it hits
// with (a garden spade) and its icon. See docs/brawl-roster.md.
import { lathe, bar, eyes } from '../model-kit.js';

export default {
  id: 'kabouter',
  body(m) {
    lathe(m.color('#ffffff', { tint: 0.85 }), 0, 0.28, 0, [[0.5, 0], [0.62, 0.25], [0.55, 0.62], [0.38, 0.95]], 14);
    m.color('#3a2c22');
    lathe(m, 0, 0.55, 0, [[0.625, 0], [0.63, 0.14]], 14);
    m.color('#e8c566').box(0.6, 0.55, 0, 0.1, 0.15, 0.2);
    m.color('#f0b894').sphere(0.03, 1.38, 0, 0.4, 12, 8);
    m.color('#f08d74').sphere(0.44, 1.34, 0, 0.15, 8, 6);
    // Beard: a big tuft forward and down, with a moustache.
    lathe(m.color('#f6f3ea'), 0.16, 0.72, 0, [[0, 0], [0.22, 0.14], [0.38, 0.42], [0.36, 0.56]], 10);
    m.sphere(0.36, 1.2, 0.17, 0.15, 7, 5).sphere(0.36, 1.2, -0.17, 0.15, 7, 5);
    eyes(m, 0.2, 1.5, 0.27, 0.12);
    // Hat, bent over at the tip.
    lathe(m.color('#ffffff', { tint: 1 }), 0, 1.6, 0, [[0.47, 0], [0.42, 0.14], [0.27, 0.46], [0.15, 0.72]], 14);
    bar(m, [0, 2.28, 0], [-0.28, 2.5, 0], 0.13, 8);
    m.color('#fff6dd').sphere(-0.36, 2.54, 0, 0.13, 8, 6);
    lathe(m.color('#fff6dd'), 0, 1.56, 0, [[0.48, 0], [0.5, 0.09], [0.45, 0.16]], 14);
  },
  striker(m) {
    bar(m.color('#b07a43'), [-0.45, 0, 0], [0.62, 0, 0], 0.06);
    bar(m, [-0.45, 0, -0.16], [-0.45, 0, 0.16], 0.055);
    m.color('#aeb8c2').box(0.86, -0.27, 0, 0.5, 0.54, 0.07);
    m.color('#8f9aa6').face([[1.11, -0.27, 0.036], [1.34, 0, 0], [1.11, 0.27, 0.036]], [0, 0, 1]).face([[1.11, -0.27, -0.036], [1.34, 0, 0], [1.11, 0.27, -0.036]], [0, 0, -1]);
  },
  // About 20 units high around (0, 0); d: { dot, shape, color, INK, roundRect }.
  icon(ctx, d) {
    const { dot, shape, color, INK, roundRect } = d;
    shape([[-6, 10], [6, 10], [4, 1], [-4, 1]], color);
    dot(0, -1, 4.6, '#f0b894');
    shape([[-4, 0], [4, 0], [0, 8]], '#f6f3ea');
    shape([[-5.6, -3], [5.6, -3], [-1, -13]], color);
  },
};
