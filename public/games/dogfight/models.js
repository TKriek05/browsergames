// Luchtgevecht meshes: our own propeller plane (faces +x, wings along z,
// painted parts take the player's colour), the islands (built from their
// seed: beaches, grass, mountains that match the obstacle circles exactly,
// palms, huts and a lighthouse) and puffy clouds.
import { MeshBuilder } from '../../js/gl/mesh.js';
import { createRng } from '../../../shared/rng.js';
import { FLY_Y } from '../../../shared/physics/dogfight.js';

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

// ---------------------------------------------------------------------------
// Islands
// ---------------------------------------------------------------------------
const RINGS = 16;
const SEGS = 36;

// Height of an island at distance d from its centre in direction a.
function islandHeight(isl, d, a, noise) {
  const r = isl.r;
  let land = 2.6 * (1 - (d / r) * (d / r)) + noise * 0.9;
  if (d > r) land = -3 * ((d - r) / (r * 0.18));
  let h = land;
  if (isl.kind === 1 || isl.kind === 2) {
    const base = r * 0.78;
    const cone = isl.peak * (1 - d / base) * (1 + noise * 0.03);
    if (cone > h) h = cone;
    if (isl.kind === 2) {
      // A smaller side peak that stays below the flight altitude.
      const sx = Math.cos(a) * d - r * 0.45;
      const sz = Math.sin(a) * d - r * 0.2;
      const sd = Math.sqrt(sx * sx + sz * sz);
      const side = (FLY_Y - 8) * (1 - sd / (r * 0.4));
      if (side > h) h = side;
    }
  } else if (isl.kind === 3) {
    const rb = (isl.obstacle / 0.92) / (1 - FLY_Y / isl.peak);
    const spire = isl.peak * (1 - d / rb);
    if (spire > h) h = spire;
    const skirt = 12 * (1 - d / (r * 0.7));
    if (skirt > h) h = skirt;
  }
  return h;
}

function islandColor(h, peak, slope) {
  if (h < 0.4) return '#d9c48a';
  if (h < 1.6) return '#e6d39b';
  if (peak > 72 && h > peak * 0.82) return '#f4f6f8';
  if (h > 26 || slope > 1.4) return h > 40 ? '#8a8378' : '#7b745f';
  if (h > 14) return '#4f7a3a';
  return '#5f9445';
}

// One mesh for every island: terrain, palms, huts, a lighthouse, foam rings apart.
export function buildIslands(islands) {
  const b = new MeshBuilder();
  for (const isl of islands) {
    const rng = createRng(isl.seed + 1);
    const noise = new Float32Array((RINGS + 1) * SEGS);
    for (let i = 0; i < noise.length; i++) noise[i] = rng() * 2 - 1;
    const pt = (i, j) => {
      const jj = j % SEGS;
      const a = (jj / SEGS) * Math.PI * 2;
      const d = (i / RINGS) * isl.r * 1.22;
      const n = i === 0 ? 0 : noise[i * SEGS + jj];
      const h = islandHeight(isl, d, a, n);
      return [isl.x + Math.cos(a) * d, h, isl.y + Math.sin(a) * d];
    };
    const grid = [];
    for (let i = 0; i <= RINGS; i++) {
      const row = [];
      for (let j = 0; j < SEGS; j++) row.push(pt(i, j));
      grid.push(row);
    }
    for (let i = 0; i < RINGS; i++) {
      for (let j = 0; j < SEGS; j++) {
        const a = grid[i][j];
        const c = grid[i + 1][j];
        const d = grid[i + 1][(j + 1) % SEGS];
        const e = grid[i][(j + 1) % SEGS];
        const run = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1;
        const slope = Math.abs(c[1] - a[1]) / run;
        if (i === 0) {
          b.color(islandColor((a[1] + c[1] + d[1]) / 3, isl.peak, slope));
          b.face([a, c, d], [0, 1, 0]);
        } else {
          b.color(islandColor((a[1] + c[1] + d[1] + e[1]) / 4, isl.peak, slope));
          b.face([a, c, d], [0, 1, 0]);
          b.face([a, d, e], [0, 1, 0]);
        }
      }
    }
    decorate(b, isl, rng);
  }
  return b.build();
}

function decorate(b, isl, rng) {
  const ground = (x, z) => {
    const dx = x - isl.x;
    const dz = z - isl.y;
    return islandHeight(isl, Math.hypot(dx, dz), Math.atan2(dz, dx), 0);
  };
  // Palms on the low ring around the island.
  const palms = isl.kind === 0 ? 7 + Math.floor(rng() * 5) : 3 + Math.floor(rng() * 4);
  for (let i = 0; i < palms; i++) {
    const a = rng() * Math.PI * 2;
    const d = isl.r * (isl.kind === 0 ? 0.15 + rng() * 0.6 : 0.8 + rng() * 0.12);
    const x = isl.x + Math.cos(a) * d;
    const z = isl.y + Math.sin(a) * d;
    const y = ground(x, z);
    if (y < 0.5 || y > 10) continue;
    const hgt = 5 + rng() * 3;
    const lean = (rng() - 0.5) * 1.6;
    b.color('#7a5a36');
    b.cylinder(x, y, z, 0.35, hgt * 0.5, 5);
    b.cylinder(x + lean * 0.5, y + hgt * 0.5, z, 0.3, hgt * 0.5, 5);
    b.color('#3f8f3a');
    for (let k = 0; k < 5; k++) {
      const la = (k / 5) * Math.PI * 2 + rng();
      const tx = x + lean, ty = y + hgt, tz = z;
      b.face([[tx, ty + 0.3, tz], [tx + Math.cos(la + 0.25) * 1.2, ty + 0.2, tz + Math.sin(la + 0.25) * 1.2], [tx + Math.cos(la) * 3.6, ty - 1.4, tz + Math.sin(la) * 3.6]], [0, 1, 0]);
      b.face([[tx, ty + 0.3, tz], [tx + Math.cos(la) * 3.6, ty - 1.4, tz + Math.sin(la) * 3.6], [tx + Math.cos(la - 0.25) * 1.2, ty + 0.2, tz + Math.sin(la - 0.25) * 1.2]], [0, 1, 0]);
    }
  }
  // A few huts near the beach.
  if (rng() < 0.6) {
    const n = 1 + Math.floor(rng() * 3);
    const a0 = rng() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 0.22;
      const d = isl.r * 0.72;
      const x = isl.x + Math.cos(a) * d;
      const z = isl.y + Math.sin(a) * d;
      const y = ground(x, z);
      if (y < 0.6 || y > 8) continue;
      b.color(i % 2 ? '#e8dcc0' : '#f1ece0');
      b.orientedBox(x, y - 0.3, z, 3.4, 2.6, 2.8, -a);
      b.color(i % 2 ? '#b0472f' : '#c9673d');
      b.orientedBox(x, y + 2.3, z, 3.8, 0.9, 3.2, -a);
    }
  }
  // Lighthouse on some flat islands.
  if (isl.kind === 0 && rng() < 0.7) {
    const a = rng() * Math.PI * 2;
    const x = isl.x + Math.cos(a) * isl.r * 0.55;
    const z = isl.y + Math.sin(a) * isl.r * 0.55;
    const y = ground(x, z) - 0.2;
    for (let k = 0; k < 5; k++) {
      b.color(k % 2 ? '#d8402f' : '#f4f1ea');
      b.cylinder(x, y + k * 3, z, 1.8 - k * 0.12, 3, 8);
    }
    b.color('#ffe9a0', { emissive: 1 });
    b.cylinder(x, y + 15, z, 1.1, 1.6, 8);
    b.color('#3a3a44');
    b.cone(x, y + 16.6, z, 1.4, 1.4, 8);
  }
}

// White surf ring around each island (drawn see-through).
export function buildFoam(islands) {
  const b = new MeshBuilder();
  b.color('#f4fbff', { emissive: 0.4 });
  for (const isl of islands) {
    const seg = 40;
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2;
      const a1 = ((j + 1) / seg) * Math.PI * 2;
      const r0 = isl.r * 1.0;
      const r1 = isl.r * 1.09;
      const P = (a, r) => [isl.x + Math.cos(a) * r, 0.55, isl.y + Math.sin(a) * r];
      b.face([P(a0, r0), P(a0, r1), P(a1, r1), P(a1, r0)], [0, 1, 0]);
    }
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
