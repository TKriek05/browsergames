// Rammelrand stages: side view, x to the right, y up, 1 unit ≈ half a fighter.
// Everything that moves (platforms, the swinging lamp, the stampers, the gush
// of water, the wind, the toy train) is a pure function of (stage, stage tick
// k): nothing of it is sent.
import { sinTurn, cosTurn, phase } from '../physics/tumble.js';

export const HAZ = { NONE: 0, LAMP: 1, STAMP: 2, GUSH: 3, WIND: 4, TRAIN: 5 };

// solids: { x0, x1, y (top), b (bottom) }. plats: one-way platforms
// { x, y, hw (half width), mx, my (amplitude), P (period in ticks, 0 = still), off }.
// solids + plats ≤ 7 (3 bits on the wire). pads: where power-ups appear.
export const BRAWL_STAGES = [
  {
    id: 'zolder', name: 'Zolderplank',
    solids: [{ x0: -11, x1: 11, y: 0, b: -2.4 }],
    // Two old books on strings at different heights, swaying gently: the high
    // one is in reach of the lamp at the end of its swing (high ground at a price).
    plats: [
      { x: -6.6, y: 2.6, hw: 2.4, mx: 0.8, my: 0, P: 210, off: 0 },
      { x: 6.2, y: 4.5, hw: 2.3, mx: 0.8, my: 0, P: 210, off: 105 },
    ],
    // A hanging lamp swinging over the shelf.
    hazard: { type: HAZ.LAMP, x: 0, y: 15.5, L: 11.2, r: 0.95, amp: 0.125, P: 168, dmg: 9, base: 17, grow: 0.12 },
    pads: [{ x: -6.6, y: 2.6 }, { x: 6.2, y: 4.5 }, { x: 0, y: 0 }],
  },
  {
    id: 'werkbank', name: 'Werkbank',
    solids: [{ x0: -13, x1: -2.6, y: 0, b: -2.6 }, { x0: 2.6, x1: 13, y: 0, b: -2.6 }],
    plats: [
      { x: 0, y: 2.9, hw: 2.1, mx: 5.2, my: 0, P: 264, off: 0 }, // tray on a rail, over the gap
      { x: 0, y: 6.2, hw: 2.8, mx: 0, my: 0, P: 0, off: 0 },
    ],
    // Two stampers taking turns: rest → shake (warning) → slam → rise.
    hazard: { type: HAZ.STAMP, xs: [-9.6, 9.6], hw: 1.25, h: 1.6, top: 8.2, P: 300, WARN: 24, SLAM: 5, HOLD: 9, RISE: 30, dmg: 13, base: 20, grow: 0.14 },
    pads: [{ x: 0, y: 6.2 }, { x: -6, y: 0 }, { x: 6, y: 0 }],
  },
  {
    id: 'dakgoot', name: 'Dakgoot',
    solids: [{ x0: -10.5, x1: 10.5, y: 0, b: -1.8 }],
    plats: [
      { x: -6.2, y: 3.4, hw: 2.1, mx: 0, my: 1.1, P: 210, off: 0 }, // buckets on the washing line
      { x: 6.2, y: 3.4, hw: 2.1, mx: 0, my: 1.1, P: 210, off: 105 },
      { x: 0, y: 5.9, hw: 2.3, mx: 0, my: 0, P: 0, off: 0 },
    ],
    // A gush of rain water through the gutter: pushes whoever stands low.
    hazard: { type: HAZ.GUSH, P: 330, WARN: 40, RUN: 62, from: 14, hw: 2.1, h: 1.1, push: 2.6, max: 15 },
    pads: [{ x: 0, y: 5.9 }, { x: -4, y: 0 }, { x: 4, y: 0 }],
  },
  {
    id: 'vensterbank', name: 'Vensterbank',
    solids: [{ x0: -12, x1: 12, y: 0, b: -2.2 }],
    plats: [
      { x: -7.2, y: 3.3, hw: 1.9, mx: 0, my: 0, P: 0, off: 0 }, // flower pots
      { x: 7.2, y: 3.3, hw: 1.9, mx: 0, my: 0, P: 0, off: 0 },
      { x: 0, y: 4.2, hw: 2.4, mx: 3.4, my: 1.4, P: 240, off: 60 }, // a paper bird on a thread, drifting in circles
    ],
    // Wind through the open window: first a warning flutter, then a gust that
    // pushes everyone above the sill sideways; it comes from the other side every time.
    hazard: { type: HAZ.WIND, P: 300, WARN: 45, RUN: 75, y0: -1, push: 0.85, max: 9 },
    pads: [{ x: -7.2, y: 3.3 }, { x: 7.2, y: 3.3 }, { x: 0, y: 0 }],
  },
  {
    id: 'speelkist', name: 'Speelgoedkist',
    solids: [{ x0: -12.5, x1: -3.2, y: 0, b: -2.4 }, { x0: 3.2, x1: 12.5, y: 0, b: -2.4 }],
    plats: [
      { x: 0, y: 1.4, hw: 2.2, mx: 0, my: 2.2, P: 180, off: 0 }, // a block lift over the gap
      { x: -7.8, y: 4.6, hw: 2.0, mx: 0, my: 0, P: 0, off: 0 },
      { x: 7.8, y: 4.6, hw: 2.0, mx: 0, my: 0, P: 0, off: 0 },
    ],
    // A wind-up train races over the floors: whistle (warning), then it rolls
    // from one end to the other and knocks over whoever is on the floor.
    hazard: { type: HAZ.TRAIN, P: 360, WARN: 40, RUN: 50, from: 15, hw: 1.6, h: 1.5, dmg: 11, base: 18, grow: 0.13 },
    pads: [{ x: -7.8, y: 4.6 }, { x: 7.8, y: 4.6 }, { x: 0, y: 1.4 }],
  },
];
export const stageIndex = (id) => BRAWL_STAGES.findIndex((s) => s.id === id);

// Out of these bounds = out of the round (a life lost).
export const BLAST = { L: -25, R: 25, T: 21, B: -12 }; // T: above every fighter's own best recovery (test)
export const SPAWN_X = [-7.5, 7.5, -4.2, 4.2, -9.4, 9.4]; // by order of play
export const RESPAWN_Y = 9;

export const outOfBounds = (x, y) => x < BLAST.L || x > BLAST.R || y < BLAST.B || y > BLAST.T;

// Position of platform p at tick k (fractional k is fine for drawing).
export function platX(p, k) {
  return p.P && p.mx ? p.x + p.mx * sinTurn(phase(k, p.P, p.off)) : p.x;
}
export function platY(p, k) {
  return p.P && p.my ? p.y + p.my * sinTurn(phase(k, p.P, p.off)) : p.y;
}

// The lamp's bulb at tick k.
export function lampAt(h, k, out) {
  const a = h.amp * sinTurn(phase(k, h.P, 0));
  out.x = h.x + h.L * sinTurn(a);
  out.y = h.y - h.L * cosTurn(a);
  out.a = a;
  return out;
}

// Stamper i at tick k: out = { y (bottom of the block), warn, hot (hits now) }.
export function stampAt(h, i, k, out) {
  let t = Math.floor(phase(k, h.P, (i * h.P) / h.xs.length) * h.P * 16 + 0.5) / 16;
  t -= h.P - h.WARN - h.SLAM - h.HOLD - h.RISE;
  out.warn = false;
  out.hot = false;
  out.y = h.top;
  if (t < 0) return out;
  if (t < h.WARN) {
    out.warn = true;
    return out;
  }
  t -= h.WARN;
  if (t < h.SLAM) {
    out.hot = true;
    out.y = h.top * (1 - (t + 1) / h.SLAM);
    if (out.y < 0) out.y = 0;
    return out;
  }
  t -= h.SLAM;
  if (t < h.HOLD) {
    out.hot = t < 2;
    out.y = 0;
    return out;
  }
  out.y = h.top * ((t - h.HOLD) / h.RISE);
  return out;
}

// The gush at tick k: out = { on, warn, x, dir }. It comes from the other side every time.
export function gushAt(h, k, out) {
  const full = phase(k, h.P * 2, 0) * 2; // two cycles: one per direction
  const dir = full < 1 ? 1 : -1;
  const t = Math.floor((full < 1 ? full : full - 1) * h.P * 16 + 0.5) / 16 - (h.P - h.WARN - h.RUN);
  out.dir = dir;
  out.warn = t >= 0 && t < h.WARN;
  out.on = t >= h.WARN;
  out.x = out.on ? dir * (-h.from + (2 * h.from * (t - h.WARN)) / h.RUN) : -dir * h.from;
  return out;
}

// The wind at tick k: out = { on, warn, dir }. Same rhythm as the gush.
export function windAt(h, k, out) {
  const full = phase(k, h.P * 2, 0) * 2;
  const dir = full < 1 ? 1 : -1;
  const t = Math.floor((full < 1 ? full : full - 1) * h.P * 16 + 0.5) / 16 - (h.P - h.WARN - h.RUN);
  out.dir = dir;
  out.warn = t >= 0 && t < h.WARN;
  out.on = t >= h.WARN;
  out.x = 0;
  return out;
}

// The train at tick k: out = { on, warn, x (front middle), dir }.
export const trainAt = gushAt;

const hz = { x: 0, y: 0, a: 0, warn: false, hot: false, on: false, dir: 1 };

// Does the stage hit a body (feet at x, y, half width w, height h) at tick k?
// Returns 0, or the direction (-1 / 1) it knocks the body away.
export function hazardHit(S, k, x, y, w, h) {
  const H = S.hazard;
  if (H.type === HAZ.LAMP) {
    lampAt(H, k, hz);
    const nx = hz.x < x - w ? x - w : hz.x > x + w ? x + w : hz.x;
    const ny = hz.y < y ? y : hz.y > y + h ? y + h : hz.y;
    const dx = nx - hz.x;
    const dy = ny - hz.y;
    if (dx * dx + dy * dy > H.r * H.r) return 0;
    // Away with the swing (its direction of travel at this tick).
    const p = phase(k, H.P, 0);
    return p < 0.25 || p >= 0.75 ? 1 : -1;
  }
  if (H.type === HAZ.STAMP) {
    for (let i = 0; i < H.xs.length; i++) {
      const dx = x - H.xs[i];
      if (dx > H.hw + w || dx < -H.hw - w) continue;
      stampAt(H, i, k, hz);
      if (hz.hot && hz.y < y + h && hz.y + H.h + (H.top / H.SLAM) > y) return H.xs[i] > 0 ? -1 : 1; // back to the middle
    }
  }
  if (H.type === HAZ.TRAIN) {
    trainAt(H, k, hz);
    const d = x - hz.x;
    if (hz.on && y < H.h && y > -0.6 && d < H.hw + w && d > -H.hw - w) return hz.dir;
  }
  return 0;
}
