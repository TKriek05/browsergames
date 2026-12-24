// Schaar (client): its model (facing +x, feet at y = 0), what it hits
// with (a needle-sharp cutting blade) and its icon. See docs/brawl-roster.md.
import { bar, eyes, TAU, INK } from '../model-kit.js';

export default {
  id: 'schaar',
  body(m) {
    // An open pair of scissors standing upright: two blades, a pivot, two loops as legs.
    const py = 0.98;
    for (const s of [-1, 1]) {
      const blade = [[s * 0.02, py - 0.05], [s * 0.3, 1.98], [s * 0.1, py + 0.12]];
      m.color('#cfd6dc');
      for (const z of [-0.05, 0.05]) m.face(blade.map(([x, y]) => [x, y, z]), [0, 0, z]);
      m.color('#9aa5ae').face([[s * 0.3, 1.98, -0.05], [s * 0.3, 1.98, 0.05], [s * 0.02, py - 0.05, 0.05], [s * 0.02, py - 0.05, -0.05]], [s, 0, 0]);
      // Handle: a ring of rubber-coated bars, in the colour of the player.
      const cx = s * 0.2, cy = 0.4;
      m.color('#ffffff', { tint: 1 });
      let prev = null;
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * TAU;
        const c = [cx + Math.cos(a) * 0.17, cy + Math.sin(a) * 0.3, 0];
        if (prev) bar(m, prev, c, 0.07, 5);
        prev = c;
      }
      bar(m.color('#aab4bc'), [s * 0.02, py - 0.05, 0], [cx, cy + 0.3, 0], 0.07, 5);
    }
    m.color('#ffffff', { tint: 1 }).wheel(0, py, 0, 0.27, 0.34, 14, '#e8c566');
    m.color(INK).wheel(0, py, 0, 0.07, 0.4, 6);
    eyes(m, 0.1, py + 0.02, 0.17, 0.11);
    for (const s of [-1, 1]) bar(m.color(INK), [-0.08, py + 0.18, 0.19 * s], [0.24, py + 0.1, 0.19 * s], 0.035, 4);
  },
  striker(m) {
    m.color('#cfd6dc');
    for (const z of [-0.04, 0.04]) m.face([[-0.2, -0.09, z], [1.15, 0, z], [-0.2, 0.11, z]], [0, 0, z]);
    m.color('#9aa5ae').box(0.45, -0.1, 0, 1.3, 0.025, 0.08);
    m.color('#ffffff', { tint: 0.8 }).box(-0.28, -0.1, 0, 0.18, 0.22, 0.14);
  },
  // About 20 units high around (0, 0); d: { dot, shape, color, INK, roundRect }.
  icon(ctx, d) {
    const { dot, shape, color, INK, roundRect } = d;
    // Open scissors: two blades up, two loops as legs.
    for (const s of [-1, 1]) shape([[s * 0.6, -1], [s * 5.5, -13], [s * 2.6, -1.4]], '#cfd6dc');
    for (const s of [-1, 1]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(s * 4, 6, 3.4, 5.4, s * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    dot(0, -1, 2.8, '#e8c566');
  },
};
