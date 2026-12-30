// Boekenberg: a library at night, seen by someone two inches tall.
import { axle, bars, alongBars, beside, planks, rod } from './parts.js';

const COVERS = ['#b8383a', '#2f6f8f', '#3f7a4a', '#c98a2e', '#6a4a8a', '#8a3a5a', '#2f4a6a'];

export const theme = {
  sky: ['#3a2a34', '#c08a5a'], fog: ['#7a5644', 80, 240],
  light: { dir: [-0.5, -1, -0.3], color: '#ffeac8', ambient: '#9c8a80' },
  sun: null,
  clouds: null,
  pit: '#7a3038', pitDeep: '#a8484c', pitZ: -6.5, noPillar: ['ruler', 'openbook', 'trolley'],
  looks: {
    start: ['#c98a4a', '#8a5a2c'], checkpoint: ['#4fa09a', '#2f6a68'], finish: ['#fff4dc', '#8a5a2c'],
    floor: ['#c98a4a', '#8a5a2c'], book: ['#b8383a', '#f2e6cc'], ruler: ['#ecc24a', '#b08a24'], openbook: ['#f7eeda', '#8a3a3a'],
    trolley: ['#a86a3a', '#6a4022'], shelf: ['#b87a42', '#7a4c26'],
  },
  bars: { pencil: '#f0b42e', glass: '#c8a24a', sweeper: '#f0b42e', post: '#6a4022' },
};

export const boxes = {
  book(m, g) {
    // A pile: covers with paper between them, down to the table.
    const c = COVERS[Math.floor(g.rnd() * COVERS.length)];
    m.color(c).box(g.ox, g.oy, g.oz, g.w, 0.04, g.d).box(g.ox - g.w / 2 - 0.05, g.oy - g.th, g.oz, 0.12, g.th, g.d);
    m.color('#e8c870').box(g.ox, g.oy + 0.04, g.oz, g.w * 0.7, 0.02, 0.18).box(g.ox, g.oy + 0.04, g.oz + g.d * 0.3, g.w * 0.4, 0.02, 0.12);
    let y = g.oy - g.th;
    for (let i = 0; y > -6; i++) {
      const h = 1.1 + g.rnd() * 0.8;
      const w = g.w * (0.86 + g.rnd() * 0.25);
      m.color(COVERS[(i * 3 + Math.floor(g.rnd() * 4)) % COVERS.length]).box(g.ox + (g.rnd() - 0.5) * 0.5, y - h, g.oz, w, h, g.d * 0.96);
      m.color('#f2e6cc').box(g.ox + 0.2, y - h + 0.16, g.oz, w - 0.1, h - 0.32, g.d * 0.98);
      y -= h;
    }
  },
  ruler(m, g) {
    m.color('#3a2a20');
    let i = 0;
    for (let z = -g.d / 2 + 0.25; z < g.d / 2; z += 0.5, i++) m.box(g.ox - g.w / 2 + (i % 2 ? 0.35 : 0.6), g.oy, g.oz + z, i % 2 ? 0.7 : 1.2, 0.02, 0.06);
  },
  openbook(m, g) {
    m.color('#8a3a3a').box(g.ox, g.oy, g.oz, 0.14, 0.04, g.d);
    m.color('#a89a88');
    for (const s of [-1, 1]) for (let z = -g.d / 2 + 0.8; z < g.d / 2 - 0.5; z += 0.6) m.box(g.ox + s * g.w * 0.25, g.oy, g.oz + z, g.w * (0.3 + g.rnd() * 0.1), 0.02, 0.1);
  },
  trolley(m, g) {
    planks(m, g, '#6a4022', 1.5);
    for (let i = 0; i < 6; i++) m.color(COVERS[i]).box(g.ox - g.w * 0.4 + i * g.w * 0.16, g.oy - g.th - 1.6, g.oz, 0.8, 1.6, g.d * 0.7);
  },
  shelf(m, g) {
    planks(m, g, '#7a4c26', 7, 0.1);
    // The books on the shelf below.
    let z = -g.d / 2 + 0.5;
    while (z < g.d / 2 - 1) {
      const t = 0.7 + g.rnd() * 0.9;
      const h = 4 + g.rnd() * 2.4;
      m.color(COVERS[Math.floor(g.rnd() * COVERS.length)]).box(g.ox, g.oy - g.th - 7, g.oz + z + t / 2, g.w * 0.8, h, t * 0.94);
      z += t;
    }
    m.color('#7a4c26').box(g.ox, g.oy - g.th - 8, g.oz, g.w, 1, g.d);
  },
};

export const hazards = {
  pencil(m, h, col) {
    bars(m, h, col, '#d8902a');
    alongBars(h, 1, (x, z, s, yaw) => {
      if (s > 0) m.color('#ff8a9a').orientedBox(x, 0.02, z, 0.8, h.zh * 0.96, h.r * 2.1, yaw);
      else m.color('#2a2430').octa(x, h.zh / 2, z, 0.4, 0.4);
    });
    axle(m, h, '#4f6a8a', '#8ab0d0');
  },
  glass(m, h, col) {
    rod(m, h, '#e8dcc4', 0.1);
    m.color(col).wheel(0, -h.L, 0, h.r, h.w * 1.6, 18, '#bfe4ee');
    m.color('#5a3820').box(0, -h.L - h.r - 1.2, 0, 0.35, 1.3, 0.35);
  },
};

function bookcase(m, x, z, s, rnd) {
  m.color('#5a3824').box(x + s * 2.4, -7, z, 1, 46, 22);
  for (let y = -7; y < 38; y += 9) {
    m.color('#7a4c2e').box(x, y, z, 5, 0.8, 22);
    let k = -10.5;
    while (k < 9.6) {
      const t = 0.7 + rnd() * 1.1;
      const h = 5 + rnd() * 2.8;
      if (rnd() < 0.92) {
        m.color(COVERS[Math.floor(rnd() * COVERS.length)]).box(x, y + 0.8, z + k + t / 2, 3.6, h, t * 0.95);
        if (rnd() < 0.4) m.color('#e8c870').box(x, y + 0.8 + h * 0.7, z + k + t / 2, 3.64, 0.4, t * 0.96);
      }
      k += t;
    }
  }
  m.color('#7a4c2e').box(x, -7, z + 11.4, 5, 46, 0.8);
}

export function scenery(m, C, th, rnd) {
  const len = C.length;
  for (const s of [-1, 1]) for (let y = -24; y < len + 60; y += 23) bookcase(m, s * 24, -y, s, rnd);
  // A patterned carpet far below.
  for (let y = -20; y < len + 40; y += 10) m.color('#c98a4a').orientedBox(0, th.pitZ, -y, 6, 0.04, 6, Math.PI / 4).color('#8f3c44').orientedBox(0, th.pitZ + 0.04, -y, 3.6, 0.04, 3.6, Math.PI / 4);
  // Desk lamps shining over the course; crumpled notes, pawns.
  for (let y = 20; y < len; y += 46) {
    for (const s of [-1, 1]) {
      m.color('#2f5a4a').cylinder(s * 17.5, -6.5, -y, 1.8, 0.8, 12).cylinder(s * 17.5, -6, -y, 0.25, 22, 8);
      m.color('#3f7a62').cone(s * 16.5, 13.6, -y, 3, 3.4, 12);
      m.color('#fff0c0', { emissive: 1 }).sphere(s * 16.5, 13.6, -y, 1.1, 8, 5);
    }
  }
  beside(rnd, 26, len, 9, 18, (x, z, s, i) => {
    if (i % 2) m.color('#f7eeda').octa(x, -5.8, z, 0.9, 0.8);
    else m.color(i % 4 ? '#22242c' : '#f2e6cc').cylinder(x, -6.5, z, 0.8, 0.4, 10).cone(x, -6.2, z, 0.6, 2, 10).sphere(x, -4.2, z, 0.5, 8, 5);
  });
  // A globe and the night window behind the finish.
  const zg = -(len + 30);
  m.color('#5a3824').box(0, -7, zg - 10, 54, 60, 1);
  m.color('#26386a', { emissive: 0.6 }).box(0, 12, zg - 9.4, 26, 30, 0.4);
  m.color('#fff4c8', { emissive: 1 }).sphere(7, 34, zg - 9, 2.4, 12, 8);
  m.color('#7a4c2e').box(0, 12, zg - 9, 0.7, 30, 0.6).box(0, 26, zg - 9, 26, 0.7, 0.6);
  m.color('#6a4022').cylinder(-13, -7, zg, 3, 14, 10);
  m.color('#3a7aa8').sphere(-13, 12.5, zg, 5.6, 16, 10);
  m.color('#5aa05a');
  for (let i = 0; i < 9; i++) m.sphere(-13 + Math.cos(i * 1.4) * 3.6, 12.5 + Math.sin(i * 2.3) * 3, zg + 2 + Math.sin(i * 1.4) * 1.6, 1.7, 7, 5);
}
