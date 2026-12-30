// Lavakloof: black rock over glowing lava, a volcano at the end.
import { axle, bars, alongBars, beside, rod, wheelSlab } from './parts.js';

const GLOW = { emissive: 0.9 };

export const theme = {
  sky: ['#2a1220', '#d8562c'], fog: ['#7a2f26', 70, 230],
  light: { dir: [-0.35, -1, -0.4], color: '#ffd9b8', ambient: '#a07068' },
  sun: null,
  clouds: { count: 12, color: '#5a3438', shade: '#3a2026', seed: 63 },
  pit: '#e8501e', pitDeep: '#ffb02e', pitZ: -6.5, noPillar: ['ridge'],
  looks: {
    start: ['#8a7f86', '#4c4248'], checkpoint: ['#4fb0c8', '#2a6f86'], finish: ['#ffffff', '#3a3036'],
    floor: ['#8a7f86', '#4c4248'], ridge: ['#8d7a78', '#463a3e'], basalt: ['#a39aa2', '#3a3238'], slab: ['#94827e', '#5a3430'],
    magmaraft: ['#a89a98', '#c8401a'], ashstep: ['#94888c', '#4c4248'], ash: ['#7d7278', '#463a3e'],
  },
  bars: { fireball: '#ff7a1e', boulder: '#5a4c50', flame: '#ff8a1e', sweeper: '#ff8a1e', post: '#3a3036' },
};

// Glowing cracks on a rock floor.
function cracks(m, g, n) {
  m.color('#ff7a2e', { emissive: 0.8 });
  for (let i = 0; i < n; i++) m.orientedBox(g.ox + (g.rnd() - 0.5) * g.w * 0.8, g.oy, g.oz + (g.rnd() - 0.5) * g.d * 0.85, 0.8 + g.rnd() * 1.4, 0.02, 0.1, g.rnd() * 3);
}

export const boxes = {
  ridge(m, g) {
    cracks(m, g, 10);
    // Rock narrowing down into the lava.
    m.color(g.side);
    for (let z = -g.d / 2 + 2; z < g.d / 2; z += 4) m.box(g.ox, -8, g.oz + z, g.w * (0.55 + g.rnd() * 0.3), g.oy - g.th + 8, 4);
  },
  basalt(m, g) {
    m.color('#5a5058').cylinder(g.ox, g.oy - 6, g.oz, g.w * 0.46, 6 - g.th, 6);
    m.color('#c4bcc4').orientedBox(g.ox, g.oy, g.oz, g.w * 0.6, 0.03, g.d * 0.6, 0.5);
  },
  slab: (m, g) => cracks(m, g, 6),
  ash: (m, g) => cracks(m, g, 14),
  magmaraft(m, g) {
    cracks(m, g, 4);
    m.color('#ffb02e', GLOW).box(g.ox, g.oy - g.th - 0.3, g.oz, g.w * 1.12, 0.3, g.d * 1.12);
  },
};

export const hazards = {
  fireball(m, h, col) {
    rod(m, h, '#3a3036', 0.16);
    m.color(col, GLOW).sphere(0, -h.L, 0, h.r, 10, 7);
    m.color('#ffd84a', { emissive: 1 });
    for (let i = 0; i < 6; i++) m.cone(Math.cos(i) * 0.6, -h.L + h.r * 0.5, Math.sin(i * 1.9) * 0.6, 0.35, 1.2, 5);
  },
  boulder(m, h, col, theme) {
    m.color('#4a4d55');
    wheelSlab(m, 0, -h.L, h.L, 0.16, 0.16);
    for (const s of [-1, 1]) {
      m.color(col).sphere(s * (h.L - 0.5), 0, 0, 1.25, 8, 6);
      m.color('#ff7a2e', { emissive: 0.8 }).orientedBox(s * (h.L - 0.5), -0.1, 0, 2.54, 0.16, 0.5, 0.6);
      m.color(col).sphere(s * h.L * 0.45, 0, 0, h.r, 7, 5);
    }
    m.color(theme.bars.post).wheel(0, 0, 0, 0.8, h.w * 2 + 0.4, 10, '#ff7a2e');
  },
  flame(m, h, col) {
    bars(m, h, col, '#ffd84a', { emissive: 1 });
    alongBars(h, 0.97, (x, z) => m.color('#ffd84a', { emissive: 1 }).octa(x, h.zh * 0.5, z, 0.45, 0.7));
    axle(m, h, '#4c4248', '#ff7a2e');
  },
};

export function scenery(m, C, th, rnd) {
  const len = C.length;
  // Crusts drifting on the lava, bright streams between them.
  beside(rnd, 60, len, 6, 40, (x, z) => m.color('#4a2a28').orientedBox(x, th.pitZ, z, 2 + rnd() * 5, 0.25, 2 + rnd() * 4, rnd() * 3));
  beside(rnd, 30, len, 5, 30, (x, z) => m.color('#ffc04a', { emissive: 1 }).orientedBox(x, th.pitZ + 0.02, z, 5 + rnd() * 6, 0.05, 0.6, rnd() * 3));
  // Jagged walls of the gorge.
  for (let y = -30; y < len + 60; y += 9) {
    for (const s of [-1, 1]) {
      const x = s * (30 + rnd() * 12);
      const h = 14 + rnd() * 20;
      m.color(rnd() < 0.5 ? '#3e3036' : '#4a383c').cone(x, -8, -y, 8 + rnd() * 5, h, 6);
      if (rnd() < 0.3) m.color('#ff7a2e', { emissive: 0.9 }).box(x - s * 6, -8, -y, 0.7, 6 + rnd() * 5, 0.7);
    }
  }
  // Basalt organ pipes near the course.
  beside(rnd, 40, len, 15, 24, (x, z) => m.color('#4c4248').cylinder(x, -8, z, 0.9 + rnd() * 0.6, 2 + rnd() * 6, 6, { top: '#7d7278' }));
  // The volcano, lava running down its side.
  const zv = -(len + 95);
  m.color('#3a2a30').cone(0, -8, zv, 80, 80, 14);
  m.color('#ff8a2e', { emissive: 1 }).cylinder(0, 50, zv, 21.5, 4, 14, { top: '#ffd84a' });
  for (const [x, w] of [[-7, 3.4], [4, 5], [14, 2.4]]) {
    m.face([[x - w * 0.4, 53, zv + 21], [x + w * 0.4, 53, zv + 21], [x * 2.6 + w, -4, zv + 77], [x * 2.6 - w, -4, zv + 77]], [0, 0.5, 1]);
  }
}
