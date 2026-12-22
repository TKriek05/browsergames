// Verstoppertje maps. Units ≈ 10 cm, x to the right, y down (3D: x, height, y).
// solids: axis-aligned boxes { x0, y0, x1, y1, h, kind } that block walking;
//   those at least HD.LOS_HEIGHT tall also block sight and pointing.
// zones: rectangles where the seed places n props, types from the list.
// keepClear: boxes where no prop may stand or slide (doorways, the seeker's start).
// The look per kind/map lives in public/games/hide/world.js.
import { PROP } from '../games/hide.js';

const box = (x0, y0, x1, y1, h, kind) => ({ x0, y0, x1, y1, h, kind });
const P = PROP;
const WALL = 30;

// Walls along a line with gaps (doorways): [from, to] pairs on the other axis.
function hWall(y, x0, x1, gaps, kind = 'wall', h = WALL, t = 2) {
  const out = [];
  let x = x0;
  for (const [g0, g1] of [...gaps, [x1, x1]]) {
    if (g0 > x) out.push(box(x, y - t, g0, y + t, h, kind));
    x = g1;
  }
  return out;
}
function vWall(x, y0, y1, gaps, kind = 'wall', h = WALL, t = 2) {
  const out = [];
  let y = y0;
  for (const [g0, g1] of [...gaps, [y1, y1]]) {
    if (g0 > y) out.push(box(x - t, y, x + t, g0, h, kind));
    y = g1;
  }
  return out;
}

// --- Het huis: woonkamer, keuken, slaapkamer en een rommelkamer -------------------
const huis = {
  key: 'huis',
  width: 200,
  height: 140,
  seekerSpawn: { x: 160, y: 70, yaw: Math.PI },
  hiderSpawn: { x: 60, y: 60 },
  solids: [
    // Outer walls (with windows drawn in the client).
    box(0, 0, 200, 3, WALL, 'outer'), box(0, 137, 200, 140, WALL, 'outer'),
    box(0, 0, 3, 140, WALL, 'outer'), box(197, 0, 200, 140, WALL, 'outer'),
    // Inner walls with doorways.
    ...vWall(120, 3, 80, [[30, 48]]),
    ...hWall(80, 3, 197, [[28, 46], [138, 158]]),
    ...vWall(80, 80, 137, [[98, 116]]),
    // Furniture (not props: it never moves).
    box(16, 6, 54, 18, 8, 'sofa'),
    box(26, 30, 46, 42, 5, 'coffee'),
    box(80, 40, 104, 58, 8, 'table'),
    box(88, 3, 116, 9, 22, 'bookcase'),
    box(123, 3, 197, 13, 10, 'counter'),
    box(146, 30, 174, 42, 10, 'island'),
    box(5, 98, 33, 134, 6, 'bed'),
    box(52, 129, 77, 137, 24, 'wardrobe'),
    box(150, 120, 182, 134, 8, 'desk'),
    box(84, 83, 118, 89, 20, 'shelf'),
  ],
  keepClear: [
    box(110, 26, 130, 52, 0), box(24, 72, 50, 90, 0), box(134, 72, 162, 90, 0), box(152, 62, 168, 78, 0), box(72, 94, 88, 120, 0),
    box(3, 82, 33, 98, 0), // the narrow strip above the bed
  ],
  zones: [
    { x0: 4, y0: 4, x1: 116, y1: 77, n: 16, types: [P.chair, P.chair, P.plant, P.plant, P.vase, P.lamp, P.books, P.stool, P.clock, P.chest] },
    { x0: 124, y0: 15, x1: 196, y1: 77, n: 10, types: [P.chair, P.chair, P.stool, P.stool, P.vase, P.plant, P.barrel, P.can] },
    { x0: 4, y0: 84, x1: 77, y1: 136, n: 9, types: [P.chest, P.lamp, P.books, P.books, P.plant, P.vase, P.chair, P.clock] },
    { x0: 84, y0: 92, x1: 196, y1: 136, n: 14, types: [P.chest, P.chest, P.books, P.barrel, P.lamp, P.chair, P.stool, P.plant, P.clock, P.pumpkin, P.vase] },
  ],
};

// --- De tuin: hagen, een schuur, een vijver en de moestuin --------------------------
const tuin = {
  key: 'tuin',
  width: 220,
  height: 160,
  seekerSpawn: { x: 110, y: 150, yaw: -Math.PI / 2 },
  hiderSpawn: { x: 110, y: 80 },
  solids: [
    box(0, 0, 220, 3, 16, 'fence'), box(0, 157, 220, 160, 16, 'fence'),
    box(0, 0, 3, 160, 16, 'fence'), box(217, 0, 220, 160, 16, 'fence'),
    // Tall hedges split the garden into rooms.
    ...hWall(55, 3, 120, [[40, 62]], 'hedge', 20, 3),
    ...vWall(120, 3, 100, [[24, 44], [66, 84]], 'hedge', 20, 3),
    ...hWall(108, 150, 217, [[176, 196]], 'hedge', 20, 3),
    // Shed, pond, raised beds, a bench and a low hedge (you can see over it).
    box(168, 10, 206, 40, 28, 'shed'),
    box(40, 92, 80, 122, 1, 'pond'),
    box(140, 124, 160, 150, 5, 'bed'),
    box(172, 124, 192, 150, 5, 'bed'),
    box(10, 136, 34, 142, 7, 'bench'),
    box(70, 5, 100, 10, 9, 'lowhedge'),
    box(135, 60, 145, 70, 26, 'tree'),
    box(18, 70, 26, 78, 26, 'tree'),
  ],
  keepClear: [box(36, 48, 66, 62, 0), box(112, 20, 128, 48, 0), box(112, 62, 128, 88, 0), box(172, 100, 200, 116, 0), box(100, 140, 120, 157, 0),
    box(160, 111, 217, 124, 0), box(160, 124, 172, 157, 0), box(206, 3, 217, 44, 0)], // along the vegetable beds and behind the shed: too narrow for a prop,
  zones: [
    { x0: 4, y0: 4, x1: 116, y1: 51, n: 12, types: [P.plant, P.plant, P.gnome, P.can, P.chair, P.vase, P.pumpkin, P.stool] },
    { x0: 124, y0: 4, x1: 214, y1: 104, n: 13, types: [P.barrel, P.chest, P.can, P.gnome, P.plant, P.stool, P.chest] },
    { x0: 4, y0: 59, x1: 116, y1: 154, n: 13, types: [P.plant, P.gnome, P.gnome, P.vase, P.chair, P.pumpkin, P.can, P.lamp] },
    { x0: 124, y0: 112, x1: 214, y1: 154, n: 10, types: [P.pumpkin, P.pumpkin, P.can, P.gnome, P.barrel, P.plant, P.stool] },
  ],
};

export const HIDE_MAPS = Object.freeze({ huis, tuin });
export const HIDE_MAP_KEYS = Object.freeze(Object.keys(HIDE_MAPS));
