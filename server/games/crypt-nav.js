// Krochtkruipers: distance fields over the room grid. One breadth-first
// search per hero serves every monster that hunts it.
import { COLS, ROWS, TILE, T } from '../../shared/maps/crypt-rooms.js';

const N = COLS * ROWS;
const queue = new Int32Array(N);
const FAR = 0x7fff;
const SIDE = [-1, 1, -COLS, COLS];
// Neighbours: the four sides, then the diagonals with the two sides they pass.
const DIAG = [[-1, -COLS], [1, -COLS], [-1, COLS], [1, COLS]];

export const cellOf = (x, y) => Math.max(0, Math.min(ROWS - 1, Math.floor(y / TILE))) * COLS + Math.max(0, Math.min(COLS - 1, Math.floor(x / TILE)));

export function createField() {
  return { dist: new Int16Array(N).fill(FAR), from: -1 };
}

// Steps from every floor tile to (x, y). Skips the work when the target is still on the same tile.
export function fillField(field, tiles, x, y) {
  const from = cellOf(x, y);
  if (from === field.from) return;
  field.from = from;
  const { dist } = field;
  dist.fill(FAR);
  dist[from] = 0;
  queue[0] = from;
  let tail = 1;
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    const d = dist[i] + 1;
    for (let k = 0; k < 4; k++) {
      const j = i + SIDE[k];
      if (j < 0 || j >= N || tiles[j] !== T.FLOOR || dist[j] <= d) continue;
      dist[j] = d;
      queue[tail++] = j;
    }
  }
}

// Direction (not normalised) from (x, y) to the next tile towards the target, into out.
// False when there is no way.
export function followField(field, x, y, out) {
  const { dist } = field;
  const i = cellOf(x, y);
  let best = -1;
  let bestD = dist[i];
  for (let k = 0; k < 4; k++) {
    const d = dist[i + SIDE[k]];
    if (d < bestD) {
      bestD = d;
      best = i + SIDE[k];
    }
  }
  for (let k = 0; k < 4; k++) {
    const [a, b] = DIAG[k];
    if (dist[i + a] === FAR || dist[i + b] === FAR) continue; // no cutting corners
    const d = dist[i + a + b];
    if (d < bestD) {
      bestD = d;
      best = i + a + b;
    }
  }
  if (best < 0) return false;
  out.x = ((best % COLS) + 0.5) * TILE - x;
  out.y = (Math.floor(best / COLS) + 0.5) * TILE - y;
  return true;
}

export const stepsTo = (field, x, y) => field.dist[cellOf(x, y)];
