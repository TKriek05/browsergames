// Tuimelrace courses. A course is built from (id, seed): the layout is fixed
// per course, the seed varies speeds, start phases and turning directions.
// Everything that moves is described by numbers (period P in ticks, offset,
// amplitude) and evaluated as a pure function of the course tick in
// shared/physics/tumble.js, so a snapshot never carries obstacle state.
//
// Coordinates: x sideways (the path is centred on x = 0), y forward from the
// start, z up. Boxes: centre (cx, cy), half sizes (hx, hy), top z, thickness th.
import { createRng } from '../rng.js';
import { HZ, TB } from '../physics/tumble.js';
import { ijs, jungle, ruimte } from './tumble-courses-extra.js';
import { snoep } from './tumble/snoep.js';
import { piraten } from './tumble/piraten.js';
import { vulkaan } from './tumble/vulkaan.js';
import { daken } from './tumble/daken.js';
import { kermis } from './tumble/kermis.js';
import { woestijn } from './tumble/woestijn.js';
import { koraal } from './tumble/koraal.js';
import { klok } from './tumble/klok.js';
import { boeken } from './tumble/boeken.js';
import { polder } from './tumble/polder.js';

export const TUMBLE_COURSES = [
  { id: 'fabriek', name: 'Speelgoedfabriek' },
  { id: 'kasteel', name: 'Kasteel Kantelburcht' },
  { id: 'wolken', name: 'Wolkenparcours' },
  { id: 'ijs', name: 'Glibbergletsjer' },
  { id: 'jungle', name: 'Junglerunie' },
  { id: 'ruimte', name: 'Sterrenstation' },
  { id: 'snoep', name: 'Snoepsprint' },
  { id: 'piraten', name: 'Piratenbaai' },
  { id: 'vulkaan', name: 'Lavakloof' },
  { id: 'daken', name: 'Dakenrace' },
  { id: 'kermis', name: 'Kermiskolder' },
  { id: 'woestijn', name: 'Zandstormwoestijn' },
  { id: 'koraal', name: 'Koraalkloof' },
  { id: 'klok', name: 'De Grote Klok' },
  { id: 'boeken', name: 'Boekenberg' },
  { id: 'polder', name: 'Poldermarathon' },
];
export const courseIndex = (id) => Math.max(0, TUMBLE_COURSES.findIndex((c) => c.id === id));

const BUCKET = 8;
const Y0 = -16;
const LANE_SPREAD = 1.7;

function builder(seed) {
  const rng = createRng(seed);
  const C = { boxes: [], hazards: [], checkpoints: [], route: [], y: -8, finishY: 0, length: 0 };
  const vary = (base, spread = 0.15) => base * (1 - spread + rng() * spread * 2);
  const api = {
    C,
    rng,
    // Period in ticks from seconds (± 15 %), a random start offset, a random sign.
    period: (sec) => Math.max(30, Math.round(vary(sec) * 30)),
    offset: (P) => Math.floor(rng() * P),
    sign: () => (rng() < 0.5 ? -1 : 1),

    box(o) {
      const b = {
        cx: 0, cy: 0, z: 0, hx: 7, hy: 2, th: 1.2, mx: 0, my: 0, mz: 0, tilt: 0, P: 0, off: 0, cvx: 0, cvy: 0,
        cp: -1, finish: false, ice: false, bounce: 0, look: 'floor', ...o,
      };
      C.boxes.push(b);
      return C.boxes.length - 1;
    },

    // A floor piece of length len starting at the cursor; moves the cursor on.
    floor(len, o = {}) {
      const i = api.box({ cy: C.y + len / 2, hy: len / 2, hx: (o.w ?? 14) / 2, ...o });
      C.y += len;
      return i;
    },

    gap(len) {
      C.y += len;
    },

    // Low walls along both sides of a stretch (too high to step over).
    rails(y0, len, w, z = 0, look = 'rail') {
      for (const s of [-1, 1]) api.box({ cx: s * (w / 2 + 0.35), cy: y0 + len / 2, hx: 0.35, hy: len / 2, z: z + 1.3, th: 2.6, look });
    },

    checkpoint(len, o = {}) {
      const cp = C.checkpoints.length;
      const z = o.z ?? 0;
      const box = api.floor(len, { look: 'checkpoint', ...o, cp });
      C.checkpoints.push({ x: o.cx ?? 0, y: C.boxes[box].cy, z, spread: LANE_SPREAD, box });
      if (o.route !== false) api.route(o.cx ?? 0, C.y - 1);
      return box;
    },

    finish(len, o = {}) {
      C.finishY = C.y + 2;
      api.floor(len, { look: 'finish', finish: true, ...o });
      api.route(o.cx ?? 0, C.finishY + 3);
      C.length = C.y;
    },

    hazard(o) {
      const h = { type: HZ.SWEEP, cx: 0, cy: 0, cz: 0, L: 7, r: 0.45, w: 0.5, z0: 0.1, zh: 0.9, P: 90, off: 0, dir: 1, amp: 0, arms: 1, post: 0, look: 'bar', ...o };
      if (h.type === HZ.SWEEP) {
        // The axle: a post too high to stand on (drawn with the bar).
        h.post = h.z0 + 3.2;
        api.box({ cx: h.cx, cy: h.cy, hx: 0.55, hy: 0.55, z: h.post, th: 3.6, look: 'hidden' });
      }
      C.hazards.push(h);
    },

    route(x, y) {
      C.route.push({ x, y });
    },
  };
  return api;
}

// --- Speelgoedfabriek: conveyor belts, sliding tiles, windmills, a double sweeper ---------------
function fabriek(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // Conveyor belt running backwards, with a low sweeper to jump.
  const beltY = C.y;
  B.floor(24, { look: 'belt', cvy: -3.2 });
  B.rails(beltY, 24, 14);
  B.hazard({ cy: beltY + 12, L: 7.6, P: B.period(3.2), dir: B.sign(), off: B.offset(96), look: 'sweeper' });
  B.route(0, C.y - 1);
  // Sliding tiles over the goo: one wide tile per row, rows slide out of step.
  B.gap(2);
  const P = B.period(2.8);
  const off = B.offset(P);
  for (let i = 0; i < 3; i++) {
    B.box({ cy: C.y + 2, hy: 2, hx: 3, mx: 4, P, off: off + Math.round((i * P) / 3), look: 'tile' });
    B.route(0, C.y + 2);
    C.y += 6;
  }
  B.checkpoint(12);
  // Two windmills across a narrower floor.
  const millY = C.y;
  B.floor(30, { w: 10, look: 'metal' });
  const d = B.sign();
  B.hazard({ type: HZ.WHEEL, cy: millY + 9, cz: 5.4, L: 5, r: 0.5, w: 0.5, arms: 2, P: B.period(3.6), dir: d, off: B.offset(108), look: 'windmill' });
  B.hazard({ type: HZ.WHEEL, cy: millY + 21, cz: 5.4, L: 5, r: 0.5, w: 0.5, arms: 2, P: B.period(3.2), dir: -d, off: B.offset(96), look: 'windmill' });
  B.route(0, C.y - 1);
  B.checkpoint(8, { w: 12 });
  // A slow elevator pair up to the turntable.
  B.gap(1.5);
  const eP = B.period(3);
  B.box({ cx: -3, cy: C.y + 2.5, hy: 2.5, hx: 2.5, z: 1, mz: 1, P: eP, off: 0, look: 'lift' });
  B.box({ cx: 3, cy: C.y + 2.5, hy: 2.5, hx: 2.5, z: 1, mz: 1, P: eP, off: eP >> 1, look: 'lift' });
  B.route(-3, C.y + 2.5);
  C.y += 6.5;
  // Turntable with a low and a high sweeper turning against each other.
  const tableY = C.y;
  B.floor(24, { w: 17, z: 2, look: 'turntable' });
  B.route(0, C.y - 1);
  const tP = B.period(3.8);
  const td = B.sign();
  B.hazard({ cy: tableY + 12, L: 8.4, z0: 2.1, zh: 0.9, P: tP, dir: td, off: B.offset(tP), look: 'sweeper' });
  B.hazard({ cy: tableY + 12, L: 8.4, z0: 4.4, zh: 0.8, P: B.period(2.6), dir: -td, off: B.offset(78), look: 'sweeperHigh' });
  B.finish(14, { z: 2 });
}

// --- Kasteel Kantelburcht: hammers over the drawbridge, seesaws, pendulums on the wall -----------
function kasteel(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start' });
  // Narrow drawbridge over the moat with two swinging hammers.
  const bridgeY = C.y;
  B.floor(28, { w: 6, look: 'bridge' });
  const hP = B.period(2.8);
  const hOff = B.offset(hP);
  B.hazard({ type: HZ.HAMMER, cy: bridgeY + 9, cz: 9.6, L: 8, r: 1.1, w: 0.9, amp: 0.16, P: hP, off: hOff, look: 'hammer' });
  B.hazard({ type: HZ.HAMMER, cy: bridgeY + 19, cz: 9.6, L: 8, r: 1.1, w: 0.9, amp: 0.16, P: hP, off: hOff + (hP >> 1), look: 'hammer' });
  B.route(0, C.y - 1);
  B.checkpoint(10, { w: 16 });
  // Three seesaws, tilting out of step.
  for (let i = 0; i < 3; i++) {
    B.gap(1.6);
    const P = B.period(4.2);
    B.box({ cy: C.y + 4, hy: 4, hx: 5, tilt: 0.3, P, off: B.offset(P), look: 'seesaw' });
    B.route(0, C.y + 4);
    C.y += 8;
  }
  B.gap(1.6);
  // Stairs up to the wall walk.
  B.floor(4, { w: 12, look: 'stone' });
  B.floor(3, { w: 12, z: 0.5, look: 'stone' });
  B.floor(3, { w: 12, z: 1, look: 'stone' });
  B.floor(3, { w: 12, z: 1.5, look: 'stone' });
  B.checkpoint(8, { w: 12, z: 2 });
  // Wall walk with three pendulum balls.
  const wallY = C.y;
  B.floor(22, { w: 9, z: 2, look: 'wall' });
  const pP = B.period(2.4);
  const pOff = B.offset(pP);
  for (let i = 0; i < 3; i++) {
    B.hazard({ type: HZ.HAMMER, cy: wallY + 5 + i * 6, cz: 11.5, L: 8.2, r: 1.2, w: 1.2, amp: 0.13, P: pP, off: pOff + Math.round((i * pP) / 3), look: 'ball' });
  }
  B.route(0, C.y - 1);
  // Gaps in the wall walk (crumbled stones).
  for (let i = 0; i < 2; i++) {
    B.gap(3);
    B.floor(6, { w: 9, z: 2, look: 'wall' });
    B.route(0, C.y - 1);
  }
  B.finish(14, { w: 14, z: 2, look: 'tower' });
}

// --- Wolkenparcours: cloud ferries, bobbing stones, rainbow sweepers, seesaw clouds, lifts -------
function wolken(B) {
  const { C } = B;
  B.checkpoint(14, { look: 'start', route: false });
  B.route(-3.4, C.y - 0.6); // wait for the left ferry at the edge
  // Two ferries over a big gap, moving forwards and back out of step.
  const fy = C.y;
  const fP = B.period(4.6);
  const fOff = B.offset(fP);
  B.box({ cx: -3.4, cy: fy + 9, hx: 2.6, hy: 2.6, my: 6.2, P: fP, off: fOff, look: 'cloud' });
  B.box({ cx: 3.4, cy: fy + 9, hx: 2.6, hy: 2.6, my: 6.2, P: fP, off: fOff + (fP >> 1), look: 'cloud' });
  C.y += 18;
  B.floor(4, { look: 'cloud' });
  B.route(0, C.y - 1);
  // Bobbing stepping stones in a zigzag.
  const sP = B.period(2.4);
  const sOff = B.offset(sP);
  for (let i = 0; i < 4; i++) {
    const x = i % 2 ? 2.2 : -2.2;
    B.gap(1.8);
    B.box({ cx: x, cy: C.y + 1.8, hx: 1.9, hy: 1.8, z: 0.4, mz: 0.9, P: sP, off: sOff + Math.round((i * sP) / 4), look: 'stone' });
    B.route(x, C.y + 1.8);
    C.y += 3.6;
  }
  B.gap(1.8);
  B.checkpoint(10);
  // Rainbow bridge with two sweepers.
  const rbY = C.y;
  B.floor(30, { w: 7, look: 'rainbow' });
  B.hazard({ cy: rbY + 8, L: 4.6, P: B.period(2.2), dir: B.sign(), off: B.offset(66), look: 'sweeper' });
  B.hazard({ cy: rbY + 21, L: 4.6, arms: 2, P: B.period(3.4), dir: B.sign(), off: B.offset(102), look: 'sweeper' });
  B.route(0, C.y - 1);
  // Two seesaw clouds.
  for (let i = 0; i < 2; i++) {
    B.gap(1.6);
    const P = B.period(3.8);
    B.box({ cy: C.y + 4.5, hy: 4.5, hx: 5.5, tilt: 0.34, P, off: B.offset(P), look: 'cloudTilt' });
    B.route(0, C.y + 4.5);
    C.y += 9;
  }
  B.gap(1.6);
  B.checkpoint(8);
  // Lifts up to the finish cloud.
  const lP = B.period(3.4);
  const lOff = B.offset(lP);
  for (let i = 0; i < 3; i++) {
    B.gap(1.2);
    B.box({ cx: 0, cy: C.y + 2.2, hx: 3, hy: 2.2, z: 1.2 + i * 1.3, mz: 1, P: lP, off: lOff + Math.round((i * lP) / 3), look: 'lift' });
    B.route(0, C.y + 2.2);
    C.y += 4.4;
  }
  B.gap(1.2);
  B.finish(14, { z: 4, look: 'finish' });
}

const BUILD = {
  fabriek, kasteel, wolken, ijs, jungle, ruimte,
  snoep,
  piraten,
  vulkaan,
  daken,
  kermis,
  woestijn,
  koraal,
  klok,
  boeken,
  polder,
};

// Index boxes and hazards per stretch of BUCKET units along y, so a query
// only looks at what is near (moving boxes count for their whole path).
function index(C) {
  C.y0 = Y0;
  C.bucket = BUCKET;
  C.nb = Math.ceil((C.length + 24 - Y0) / BUCKET);
  C.boxBuckets = Array.from({ length: C.nb }, () => []);
  C.hazBuckets = Array.from({ length: C.nb }, () => []);
  const add = (lists, i, lo, hi) => {
    const a = Math.max(0, Math.floor((lo - Y0) / BUCKET));
    const b = Math.min(C.nb - 1, Math.floor((hi - Y0) / BUCKET));
    for (let n = a; n <= b; n++) lists[n].push(i);
  };
  const m = TB.R + 1;
  C.boxes.forEach((b, i) => add(C.boxBuckets, i, b.cy - b.hy - Math.abs(b.my) - m, b.cy + b.hy + Math.abs(b.my) + m));
  C.hazards.forEach((h, i) => {
    const reach = h.type === 0 ? h.L + h.r : h.w;
    add(C.hazBuckets, i, h.cy - reach - m, h.cy + reach + m);
  });
}

// Build course `id` with seed (u16). Same input → identical course everywhere.
export function buildCourse(id, seed) {
  const def = TUMBLE_COURSES[courseIndex(id)];
  const B = builder(((seed & 0xffff) * 2654435761 + courseIndex(id) * 97) >>> 0);
  BUILD[def.id](B);
  const C = B.C;
  delete C.y;
  C.id = def.id;
  C.name = def.name;
  C.seed = seed & 0xffff;
  index(C);
  return C;
}
