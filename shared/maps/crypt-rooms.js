// Krochtkruipers: rooms from a seed. Client and server build the same room
// from (run seed, room number), so tiles never travel. Integer rng and
// + - * / only. A room is a grid with a wall around it; every floor tile can
// be reached from the entrance (what cannot is filled in).
import { createRng, rollInt } from '../rng.js';

export const COLS = 36;
export const ROWS = 20;
export const TILE = 16;
export const ROOM_W = COLS * TILE;
export const ROOM_H = ROWS * TILE;
export const T = { FLOOR: 0, WALL: 1, PIT: 2 }; // a pit stops walking, not shots

const MID = ROWS / 2;
const KEEP = 4; // columns at the entrance that stay free

function put(tiles, x, y, w, h, t) {
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) {
      if (i > KEEP && j > 0 && i < COLS - 2 && j < ROWS - 1) tiles[j * COLS + i] = t;
    }
  }
}

// Every layout leaves gaps of two tiles or more.
const LAYOUTS = [
  function pillars(tiles, rng) {
    const dx = rollInt(rng, 5, 7);
    const s = rollInt(rng, 1, 2);
    for (let x = 7; x < COLS - 4; x += dx) for (const y of [4, ROWS - 4 - s]) put(tiles, x, y, s, s, T.WALL);
    for (let x = 7 + Math.floor(dx / 2); x < COLS - 5; x += dx) put(tiles, x, MID - 1, 2, 2, rng() < 0.4 ? T.PIT : T.WALL);
  },
  function halls(tiles, rng) {
    for (const x of [rollInt(rng, 9, 12), rollInt(rng, 21, 25)]) {
      const gap = rollInt(rng, 3, ROWS - 7);
      put(tiles, x, 1, 1, gap - 1, T.WALL);
      put(tiles, x, gap + 4, 1, ROWS, T.WALL);
    }
  },
  function pool(tiles, rng) {
    const w = rollInt(rng, 8, 13);
    const h = rollInt(rng, 4, 7);
    put(tiles, Math.floor((COLS - w) / 2) + 1, Math.floor((ROWS - h) / 2), w, h, T.PIT);
    if (rng() < 0.5) put(tiles, Math.floor(COLS / 2), 1, 2, ROWS, T.FLOOR); // a bridge across
    for (const x of [8, COLS - 8]) put(tiles, x, MID - 1, 1, 2, T.WALL);
  },
  function cross(tiles, rng) {
    const cx = Math.floor(COLS / 2) + rollInt(rng, -2, 2);
    put(tiles, cx - 6, MID, 13, 1, T.WALL);
    put(tiles, cx, 5, 1, ROWS - 10, T.WALL);
    put(tiles, cx - 1, MID - 1, 3, 3, T.FLOOR);
    for (const y of [3, ROWS - 5]) put(tiles, cx - 11, y, 2, 2, T.PIT);
  },
  function blocks(tiles, rng) {
    for (let n = 0; n < 9; n++) {
      const x = rollInt(rng, 6, COLS - 7);
      const y = rollInt(rng, 3, ROWS - 6);
      put(tiles, x, y, rollInt(rng, 1, 3), rollInt(rng, 1, 3), rng() < 0.3 ? T.PIT : T.WALL);
    }
  },
];

export function isBossRoom(index, rooms) {
  return index === rooms - 1;
}

// { tiles, floor: [tile index …], start: [{ x, y } × 2], deco: seed for the client's decoration }
export function buildRoom(seed, index, boss = false) {
  const rng = createRng((Math.imul(seed ^ 0x9e3779b9, 31) + index * 7919) >>> 0);
  const tiles = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) tiles[y * COLS + x] = T.WALL;
  }
  if (boss) {
    for (const x of [9, COLS - 11]) for (const y of [4, ROWS - 6]) put(tiles, x, y, 2, 2, T.WALL);
  } else {
    LAYOUTS[rollInt(rng, 0, LAYOUTS.length - 1)](tiles, rng);
  }
  const floor = fillUnreachable(tiles, MID * COLS + 2);
  return {
    tiles, floor,
    start: [{ x: 2.5 * TILE, y: (MID - 1) * TILE }, { x: 2.5 * TILE, y: (MID + 1) * TILE }],
    deco: rollInt(rng, 0, 0x7fffffff),
  };
}

// Flood fill from the entrance; closed-off floor becomes wall. Returns the reachable tiles.
function fillUnreachable(tiles, from) {
  const seen = new Uint8Array(tiles.length);
  const list = [from];
  seen[from] = 1;
  for (let n = 0; n < list.length; n++) {
    const i = list[n];
    for (const j of [i - 1, i + 1, i - COLS, i + COLS]) {
      if (tiles[j] !== T.FLOOR || seen[j]) continue;
      seen[j] = 1;
      list.push(j);
    }
  }
  for (let i = 0; i < tiles.length; i++) if (tiles[i] === T.FLOOR && !seen[i]) tiles[i] = T.WALL;
  return list;
}
