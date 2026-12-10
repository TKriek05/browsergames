// Animated sea: a flat-shaded wave grid that follows the camera (snapped to
// its cells, so the waves do not swim along), lighter on the crests and
// turquoise in the shallows around the islands. Rebuilt into one reused
// Float32Array every frame: no allocations while playing.
import { FLOATS_PER_VERTEX, rgb } from '../../js/gl/mesh.js';

const N = 60; // cells per side
const CELL = 22;
const DEEP = rgb('#13507a');
const CREST = rgb('#3f93c4');
const SHALLOW = rgb('#2696a3');

export function createSea(islands, { reducedMotion = false } = {}) {
  const data = new Float32Array(N * N * 6 * FLOATS_PER_VERTEX);
  const hgt = new Float32Array((N + 1) * (N + 1));
  const shallow = new Float32Array((N + 1) * (N + 1));
  const amp = reducedMotion ? 0.35 : 1;
  let lastX = NaN;
  let lastZ = NaN;

  const waveAt = (x, z, t) => amp * (
    0.55 * Math.sin(x * 0.061 + t * 1.15)
    + 0.4 * Math.sin(z * 0.083 - t * 0.85 + 1.3)
    + 0.22 * Math.sin((x + z) * 0.142 + t * 1.9)
  );

  let o = 0;
  const vert = (x, y, z, nx, ny, nz, c) => {
    data[o++] = x; data[o++] = y; data[o++] = z;
    data[o++] = nx; data[o++] = ny; data[o++] = nz;
    data[o++] = c[0]; data[o++] = c[1]; data[o++] = c[2];
    data[o++] = 0; data[o++] = 0;
  };
  const col = [0, 0, 0];
  const tri = (x0, z0, i0, x1, z1, i1, x2, z2, i2) => {
    const y0 = hgt[i0], y1 = hgt[i1], y2 = hgt[i2];
    const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
    const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= len; ny /= len; nz /= len;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const crest = Math.max(0, Math.min(1, ((y0 + y1 + y2) / 3) * 0.7 + 0.35));
    const sh = (shallow[i0] + shallow[i1] + shallow[i2]) / 3;
    for (let k = 0; k < 3; k++) {
      const base = DEEP[k] + (SHALLOW[k] - DEEP[k]) * sh;
      col[k] = base + (CREST[k] - base) * crest * 0.45;
    }
    // Wind the triangle counter-clockwise seen from above.
    vert(x0, y0, z0, nx, ny, nz, col);
    vert(x2, y2, z2, nx, ny, nz, col);
    vert(x1, y1, z1, nx, ny, nz, col);
  };

  return {
    data,
    // Rebuild around (cx, cz) at time t (seconds).
    build(cx, cz, t) {
      const ox = Math.round(cx / CELL - N / 2) * CELL;
      const oz = Math.round(cz / CELL - N / 2) * CELL;
      if (ox !== lastX || oz !== lastZ) {
        lastX = ox;
        lastZ = oz;
        for (let j = 0; j <= N; j++) {
          for (let i = 0; i <= N; i++) {
            const x = ox + i * CELL;
            const z = oz + j * CELL;
            let s = 0;
            for (const isl of islands) {
              const d = Math.hypot(x - isl.x, z - isl.y) - isl.r;
              if (d < 60) s = Math.max(s, 1 - Math.max(0, d) / 60);
            }
            shallow[j * (N + 1) + i] = s;
          }
        }
      }
      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) hgt[j * (N + 1) + i] = waveAt(ox + i * CELL, oz + j * CELL, t);
      }
      o = 0;
      for (let j = 0; j < N; j++) {
        const z0 = oz + j * CELL;
        const z1 = z0 + CELL;
        for (let i = 0; i < N; i++) {
          const x0 = ox + i * CELL;
          const x1 = x0 + CELL;
          const a = j * (N + 1) + i;
          const b = a + 1;
          const c = a + N + 1;
          const d = c + 1;
          tri(x0, z0, a, x1, z0, b, x1, z1, d);
          tri(x0, z0, a, x1, z1, d, x0, z1, c);
        }
      }
      return data;
    },
  };
}
