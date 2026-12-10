// Verstoppertje bots: a coarse walk grid per map (cells of CELL units) and
// breadth-first distance fields towards a target. A field is computed once
// per new target into a buffer the bot owns (no allocations per tick).
const CELL = 4;
const FAR = 0x7fff;
const NX = Int8Array.of(1, -1, 0, 0, 1, 1, -1, -1); // 8 neighbours
const NY = Int8Array.of(0, 0, 1, -1, 1, -1, 1, -1);

export function createNav(map, radius) {
  const cols = Math.ceil(map.width / CELL);
  const rows = Math.ceil(map.height / CELL);
  const walls = new Uint8Array(cols * rows); // 1 = blocked by a solid
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const x = (cx + 0.5) * CELL;
      const y = (cy + 0.5) * CELL;
      for (const b of map.solids) {
        const nx = Math.max(b.x0, Math.min(b.x1, x));
        const ny = Math.max(b.y0, Math.min(b.y1, y));
        if ((x - nx) ** 2 + (y - ny) ** 2 < (radius + 0.6) ** 2) {
          walls[cy * cols + cx] = 1;
          break;
        }
      }
    }
  }
  const blocked = new Uint8Array(walls);
  const queue = new Int32Array(cols * rows);
  return {
    cols, rows, walls, blocked,
    cellOf: (x, y) => Math.min(rows - 1, Math.max(0, Math.floor(y / CELL))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(x / CELL))),
    newField: () => new Int16Array(cols * rows),

    // Props as obstacles too (for walkers that collide with them).
    markProps(t, r) {
      blocked.set(walls);
      for (let i = 0; i < t.count; i++) {
        const rr = t.r[i] + r;
        const x0 = Math.max(0, Math.floor((t.x[i] - rr) / CELL));
        const x1 = Math.min(cols - 1, Math.floor((t.x[i] + rr) / CELL));
        const y0 = Math.max(0, Math.floor((t.y[i] - rr) / CELL));
        const y1 = Math.min(rows - 1, Math.floor((t.y[i] + rr) / CELL));
        for (let cy = y0; cy <= y1; cy++) {
          for (let cx = x0; cx <= x1; cx++) {
            const dx = (cx + 0.5) * CELL - t.x[i];
            const dy = (cy + 0.5) * CELL - t.y[i];
            if (dx * dx + dy * dy < rr * rr) blocked[cy * cols + cx] = 1;
          }
        }
      }
    },

    // Distance (in steps) from every cell to the target point (x, y).
    // `useProps`: walk around props (the seeker) or only around solids.
    // Cells within `clear` of the target ignore props (the target itself is one).
    field(out, x, y, useProps, clear = 0) {
      const grid = useProps ? blocked : walls;
      const cl2 = clear * clear;
      out.fill(FAR);
      const start = this.cellOf(x, y);
      let head = 0;
      let tail = 0;
      out[start] = 0;
      queue[tail++] = start;
      while (head < tail) {
        const c = queue[head++];
        const cx = c % cols;
        const cy = (c - cx) / cols;
        const d = out[c] + 1;
        for (let j = 0; j < 8; j++) {
          const ox = NX[j];
          const oy = NY[j];
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const n = ny * cols + nx;
          if (out[n] <= d) continue;
          const near = cl2 > 0 && ((nx + 0.5) * CELL - x) ** 2 + ((ny + 0.5) * CELL - y) ** 2 < cl2;
          const g = near ? walls : grid;
          if (g[n]) continue;
          // No cutting corners past a blocked cell.
          if (ox && oy && (g[cy * cols + nx] || g[ny * cols + cx])) continue;
          out[n] = d;
          queue[tail++] = n;
        }
      }
    },

    // Unit direction from (x, y) towards the lowest neighbour of the field,
    // written into dir { x, y }. Returns the distance in steps (FAR = no way).
    steer(f, x, y, dir) {
      const c = this.cellOf(x, y);
      const cx = c % cols;
      const cy = (c - cx) / cols;
      let best = f[c];
      let bx = -1;
      let by = -1;
      for (let j = 0; j < 8; j++) {
        const nx = cx + NX[j];
        const ny = cy + NY[j];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const v = f[ny * cols + nx];
        if (v < best) {
          best = v;
          bx = nx;
          by = ny;
        }
      }
      if (bx < 0) {
        dir.x = 0;
        dir.y = 0;
        return f[c];
      }
      const tx = (bx + 0.5) * CELL - x;
      const ty = (by + 0.5) * CELL - y;
      const len = Math.hypot(tx, ty) || 1;
      dir.x = tx / len;
      dir.y = ty / len;
      return f[c];
    },
  };
}

export const NAV_FAR = FAR;
