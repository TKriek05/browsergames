// Zandstormwoestijn: dunes, pyramids and dust in the air.
import { beside, planks, rod } from './parts.js';

export const theme = {
  sky: ['#6fb4dc', '#f6dca4'], fog: ['#ecd09a', 60, 210],
  light: { dir: [-0.3, -1, -0.45], color: '#fff0cc', ambient: '#a8987c' },
  sun: { dir: [-0.3, 0.55, -0.75], radius: 0.065, top: '#fffbe0', bottom: '#fff0b0' },
  clouds: null,
  pit: '#b98f50', pitDeep: '#d0a45c', pitZ: -6.5, ripple: '#fff2cc', stripe: '#b98a48', noPillar: ['carpet'],
  looks: {
    start: ['#d98a4a', '#a45f2c'], checkpoint: ['#2a8a88', '#1f6f70'], finish: ['#ffffff', '#a45f2c'],
    floor: ['#cf9a56', '#a4743a'], dune: ['#cf9a56', '#a4743a'], quicksand: ['#a87a44', '#7c5630'], fallen: ['#e8d2a0', '#c4a468'],
    pyramid: ['#e0c284', '#b4935a'], tomb: ['#b89a6a', '#8a6e46'], tombwall: ['#d8b878', '#c49e60'], carpet: ['#b8304a', '#e0b040'],
  },
  bars: { blade: '#c8ccd4', sweeper: '#8a6e46', post: '#7c5630' },
};

const GLYPHS = ['#2f6f9a', '#b8483a', '#3a7a5a', '#2a2420'];
function glyphs(m, g, face) {
  for (let z = -g.d / 2 + 0.8; z < g.d / 2; z += 1.3) {
    m.color(GLYPHS[Math.floor(g.rnd() * 4)]).box(g.ox + face * (g.w / 2 + 0.02), g.oy - 1.5 + g.rnd() * 0.3, g.oz + z, 0.03, 0.5 + g.rnd() * 0.5, 0.35);
  }
}

export const boxes = {
  dune(m, g) {
    m.color('#deae6a');
    for (let z = -g.d / 2 + 1; z < g.d / 2; z += 1.7) m.orientedBox(g.ox + (g.rnd() - 0.5) * 2, g.oy, g.oz + z, g.w * 0.7, 0.02, 0.18, 0.12);
    // Flags show the way the wind blows.
    const s = Math.sign(g.b.cvx);
    for (const z of [-g.d / 2 + 0.4, g.d / 2 - 0.4]) {
      m.color('#7c5630').box(g.ox - s * (g.w / 2 + 0.2), g.oy - 0.4, g.oz + z, 0.14, 3.6, 0.14);
      m.color('#d8452f').box(g.ox - s * (g.w / 2 + 0.2) + s * 1, g.oy + 2.3, g.oz + z, 2, 0.8, 0.06);
    }
  },
  fallen(m, g) {
    m.color('#c4a468').box(g.ox, g.oy - g.th * 0.5, g.oz, g.w + 0.04, 0.14, g.d + 0.04);
    for (let x = -g.w / 2 + 0.7; x < g.w / 2 - 0.3; x += 1.1) m.color(GLYPHS[Math.floor(g.rnd() * 4)]).box(g.ox + x, g.oy - 1.1, g.oz, 0.4, 0.7, g.d + 0.05);
  },
  pyramid: (m, g) => planks(m, g, '#b4935a', g.d, 0.12),
  tomb(m, g) {
    planks(m, g, '#8a6e46', 2.6);
    m.color('#2f6f9a').box(g.ox, g.oy, g.oz, 0.5, 0.03, g.d);
  },
  tombwall(m, g) {
    glyphs(m, g, g.ox < 0 ? 1 : -1);
    m.color('#ffb84a', { emissive: 1 });
    for (let z = -g.d / 2 + 3; z < g.d / 2; z += 7) m.cone(g.ox, g.oy, g.oz + z, 0.25, 0.8, 6);
  },
  carpet(m, g) {
    m.color('#e0b040').box(g.ox, g.oy, g.oz, g.w * 0.86, 0.03, g.d * 0.82);
    m.color('#b8304a').box(g.ox, g.oy + 0.03, g.oz, g.w * 0.74, 0.02, g.d * 0.68);
    m.color('#2f6f9a').orientedBox(g.ox, g.oy + 0.05, g.oz, g.w * 0.3, 0.02, g.w * 0.3, Math.PI / 4);
    m.color('#f2e2b0');
    for (let x = -g.w / 2 + 0.2; x < g.w / 2; x += 0.4) for (const s of [-1, 1]) m.box(g.ox + x, g.oy - 0.3, g.oz + s * (g.d / 2 + 0.15), 0.1, 0.1, 0.3);
  },
};

export const hazards = {
  blade(m, h, col) {
    rod(m, h, '#7c5630', 0.24);
    // A half-moon blade.
    const n = 10;
    for (const z of [h.w * 0.5, -h.w * 0.5]) {
      for (let i = 0; i < n; i++) {
        const a = Math.PI + (i / n) * Math.PI;
        const b = Math.PI + ((i + 1) / n) * Math.PI;
        const p = (t, q) => [Math.cos(t) * q * 1.35, -h.L + 0.4 + Math.sin(t) * q * 1.25, z];
        m.color(col).face([[0, -h.L + 0.5, z], p(a, h.r), p(b, h.r)], [0, 0, z]);
        m.color('#ffffff').face([p(a, h.r), p(b, h.r), p(b, h.r * 1.12), p(a, h.r * 1.12)], [0, 0, z]);
      }
    }
    m.color('#e0b040').box(0, -h.L + 0.3, 0, 2.8, 0.3, h.w * 1.3);
  },
};

function pyramid(m, x, z, r, h) {
  m.color('#b98f4e').cone(x, -8, z, r, h, 4);
  m.color('#f6e2a8').cone(x, -8 + h * 0.86, z, r * 0.142, h * 0.142, 4);
}

export function scenery(m, C, th, rnd) {
  const len = C.length;
  // Dunes: wide flat cones.
  beside(rnd, 46, len, 20, 90, (x, z) => m.color(rnd() < 0.5 ? '#c39a5a' : '#b88e4e').cone(x, -7, z, 9 + rnd() * 16, 2.5 + rnd() * 5, 12));
  pyramid(m, -70, -len * 0.45, 36, 40);
  pyramid(m, 78, -len * 0.7, 44, 50);
  pyramid(m, -48, -(len + 50), 24, 27);
  // Cacti and bones.
  beside(rnd, 26, len, 14, 34, (x, z, s, i) => {
    if (i % 5 === 0) {
      m.color('#f6eeda');
      for (let k = 0; k < 4; k++) m.box(x, -6.6, z + k * 0.9, 2.2 - k * 0.3, 0.2, 0.2).box(x - 1.1 + k * 0.15, -6.6, z + k * 0.9, 0.2, 1.5 - k * 0.2, 0.2);
      return;
    }
    const h = 3 + rnd() * 3;
    m.color('#4f8a4a').cylinder(x, -6.6, z, 0.5, h, 7).box(x + 0.9, -6.6 + h * 0.45, z, 1.4, 0.45, 0.45).box(x + 1.5, -6.6 + h * 0.45, z, 0.45, 1.6, 0.45);
  });
  // An oasis on the right.
  m.color('#3aa4b0').cylinder(30, -6.7, -len * 0.3, 8, 0.3, 16);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    const x = 30 + Math.cos(a) * 9;
    const z = -len * 0.3 + Math.sin(a) * 9;
    m.color('#9a7648').cylinder(x, -7, z, 0.35, 7, 6);
    m.color('#4f9a42');
    for (let k = 0; k < 6; k++) m.orientedBox(x + Math.cos(k) * 1.4, 0, z - Math.sin(k) * 1.4, 3, 0.15, 0.8, k);
  }
  // Two seated statues behind the finish.
  const zs = -(len + 22);
  for (const s of [-1, 1]) {
    const x = s * 14;
    m.color('#d8b878').box(x, -7, zs, 8, 7, 9).box(x, 0, zs - 2, 6.4, 9, 4.4).box(x, 0, zs + 2.4, 6.4, 3, 5);
    m.color('#2f6f9a').box(x, 9, zs - 2, 5, 5, 4.4);
    m.color('#e8c88a').box(x, 9.4, zs - 0.2, 3, 3.8, 2.4);
    m.color('#2a2420').box(x - 0.7, 11.4, zs + 1.05, 0.7, 0.3, 0.06).box(x + 0.7, 11.4, zs + 1.05, 0.7, 0.3, 0.06);
  }
}
