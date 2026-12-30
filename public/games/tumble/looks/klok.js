// De Grote Klok: brass and dark wood inside a clock tower.
import { axle, alongBars, beside, planks, rim, rod, wheelArms } from './parts.js';

const TAU = Math.PI * 2;

export const theme = {
  sky: ['#2a1e1c', '#8a5a34'], fog: ['#5a3e2c', 70, 220],
  light: { dir: [-0.4, -1, -0.35], color: '#ffe6bc', ambient: '#9a8270' },
  sun: null,
  clouds: null,
  pit: '#2a1c18', pitDeep: '#e0a83a', pitZ: -10, noPillar: ['cog', 'pallet'],
  looks: {
    start: ['#a86a3a', '#6a4022'], checkpoint: ['#3f8a86', '#28585a'], finish: ['#fff4d8', '#8a6424'],
    floor: ['#a86a3a', '#6a4022'], dial: ['#f4e8c8', '#8a6424'], beam: ['#8f5c34', '#5a3820'], cog: ['#e0a83a', '#9a6c1e'],
    pallet: ['#c87a4a', '#7a4426'], brass: ['#d8a24a', '#8a6424'],
  },
  bars: { minutehand: '#22242c', hourhand: '#3a5a8a', pendulum: '#ffcf4a', spokes: '#b8763a', sweeper: '#22242c', post: '#6a4022' },
};

// Teeth round a cog lying flat.
function teeth(m, x, y, z, R, h, n, t) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    m.orientedBox(x + Math.cos(a) * R, y, z - Math.sin(a) * R, t, h, t, a);
  }
}

export const boxes = {
  dial(m, g) {
    // Hour marks round the dial.
    m.color('#8a6424').cylinder(g.ox, g.oy, g.oz, 8.3, 0.015, 32, { top: '#e0c890' }).cylinder(g.ox, g.oy + 0.015, g.oz, 7.9, 0.015, 32, { top: '#fff4d8' });
    m.color('#22242c');
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      m.orientedBox(g.ox + Math.cos(a) * 6.8, g.oy + 0.03, g.oz - Math.sin(a) * 6.8, 1.6, 0.02, i % 3 ? 0.22 : 0.5, a);
    }
  },
  beam: (m, g) => planks(m, g, '#5a3820', 3.75, 0.2),
  cog(m, g) {
    m.color('#9a6c1e');
    teeth(m, g.ox, g.oy - g.th, g.oz, Math.max(g.w, g.d) * 0.52, g.th * 0.9, 14, 0.7);
    m.color('#ffd680').cylinder(g.ox, g.oy, g.oz, g.d * 0.42, 0.03, 18);
    m.color('#6a4022').cylinder(g.ox, g.oy + 0.03, g.oz, 0.45, 0.02, 10);
  },
  pallet(m, g) {
    planks(m, g, '#7a4426', 1.7, 0.12);
    m.color('#e0a83a').box(g.ox, g.oy - g.th - 1, g.oz, 0.7, 1, g.d * 0.8);
  },
  brass(m, g) {
    planks(m, g, '#8a6424', 2, 0.06);
    m.color('#8a6424');
    for (let z = -g.d / 2 + 1; z < g.d / 2; z += 4) for (const s of [-1, 1]) m.cylinder(g.ox + s * (g.w / 2 - 0.5), g.oy, g.oz + z, 0.2, 0.06, 6);
  },
};

export const hazards = {
  minutehand(m, h, col) {
    m.color(col).orientedBox(0, 0, 0, h.L * 2, h.zh, h.r * 2, 0);
    m.color('#e0a83a').orientedBox(0, h.zh * 0.4, 0, h.L * 2 + 0.02, h.zh * 0.2, h.r * 2 + 0.02, 0);
    axle(m, h, '#8a6424', '#ffcf4a');
  },
  hourhand(m, h, col) {
    m.color(col).orientedBox(0, 0, 0, h.L * 2, h.zh, h.r * 2, 0);
    alongBars(h, 0.8, (x, z) => m.color('#e0a83a').cylinder(x, 0, z, 0.7, h.zh, 8));
  },
  pendulum(m, h, col) {
    rod(m, h, '#c8a060', 0.2);
    m.color(col).wheel(0, -h.L, 0, h.r, h.w * 2, 20, '#fff0b8');
    m.color('#9a6c1e').wheel(0, -h.L, 0, h.r + 0.05, h.w * 0.8, 20);
  },
  spokes(m, h, col, theme) {
    wheelArms(m, h, col);
    m.color('#e0a83a');
    rim(m, h.L * 0.6, 0.45, h.w * 0.7);
    m.color('#ffcf4a').wheel(0, 0, 0, 1, h.w * 2 + 0.4, 14, theme.bars.post);
  },
};

function gear(m, x, y, z, R, w, color, hub) {
  const n = Math.round(R * 3);
  m.color(color).wheel(x, y, z, R, w, n * 2, color);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    m.box(x + Math.cos(a) * (R + 0.3), y + Math.sin(a) * (R + 0.3) - 0.4, z, 0.8, 0.8, w * 0.9);
  }
  m.color(hub).wheel(x, y, z, R * 0.7, w + 0.1, n * 2, hub);
  m.color(color).wheel(x, y, z, R * 0.25, w + 0.3, 12, '#5a3820');
}

export function scenery(m, C, th, rnd) {
  const len = C.length;
  // Wooden walls with beams and tall windows of evening light.
  for (const s of [-1, 1]) {
    m.color('#4a3024').box(s * 46, -12, -len / 2, 2, 62, len + 160);
    for (let y = -40; y < len + 70; y += 20) {
      m.color('#6a4630').box(s * 44, -12, -y, 2, 62, 2);
      m.color('#ffc47a', { emissive: 0.7 }).box(s * 44.8, 6, -y - 10, 0.4, 16, 6);
      m.color('#4a3024').box(s * 44.5, 13.6, -y - 10, 0.4, 0.5, 6).box(s * 44.5, 6, -y - 10, 0.4, 16, 0.4);
    }
  }
  // Clockwork beside and under the course.
  const metal = ['#c8923a', '#a8743a', '#8a7460', '#d8b060'];
  beside(rnd, 30, len, 20, 36, (x, z, s, i) => gear(m, x, -4 + rnd() * 24, z, 3 + rnd() * 5, 1.2, metal[i % 4], metal[(i + 1) % 4]));
  beside(rnd, 16, len, 12, 17, (x, z, s, i) => gear(m, x, -9 + rnd() * 3, z, 2 + rnd() * 2, 0.8, metal[i % 4], metal[(i + 2) % 4]));
  // Weights on chains.
  beside(rnd, 14, len, 18, 30, (x, z) => {
    const y = 4 + rnd() * 12;
    m.color('#8a7460').box(x, y, z, 0.16, 50 - y, 0.16);
    m.color('#e0a83a').cylinder(x, y - 5, z, 1.1, 5, 12);
  });
  // The dial seen from inside, lit from outside, behind the finish.
  const zd = -(len + 40);
  m.color('#4a3024').box(0, -12, zd - 2, 94, 62, 1);
  m.color('#ffe6b0', { emissive: 0.8 }).wheel(0, 18, zd, 19, 0.6, 40, '#ffe6b0');
  m.color('#3a2418').wheel(0, 18, zd + 0.4, 1.4, 0.8, 12);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    m.color('#3a2418').wheel(Math.cos(a) * 16, 18 + Math.sin(a) * 16, zd + 0.4, 0.9, 0.5, 8);
  }
  m.box(0, 18, zd + 0.7, 0.9, 13, 0.3).box(4.5, 17.5, zd + 0.7, 9, 1.1, 0.3);
}
