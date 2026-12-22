// Luchtgevecht terrain: the islands built from their seed. Beaches, grass,
// mountains that match the rock cones of the physics, palms, huts, a
// lighthouse and a surf ring. Only the mountains have collision, so all the
// rest stays below the lowest flight height (Z_MIN; tested).
import { MeshBuilder } from '../../js/gl/mesh.js';
import { createRng } from '../../../shared/rng.js';
import { CONE_FIT } from '../../../shared/games/dogfight.js';
import { Z_MIN } from '../../../shared/physics/dogfight.js';

// The side peak of a double mountain is a vertex of this grid: ring 9, 20° (see makeIslands).
const RINGS = 24;
const SEGS = 72;
const PALM_TOP = Z_MIN - 1; // no palm reaches higher
const PALM_MIN = 3.5; // no room for at least this trunk: no palm

// Height of an island at distance d from its centre in direction a.
function islandHeight(isl, d, a, noise) {
  const r = isl.r;
  let land = 2.6 * (1 - (d / r) * (d / r)) + noise * 0.3;
  if (d > r) land = -3 * ((d - r) / (r * 0.18));
  let h = land;
  if (isl.kind === 3) h = Math.max(h, 12 * (1 - d / (r * 0.7)));
  const px = isl.x + Math.cos(a) * d;
  const pz = isl.y + Math.sin(a) * d;
  for (const c of isl.cones) {
    const cd = Math.hypot(px - c.x, pz - c.y);
    const cone = c.peak * (1 - (cd * CONE_FIT) / c.r) * (1 + noise * 0.03);
    if (cone > h) h = cone;
  }
  return h;
}

// Height of the surface (sea = 0) at a point of the world.
export function groundHeight(islands, x, y) {
  for (const isl of islands) {
    const dx = x - isl.x;
    const dy = y - isl.y;
    if (dx * dx + dy * dy < isl.r * isl.r) return Math.max(0, islandHeight(isl, Math.hypot(dx, dy), Math.atan2(dy, dx), 0));
  }
  return 0;
}

function islandColor(h, peak, slope) {
  if (h < 0.4) return '#d9c48a';
  if (h < 1.6) return '#e6d39b';
  if (peak > 90 && h > peak * 0.8) return '#f4f6f8';
  if (h > 62) return '#8a8378';
  if (h > 38 || slope > 2.4) return '#7b745f';
  if (h > 16) return '#4f7a3a';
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
    if (y < 0.5 || y > PALM_TOP - PALM_MIN) continue;
    const hgt = Math.min(5 + rng() * 3, PALM_TOP - y);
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
      b.cylinder(x, y + k * 1.6, z, 1.5 - k * 0.12, 1.6, 8);
    }
    b.color('#ffe9a0', { emissive: 1 });
    b.cylinder(x, y + 8, z, 0.9, 1.2, 8);
    b.color('#3a3a44');
    b.cone(x, y + 9.2, z, 1.2, 1.2, 8);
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

