// Rammelrand scenery, part two: the window sill in the morning sun and the
// inside of a toy chest, plus the wind-up train and the curtain. Same
// conventions as sets.js (shapes only; the movement comes from the stage data).
import { MeshBuilder } from '../../js/gl/mesh.js';
import { lathe, bar } from './models.js';

const DEEP = 2.3; // half depth of what you stand on
const TAU = Math.PI * 2;
const BLOCK_COLORS = ['#d1495b', '#3d7fb8', '#e8b53a', '#58a05e', '#e07b39', '#8a5fb0'];

export const THEMES_EXTRA = {
  vensterbank: {
    sky: ['#5ba3de', '#d6ecf7'], fog: ['#cfe4ee', 70, 190],
    light: { dir: [-0.4, -1, -0.5], color: '#fff3d6', ambient: '#9fb0c0' },
    sun: { dir: [0.35, 0.28, -0.9], radius: 0.07, top: '#fffbe0', bottom: '#ffe28a' },
    clouds: { count: 10, color: '#ffffff', shade: '#cfdbe8', height: 0.36 }, dust: '#fff6cf', ink: '#243441',
  },
  speelkist: {
    sky: ['#2f2230', '#5a3d36'], fog: ['#4a3430', 40, 110],
    light: { dir: [0.3, -1, -0.55], color: '#ffd9a0', ambient: '#8b6c62' },
    dust: '#ffe2b0', ink: '#2a1b1d',
  },
};

// A floor of wooden boards with a rounded front lip (same build as the plank in sets.js).
function slab(m, x0, x1, top, bottom, color, edge) {
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const shades = [color, edge, color];
  for (let i = 0; i < 3; i++) m.color(shades[i]).box(cx, top - 0.42, -DEEP + (i + 0.5) * ((DEEP * 2) / 3), w, 0.42, (DEEP * 2) / 3 - 0.04);
  m.color(edge).box(cx, bottom, 0, w - 0.3, top - 0.42 - bottom, DEEP * 2 - 0.5);
  bar(m.color(color), [x0, top - 0.2, DEEP], [x1, top - 0.2, DEEP], 0.2, 8);
}

// A toy block with a pale square "letter" on its front.
function block(m, x, y, z, s, color, yaw = 0, h = s) {
  m.color(color).orientedBox(x, y, z, s, h, s, yaw);
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  m.color('#fbf1d8').orientedBox(x + sn * (s / 2 + 0.01), y + h * 0.3, z + c * (s / 2 + 0.01), s * 0.45, h * 0.4, 0.04, yaw);
}

// A curtain drape: pleats in z, hanging from (x, y) down over h, centred over w.
function drape(m, x, y, z, w, h, cols) {
  const n = 10;
  for (let i = 0; i < n; i++) {
    const x0 = x - w / 2 + (i / n) * w;
    const x1 = x - w / 2 + ((i + 1) / n) * w;
    const z0 = z + (i % 2 ? 0.16 : -0.16);
    const z1 = z + (i % 2 ? -0.16 : 0.16);
    m.color(cols[i % 2]);
    m.face([[x0, y, z0], [x1, y, z1], [x1, y - h, z1], [x0, y - h, z0]], [0, 0, 1]);
    m.face([[x0, y, z0], [x1, y, z1], [x1, y - h, z1], [x0, y - h, z0]], [0, 0, -1]);
    m.color('#c0674b').box((x0 + x1) / 2, y - h, (z0 + z1) / 2, x1 - x0, 0.5, 0.12); // hem
    m.color('#8a8f98').sphere((x0 + x1) / 2, y + 0.05, (z0 + z1) / 2, 0.11, 5, 4); // ring
  }
}

function potPlant(m, x, z, r, kind, rnd) {
  lathe(m.color('#c9663f'), x, 0, z, [[r * 0.6, 0], [r * 0.85, 0.15], [r, 1.0], [r * 1.12, 1.2], [r * 1.0, 1.35]], 12);
  m.color('#4a3326').cylinder(x, 1.3, z, r * 0.95, 0.06, 12);
  if (kind === 0) { // cactus
    lathe(m.color('#5d9a5a'), x, 1.3, z, [[r * 0.5, 0], [r * 0.55, 1.2], [r * 0.4, 1.9], [0, 2.1]], 8);
    bar(m, [x + r * 0.4, 2.0, z], [x + r * 0.95, 2.4, z], 0.18, 6);
    bar(m, [x + r * 0.95, 2.4, z], [x + r * 0.95, 3.0, z], 0.18, 6);
    m.color('#f3a6b8').sphere(x, 3.45 - 0.9, z + 0.3, 0.14, 6, 4);
  } else { // fern: a fan of leaves
    for (let i = 0; i < 9; i++) {
      const a = -1.3 + (i / 8) * 2.6;
      m.color(i % 2 ? '#4f9a58' : '#62ae5f');
      bar(m, [x, 1.3, z], [x + Math.sin(a) * r * 1.9, 1.3 + Math.cos(a) * 1.8 + rnd() * 0.5, z + (i % 3 - 1) * 0.3], 0.07, 4);
      m.sphere(x + Math.sin(a) * r * 1.9, 1.3 + Math.cos(a) * 1.8, z + (i % 3 - 1) * 0.3, 0.28, 6, 4);
    }
  }
}

export const SETS_EXTRA = {
  vensterbank(m, S, rnd) {
    const g = S.solids[0];
    // Wall around a big window opening (x ±17, y -2.4 … 20), outside is sky.
    const zw = -7;
    m.color('#efe4cf');
    m.box(-40, -60, zw, 46, 140, 1).box(40, -60, zw, 46, 140, 1).box(0, 21, zw, 34, 60, 1).box(0, -60, zw, 34, 57.6, 1);
    m.color('#d8cbb0').box(0, -2.4, zw + 0.4, 34, 0.5, 1.4); // inner sill step
    // Frame, mullions and the open casement on the right.
    m.color('#fbf7ec');
    for (const x of [-17.2, 17.2]) m.box(x, -2.4, zw + 0.3, 0.8, 22.6, 0.9);
    m.box(0, 20, zw + 0.3, 35, 0.8, 0.9).box(0, -2.4, zw + 0.3, 35, 0.5, 0.9);
    m.box(-5, -2.4, zw + 0.3, 0.5, 22.6, 0.7).box(0, 11, zw + 0.3, 35, 0.4, 0.7);
    for (const [a, b] of [[[17, -2.2, zw - 0.5], [17, 19.8, zw - 0.5]], [[17, -2.2, zw - 0.5], [11, -2.2, zw - 7]], [[17, 19.8, zw - 0.5], [11, 19.8, zw - 7]], [[11, -2.2, zw - 7], [11, 19.8, zw - 7]], [[14, 8.8, zw - 3.7], [14, 8.8, zw - 3.7]]]) {
      if (a[0] !== b[0] || a[1] !== b[1]) bar(m.color('#fbf7ec'), a, b, 0.22, 5);
    }
    m.color('#b9dcf0').face([[17, -2, zw - 0.5], [17, 19.6, zw - 0.5], [11, 19.6, zw - 7], [11, -2, zw - 7]], [-1, 0, 0]);
    bar(m.color('#c9b99c'), [11, -2, zw - 7], [11, 19.6, zw - 7], 0.14, 4);
    bar(m, [-22, 21.2, -4.5], [22, 21.2, -4.5], 0.16, 6); // curtain rod
    m.color('#8a8f98').sphere(-22, 21.2, -4.5, 0.4, 7, 5).sphere(22, 21.2, -4.5, 0.4, 7, 5);
    drape(m, 19.6, 21.0, -4.4, 4.4, 20, ['#f0d68a', '#e2bd62']); // the curtain on the right (the left one is curtainMesh)
    // Garden far away: soft green hills under the sky.
    for (let i = 0; i < 9; i++) m.color(['#8fb36a', '#7da45e', '#9cc075'][i % 3]).sphere(-60 + i * 15, -22, -70 - (i % 3) * 8, 17 + (i % 2) * 5, 10, 6);
    m.color('#e6eef2').box(0, -40, -60, 220, 1, 80);
    // The sill: pale marble with a rounded lip.
    const w = g.x1 - g.x0;
    m.color('#dcd5c8').box(0, g.b, 0, w - 0.2, -g.b - 0.35, DEEP * 2 - 0.2, { top: '#f2ede2' });
    m.color('#f2ede2').box(0, -0.35, 0, w, 0.35, DEEP * 2, { top: '#fbf8ef' });
    bar(m.color('#e9e3d6'), [g.x0, -0.2, DEEP], [g.x1, -0.2, DEEP], 0.2, 8);
    m.color('#cfc7b8').box(0, g.b, 0, w - 2, 0.22, DEEP * 2 + 0.3);
    // Pots with plants behind the fight, a little watering can's worth of life.
    const z = -4.6;
    potPlant(m, -3.6, z, 0.85, 0, rnd);
    potPlant(m, 0.4, z - 0.2, 0.8, 1, rnd);
    potPlant(m, 9.9, z, 0.9, 1, rnd);
    potPlant(m, -10.2, z - 0.4, 0.8, 0, rnd);
    // A row of books and a photo frame leaning on the wall.
    const cols = ['#40606b', '#a3553c', '#c9a14e', '#5d6b45', '#7a4353'];
    for (let i = 0; i < 5; i++) m.color(cols[i]).orientedBox(4.6 + i * 0.52, 0, z, 0.46, 2.4 + (i % 2) * 0.5, 2, 0);
    m.color('#8d6a4a').box(-7, 0, z - 1.2, 1.9, 2.2, 0.2);
    m.color('#e8c9a0').box(-7, 0.25, z - 1.08, 1.4, 1.7, 0.05);
    for (let i = 0; i < 18; i++) m.color(['#e07b6a', '#f2c94c', '#ffffff'][i % 3]).orientedBox(g.x0 + 0.7 + rnd() * (w - 1.4), 0, -1.9 + rnd() * 3.6, 0.3, 0.05, 0.18, rnd() * 3); // petals
  },

  speelkist(m, S, rnd) {
    // Back of the chest: upright boards, with the dark open side above.
    for (let i = 0; i < 30; i++) m.color(['#8a5c34', '#936240', '#7d5230', '#8f5f38'][i % 4]).box(-44 + i * 3, -30, -13 - (i % 3) * 0.05, 2.9, 52, 0.5);
    for (const y of [-6, 12]) m.color('#5d3b22').box(0, y, -12.5, 92, 1.4, 0.8);
    for (const x of [-34, 34]) m.color('#6b4326').box(x, -30, -8, 3.4, 66, 9);
    m.color('#3a2a1c').box(0, 17, -12.7, 92, 0.6, 0.6);
    // Floors: two wooden boards with a gap between them.
    for (const b of S.solids) slab(m, b.x0, b.x1, b.y, b.b, '#d6a05c', '#b98544');
    m.color('#5a3d26').box(0, -26, 0, 110, 1, 40); // the bottom of the chest far below
    for (let i = 0; i < 14; i++) block(m, -26 + i * 4.1, -25, -6 + rnd() * 6, 2 + rnd() * 1.2, BLOCK_COLORS[i % 6], rnd() * 3);
    // Rails over both floors and a trestle over the gap.
    const rails = [-0.8, 0.8];
    for (let x = -15; x <= 15.01; x += 0.9) m.color('#7a5230').box(x, 0, 0, 0.32, 0.04, 2.2);
    for (const z of rails) bar(m.color('#8e9aa4'), [-15, 0.07, z], [15, 0.07, z], 0.045, 4);
    for (const x of [-3.2, -1.1, 1.1, 3.2]) m.color('#c9a063').box(x, -0.9, 0, 0.3, 0.9, 2.2).box(x, -0.95, 0, 0.5, 0.08, 2.3);
    m.color('#c9a063').box(0, -0.12, 0, 6.6, 0.1, 2.5);
    // Toys in the back: a tower of blocks, a drum, a ball, a teddy bear.
    const z = -4.4;
    for (let i = 0; i < 3; i++) block(m, -9.6 + (i % 2) * 0.2, i * 1.5, z, 1.5, BLOCK_COLORS[(i * 2) % 6], i * 0.12);
    block(m, -8.1, 0, z + 0.4, 1.5, BLOCK_COLORS[4], 0.3);
    block(m, -8.8, 3, z, 1.5, BLOCK_COLORS[1], 0.7);
    lathe(m.color('#d1495b'), 9.4, 0, z, [[1.1, 0], [1.1, 1.8]], 14);
    m.color('#f7ecd0').cylinder(9.4, 1.8, z, 1.1, 0.12, 14);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      bar(m.color(i % 2 ? '#e8c566' : '#f7ecd0'), [9.4 + Math.cos(a) * 1.1, 0.1, z + Math.sin(a) * 1.1], [9.4 + Math.cos(a + 0.6) * 1.1, 1.8, z + Math.sin(a + 0.6) * 1.1], 0.05, 4);
    }
    m.color('#7a5230').box(8.7, 1.92, z + 0.2, 0.1, 1.0, 0.1).box(10.2, 1.92, z - 0.2, 0.1, 1.0, 0.1);
    m.color('#3d7fb8').sphere(-5.2, 1.1, z - 0.6, 1.1, 12, 8);
    m.color('#fbf1d8').wheel(-5.2, 1.1, z - 0.6 + 1.1, 0.5, 0.03, 8);
    const bx = 5.6;
    m.color('#b97d4a').sphere(bx, 1.05, z, 0.85, 10, 7).sphere(bx, 2.2, z, 0.65, 10, 7).sphere(bx - 0.5, 2.75, z, 0.25, 7, 5).sphere(bx + 0.5, 2.75, z, 0.25, 7, 5);
    m.color('#e3bd8d').sphere(bx, 2.1, z + 0.55, 0.28, 7, 5).sphere(bx, 1.05, z + 0.6, 0.5, 8, 6);
    m.color(S.ink || '#2a1b1d').sphere(bx - 0.22, 2.35, z + 0.55, 0.07, 5, 4).sphere(bx + 0.22, 2.35, z + 0.55, 0.07, 5, 4).sphere(bx, 2.15, z + 0.8, 0.09, 5, 4);
    m.color('#b97d4a').sphere(bx - 0.85, 1.5, z + 0.15, 0.3, 6, 4).sphere(bx + 0.85, 1.5, z + 0.15, 0.3, 6, 4).sphere(bx - 0.5, 0.2, z + 0.3, 0.38, 6, 4).sphere(bx + 0.5, 0.2, z + 0.3, 0.38, 6, 4);
    m.color('#d1495b').box(bx, 1.55, z + 0.78, 0.8, 0.15, 0.15); // bow tie
    // A lamp glow from above: a hanging mobile of paper stars.
    for (const [x, y, c] of [[-14, 15.5, '#e8b53a'], [-4, 17, '#d1495b'], [13, 16, '#3d7fb8']]) {
      bar(m.color('#ece2c8'), [x, y, -6], [x, 18, -6], 0.03, 4);
      m.color(c, { emissive: 0.25 }).octa(x, y, -6, 0.7, 0.9);
    }
  },
};

// A platform with its top centre at (0, 0, 0).
export function platMeshExtra(S, i) {
  const p = S.plats[i];
  const hw = p.hw;
  const w = hw * 2;
  const m = new MeshBuilder();
  if (S.id === 'vensterbank') {
    if (i < 2) {
      // Flower pot: the soil is what you stand on.
      lathe(m.color('#c9663f'), 0, -1.6, 0, [[hw * 0.6, 0], [hw * 0.8, 0.12], [hw * 0.95, 1.35], [hw * 1.06, 1.5], [hw * 1.0, 1.62]], 14);
      m.color('#e8b28c').cylinder(0, -0.4, 0, hw * 1.08, 0.3, 14);
      m.color('#4a3326').cylinder(0, -0.1, 0, hw * 0.98, 0.1, 14);
      m.color(i ? '#e07b6a' : '#f2c94c');
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        const x = Math.cos(a) * hw * 0.5;
        bar(m.color('#58a05e'), [x * 0.4, -0.05, -1.1 + Math.sin(a) * 0.4], [x, 2.2 + (k % 2) * 0.8, -1.2 + Math.sin(a) * 0.4], 0.05, 4);
        m.color(i ? '#e07b6a' : '#f2c94c').sphere(x, 2.4 + (k % 2) * 0.8, -1.2 + Math.sin(a) * 0.4, 0.34, 7, 5);
        m.color('#fbf1d8').sphere(x, 2.4 + (k % 2) * 0.8, -0.85 + Math.sin(a) * 0.4, 0.14, 5, 4);
      }
    } else {
      // A paper boat on a thread: the deck is the top.
      m.color('#f6f1e3').box(0, -0.3, 0, w, 0.3, 2.6, { top: '#fffaf0' });
      m.color('#e4dcc8').face([[-hw, -0.3, -1.3], [-hw - 0.7, 0.5, -1.3], [-hw - 0.7, 0.5, 1.3], [-hw, -0.3, 1.3]], [-1, 1, 0]);
      m.face([[hw, -0.3, -1.3], [hw + 0.7, 0.5, -1.3], [hw + 0.7, 0.5, 1.3], [hw, -0.3, 1.3]], [1, 1, 0]);
      m.color('#e7625f').face([[-hw * 0.6, 0, -1.2], [hw * 0.6, 0, -1.2], [0, 2.6, -1.2]], [0, 0, 1]).face([[-hw * 0.6, 0, -1.2], [hw * 0.6, 0, -1.2], [0, 2.6, -1.2]], [0, 0, -1]);
      m.color('#3d7fb8').box(0, -0.7, 0, w * 0.8, 0.4, 2.2);
      for (const x of [-1, 1]) bar(m.color('#e8e2d2'), [x * (hw - 0.2), 0, -1.1], [0, 18, -1.1], 0.045, 4);
    }
  } else if (i === 0) {
    // A stack of blocks as a lift: the top block is the floor.
    const h = 1.1;
    for (let k = 0; k < 3; k++) {
      const s = w - k * 0.25;
      m.color(BLOCK_COLORS[(k * 2 + 1) % 6]).box(0, -h * (k + 1), 0, s, h - 0.02, 2.6, { top: k ? null : '#f3d27a' });
      m.color('#fbf1d8').box(0, -h * (k + 1) + 0.3, 1.32, 0.9, 0.5, 0.04).box(-hw * 0.6, -h * (k + 1) + 0.3, 1.32, 0.5, 0.5, 0.04);
    }
  } else {
    // A plank built from blocks, each its own colour.
    const n = 3;
    for (let k = 0; k < n; k++) {
      const x = -hw + ((k + 0.5) / n) * w;
      m.color(BLOCK_COLORS[(k * 3 + i) % 6]).box(x, -0.75, 0, w / n - 0.04, 0.75, 2.6, { top: '#f3d27a' });
      m.color('#fbf1d8').box(x, -0.55, 1.32, 0.4, 0.4, 0.04);
    }
    m.color('#6b4326').box(-hw + 0.5, -1.0, -0.2, 0.3, 0.25, 2);
  }
  return m.build();
}

// The wind-up train: front towards +x, bottom at y = 0, ± 4.2 long.
export function trainMesh(H) {
  const m = new MeshBuilder();
  const half = H.hw + 0.5;
  const hh = H.h;
  // Engine (front): red boiler, cab at the back, funnel in front.
  const ex = half - 1.3; // centre of the engine
  bar(m.color('#d1495b'), [ex - 0.4, hh * 0.45, 0], [ex + 1.1, hh * 0.45, 0], hh * 0.28, 12);
  m.color('#e8b53a').wheel(ex + 1.12, hh * 0.45, 0, hh * 0.18, 0.12, 8);
  m.color('#3d3a42').cylinder(ex + 0.7, hh * 0.65, 0, 0.17, hh * 0.35, 8, { top: '#2a2830' });
  m.color('#e8b53a').box(ex - 0.7, 0.3, 0, 0.9, hh - 0.35, 1.0, { top: '#d1495b' });
  m.color('#bfe6f5').box(ex - 0.7, hh * 0.6, 0.51, 0.45, 0.4, 0.03).box(ex - 0.7, hh * 0.6, -0.51, 0.45, 0.4, 0.03);
  m.color('#3d3a42').box(ex + 0.2, 0.22, 0, 2.2, 0.2, 0.96);
  m.color('#fff2c0', { emissive: 0.9 }).sphere(ex + 1.28, hh * 0.42, 0, 0.12, 6, 4);
  // Wagon at the back with a load of blocks.
  const wx = -half + 0.9;
  m.color('#3d7fb8').box(wx, 0.22, 0, 1.7, 0.7, 1.0);
  block(m, wx - 0.35, 0.92, 0, 0.55, '#e8b53a');
  block(m, wx + 0.35, 0.92, 0, 0.55, '#58a05e', 0.2);
  bar(m.color('#3d3a42'), [wx + 0.85, 0.35, 0], [ex - 1.2, 0.35, 0], 0.05, 4);
  for (const [x, r] of [[ex - 0.75, 0.3], [ex + 0.55, 0.3], [ex + 0.9, 0.22], [wx - 0.5, 0.26], [wx + 0.5, 0.26]]) {
    for (const z of [-0.55, 0.55]) m.color('#3d3a42').wheel(x, r, z, r, 0.1, 10, '#e8b53a');
  }
  // The wind-up key on the cab side: a butterfly on a pin.
  for (const z of [-0.6, 0.6]) {
    bar(m.color('#8a8f98'), [ex - 0.7, hh * 0.85, z * 0.85], [ex - 0.7, hh * 0.85, z], 0.04, 4);
    m.color('#e8c566').box(ex - 0.7, hh * 0.85 + 0.05, z + Math.sign(z) * 0.03, 0.55, 0.14, 0.04).box(ex - 0.7, hh * 0.85 - 0.28, z + Math.sign(z) * 0.03, 0.14, 0.56, 0.04);
  }
  return m.build();
}

// A curtain hanging from the origin (± 3 wide, 9 high): the caller sways it.
export function curtainMesh() {
  const m = new MeshBuilder();
  drape(m, 0, 0, 0, 4.4, 20, ['#f0d68a', '#e2bd62']); // the twin of the right one

  return m.build();
}
