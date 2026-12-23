// Rammelrand scenery: an attic shelf, a workbench and a roof gutter in the
// rain, seen by something the size of an alarm clock. Shapes only; where the
// moving parts are follows from shared/maps/brawl-stages.js.
import { MeshBuilder } from '../../js/gl/mesh.js';
import { createRng } from '../../../shared/rng.js';
import { lathe, bar } from './models.js';
import { THEMES_EXTRA, SETS_EXTRA, platMeshExtra } from './sets-extra.js';

export { trainMesh, curtainMesh } from './sets-extra.js';

const DEEP = 2.3; // half depth of what you stand on

export const THEMES = {
  ...THEMES_EXTRA,
  zolder: {
    sky: ['#2c1f1a', '#4a3324'], fog: ['#3a281d', 46, 120],
    light: { dir: [-0.45, -1, -0.62], color: '#ffe0b0', ambient: '#8a705e' },
    dust: '#ffe9bf', ink: '#2a1b12',
  },
  werkbank: {
    sky: ['#5f7480', '#8fa3a8'], fog: ['#7f949b', 50, 130],
    light: { dir: [0.4, -1, -0.6], color: '#fff6e2', ambient: '#83909a' },
    dust: '#e9d3a4', ink: '#1f2a30',
  },
  dakgoot: {
    sky: ['#34506e', '#e39a6b'], fog: ['#a9836f', 60, 170],
    light: { dir: [0.55, -0.9, -0.55], color: '#ffd2a0', ambient: '#76809a' },
    sun: { dir: [-0.42, 0.1, -0.9], radius: 0.075, top: '#fff0c4', bottom: '#ffb26b' },
    clouds: { count: 13, color: '#d9a08a', shade: '#8c7488', height: 0.34 }, dust: '#cfe6f5', ink: '#1d2738',
  },
};

// --- Bits and pieces --------------------------------------------------------------------
function plank(m, x0, x1, top, bottom, color, edge) {
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  // Boards from front to back, each its own shade, with a rounded front lip.
  const shades = [color, edge, color];
  for (let i = 0; i < 3; i++) m.color(shades[i]).box(cx, top - 0.42, -DEEP + (i + 0.5) * ((DEEP * 2) / 3), w, 0.42, (DEEP * 2) / 3 - 0.04);
  m.color(edge).box(cx, bottom, 0, w - 0.3, top - 0.42 - bottom, DEEP * 2 - 0.5);
  bar(m.color(color), [x0, top - 0.2, DEEP], [x1, top - 0.2, DEEP], 0.2, 8);
}
function jar(m, x, z, r, h, fill, lid) {
  lathe(m.color(fill), x, 0, z, [[r * 0.92, 0], [r, 0.15], [r, h * 0.78], [r * 0.8, h * 0.9]], 14);
  m.color('#f3ead6').box(x, h * 0.25, z + r * 0.72, r * 1.1, h * 0.32, r * 0.6);
  m.color(lid).cylinder(x, h * 0.9, z, r * 0.88, h * 0.14, 14);
}
function book(m, x, y, z, w, h, d, cover, yaw = 0) {
  m.color(cover).orientedBox(x, y, z, w, 0.07, d, yaw).orientedBox(x, y + h - 0.07, z, w, 0.07, d, yaw);
  m.color('#f2e8d0').orientedBox(x, y + 0.07, z - 0.03, w - 0.16, h - 0.14, d - 0.14, yaw);
}
function star(m, x, y, z, r) {
  m.octa(x, y, z, r, r);
}

const SETS = {
  ...SETS_EXTRA,
  zolder(m, S, rnd) {
    // Plank wall with a round window, beams under the roof.
    for (let i = 0; i < 34; i++) {
      m.color(['#6b4a33', '#755239', '#624430', '#7b583d'][i % 4]).box(-42 + i * 2.55, -22, -13 - (i % 3) * 0.05, 2.5, 60, 0.4);
    }
    for (const x of [-24, 24]) m.color('#4c3323').box(x, -22, -11.6, 1.8, 60, 1.8);
    bar(m.color('#4c3323'), [-34, 9, -11], [0, 27, -11], 1.1, 4);
    bar(m, [34, 9, -11], [0, 27, -11], 1.1, 4);
    m.color('#dfeaf0', { emissive: 0.85 }).wheel(-12, 11, -12.5, 4, 0.3, 28);
    m.color('#3f2a1c');
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const b = ((i + 1) / 28) * Math.PI * 2;
      bar(m, [-12 + Math.cos(a) * 4, 11 + Math.sin(a) * 4, -12.2], [-12 + Math.cos(b) * 4, 11 + Math.sin(b) * 4, -12.2], 0.34, 5);
    }
    m.box(-12, 7, -12.2, 0.28, 8, 0.28).box(-12, 10.86, -12.2, 8, 0.28, 0.28);
    // The shelf on two iron brackets.
    plank(m, S.solids[0].x0, S.solids[0].x1, 0, S.solids[0].b, '#b07a48', '#96653a');
    for (const x of [-7.6, 7.6]) {
      m.color('#2f2a2c').box(x, -9, -5.2, 0.7, 7, 0.5).box(x, -2.9, -1.6, 0.7, 0.5, 7.4);
      bar(m, [x, -8.4, -5], [x, -2.8, 1.2], 0.2, 6);
    }
    // Things nobody has touched for years, standing behind the fight.
    const z = -4.3;
    m.color('#8f5f36').box(0, -0.5, z - 0.2, 23, 0.5, 3.8);
    jar(m, -9.4, z, 0.95, 2.7, '#a5333a', '#e7dcc2');
    jar(m, -7.2, z - 0.4, 0.8, 2.1, '#d9902f', '#7d9a5c');
    for (const [i, c, h] of [[0, '#40606b', 3.4], [1, '#a3553c', 3.0], [2, '#c9a14e', 3.6], [3, '#5d6b45', 3.1], [4, '#7a4353', 3.3]]) {
      m.color(c).box(-4.6 + i * 0.72, 0, z, 0.66, h, 2.2);
      m.color('#ecdcb4').box(-4.6 + i * 0.72, h * 0.62, z + 1.09, 0.4, 0.5, 0.06);
    }
    // Globe on a foot.
    m.color('#6d4527').cylinder(2.6, 0, z, 0.8, 0.22, 14);
    bar(m, [2.6, 0.2, z], [2.6, 0.8, z], 0.12);
    m.color('#4f8aa0').sphere(2.6, 1.95, z, 1.2, 18, 12);
    m.color('#b9a75c');
    for (const [a, b, r] of [[0.3, 0.4, 0.55], [1.2, 0.9, 0.6], [0.8, -0.3, 0.45], [2.2, 0.2, 0.5]]) m.sphere(2.6 + Math.cos(a) * Math.cos(b) * 0.86, 1.95 + Math.sin(b) * 0.86, z + Math.sin(a) * Math.cos(b) * 0.86, r, 9, 6);
    // A cardboard box with Christmas balls.
    m.color('#b98d5b').box(7.4, 0, z - 0.2, 3.6, 2, 2.6, { top: '#5e432a' });
    m.color('#c99c68').orientedBox(7.4, 1.5, z + 1.3, 3.6, 0.9, 0.08, 0.02);
    for (let i = 0; i < 9; i++) m.color(['#c23b3b', '#d8b24a', '#4c8a5a'][i % 3]).sphere(6.1 + (i % 5) * 0.65, 2.1 + (i % 2) * 0.35, z - 0.7 + (i % 3) * 0.6, 0.42, 10, 7);
    // Floor far below: trunks and boxes in the dark.
    m.color('#4e3626').box(0, -24, -2, 110, 1, 40);
    for (let i = 0; i < 16; i++) m.color(['#5d4029', '#69492f', '#4b4a3a', '#6b3f33'][i % 4]).orientedBox(-30 + i * 4.1, -23, -7 + rnd() * 5, 3 + rnd() * 2, 2 + rnd() * 4, 3, rnd());
  },

  werkbank(m, S, rnd) {
    // Pegboard with tools.
    m.color('#c7b48c').box(0, -20, -10, 90, 60, 0.5);
    m.color('#9c8a64');
    for (let x = -26; x <= 26; x += 2) for (let y = 1; y < 18; y += 2) m.box(x, y, -9.72, 0.22, 0.22, 0.06);
    const zt = -9.3;
    // Saw.
    m.color('#b9c2c9').face([[-17, 9, zt], [-9, 10.6, zt], [-9, 12.2, zt], [-17, 12.6, zt]], [0, 0, 1]);
    for (let i = 0; i < 16; i++) m.face([[-17 + i * 0.5, 9 + i * 0.1, zt], [-16.5 + i * 0.5, 9.1 + i * 0.1, zt], [-16.8 + i * 0.5, 8.7 + i * 0.1, zt]], [0, 0, 1]);
    m.color('#9b4a2e').box(-18, 9, zt, 2.4, 3.7, 0.5);
    // Hammer, spanners, pliers.
    bar(m.color('#a8713f'), [11, 7, zt], [11, 13, zt], 0.3, 8);
    m.color('#59636c').box(11, 13, zt, 3.2, 1.2, 0.9);
    for (let i = 0; i < 4; i++) {
      const x = 15 + i * 1.7;
      bar(m.color('#8e9aa4'), [x, 8 + i * 0.5, zt], [x, 13, zt], 0.24, 6);
      m.wheel(x, 13.2, zt, 0.62, 0.3, 6, '#c7b48c').wheel(x, 7.8 + i * 0.5, zt, 0.55, 0.3, 8);
    }
    bar(m.color('#b8433a'), [-5.4, 9, zt], [-4.3, 12.5, zt], 0.26, 6);
    bar(m, [-3, 9, zt], [-4.1, 12.5, zt], 0.26, 6);
    m.color('#59636c').wheel(-4.2, 12.7, zt, 0.5, 0.4, 8).cone(-4.2, 13, zt, 0.5, 1.8, 5);
    // The two halves of the bench.
    for (const b of S.solids) {
      plank(m, b.x0, b.x1, b.y, b.b, '#d3ab6d', '#bb9154');
      const cx = (b.x0 + b.x1) / 2;
      m.color('#4a7285').box(cx, b.b - 14, -0.4, b.x1 - b.x0 - 1.4, 14, 3.6);
      for (let i = 0; i < 3; i++) {
        m.color('#5c889c').box(cx, b.b - 3.6 - i * 3.5, 1.45, b.x1 - b.x0 - 2.4, 3, 0.2);
        bar(m.color('#e4e2d6'), [cx - 1.2, b.b - 2 - i * 3.5, 1.8], [cx + 1.2, b.b - 2 - i * 3.5, 1.8], 0.14, 6);
      }
      m.color('#a98048').box(cx, -0.5, -4.4, b.x1 - b.x0, 0.5, 4.2);
    }
    // Paint tins, a jar of brushes, a vice.
    const z = -4.2;
    for (const [x, r, h, c] of [[-11.2, 1.1, 2.3, '#c94f3a'], [-8.7, 1, 2, '#3d7f8c'], [-10, 0.95, 1.8, '#e0b13f']]) {
      const y = c === '#e0b13f' ? 2.3 : 0;
      m.color('#cfd5d8').cylinder(x, y, z, r, h, 16, { top: c });
      m.color(c).cylinder(x, y + h * 0.25, z, r * 1.02, h * 0.45, 16);
      m.sphere(x + r * 0.5, y + h * 0.7, z + r * 0.86, 0.2, 6, 4);
    }
    m.color('#8fb3ba').cylinder(-5.4, 0, z, 0.8, 1.7, 12);
    for (let i = 0; i < 5; i++) {
      const x = -5.8 + i * 0.2;
      bar(m.color(['#b5793f', '#c94f3a', '#e0b13f'][i % 3]), [x, 1.2, z], [x - 0.5 + i * 0.3, 3.3, z], 0.09, 5);
      m.color('#54402c').box(x - 0.5 + i * 0.3, 3.2, z, 0.34, 0.6, 0.2);
    }
    m.color('#39525e').box(7, 0, z, 3, 0.7, 2).box(6, 0.7, z, 0.9, 1.7, 2).box(8.4, 0.7, z, 0.7, 1.7, 2);
    bar(m.color('#aeb8c0'), [8.4, 1.4, z], [10.4, 1.4, z], 0.2, 8);
    bar(m, [10.3, 0.6, z], [10.3, 2.2, z], 0.11, 6);
    // Curls of wood and screws lying about.
    for (let i = 0; i < 26; i++) {
      const b = S.solids[i % 2];
      m.color(i % 3 ? '#e8cd97' : '#96a1aa').orientedBox(b.x0 + 0.6 + rnd() * (b.x1 - b.x0 - 1.2), 0, -1.7 + rnd() * 3.6, 0.32, 0.05, 0.09, rnd() * 3);
    }
    // Rail of the tray and the guide posts of the stampers.
    bar(m.color('#6a7680'), [-13, 11.6, -1.2], [13, 11.6, -1.2], 0.18, 8);
    for (const x of S.hazard.xs) {
      m.color('#3c4850').box(x - 0.85, 9.4, -1.9, 0.26, 12, 0.26).box(x + 0.85, 9.4, -1.9, 0.26, 12, 0.26).box(x, 11.2, -1.9, 3.4, 1.6, 1.4);
      m.color('#a33c2c').box(x, 0, -1.3, 2.5, 0.015, 0.12).box(x, 0, 1.3, 2.5, 0.015, 0.12);
    }
    m.color('#66757c').box(0, -26, 0, 110, 1, 40);
  },

  dakgoot(m, S, rnd) {
    const g = S.solids[0];
    // Rows of houses against the evening sky.
    for (let row = 0; row < 3; row++) {
      const z = -58 + row * 13;
      for (let x = -70; x < 70; x += 7 + rnd() * 3) {
        const h = 8 + rnd() * 9 - row * 3;
        const w = 6 + rnd() * 3;
        m.color(['#4a4a60', '#5b4a58', '#6b4f50'][row]).box(x, -34, z, w, 34 + h - 8, 6);
        const top = h - 8;
        m.color(['#3d3f56', '#4c3d4c', '#573f42'][row]).face([[x - w / 2, top, z + 3], [x + w / 2, top, z + 3], [x, top + 4, z + 3]], [0, 0, 1]);
        m.face([[x - w / 2, top, z + 3], [x, top + 4, z + 3], [x, top + 4, z - 3], [x - w / 2, top, z - 3]], [-1, 1, 0]);
        m.face([[x + w / 2, top, z + 3], [x, top + 4, z + 3], [x, top + 4, z - 3], [x + w / 2, top, z - 3]], [1, 1, 0]);
        for (let i = 0; i < 4; i++) if (rnd() < 0.6) m.color('#ffd487', { emissive: 1 }).box(x + (i % 2 ? 1.3 : -1.3), top - 3 - (i >> 1) * 3.4, z + 3.02, 1, 1.4, 0.05);
      }
    }
    // Our own roof rises behind the gutter: overlapping tiles.
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 21; c++) {
        const x = -21 + c * 2.1 + (r % 2) * 1.05;
        m.color(['#a8553c', '#9b4a35', '#b56045', '#8f4532'][(c * 7 + r * 3 + ((c * r) % 5)) % 4]);
        const y = -1.6 + r * 0.82;
        const z = -3 - r * 1.25;
        m.face([[x - 1, y, z + 0.35], [x + 1, y, z + 0.35], [x + 1, y + 1.05, z - 1.3], [x - 1, y + 1.05, z - 1.3]], [0, 1, 0.8]);
        m.face([[x - 1, y - 0.22, z + 0.35], [x + 1, y - 0.22, z + 0.35], [x + 1, y, z + 0.35], [x - 1, y, z + 0.35]], [0, 0, 1]);
      }
    }
    m.color('#7f3d2c').box(0, -30, -5, 42, 28.2, 4);
    // Chimney with two pots.
    m.color('#8a4b3b').box(12.5, 1, -9, 3.6, 10, 3);
    m.color('#c9b9a4').box(12.5, 11, -9, 4.2, 0.6, 3.6);
    for (const x of [11.6, 13.4]) lathe(m.color('#b56a4c'), x, 11.6, -9, [[0.6, 0], [0.5, 1.2], [0.62, 1.5]], 10);
    // The copper gutter: a trough with rims, brackets and a down pipe.
    const L = g.x1 - g.x0;
    for (let i = 0; i < 10; i++) {
      const a0 = Math.PI + (i / 10) * Math.PI;
      const a1 = Math.PI + ((i + 1) / 10) * Math.PI;
      const P = (x, a) => [x, -0.35 + Math.sin(a) * 1.45, Math.cos(a) * DEEP];
      const am = (a0 + a1) / 2;
      m.color(i % 2 ? '#7fae9c' : '#74a493').face([P(g.x0, a0), P(g.x1, a0), P(g.x1, a1), P(g.x0, a1)], [0, Math.sin(am), Math.cos(am)]);
    }
    for (const x of [g.x0, g.x1]) {
      m.color('#5f8d7f');
      const pts = Array.from({ length: 11 }, (_, i) => {
        const a = Math.PI + (i / 10) * Math.PI;
        return [x, -0.35 + Math.sin(a) * 1.45, Math.cos(a) * DEEP];
      });
      m.face(pts, [x > 0 ? 1 : -1, 0, 0]);
    }
    m.color('#8cbcaa').box(0, -0.38, 0, L, 0.36, DEEP * 2 - 0.3, { top: '#6fa3ad' }); // a skin of water to stand on
    for (const z of [-DEEP, DEEP]) bar(m.color('#93c4b1'), [g.x0, -0.1, z], [g.x1, -0.1, z], 0.18, 8);
    for (let x = -9; x <= 9; x += 3) bar(m.color('#4f766b'), [x, -0.05, DEEP + 0.05], [x, -1.9, DEEP * 0.3], 0.13, 5);
    bar(m.color('#74a493'), [8.6, -1.6, 0.3], [8.6, -5, -1.4], 0.62, 10);
    bar(m, [8.6, -5, -1.4], [8.6, -30, -1.4], 0.62, 10);
    // Moss and leaves.
    for (let i = 0; i < 22; i++) m.color(['#c9822f', '#b5532f', '#6f8f4a'][i % 3]).orientedBox(g.x0 + 0.5 + rnd() * (L - 1), -0.02, -2 + rnd() * 0.7, 0.42, 0.04, 0.26, rnd() * 3);
    // The washing line that carries the buckets, between two poles.
    for (const x of [-15.5, 15.5]) bar(m.color('#8d6a4a'), [x, -20, -1.6], [x, 14, -1.6], 0.3, 8);
    bar(m.color('#e8e2d2'), [-15.5, 12.6, -1.6], [15.5, 12.6, -1.6], 0.06, 5);
    for (const [x, c] of [[-11.8, '#d8e1e6'], [-2.6, '#c6574a'], [2.9, '#dfc06a'], [11.6, '#8fb1c4']]) {
      m.color(c).box(x, 9.6, -1.6, 2, 3, 0.09).box(x - 1.2, 11.4, -1.6, 0.9, 1.1, 0.09).box(x + 1.2, 11.4, -1.6, 0.9, 1.1, 0.09);
      m.color('#a87b4a').box(x - 0.8, 12.4, -1.5, 0.14, 0.5, 0.2).box(x + 0.8, 12.4, -1.5, 0.14, 0.5, 0.2);
    }
    m.color('#fff4d0', { emissive: 1 });
    for (let i = 0; i < 24; i++) star(m, -60 + rnd() * 120, 26 + rnd() * 26, -80, 0.16);
  },
};

export function buildSet(S) {
  const m = new MeshBuilder();
  SETS[S.id](m, S, createRng(11));
  return m.build();
}

// A platform with its top centre at (0, 0, 0).
export function platMesh(S, i) {
  if (S.id === 'vensterbank' || S.id === 'speelkist') return platMeshExtra(S, i);
  const p = S.plats[i];
  const w = p.hw * 2;
  const m = new MeshBuilder();
  if (S.id === 'zolder') {
    // A thick old book hung from strings.
    book(m, 0, -0.62, 0, w, 0.62, 3, i ? '#3f6b57' : '#8c3b36');
    m.color('#d9b25a').box(0, -0.04, 0, w * 0.7, 0.045, 0.12).box(0, -0.04, 0.9, w * 0.5, 0.045, 0.09);
    for (const x of [-1, 1]) for (const z of [-1.3]) bar(m.color('#cbb890'), [x * (p.hw - 0.3), 0, z], [x * (p.hw - 0.3), 26, z], 0.045, 4);
  } else if (S.id === 'werkbank' && p.P) {
    m.color('#7f97a3').box(0, -0.3, 0, w, 0.3, 2.8, { top: '#a9bcc5' });
    for (const x of [-1, 1]) {
      m.color('#5d7380').box(x * p.hw, -0.3, 0, 0.16, 0.42, 2.8);
      bar(m.color('#3c4850'), [x * (p.hw - 0.2), 0, -1.2], [0, 8.4, -1.2], 0.06, 5);
    }
    m.color('#3c4850').wheel(0, 8.7, -1.2, 0.42, 0.34, 10, '#a9bcc5');
  } else if (S.id === 'werkbank') {
    m.color('#d3ab6d').box(0, -0.4, 0, w, 0.4, 2.8, { top: '#dfbb80' });
    for (const x of [-1, 1]) bar(m.color('#3c4850'), [x * (p.hw - 0.4), -0.3, -1.3], [x * (p.hw - 0.4), 5.5, -1.3], 0.1, 6);
  } else if (p.P) {
    // A zinc bucket upside down on the line.
    lathe(m.color('#9fb0ba'), 0, -1.5, 0, [[p.hw * 0.72, 0], [p.hw * 0.78, 0.14], [p.hw * 0.98, 1.36], [p.hw, 1.5], [0, 1.5]], 18);
    lathe(m.color('#7d909c'), 0, -0.9, 0, [[p.hw * 0.89, 0], [p.hw * 0.91, 0.16]], 18);
    for (const x of [-1, 1]) bar(m.color('#e8e2d2'), [x * (p.hw - 0.15), 0, -1.6], [0, 12.6 - p.y, -1.6], 0.05, 4);
  } else {
    // A bird house plank on a pole.
    m.color('#a9764a').box(0, -0.35, 0, w, 0.35, 2.8, { top: '#bd8a5a' });
    m.color('#8d6a4a').box(0, -0.35, -2.6, w * 0.6, 2.6, 1.8);
    m.color('#2a2320').wheel(0, 1.1, -1.66, 0.42, 0.06, 12);
    m.color('#8f4532').face([[-1.9, 2.1, -1.4], [0, 3.4, -1.4], [0, 3.4, -3.8], [-1.9, 2.1, -3.8]], [-1, 1, 0]).face([[1.9, 2.1, -1.4], [0, 3.4, -1.4], [0, 3.4, -3.8], [1.9, 2.1, -3.8]], [1, 1, 0]);
    m.color('#8d6a4a').face([[-1.38, 2.2, -1.71], [1.38, 2.2, -1.71], [0, 3.2, -1.71]], [0, 0, 1]);
  }
  return m.build();
}

// Lamp with its pivot at the origin, hanging down (−y) over length L.
export function lampMesh(L) {
  const m = new MeshBuilder();
  bar(m.color('#2b2422'), [0, 14, 0], [0, -L + 1.5, 0], 0.06, 5);
  lathe(m.color('#3d7a68'), 0, -L - 0.1, 0, [[1.5, 0], [1.25, 0.45], [0.55, 1.05], [0.25, 1.6], [0, 1.65]], 20);
  lathe(m.color('#f5ead0', { emissive: 0.6 }), 0, -L - 0.12, 0, [[1.46, 0], [0.5, 0.95]], 20);
  m.color('#fff2c0', { emissive: 1 }).sphere(0, -L - 0.12, 0, 0.62, 14, 10);
  return m.build();
}

// Stamper block, bottom at y = 0.
export function stampMesh(H) {
  const m = new MeshBuilder();
  m.color('#c9ced1').box(0, 0, 0, H.hw * 2, 0.4, 2.8);
  for (let i = 0; i < 5; i++) m.color(i % 2 ? '#2b2f33' : '#e8b12e').box(-H.hw + (i + 0.5) * ((H.hw * 2) / 5), 0.4, 0, (H.hw * 2) / 5, 0.4, 2.8);
  m.color('#a33c2c').box(0, 0.8, 0, H.hw * 2, 0.8, 2.8);
  bar(m.color('#8e9aa4'), [0, 1.6, -0.6], [0, 13, -0.6], 0.36, 10);
  return m.build();
}

// The gush: a rolling tongue of water, front towards +x.
export function gushMesh(H) {
  const m = new MeshBuilder();
  const prof = [[-3.4, 0.12], [-2.2, 0.45], [-1, 0.8], [0.2, 1.15], [1.1, 1.3], [1.7, 1.05], [2, 0.5], [2.1, 0]];
  for (let i = 0; i < prof.length - 1; i++) {
    const [x0, y0] = prof[i];
    const [x1, y1] = prof[i + 1];
    m.color(i > 3 ? '#e8f6fb' : i > 1 ? '#9fd0e0' : '#7ab8cd');
    m.face([[x0, y0, -DEEP + 0.25], [x0, y0, DEEP - 0.25], [x1, y1, DEEP - 0.25], [x1, y1, -DEEP + 0.25]], [y0 - y1, x1 - x0, 0]);
    m.face([[x0, 0, DEEP - 0.25], [x1, 0, DEEP - 0.25], [x1, y1, DEEP - 0.25], [x0, y0, DEEP - 0.25]], [0, 0, 1]);
  }
  for (let i = 0; i < 9; i++) m.color('#ffffff').sphere(1.3 + (i % 3) * 0.25, 0.9 + (i % 2) * 0.35, -1.9 + i * 0.48, 0.3, 7, 5);
  return H ? m.build() : null;
}
