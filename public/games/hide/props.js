// Verstoppertje: low-poly props (own designs, MeshBuilder), each standing on
// y = 0 at the origin, facing +x, about PROP_TYPES[i].h tall and r wide.
// Plus the seeker (body in the player's colour via tint), the marker ring
// under a hider's prop (tint) and a little "poof" puff.
import { MeshBuilder } from '../../js/gl/mesh.js';
import { PROP_TYPES } from '../../../shared/games/hide.js';

const WOOD = '#9a6236';
const WOOD_DARK = '#6e4426';

function chair(b) {
  b.color(WOOD);
  for (const [x, z] of [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]]) b.box(x, 0, z, 0.8, 6.2, 0.8);
  b.box(-2.4, 6.2, 0, 0.9, 9, 5.6);
  b.color(WOOD_DARK).box(-2.4, 13.4, 0, 1.1, 1.4, 5.9);
  b.color('#c8553d').box(0, 6.2, 0, 5.8, 1.2, 5.8, { top: '#d96a4f' });
}

function plant(b) {
  b.color('#b8573a').cylinder(0, 0, 0, 2.1, 3.8, 8);
  b.color('#c8693f').cylinder(0, 3.8, 0, 2.5, 0.9, 8, { top: '#4a3222' });
  b.color('#3f8f3a');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.cone(Math.cos(a) * 1.2, 4.5, Math.sin(a) * 1.2, 1.3, 7 + (i % 3) * 1.6, 5);
  }
  b.color('#57a84a').sphere(0, 9.5, 0, 2.6, 7, 4).color('#4c9a40').sphere(0.8, 12, -0.4, 1.7, 6, 4);
}

function vase(b) {
  b.color('#2f6aa3').cylinder(0, 0, 0, 1.3, 0.8, 10);
  b.color('#3e7bb8').cylinder(0, 0.8, 0, 2, 3.4, 10);
  b.color('#f1eadb').cylinder(0, 4.2, 0, 1.75, 0.8, 10);
  b.color('#3e7bb8').cylinder(0, 5, 0, 1, 2, 10);
  b.color('#2f6aa3').cylinder(0, 7, 0, 1.4, 0.9, 10, { top: '#16324f' });
}

function chest(b) {
  b.color('#8a5a34').box(0, 0, 0, 7.2, 4.6, 5.2);
  b.color('#a8743f').box(0, 4.6, 0, 7.4, 2.2, 5.4, { top: '#b9854c' });
  b.color('#3c3c44');
  for (const x of [-2.6, 2.6]) b.box(x, 0, 0, 0.6, 6.9, 5.5);
  b.color('#d8b24a').box(3.75, 3.4, 0, 0.3, 1.6, 1.2);
}

function lamp(b) {
  b.color('#3a3a42').cylinder(0, 0, 0, 2, 0.7, 10);
  b.color('#55555e').cylinder(0, 0.7, 0, 0.35, 13, 6);
  b.color('#f4d06a', { emissive: 0.55 }).cylinder(0, 13.4, 0, 2.6, 4.6, 8, { top: '#fff4c8' });
}

function books(b) {
  const c = ['#c0392b', '#2e86ab', '#e0b33a', '#3f8f5a', '#7d4fa0'];
  let y = 0;
  for (let i = 0; i < 4; i++) {
    const h = 1.2 + (i % 2) * 0.3;
    b.color(c[i]).orientedBox(((i * 37) % 5) * 0.1 - 0.2, y, 0, 4.4 - i * 0.3, h, 3.2 - (i % 2) * 0.4, (i - 1.5) * 0.18);
    b.color('#f4efe0').orientedBox(((i * 37) % 5) * 0.1 - 0.05, y + 0.15, 0, 4.2 - i * 0.3, h - 0.3, 3.3 - (i % 2) * 0.4, (i - 1.5) * 0.18);
    y += h;
  }
}

function barrel(b) {
  b.color('#8f5c33').cylinder(0, 0, 0, 3.1, 10, 12, { top: '#a8743f' });
  b.color('#44444c');
  for (const y of [1.2, 8]) b.cylinder(0, y, 0, 3.25, 0.7, 12);
  b.color('#9c6a3c').cylinder(0, 3.8, 0, 3.3, 2.4, 12);
}

function stool(b) {
  b.color(WOOD_DARK);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.box(Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5, 0.7, 6, 0.7);
  }
  b.color('#c49a62').cylinder(0, 6, 0, 2.4, 1, 10, { top: '#d4ab72' });
}

function can(b) {
  b.color('#5f9e8a').cylinder(-0.9, 0, 0, 2, 4.2, 10, { top: '#4c8473' });
  b.color('#4c8473').orientedBox(1.7, 2.8, 0, 2.2, 0.7, 0.7, 0).box(2.6, 2.8, 0, 0.7, 2.4, 0.7);
  b.color('#3e6e60').box(-1.2, 4.2, 0, 2.6, 1.6, 0.6);
}

function gnome(b) {
  b.color('#3d4a8c').cylinder(0, 0, 0, 1.6, 0.8, 8);
  b.color('#2f73c9').cylinder(0, 0.8, 0, 1.6, 3.2, 8);
  b.color('#6b4424').cylinder(0, 3.4, 0, 1.65, 0.5, 8);
  b.color('#f1c7a1').sphere(0, 5.1, 0, 1.25, 7, 4);
  b.color('#f4f4f0').cone(0.75, 3.7, 0, 0.9, 1.9, 6);
  b.color('#d6343a').cone(0, 5.8, 0, 1.45, 3.3, 7);
}

function pumpkin(b) {
  b.color('#e07b24');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.sphere(Math.cos(a) * 1.2, 2.6, Math.sin(a) * 1.2, 2.1, 7, 5);
  }
  b.color('#f0902f').sphere(0, 2.8, 0, 2.3, 8, 5);
  b.color('#4f7a2a').cylinder(0, 4.9, 0, 0.35, 1.3, 5);
}

function clock(b) {
  b.color('#6b3f22').box(0, 0, 0, 3.8, 1.2, 4.6);
  b.color('#7d4a28').box(0, 1.2, 0, 3.2, 13, 4);
  b.color('#6b3f22').box(0, 14.2, 0, 3.6, 5.2, 4.6);
  b.color('#5a321b').wedge(0, 19.4, 0, 3.6, 0.8, 4.6, 0.8);
  b.color('#f4ecd4', { emissive: 0.15 }).box(1.82, 15, 0, 0.2, 3.4, 3.4);
  b.color('#d8b24a').box(1.65, 5, 0, 0.2, 6, 1.4);
}

const BUILD = { chair, plant, vase, chest, lamp, books, barrel, stool, can, gnome, pumpkin, clock };

export function buildProps() {
  return PROP_TYPES.map((t) => {
    const b = new MeshBuilder();
    BUILD[t.key](b);
    return b.build();
  });
}

// The seeker: shoes, trousers, a jacket in the player's colour (tint), head,
// cap and a big magnifying glass. Faces +x, about 18 tall.
export function buildSeeker() {
  const b = new MeshBuilder();
  b.color('#2a2a30');
  for (const z of [-1.1, 1.1]) b.box(0.4, 0, z, 2.2, 1, 1.3);
  b.color('#3a4a66');
  for (const z of [-1.1, 1.1]) b.box(0, 1, z, 1.4, 6.5, 1.3);
  b.color('#ffffff', { tint: 1 }).box(0, 7.5, 0, 2.6, 6, 4.2);
  for (const z of [-2.7, 2.7]) b.box(0, 8.4, z, 1.2, 5, 1.1);
  b.color('#f1c7a1').sphere(0, 15.4, 0, 2, 8, 5);
  b.color('#ffffff', { tint: 1 }).cylinder(0, 16.6, 0, 2.05, 1, 8);
  b.color('#ffffff', { tint: 0.7 }).box(1.6, 16.6, 0, 2.2, 0.4, 3);
  b.color('#2a2a30').box(0.9, 15.8, -0.8, 0.3, 0.5, 0.5).box(0.9, 15.8, 0.8, 0.3, 0.5, 0.5);
  // Magnifying glass in the right hand.
  b.color('#6b4424').orientedBox(1.9, 8.5, 2.7, 0.6, 3.2, 0.6, 0);
  b.color('#c9a646').cylinder(2.2, 11.6, 2.7, 1.6, 0.4, 10);
  b.color('#bfe6ff', { emissive: 0.35 }).cylinder(2.2, 11.65, 2.7, 1.3, 0.42, 10);
  return b.build();
}

// Flat ring on the floor (tint = the hider's colour), radius 1 (scale it).
export function buildRing() {
  const b = new MeshBuilder();
  b.color('#ffffff', { tint: 1, emissive: 0.6 });
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const p = (a, r) => [Math.cos(a) * r, 0.15, Math.sin(a) * r];
    b.face([p(a0, 0.82), p(a1, 0.82), p(a1, 1), p(a0, 1)], [0, 1, 0]);
  }
  return b.build();
}
