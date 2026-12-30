// Poldermarathon: green fields, ditches, tulips, mills and a wide sky.
import { axle, bars, beside, planks, rod, wheelSlab, armAngle } from './parts.js';

const TULIPS = ['#e8384f', '#ffd23e', '#ff7ab0', '#f7f2ea', '#8a4ab8', '#ff8f3e'];

export const theme = {
  sky: ['#5aa6de', '#e6f0f2'], fog: ['#dce9ea', 110, 320],
  light: { dir: [-0.5, -1, -0.3], color: '#fff8e6', ambient: '#94a4a8' },
  sun: { dir: [-0.45, 0.4, -0.8], radius: 0.045, top: '#fffdf0', bottom: '#fff0c0' },
  clouds: { count: 26, color: '#ffffff', shade: '#c8d4de', seed: 96 },
  pit: '#4a90a8', pitDeep: '#d8f0f4', pitZ: -4, ripple: '#e8ffe0', noPillar: ['post', 'ferry'],
  looks: {
    start: ['#ff8f3e', '#b85a1e'], checkpoint: ['#3e7bd8', '#2a529a'], finish: ['#ffffff', '#b8383a'],
    floor: ['#b86a4c', '#7a5a3a'], path: ['#b86a4c', '#6a7a3a'], tulips: ['#4f9a42', '#6a5a3a'], cow: ['#ffffff', '#ffffff'],
    post: ['#a8875a', '#6a5236'], ferry: ['#e8e0cc', '#2f6a8a'], canal: ['#9fd0e6', '#5f93ac'], quay: ['#a85a44', '#7a4232'],
    bridgeleaf: ['#c9a066', '#f4f4ee'], market: ['#b0a89a', '#7c7468'], hay: ['#e8c455', '#b8923a'], dyke: ['#6aa84a', '#4f8038'],
  },
  bars: { mill: '#7a4a2a', skate: '#d8452f', cheese: '#ffc83a', sweeper: '#d8452f', post: '#f4f4ee' },
};

export const boxes = {
  path(m, g) {
    // Bricks: the Dutch cycle path.
    planks(m, g, '#94503a', 1, 0.05);
    m.color('#f4f4ee');
    for (let z = -g.d / 2 + 1; z < g.d / 2; z += 4) m.box(g.ox, g.oy, g.oz + z, 0.22, 0.035, 1.8);
  },
  tulips(m, g) {
    let i = 0;
    for (let z = -g.d / 2 + 0.3; z < g.d / 2; z += 0.55, i++) m.color(TULIPS[Math.floor(i / 9) % 6]).octa(g.ox + (g.rnd() - 0.5) * 0.4, g.oy + 0.25, g.oz + z, 0.24, 0.34);
  },
  cow(m, g) {
    m.color('#2a2628');
    for (let i = 0; i < 4; i++) m.box(g.ox + (g.rnd() - 0.5) * g.w * 0.7, g.oy - 0.75 + g.rnd() * 0.2, g.oz, 0.55 + g.rnd() * 0.5, 0.57, g.d + 0.04);
    // Legs instead of a box down to the ground would let you see under it: paint them on.
    m.color('#3f6a34').box(g.ox, g.oy - g.th, g.oz, g.w * 0.62, 0.55, g.d + 0.05);
    for (const s of [-1, 1]) {
      // A head on both ends: it walks to and fro.
      m.color('#ffffff').box(g.ox + s * (g.w / 2 + 0.3), g.oy - 0.55, g.oz, 0.7, 0.7, 0.75);
      m.color('#ffb0a8').box(g.ox + s * (g.w / 2 + 0.68), g.oy - 0.55, g.oz, 0.14, 0.35, 0.6);
    }
  },
  post(m, g) {
    planks(m, g, '#6a5236', 0.9);
    m.color('#6a5236');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.cylinder(g.ox + sx * g.w * 0.36, g.oy - g.th - 4, g.oz + sz * g.d * 0.34, 0.25, 4, 6);
  },
  ferry(m, g) {
    planks(m, g, '#b8b09c', 1);
    m.color('#ffffff').box(g.ox, g.oy - g.th * 0.4, g.oz, g.w + 0.1, 0.2, g.d + 0.1);
    m.color('#ff8f3e').box(g.ox, g.oy, g.oz - g.d / 2 + 0.2, g.w * 0.9, 0.03, 0.25).box(g.ox, g.oy, g.oz + g.d / 2 - 0.2, g.w * 0.9, 0.03, 0.25);
  },
  canal(m, g) {
    m.color('#ffffff', { emissive: 0.3 });
    for (let i = 0; i < 34; i++) m.orientedBox(g.ox + (g.rnd() - 0.5) * g.w * 0.85, g.oy, g.oz + (g.rnd() - 0.5) * g.d * 0.95, 1.2 + g.rnd() * 2.4, 0.02, 0.07, 1.2 + g.rnd() * 0.7);
  },
  quay: (m, g) => m.color('#e8e0d0').box(g.ox, g.oy - 0.02, g.oz, g.w + 0.16, 0.12, g.d),
  bridgeleaf(m, g) {
    planks(m, g, '#94703e', 0.9);
    m.color('#f4f4ee').box(g.ox - g.w / 2 + 0.12, g.oy, g.oz, 0.24, 0.08, g.d).box(g.ox + g.w / 2 - 0.12, g.oy, g.oz, 0.24, 0.08, g.d);
  },
  market(m, g) {
    planks(m, g, '#968e80', 1.4, 0.06);
    m.color('#968e80');
    for (let x = -g.w / 2 + 1; x < g.w / 2; x += 1.4) m.box(g.ox + x, g.oy, g.oz, 0.06, 0.03, g.d);
  },
  hay(m, g) {
    m.color('#c8a03e');
    for (let i = 0; i < 16; i++) m.orientedBox(g.ox + (g.rnd() - 0.5) * g.w * 0.85, g.oy, g.oz + (g.rnd() - 0.5) * g.d * 0.85, 0.9, 0.03, 0.08, g.rnd() * 3);
    m.color('#d8452f').box(g.ox - g.w * 0.25, g.oy - g.th, g.oz, 0.1, g.th + 0.04, g.d + 0.04).box(g.ox + g.w * 0.25, g.oy - g.th, g.oz, 0.1, g.th + 0.04, g.d + 0.04);
  },
  dyke(m, g) {
    m.color('#8cc45a');
    for (let i = 0; i < 40; i++) m.cone(g.ox + (g.rnd() - 0.5) * g.w * 0.95, g.oy, g.oz + (g.rnd() - 0.5) * g.d * 0.95, 0.12, 0.3, 4);
    // Windsock on the side the wind comes from.
    const s = Math.sign(g.b.cvx);
    m.color('#f4f4ee').box(g.ox - s * (g.w / 2 + 0.3), g.oy - 0.6, g.oz, 0.14, 4.4, 0.14);
    for (let i = 0; i < 4; i++) m.color(i % 2 ? '#ffffff' : '#ff6a2e').box(g.ox - s * (g.w / 2 + 0.3) + s * (0.4 + i * 0.6), g.oy + 3.1, g.oz, 0.6, 0.7 - i * 0.1, 0.7 - i * 0.1);
  },
};

export const hazards = {
  mill(m, h, col, theme) {
    for (let a = 0; a < h.arms; a++) {
      const ang = armAngle(h, a);
      m.color(col);
      wheelSlab(m, ang, -h.L, h.L, 0.14, h.w * 0.8);
      m.color('#f7f0dc');
      wheelSlab(m, ang, -h.L, -1.3, h.r, h.w * 0.3);
      wheelSlab(m, ang, 1.3, h.L, h.r, h.w * 0.3);
      m.color(col);
      for (let t = 1.6; t < h.L; t += 0.8) for (const s of [-1, 1]) wheelSlab(m, ang, s * t - 0.05, s * t + 0.05, h.r, h.w * 0.4);
    }
    m.color('#d8452f').wheel(0, 0, 0, 0.9, h.w * 2 + 0.6, 12, theme.bars.post);
  },
  skate(m, h, col) {
    // A turnstile painted red, white and blue.
    bars(m, h, col, '#ffffff');
    m.color('#2a529a');
    for (let a = 0; a < h.arms; a++) m.orientedBox(0, 0, 0, h.L * 2 + 0.03, h.zh * 0.32, h.r * 2 + 0.03, armAngle(h, a));
    axle(m, h, '#f4f4ee', '#ff8f3e');
  },
  cheese(m, h, col) {
    rod(m, h, '#6a5236', 0.16);
    m.color(col).wheel(0, -h.L, 0, h.r, h.w * 1.8, 18, '#ffe08a');
    m.color('#d8452f').wheel(0, -h.L, 0, h.r + 0.03, h.w * 0.5, 18);
  },
};

function windmill(m, x, y, z, k, a0) {
  m.color('#7a4a34').cylinder(x, y, z, 3.4 * k, 5 * k, 8);
  m.color('#4a5a4a').cylinder(x, y + 5 * k, z, 2.7 * k, 6 * k, 8);
  m.color('#f4f4ee').cylinder(x, y + 5 * k, z, 4 * k, 0.3, 10);
  m.color('#3a3f3a').cone(x, y + 11 * k, z, 3 * k, 2.6 * k, 8);
  const cx = x;
  const cy = y + 11 * k;
  const cz = z + 3.2 * k;
  for (let i = 0; i < 4; i++) {
    const a = a0 + (i / 4) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const p = (t, n) => [cx + (t * c - n * s) * k, cy + (t * s + n * c) * k, cz];
    m.color('#7a4a2a').face([p(0, -0.2), p(9, -0.2), p(9, 0.2), p(0, 0.2)], [0, 0, 1]);
    m.color('#f7f0dc').face([p(1.8, 0.2), p(9, 0.2), p(9, 1.6), p(1.8, 1.6)], [0, 0, 1]);
  }
}

export function scenery(m, C, th, rnd) {
  const len = C.length;
  // Strips of land with ditches between them; tulip fields in rows.
  for (let y = -60; y < len + 100; y += 34) {
    for (const s of [-1, 1]) {
      const tulips = rnd() < 0.4;
      m.color('#5a8038').box(s * 66, -5, -(y + 15), 98, 1.6, 31, { top: rnd() < 0.5 ? '#649c44' : '#588e3c' });
      if (tulips) for (let i = 0; i < 9; i++) m.color(TULIPS[i % 6]).box(s * 46, -3.4, -(y + 3 + i * 2.8), 48, 0.5, 1.5);
      else {
        // Cows and pollard willows.
        for (let i = 0; i < 3; i++) {
          const x = s * (22 + rnd() * 36);
          const z = -(y + 4 + rnd() * 22);
          m.color('#ffffff').box(x, -2.6, z, 2.4, 1.2, 1).color('#2a2628').box(x + 0.3, -2.4, z, 0.9, 1.02, 1.04).box(x + 1.5, -2, z, 0.7, 0.7, 0.7);
          m.box(x - 0.9, -3.4, z, 0.25, 0.8, 0.8).box(x + 0.9, -3.4, z, 0.25, 0.8, 0.8);
        }
      }
      for (let i = 0; i < 2; i++) {
        const x = s * (19.5 + i * 22 + rnd() * 5);
        const z = -(y + rnd() * 28);
        m.color('#7a6248').cylinder(x, -3.4, z, 0.6, 3, 7);
        m.color('#7fae5a').sphere(x, 0.8, z, 1.9, 8, 5);
      }
    }
  }
  // Mills, farms and a church on the horizon.
  for (let i = 0; i < 9; i++) windmill(m, (i % 2 ? -1 : 1) * (30 + rnd() * 26), -3.4, -(10 + i * (len / 8.5)), 1.1 + rnd() * 0.5, rnd() * 1.5);
  for (let i = 0; i < 7; i++) {
    const s = i % 2 ? 1 : -1;
    const x = s * (52 + rnd() * 16);
    const z = -(30 + i * (len / 7));
    m.color('#a8503c').box(x, -3.4, z, 9, 5, 14);
    m.color('#5a4a3e').face([[x - 5, 1.6, z - 7.4], [x - 5, 1.6, z + 7.4], [x, 8, z + 7.4], [x, 8, z - 7.4]], [-1, 1, 0]).face([[x + 5, 1.6, z - 7.4], [x + 5, 1.6, z + 7.4], [x, 8, z + 7.4], [x, 8, z - 7.4]], [1, 1, 0]);
    m.color('#a8503c').face([[x - 4.5, 1.6, z + 7], [x + 4.5, 1.6, z + 7], [x, 7.6, z + 7]], [0, 0, 1]);
  }
  const zc = -(len + 70);
  m.color('#a8503c').box(0, -3.4, zc, 10, 26, 10).box(0, -3.4, zc - 16, 14, 12, 24);
  m.color('#4a5560').cone(0, 22.6, zc, 7, 22, 8);
  m.color('#e0b040').sphere(0, 45, zc, 0.8, 8, 5);
}
