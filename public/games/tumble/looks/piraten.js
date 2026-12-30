// Piratenbaai: ships and palm islands in a turquoise bay.
import { axle, beside, planks, rim, rod, wheelArms } from './parts.js';

export const theme = {
  sky: ['#4fa9dd', '#fbeccb'], fog: ['#dcecdf', 100, 290],
  light: { dir: [-0.5, -1, -0.25], color: '#fff3d6', ambient: '#8fa2ac' },
  sun: { dir: [0.45, 0.3, -0.8], radius: 0.06, top: '#fff8d8', bottom: '#ffcf7a' },
  clouds: { count: 9, color: '#ffffff', shade: '#dfe6e2', seed: 52 },
  pit: '#22a0a8', pitDeep: '#157a86', pitZ: -5,
  looks: {
    start: ['#c4a868', '#b89a5c'], checkpoint: ['#d8453a', '#8f2a24'], finish: ['#c4a868', '#b89a5c'],
    floor: ['#a9743f', '#6e4726'], gangplank: ['#b98a52', '#7a5430'], shipdeck: ['#b07a44', '#5f3a20'], shipstep: ['#a06c3a', '#5f3a20'],
    crates: ['#c9985a', '#94683a'], barrel: ['#9c6234', '#5e3a20'], raft: ['#b98a52', '#7a5430'],
  },
  bars: { boom: '#7a4e2a', anchor: '#434a56', shipwheel: '#8a5528', sweeper: '#7a4e2a', post: '#5f3a20' },
};

export const boxes = {
  gangplank: (m, g) => planks(m, g, '#7a5430', 1),
  shipstep: (m, g) => planks(m, g, '#5f3a20', 1.3),
  shipdeck(m, g) {
    m.color('#8a5c30');
    for (let x = -g.w / 2 + 1; x < g.w / 2; x += 1) m.box(g.ox + x, g.oy, g.oz, 0.06, 0.03, g.d);
    // The hull below, wider than deep, with a white line and gun ports.
    m.color('#5f3a20').box(g.ox, g.oy - g.th - 3.4, g.oz, g.w + 0.8, 3.4, g.d + 0.2);
    m.color('#f2e6c8').box(g.ox, g.oy - g.th - 1, g.oz, g.w + 0.9, 0.35, g.d + 0.24);
    m.color('#22242c');
    for (let z = -g.d / 2 + 3; z < g.d / 2; z += 4) m.box(g.ox, g.oy - g.th - 2.4, g.oz + z, g.w + 0.92, 0.9, 1);
  },
  crates(m, g) {
    m.color('#6e4a28');
    for (let i = 0; i < 4; i++) m.box(g.ox - g.w / 2 + (g.w / 3) * i, g.oy - g.th, g.oz, 0.16, g.th + 0.03, g.d + 0.06);
    m.box(g.ox, g.oy - g.th / 2, g.oz, g.w + 0.06, 0.16, g.d + 0.06);
  },
  barrel(m, g) {
    planks(m, g, '#5e3a20', 0.8);
    m.color('#3a3f48').box(g.ox - g.w * 0.3, g.oy, g.oz, 0.25, 0.05, g.d).box(g.ox + g.w * 0.3, g.oy, g.oz, 0.25, 0.05, g.d);
    m.color('#9c6234').wheel(g.ox, g.oy - g.th - 0.1, g.oz, g.w * 0.33, g.d * 0.94, 12, '#c98a50');
  },
  raft(m, g) {
    planks(m, g, '#7a5430', 1.6, 0.16);
    m.color('#e6d6a8').box(g.ox - g.w * 0.3, g.oy, g.oz, 0.2, 0.06, g.d).box(g.ox + g.w * 0.3, g.oy, g.oz, 0.2, 0.06, g.d);
  },
};

export const hazards = {
  boom(m, h, col) {
    m.color(col).orientedBox(0, 0, 0, h.L * 2, h.zh * 0.7, h.r * 1.7, 0);
    // A rolled-up sail on the boom.
    m.color('#f2e6c8').orientedBox(0, h.zh * 0.45, 0, h.L * 1.86, h.zh * 0.55, h.r * 2, 0);
    m.color('#d8453a');
    for (const s of [-1, 1]) for (const t of [0.35, 0.65, 0.92]) m.box(s * h.L * t, 0, 0, 0.16, h.zh + 0.03, h.r * 2 + 0.05);
    axle(m, h, '#5f3a20');
    m.color('#5f3a20').cylinder(0, h.post - h.z0, 0, 0.34, 8, 8);
    m.color('#22242c').box(1.3, h.post - h.z0 + 6.2, 0, 2.6, 1.6, 0.06);
    m.color('#ffffff').sphere(1.3, h.post - h.z0 + 7.1, 0, 0.42, 8, 5);
  },
  anchor(m, h, col) {
    rod(m, h, '#8a909c', 0.18);
    m.color(col).box(0, -h.L - 0.9, 0, 0.45, 2.6, h.w * 1.4);
    m.box(0, -h.L + 0.9, 0, 1.6, 0.3, h.w * 1.4);
    m.box(0, -h.L - 1.1, 0, 2, 0.45, h.w * 1.4);
    m.cone(-1, -h.L - 0.9, 0, 0.4, 1, 5).cone(1, -h.L - 0.9, 0, 0.4, 1, 5);
  },
  shipwheel(m, h, col, theme) {
    wheelArms(m, h, col);
    m.color('#b07a44');
    rim(m, h.L * 0.72, 0.4, h.w * 0.8);
    m.color('#e0b040').wheel(0, 0, 0, 0.9, h.w * 2 + 0.4, 12, theme.bars.post);
  },
};

function palm(m, x, y, z, h) {
  m.color('#9a7648').cylinder(x, y, z, 0.4, h, 6);
  m.color('#4f9a42');
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    m.orientedBox(x + Math.cos(a) * 1.7, y + h - 0.4 + (i % 2) * 0.3, z - Math.sin(a) * 1.7, 3.6, 0.16, 0.9, a);
  }
}

function ship(m, x, y, z, s) {
  m.color('#6e4726').box(x, y, z, 7, 4, 18, { top: '#b07a44' }).box(x, y + 4, z + 7, 7, 2.4, 4, { top: '#b07a44' });
  m.color('#f2e6c8').box(x, y + 2.6, z, 7.1, 0.4, 18.1);
  for (const dz of [-4, 3]) {
    m.color('#5f3a20').cylinder(x, y + 4, z + dz, 0.35, 15, 7);
    m.color(s > 0 ? '#f7f0dc' : '#d8453a').box(x, y + 8, z + dz + 0.4, 8, 4, 0.2).box(x, y + 13, z + dz + 0.4, 6, 3.4, 0.2);
  }
}

export function scenery(m, C, th, rnd) {
  const len = C.length;
  beside(rnd, 18, len, 26, 70, (x, z) => {
    const r = 6 + rnd() * 6;
    m.color('#c8ac6c').cone(x, th.pitZ, z, r, 2.6, 12);
    m.color('#6aa84a').cone(x, th.pitZ + 1, z, r * 0.55, 2.4, 9);
    for (let i = 0; i < 3; i++) palm(m, x + (rnd() - 0.5) * r * 0.7, th.pitZ + 1.6, z + (rnd() - 0.5) * r * 0.7, 6 + rnd() * 4);
  });
  for (let i = 0; i < 5; i++) ship(m, (i % 2 ? -1 : 1) * (23 + rnd() * 8), th.pitZ - 0.6, -(20 + i * 34), i % 2 ? -1 : 1);
  // Rocks and foam in the bay.
  beside(rnd, 40, len, 10, 24, (x, z, s, i) => {
    if (i % 3) m.color('#d6f4ee').box(x, th.pitZ + 0.02, z, 2 + rnd() * 3, 0.04, 0.3);
    else m.color('#6d7470').octa(x, th.pitZ, z, 1 + rnd(), 1 + rnd() * 1.6);
  });
  // Treasure island: a chest behind the finish.
  const zt = -(len + 16);
  m.color('#c8ac6c').cone(0, th.pitZ, zt - 14, 40, 9, 18);
  m.color('#7a4e2a').box(0, 1, zt - 2, 5, 2.4, 3);
  m.color('#e0b040', { emissive: 0.4 }).box(0, 3.4, zt - 2, 4.4, 0.6, 2.4);
  m.color('#94683a').box(0, 4, zt - 3.4, 5, 2.4, 0.5);
  for (const x of [-12, -8, 9, 13]) palm(m, x, 0.5, zt - 6 - rnd() * 5, 8 + rnd() * 3);
}
