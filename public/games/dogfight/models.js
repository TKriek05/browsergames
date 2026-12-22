// Luchtgevecht meshes: our own propeller plane (faces +x, wings along z,
// painted parts take the player's colour), rockets, the height marker and
// puffy clouds. The islands are in terrain.js.
import { MeshBuilder } from '../../js/gl/mesh.js';
import { createRng } from '../../../shared/rng.js';

const PAINT = { tint: 1 };

// A lofted body: rectangles [x, halfWidth, bottom, top] connected along x.
function loft(b, sections) {
  for (let i = 0; i < sections.length - 1; i++) {
    const [x0, w0, b0, t0] = sections[i];
    const [x1, w1, b1, t1] = sections[i + 1];
    b.face([[x0, t0, -w0], [x0, t0, w0], [x1, t1, w1], [x1, t1, -w1]], [0, 1, 0]);
    b.face([[x0, b0, -w0], [x1, b1, -w1], [x1, b1, w1], [x0, b0, w0]], [0, -1, 0]);
    b.face([[x0, b0, w0], [x1, b1, w1], [x1, t1, w1], [x0, t0, w0]], [0, 0, 1]);
    b.face([[x0, b0, -w0], [x0, t0, -w0], [x1, t1, -w1], [x1, b1, -w1]], [0, 0, -1]);
  }
  const [xs, ws, bs, ts] = sections[0];
  b.face([[xs, bs, -ws], [xs, bs, ws], [xs, ts, ws], [xs, ts, -ws]], [-1, 0, 0]);
  const [xe, we, be, te] = sections[sections.length - 1];
  b.face([[xe, be, -we], [xe, te, -we], [xe, te, we], [xe, be, we]], [1, 0, 0]);
}

// A thin flat panel (wing, tail plane) from a polygon in the x/z plane.
function panel(b, pts, y, thick) {
  const top = pts.map(([x, z]) => [x, y + thick, z]);
  const bot = pts.map(([x, z]) => [x, y, z]);
  b.face(top, [0, 1, 0]);
  b.face(bot, [0, -1, 0]);
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    const [ax, az] = pts[i];
    const [bx, bz] = pts[j];
    b.face([bot[i], bot[j], top[j], top[i]], [bz - az, 0, -(bx - ax)]);
  }
}

export const PROP_X = 4.6; // propeller position along the nose

export function buildPlane() {
  const b = new MeshBuilder();
  // Fuselage: painted, with a cream belly.
  b.color('#ffffff', PAINT);
  loft(b, [
    [-4.6, 0.25, 0.55, 1.35],
    [-2.6, 0.5, 0.25, 1.5],
    [0, 0.78, -0.05, 1.65],
    [2.6, 0.82, -0.05, 1.6],
    [3.9, 0.74, 0.0, 1.5],
  ]);
  b.color('#e9dfc4');
  b.box(0.2, -0.12, 0, 5, 0.2, 1.3);
  // Engine cowling and exhausts.
  b.color('#2f3138');
  loft(b, [[3.9, 0.8, -0.05, 1.55], [4.5, 0.62, 0.15, 1.35]]);
  b.color('#5b5f6a');
  b.box(3.3, 0.6, 0.86, 0.9, 0.22, 0.12);
  b.box(3.3, 0.6, -0.86, 0.9, 0.22, 0.12);
  // Canopy: dark glass with a frame.
  b.color('#24384f', { emissive: 0.15 });
  b.wedge(0.5, 1.6, 0, 2.2, 0.75, 0.9, 0.55);
  b.color('#8fb6d6', { emissive: 0.35 });
  b.box(0.95, 1.62, 0, 0.12, 0.65, 0.92);
  // Wings: painted with white tips.
  b.color('#ffffff', PAINT);
  panel(b, [[1.6, -5.4], [2.2, -0.6], [2.2, 0.6], [1.6, 5.4], [0.1, 5.4], [-0.4, 0.6], [-0.4, -0.6], [0.1, -5.4]], 0.15, 0.28);
  b.color('#f4f1ea');
  panel(b, [[1.62, 5.4], [0.12, 5.4], [0.05, 6.0], [1.4, 6.0]], 0.16, 0.26);
  panel(b, [[1.62, -5.4], [1.4, -6.0], [0.05, -6.0], [0.12, -5.4]], 0.16, 0.26);
  // Guns in the wings.
  b.color('#2f3138');
  b.box(2.4, 0.25, 2.1, 0.9, 0.12, 0.12);
  b.box(2.4, 0.25, -2.1, 0.9, 0.12, 0.12);
  // Tail: stabilizer and fin.
  b.color('#ffffff', PAINT);
  panel(b, [[-3.4, -2.4], [-3.0, -0.3], [-3.0, 0.3], [-3.4, 2.4], [-4.4, 2.4], [-4.6, 0.3], [-4.6, -0.3], [-4.4, -2.4]], 0.85, 0.2);
  b.color('#f4f1ea');
  b.face([[-4.65, 1.3, -0.1], [-3.2, 1.3, -0.1], [-4.0, 3.2, -0.1], [-4.75, 3.2, -0.1]], [0, 0, -1]);
  b.face([[-4.65, 1.3, 0.1], [-4.75, 3.2, 0.1], [-4.0, 3.2, 0.1], [-3.2, 1.3, 0.1]], [0, 0, 1]);
  b.face([[-3.2, 1.3, -0.1], [-3.2, 1.3, 0.1], [-4.0, 3.2, 0.1], [-4.0, 3.2, -0.1]], [1, 0.4, 0]);
  // Landing gear tucked in: two little wheels under the wings.
  b.color('#1d1e22');
  b.wheel(1.2, -0.15, 1.5, 0.35, 0.25, 6);
  b.wheel(1.2, -0.15, -1.5, 0.35, 0.25, 6);
  return b.build();
}

// Two-blade propeller (spins around x) with a yellow-tipped hub.
export function buildProp() {
  const b = new MeshBuilder();
  b.color('#3a3530');
  b.box(0, -2.1, 0, 0.12, 4.2, 0.32);
  b.color('#ffd23e');
  b.box(0, 1.75, 0, 0.14, 0.35, 0.34);
  b.box(0, -2.1, 0, 0.14, 0.35, 0.34);
  b.color('#c9c3b5');
  b.octa(0.15, 0, 0, 0.45, 0.45);
  return b.build();
}

// Faint blurred disc shown with the blades at speed.
export function buildPropDisc() {
  const b = new MeshBuilder();
  b.color('#d8d2c4');
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    pts.push([0.05, Math.cos(a) * 2.2 + 0.7, Math.sin(a) * 2.2]);
  }
  b.face(pts, [1, 0, 0]);
  b.face([...pts].reverse(), [-1, 0, 0]);
  return b.build();
}

export function buildRocket() {
  const b = new MeshBuilder();
  b.color('#e8e4da');
  loft(b, [[-1.6, 0.22, -0.22, 0.22], [1.2, 0.22, -0.22, 0.22], [1.9, 0.05, -0.05, 0.05]]);
  b.color('#d6402f');
  panel(b, [[-1.6, -0.7], [-0.9, -0.2], [-0.9, 0.2], [-1.6, 0.7]], -0.04, 0.08);
  b.color('#ffb347', { emissive: 1 });
  b.octa(-1.8, 0, 0, 0.35, 0.3);
  return b.build();
}

// Flat ring with a dot: marks the spot right below a plane, so you can read its height.
export function buildMarker() {
  const b = new MeshBuilder();
  b.color('#ffffff', { tint: 1, emissive: 0.7 });
  const seg = 28;
  const at = (i, r) => [Math.cos((i / seg) * Math.PI * 2) * r, 0, Math.sin((i / seg) * Math.PI * 2) * r];
  for (let i = 0; i < seg; i++) {
    b.face([at(i, 4), at(i, 4.8), at(i + 1, 4.8), at(i + 1, 4)], [0, 1, 0]);
    b.face([at(i, 0), at(i, 1.1), at(i + 1, 1.1)], [0, 1, 0]);
  }
  return b.build();
}

// A puffy cloud of a few low-poly blobs around (0, 0, 0).
export function buildCloud(seed) {
  const rng = createRng(seed);
  const b = new MeshBuilder();
  const n = 5 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    const x = (rng() - 0.5) * 30;
    const z = (rng() - 0.5) * 16;
    const r = 6 + rng() * 6;
    b.color(i % 3 === 0 ? '#eef2f8' : '#ffffff', { emissive: 0.45 });
    b.sphere(x, r * 0.25, z, r, 8, 5);
  }
  return b.build();
}
