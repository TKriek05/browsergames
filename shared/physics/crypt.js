// Krochtkruipers: walking and dodging. Runs on the server and, for your own
// hero, on the client (prediction): only + - * / and Math.sqrt, positions
// rounded to 1/64 and exact in the snapshot.
import { COLS, ROWS, TILE, T } from '../maps/crypt-rooms.js';
import { BTN } from '../messages.js';
import { CRYPT } from '../games/crypt.js';

export const RUN = {
  SPEED: 92 / 30, // px per tick at 100 %
  DASH_SPEED: 270 / 30,
  DASH_T: 7, // ticks (also untouchable)
  DASH_CD: 48,
};

const q = (v) => Math.round(v * 64) / 64;

// x, y; dx, dy: last direction (×127, whole numbers); dash: ticks left; cd:
// ticks until the next dodge; cdMax and spd (percent) are set by the server.
export const STATE_KEYS = ['x', 'y', 'dx', 'dy', 'dash', 'cd', 'cdMax', 'spd', 'prev'];

export function createRunner(x = 0, y = 0) {
  return { x, y, dx: 127, dy: 0, dash: 0, cd: 0, cdMax: RUN.DASH_CD, spd: 100, prev: 0 };
}
export function copyRunner(d, s) {
  for (let i = 0; i < STATE_KEYS.length; i++) d[STATE_KEYS[i]] = s[STATE_KEYS[i]];
}

// spd 0 = cannot move (lying down).
export function stepRunner(s, ax, ay, buttons, tiles) {
  const press = (buttons & BTN.Y) !== 0 && (s.prev & BTN.Y) === 0;
  s.prev = buttons & 255;
  if (s.cd > 0) s.cd--;
  if (s.spd === 0) {
    s.dash = 0;
    return;
  }
  const mag = Math.sqrt(ax * ax + ay * ay);
  const moving = mag > 0.15;
  if (moving && s.dash === 0) {
    s.dx = Math.round((ax / mag) * 127);
    s.dy = Math.round((ay / mag) * 127);
  }
  if (press && s.cd === 0 && s.dash === 0) {
    s.dash = RUN.DASH_T;
    s.cd = s.cdMax;
  }
  if (s.dash > 0) {
    s.dash--;
    for (let i = 0; i < 2; i++) {
      s.x += ((s.dx / 127) * RUN.DASH_SPEED) / 2;
      s.y += ((s.dy / 127) * RUN.DASH_SPEED) / 2;
      collide(s, tiles, CRYPT.HERO_R);
    }
  } else if (moving) {
    const k = (RUN.SPEED * s.spd) / 100 / (mag > 1 ? mag : 1);
    s.x += ax * k;
    s.y += ay * k;
    collide(s, tiles, CRYPT.HERO_R);
  }
  s.x = q(s.x);
  s.y = q(s.y);
}

export function tileAt(tiles, x, y) {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  return tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS ? T.WALL : tiles[ty * COLS + tx];
}

// Push a circle (r < half a tile) out of every tile that is no floor.
export function collide(s, tiles, r) {
  const x0 = Math.floor((s.x - r) / TILE);
  const x1 = Math.floor((s.x + r) / TILE);
  const y0 = Math.floor((s.y - r) / TILE);
  const y1 = Math.floor((s.y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS && tiles[ty * COLS + tx] === T.FLOOR) continue;
      const rx = tx * TILE;
      const ry = ty * TILE;
      const cx = s.x < rx ? rx : s.x > rx + TILE ? rx + TILE : s.x;
      const cy = s.y < ry ? ry : s.y > ry + TILE ? ry + TILE : s.y;
      const dx = s.x - cx;
      const dy = s.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        s.x += (dx / d) * (r - d);
        s.y += (dy / d) * (r - d);
        continue;
      }
      // Centre inside the tile: leave along the shortest way.
      const left = s.x - rx;
      const right = rx + TILE - s.x;
      const top = s.y - ry;
      const bottom = ry + TILE - s.y;
      const m = Math.min(left, right, top, bottom);
      if (m === left) s.x = rx - r;
      else if (m === right) s.x = rx + TILE + r;
      else if (m === top) s.y = ry - r;
      else s.y = ry + TILE + r;
    }
  }
}

// Clear line for a shot (pits do not count) or, with walk = true, for feet.
export function clearLine(tiles, x0, y0, x1, y1, walk = false) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 5);
  for (let i = 1; i < n; i++) {
    const t = tileAt(tiles, x0 + (dx * i) / n, y0 + (dy * i) / n);
    if (t === T.WALL || (walk && t === T.PIT)) return false;
  }
  return true;
}
