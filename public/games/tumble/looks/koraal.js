// Koraalkloof: a reef in deep blue water, with a wreck at the end.
import { axle, bars, alongBars, beside, planks, rod, wheelSlab, armAngle } from './parts.js';

const REEF = ['#ff6f7a', '#ff9a4a', '#ffd25a', '#c86bd8', '#5ad8c0', '#ff8fc0'];

export const theme = {
  sky: ['#0b4a78', '#3fb4c8'], fog: ['#2a8fae', 45, 190],
  light: { dir: [-0.15, -1, -0.2], color: '#e0fbff', ambient: '#6fa0b4' },
  sun: null,
  clouds: null,
  pit: '#1a5f86', pitDeep: '#d8f6ff', pitZ: -9, stripe: '#d8f6ff', ripple: '#d8f6ff', noPillar: ['jellyfish', 'clam'],
  looks: {
    start: ['#b8a06a', '#8a7448'], checkpoint: ['#d08a34', '#c47a1e'], finish: ['#ffffff', '#8a5c34'],
    floor: ['#b8a06a', '#8a7448'], seabed: ['#a08c5c', '#9c8250'], current: ['#3f7ea4', '#2f6c94'], coralwall: ['#ff8a7a', '#d85a5c'],
    jellyfish: ['#ff9ad8', '#c85aa8'], clam: ['#e8d0e8', '#a884b4'], wreck: ['#8a6a4a', '#54402e'],
  },
  bars: { starfish: '#ff8a3a', seamine: '#3a4250', propeller: '#c89a4a', sweeper: '#ff8a3a', post: '#54402e' },
};

export const boxes = {
  seabed(m, g) {
    m.color('#3f9a5a');
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? -1 : 1;
      m.cone(g.ox + s * (g.w / 2 + 0.3 + g.rnd() * 0.5), g.oy - 0.6, g.oz + (g.rnd() - 0.5) * g.d, 0.2, 1.4 + g.rnd() * 1.4, 4);
    }
  },
  coralwall(m, g) {
    for (let z = -g.d / 2 + 0.5; z < g.d / 2; z += 1.1) m.color(REEF[Math.floor(g.rnd() * 6)]).sphere(g.ox, g.oy - 0.1 - g.rnd() * 0.4, g.oz + z, 0.5 + g.rnd() * 0.4, 6, 4);
  },
  jellyfish(m, g) {
    m.color('#ffc4ea', { emissive: 0.4 }).sphere(g.ox, g.oy - 1.05, g.oz, 1.12, 10, 5);
    m.color('#ffe0f4', { emissive: 0.5 }).box(g.ox, g.oy, g.oz, g.w * 0.7, 0.05, g.d * 0.6);
    m.color('#ff9ad8', { emissive: 0.3 });
    for (let i = 0; i < 8; i++) m.box(g.ox + (g.rnd() - 0.5) * g.w * 0.8, g.oy - g.th - 2.6, g.oz + (g.rnd() - 0.5) * g.d * 0.8, 0.12, 2.6, 0.12);
  },
  clam(m, g) {
    m.color('#a884b4');
    for (let x = -g.w / 2 + 0.4; x < g.w / 2; x += 0.8) m.box(g.ox + x, g.oy, g.oz, 0.14, 0.04, g.d * 0.94);
    m.color('#ffffff', { emissive: 0.4 }).sphere(g.ox, g.oy - g.th - 0.2, g.oz + g.d * 0.3, 0.5, 8, 6);
  },
  wreck(m, g) {
    planks(m, g, '#54402e', 1);
    m.color('#3f7a5a');
    for (let i = 0; i < 10; i++) m.box(g.ox + (g.rnd() - 0.5) * g.w * 0.9, g.oy, g.oz + (g.rnd() - 0.5) * g.d * 0.9, 0.8 + g.rnd(), 0.05, 0.6 + g.rnd());
    m.color('#54402e').box(g.ox, g.oy - g.th - 6, g.oz, g.w * 0.92, 6, g.d);
  },
};

export const hazards = {
  starfish(m, h, col) {
    bars(m, h, col);
    for (const t of [0.25, 0.5, 0.75, 0.95]) alongBars(h, t, (x, z) => m.color('#ffd25a').sphere(x, h.zh, z, 0.2, 6, 4));
    axle(m, h, col, '#ffd25a');
  },
  seamine(m, h, col) {
    rod(m, h, '#6a7280', 0.2);
    m.color(col).sphere(0, -h.L, 0, h.r * 0.9, 10, 7);
    m.color('#e8384f', { emissive: 0.5 });
    for (let i = 0; i < 8; i++) m.sphere(Math.cos(i * 0.785) * h.r, -h.L + Math.sin(i * 2.1) * 0.5, Math.sin(i * 0.785) * h.r, 0.18, 6, 4);
  },
  propeller(m, h, col, theme) {
    for (let a = 0; a < h.arms; a++) {
      const ang = armAngle(h, a);
      m.color(col);
      wheelSlab(m, ang, -h.L, h.L, h.r * 0.5, h.w * 0.5);
      wheelSlab(m, ang, -h.L, -h.L * 0.35, h.r, h.w);
      wheelSlab(m, ang, h.L * 0.35, h.L, h.r, h.w);
    }
    m.color('#e0c070').wheel(0, 0, 0, 1, h.w * 2 + 0.8, 12, theme.bars.post);
  },
};

function coral(m, x, y, z, c, rnd) {
  m.color(c);
  const n = 3 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const h = 1.5 + rnd() * 3.5;
    const dx = (rnd() - 0.5) * 2.4;
    const dz = (rnd() - 0.5) * 2.4;
    m.cylinder(x + dx, y, z + dz, 0.3 + rnd() * 0.25, h, 6).sphere(x + dx, y + h, z + dz, 0.5 + rnd() * 0.3, 6, 4);
  }
}

function fish(m, x, y, z, s, c, k) {
  m.color(c).octa(x, y, z, 0.9 * k, 0.55 * k);
  m.face([[x - s * 0.7 * k, y, z], [x - s * 1.6 * k, y + 0.6 * k, z], [x - s * 1.6 * k, y - 0.6 * k, z]], [0, 0, 1]);
  m.face([[x - s * 0.7 * k, y, z], [x - s * 1.6 * k, y + 0.6 * k, z], [x - s * 1.6 * k, y - 0.6 * k, z]], [0, 0, -1]);
  m.color('#0b2a3a').sphere(x + s * 0.5 * k, y + 0.12 * k, z + 0.32 * k, 0.09 * k, 4, 3);
}

export function scenery(m, C, th, rnd) {
  const len = C.length;
  // The walls of the trench.
  for (let y = -30; y < len + 60; y += 10) {
    for (const s of [-1, 1]) m.color(rnd() < 0.5 ? '#2f6a7e' : '#265a70').octa(s * (34 + rnd() * 12), -4 + rnd() * 4, -y, 10 + rnd() * 5, 9 + rnd() * 9);
  }
  beside(rnd, 70, len, 13, 30, (x, z, s, i) => coral(m, x, th.pitZ, z, REEF[i % 6], rnd));
  // Kelp up from the bottom.
  beside(rnd, 40, len, 18, 40, (x, z) => {
    const h = 10 + rnd() * 14;
    m.color('#2f8a5a').box(x, th.pitZ, z, 0.4, h, 0.15);
    for (let y = 1; y < h; y += 1.6) m.orientedBox(x + (y % 3.2 < 1.6 ? 0.8 : -0.8), th.pitZ + y, z, 1.5, 0.35, 0.12, 0.3);
  });
  // Fish in schools, bubbles.
  for (let i = 0; i < 11; i++) {
    const s = i % 2 ? -1 : 1;
    const x = s * (12 + rnd() * 14);
    const y = 1 + rnd() * 10;
    const z = -rnd() * len;
    for (let k = 0; k < 6; k++) fish(m, x + rnd() * 5, y + rnd() * 3, z + rnd() * 5, -s, REEF[i % 6], 0.7 + rnd() * 0.5);
  }
  m.color('#d8f6ff', { emissive: 0.6 });
  beside(rnd, 90, len, 8, 26, (x, z) => m.octa(x, th.pitZ + rnd() * 24, z, 0.12 + rnd() * 0.2));
  // A whale passing by, and the bow of the wreck behind the finish.
  const wz = -len * 0.55;
  m.color('#3f6f94').sphere(-34, 14, wz, 7, 12, 7).sphere(-34, 14.4, wz + 8, 5, 10, 6).sphere(-34, 15, wz + 14, 2.6, 8, 5).orientedBox(-34, 15.4, wz + 18, 9, 0.6, 2.6, 0);
  m.color('#cfe6ee').sphere(-34, 12.2, wz - 1, 5.8, 10, 6);
  m.color('#0b2a3a').sphere(-28.4, 14, wz - 4, 0.5, 6, 4);
  const zb = -(len + 20);
  m.color('#54402e').box(0, th.pitZ, zb, 14, 18, 16).box(0, 9, zb - 5, 14, 4, 6);
  m.color('#6a5038').cylinder(0, 8, zb + 2, 0.6, 18, 8).box(0, 20, zb + 2, 12, 0.5, 0.5);
}
