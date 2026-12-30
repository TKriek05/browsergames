// Tuimelrace in 3D: the low-poly meshes (floors per look, obstacles, the
// runner) and the static world. Themes in themes.js, scenery in scenery.js.
// Game (x, y, z) → 3D (x, z, -y): the course runs into the screen (-z).
import { MeshBuilder } from '../../js/gl/mesh.js';
import { createRng } from '../../../shared/rng.js';
import { HZ } from '../../../shared/physics/tumble.js';
import { THEMES as BASE, RAINBOW } from './themes.js';
import { LOOKS } from './looks/index.js';
import { scenery } from './scenery.js';

// Every course's theme: the first six in themes.js, the others in looks/<id>.js.
export const THEMES = { ...BASE };
for (const [id, look] of Object.entries(LOOKS)) THEMES[id] = { ...look.theme, id };

// A floor/wall box in local space: top at y = 0, centred on x/z.
export function boxMesh(b, theme) {
  const m = new MeshBuilder();
  addBox(m, b, theme, 0, 0, 0);
  return m.build();
}

// Box at (ox, oy, oz) (3D); the details depend on its look.
export function addBox(m, b, theme, ox, oy, oz) {
  const [top, side] = theme.looks[b.look] ?? theme.looks.floor;
  const own = LOOKS[theme.id]?.boxes?.[b.look];
  const w = b.hx * 2;
  const d = b.hy * 2;
  const th = b.th;
  if (b.look === 'rainbow') {
    // Stripes across the bridge.
    const n = RAINBOW.length;
    for (let i = 0; i < n; i++) {
      const sw = w / n;
      m.color(RAINBOW[i]).box(ox - b.hx + sw * (i + 0.5), oy - th, oz, sw, th, d);
    }
    return;
  }
  if (b.look === 'cloud' || b.look === 'cloudTilt') {
    m.color(top).box(ox, oy - th, oz, w, th, d, { top });
    const rnd = createRng(Math.round((b.cx + 50) * 31 + b.cy * 7));
    m.color(side);
    for (let i = 0; i < 6; i++) {
      const px = ox + (rnd() - 0.5) * w;
      const pz = oz + (rnd() - 0.5) * d;
      m.sphere(px, oy - th - 0.3, pz, 0.8 + rnd() * 0.6, 7, 4); // under the walking surface
    }
    return;
  }
  m.color(side).box(ox, oy - th, oz, w, th, d, { top });
  if (own) {
    // A look of the course's own file (looks/<id>.js), on top of the plain box.
    own(m, { b, ox, oy, oz, w, d, th, top, side, rnd: createRng(Math.round((b.cx + 50) * 17 + b.cy * 5 + b.z * 3)) });
    return;
  }
  if (b.look === 'start' || b.look === 'finish' || b.look === 'checkpoint') {
    // Checkered band across the line.
    const cells = Math.max(2, Math.round(w / 1.2));
    const cw = w / cells;
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < 2; j++) {
        m.color((i + j) % 2 ? '#22242c' : '#ffffff').box(ox - b.hx + cw * (i + 0.5), oy, oz + (b.look === 'start' ? -b.hy + 0.6 : b.hy - 0.6) + (j - 0.5) * cw, cw, 0.02, cw);
      }
    }
  } else if (b.look === 'tile' || b.look === 'lift') {
    m.color('#ffffff').box(ox, oy, oz, w * 0.6, 0.03, 0.25).box(ox, oy, oz, 0.25, 0.03, d * 0.6);
  } else if (b.look === 'metal') {
    m.color('#5d6c80');
    for (let z = -b.hy + 1; z < b.hy; z += 2) m.box(ox, oy, oz + z, w * 0.96, 0.02, 0.12);
  } else if (b.look === 'turntable') {
    m.color('#ffffff');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI;
      m.orientedBox(ox, oy, oz, Math.min(w, d) * 0.9, 0.03, 0.35, a);
    }
  } else if (b.look === 'bridge' || b.look === 'seesaw') {
    m.color('#5a3a22');
    for (let z = -b.hy + 0.5; z < b.hy; z += 1) m.box(ox, oy, oz + z, w, 0.03, 0.08);
    if (b.look === 'seesaw') m.color('#3d4048').box(ox, oy - th - 1.4, oz, 0.8, 1.4, d * 0.7);
  } else if (b.look === 'wall' || b.look === 'tower') {
    m.color(side);
    for (let z = -b.hy + 1; z < b.hy; z += 2.4) {
      m.box(ox - b.hx - 0.3, oy - 0.2, oz + z, 0.6, 1.1, 1.2).box(ox + b.hx + 0.3, oy - 0.2, oz + z, 0.6, 1.1, 1.2);
    }
  } else if (b.look === 'stone') {
    m.color('#7bbf4a').box(ox, oy, oz, w * 0.94, 0.06, d * 0.94);
    m.color(side).cone(ox, oy - th, oz, Math.min(w, d) * 0.45, -2.2, 5);
  } else {
    addBoxExtra(m, b, top, side, ox, oy, oz, w, d, th);
  }
}

// Details of the looks of Glibbergletsjer, Junglerunie and Sterrenstation.
function addBoxExtra(m, b, top, side, ox, oy, oz, w, d, th) {
  const rnd = createRng(Math.round((b.cx + 50) * 17 + b.cy * 5 + b.z * 3));
  if (b.look === 'ice' || b.look === 'icestep' || b.look === 'floe') {
    // Shiny streaks on the ice.
    m.color('#ffffff', { emissive: 0.25 });
    const n = Math.max(2, Math.round((w * d) / 14));
    for (let i = 0; i < n; i++) m.orientedBox(ox + (rnd() - 0.5) * w * 0.8, oy, oz + (rnd() - 0.5) * d * 0.8, 0.9 + rnd() * 1.6, 0.02, 0.1, rnd() * 3);
    if (b.look === 'floe') m.color('#ffffff').box(ox, oy - th - 0.6, oz, w * 0.9, 0.6, d * 0.9);
  } else if (b.look === 'snowbank') {
    m.color('#ffffff');
    for (let z = -b.hy + 0.6; z < b.hy; z += 1.6) m.sphere(ox, oy - 0.1, oz + z, 0.55 + rnd() * 0.2, 6, 3);
  } else if (b.look === 'plank') {
    m.color('#5a3a22');
    for (let z = -b.hy + 0.5; z < b.hy; z += 1) m.box(ox, oy, oz + z, w, 0.03, 0.08);
  } else if (b.look === 'rope') {
    m.color('#5a4024');
    for (let z = -b.hy + 0.5; z < b.hy; z += 1) m.box(ox, oy, oz + z, w, 0.03, 0.08);
    // Hand ropes on posts along both sides (low, never in the way).
    m.color('#d8c08a').box(ox - b.hx - 0.1, oy + 0.9, oz, 0.08, 0.08, d).box(ox + b.hx + 0.1, oy + 0.9, oz, 0.08, 0.08, d);
    m.color('#6e5230');
    for (let z = -b.hy; z <= b.hy; z += 4) m.box(ox - b.hx - 0.1, oy - 0.2, oz + z, 0.2, 1.2, 0.2).box(ox + b.hx + 0.1, oy - 0.2, oz + z, 0.2, 1.2, 0.2);
  } else if (b.look === 'reed') {
    m.color('#7fae4a');
    for (let z = -b.hy + 0.4; z < b.hy; z += 0.9) m.cone(ox + (rnd() - 0.5) * 0.5, oy, oz + z, 0.25, 0.8 + rnd() * 0.9, 4);
  } else if (b.look === 'mossy' || b.look === 'pillar') {
    m.color('#6f9a45').box(ox + (rnd() - 0.5) * w * 0.4, oy, oz + (rnd() - 0.5) * d * 0.4, w * 0.5, 0.05, d * 0.4);
  } else if (b.look === 'temple' || b.look === 'templestep' || b.look === 'ruinwall') {
    m.color(side);
    for (let z = -b.hy + 1.5; z < b.hy; z += 3) m.box(ox, oy, oz + z, w * 0.98, 0.02, 0.1);
    if (b.look === 'temple') m.color('#c0502e').box(ox, oy, oz, Math.min(w, d) * 0.3, 0.03, Math.min(w, d) * 0.3);
  } else if (b.look === 'deck' || b.look === 'panel') {
    m.color('#5d6577');
    for (let z = -b.hy + 2; z < b.hy; z += 4) m.box(ox, oy, oz + z, w * 0.98, 0.02, 0.08);
    m.color('#5ad1ff', { emissive: 0.8 }).box(ox - b.hx + 0.2, oy, oz, 0.12, 0.03, d * 0.96).box(ox + b.hx - 0.2, oy, oz, 0.12, 0.03, d * 0.96);
  } else if (b.look === 'pad') {
    m.color('#ffffff', { emissive: 0.6 }).box(ox, oy, oz, w * 0.7, 0.03, 0.18).box(ox, oy, oz, 0.18, 0.03, d * 0.7);
    m.color('#5ad1ff', { emissive: 0.9 }).cylinder(ox, oy - th - 0.5, oz, Math.min(w, d) * 0.3, 0.5, 8);
  } else if (b.look === 'tramp') {
    // A springy mat in a frame, springs underneath.
    m.color('#2b2f40').box(ox, oy - 0.02, oz, w * 0.86, 0.06, d * 0.8);
    m.color('#ff5a8a', { emissive: 0.3 }).box(ox, oy + 0.03, oz, w * 0.5, 0.02, d * 0.4);
    m.color('#c8ced8');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.cylinder(ox + sx * b.hx * 0.7, oy - th - 1.2, oz + sz * b.hy * 0.6, 0.22, 1.2, 6);
  }
}

// Ripples on a river floor that flows sideways (scrolled by the scene along x).
export function riverRipples(b, color = '#d8f2ee') {
  const m = new MeshBuilder().color(color, { emissive: 0.2 });
  const rnd = createRng(Math.round(b.cy * 13));
  for (let i = 0; i < Math.round(b.hx * b.hy * 0.5); i++) {
    const x = (rnd() - 0.5) * (b.hx * 2 - 2.4);
    const z = (rnd() - 0.5) * (b.hy * 2 - 0.6);
    m.box(x, 0.03, z, 0.8 + rnd() * 0.8, 0.02, 0.1);
  }
  return m.build();
}

// Belt stripes (scrolled by the scene).
export function beltStripes(b, color = '#ffd23e') {
  const m = new MeshBuilder().color(color);
  for (let z = -b.hy; z <= b.hy - 0.5; z += 2) {
    m.face([[-b.hx * 0.9, 0.03, z], [0, 0.03, z - 0.6], [0, 0.03, z - 0.2], [-b.hx * 0.9, 0.03, z + 0.4]], [0, 1, 0]);
    m.face([[0, 0.03, z - 0.6], [b.hx * 0.9, 0.03, z], [b.hx * 0.9, 0.03, z + 0.4], [0, 0.03, z - 0.2]], [0, 1, 0]);
  }
  return m.build();
}

// Pendulum arms per look: [colour, thickness] (default: a metal rod).
const ARMS = {
  icicle: ['#9fc6e0', 0.12],
  log: ['#c9a66b', 0.12],
};

// The moving part of a hazard in local space (pivot at the origin).
export function hazardMesh(h, theme) {
  const m = new MeshBuilder();
  const col = theme.bars[h.look] ?? theme.bars.sweeper;
  const own = LOOKS[theme.id]?.hazards?.[h.look];
  if (own) {
    own(m, h, col, theme);
    return m.build();
  }
  if (h.type === HZ.SWEEP) {
    for (let a = 0; a < h.arms; a++) {
      const yaw = (a / (2 * h.arms)) * Math.PI * 2;
      if (h.look === 'laser') {
        m.color(col, { emissive: 1 }).orientedBox(0, 0, 0, h.L * 2, h.zh, h.r * 2, yaw);
        continue;
      }
      m.color(col).orientedBox(0, 0, 0, h.L * 2, h.zh, h.r * 2, yaw);
      m.color(h.look === 'totem' ? '#f2d35a' : '#ffffff').orientedBox(0, h.zh * 0.35, 0, h.L * 2 + 0.02, h.zh * 0.3, h.r * 2 + 0.02, yaw);
    }
    if (h.look === 'totem') {
      // A carved pole: stacked heads.
      for (let i = 0; i < 3; i++) m.color(i % 2 ? '#c0502e' : '#3f8a6a').box(0, 0.9 + i * 0.9, 0, 1.5, 0.9, 1.5);
      m.color('#f2d35a').box(0, 1.25, 0.76, 0.9, 0.2, 0.02).box(0, 2.15, 0.76, 0.9, 0.2, 0.02);
    }
    m.color(theme.bars.post).cylinder(0, -0.2, 0, 0.6, h.post - h.z0 + 0.2, 10, { top: col });
  } else if (h.type === HZ.WHEEL) {
    for (let a = 0; a < h.arms; a++) {
      const ang = (a / (2 * h.arms)) * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      // An arm from -L to L along (c, s) in the x/y plane, depth 2w.
      const p = (t, n) => [t * c - n * s, t * s + n * c];
      const r = h.r;
      const [ax, ay] = p(-h.L, -r);
      const [bx, by] = p(h.L, -r);
      const [cx, cy] = p(h.L, r);
      const [dx, dy] = p(-h.L, r);
      m.color(col);
      const z0 = -h.w;
      const z1 = h.w;
      m.face([[ax, ay, z1], [bx, by, z1], [cx, cy, z1], [dx, dy, z1]], [0, 0, 1]);
      m.face([[ax, ay, z0], [dx, dy, z0], [cx, cy, z0], [bx, by, z0]], [0, 0, -1]);
      m.face([[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]], [s, -c, 0]);
      m.face([[dx, dy, z0], [dx, dy, z1], [cx, cy, z1], [cx, cy, z0]], [-s, c, 0]);
      m.face([[bx, by, z0], [cx, cy, z0], [cx, cy, z1], [bx, by, z1]], [c, s, 0]);
      m.face([[ax, ay, z0], [ax, ay, z1], [dx, dy, z1], [dx, dy, z0]], [-c, -s, 0]);
    }
    m.color('#ffffff').wheel(0, 0, 0, 0.9, h.w * 2 + 0.4, 10, theme.bars.post);
  } else {
    // Hammer/ball on an arm hanging down from the pivot.
    const [armColor, armW] = ARMS[h.look] ?? ['#4a4d55', 0.25];
    m.color(armColor).box(0, -h.L, 0, armW, h.L, armW);
    if (h.look === 'ball') m.color(col).sphere(0, -h.L, 0, h.r, 10, 7);
    else if (h.look === 'icicle') {
      // A block of ice with icicles hanging from it.
      m.color(col).octa(0, -h.L, 0, h.r * 1.05, h.r * 1.2);
      m.color('#e8f7ff');
      for (const dz of [-0.5, 0, 0.5]) m.cone(dz * 0.8, -h.L - h.r * 0.6, dz, 0.3, -1.2, 5);
    } else if (h.look === 'log') {
      m.color(col).wheel(0, -h.L, 0, h.r, h.w * 2, 10, '#c9a066');
      m.color('#5a3a22').wheel(0, -h.L, 0, h.r + 0.04, 0.25, 10);
    } else {
      m.color(col).wheel(0, -h.L, 0, h.r, h.w * 2, 10, '#ffffff');
      m.color('#ffffff').wheel(0, -h.L, 0, h.r + 0.05, 0.3, 10);
    }
  }
  return m.build();
}

// Fixed parts around a hazard (supports), in world space.
function addHazardFrame(m, h, theme) {
  const post = theme.bars.post;
  const y0 = Math.min(-8, theme.pitZ - 1); // the posts reach the bottom of the pit
  if (h.type === HZ.WHEEL) {
    m.color(post).box(h.cx - h.L - 1.6, y0, -h.cy, 0.9, h.cz + 0.4 - y0, 0.9).box(h.cx + h.L + 1.6, y0, -h.cy, 0.9, h.cz + 0.4 - y0, 0.9);
    m.color(post).box(h.cx, h.cz - 0.25, -h.cy, h.L * 2 + 4, 0.5, 0.4);
  } else if (h.type === HZ.HAMMER) {
    const reach = h.L * 1.05 + 2;
    m.color(post).box(h.cx - reach, y0, -h.cy, 0.9, h.cz + 0.6 - y0, 0.9).box(h.cx + reach, y0, -h.cy, 0.9, h.cz + 0.6 - y0, 0.9);
    m.color(post).box(h.cx, h.cz, -h.cy, reach * 2 + 0.9, 0.7, 0.9);
  }
}

// Everything that never moves: static floors, supports, the pit and scenery.
export function buildWorld(C, theme) {
  const m = new MeshBuilder();
  const y0 = Math.min(-10, theme.pitZ - 1);
  for (const b of C.boxes) {
    if (b.P || b.look === 'belt' || b.look === 'hidden') continue;
    addBox(m, b, theme, b.cx, b.z, -b.cy);
    // Pillars under raised floors.
    if (b.z > 0.5 && b.look !== 'cloud' && !theme.noPillar?.includes(b.look)) m.color(theme.looks[b.look]?.[1] ?? '#888888').box(b.cx, y0, -b.cy, Math.min(2, b.hx), b.z - b.th - y0, Math.min(2, b.hy));
  }
  for (const b of C.boxes) if (b.look === 'belt') addBox(m, { ...b, look: 'belt' }, theme, b.cx, b.z, -b.cy);
  for (const h of C.hazards) addHazardFrame(m, h, theme);
  // Finish arch.
  const fy = -C.finishY;
  const fz = C.boxes.find((b) => b.finish)?.z ?? 0;
  m.color('#22242c').box(-7.6, fz, fy, 0.8, 6.2, 0.8).box(7.6, fz, fy, 0.8, 6.2, 0.8);
  for (let i = 0; i < 12; i++) m.color(i % 2 ? '#ffffff' : '#22242c').box(-7 + i * 1.27 + 0.6, fz + 5.2, fy, 1.27, 1.2, 0.5);
  // Checkpoint flags.
  for (const cp of C.checkpoints.slice(1)) {
    m.color('#f4f0e6').box(-7.5, cp.z, -cp.y, 0.25, 4, 0.25);
    m.color('#5cc8ff').face([[-7.4, cp.z + 4, -cp.y], [-5.4, cp.z + 3.4, -cp.y], [-7.4, cp.z + 2.8, -cp.y]], [0, 0, 1]);
  }
  // The pit below the course.
  const len = C.length + 80;
  m.color(theme.pit).box(0, theme.pitZ - 0.5, -len / 2 + 30, 400, 0.5, len + 260);
  scenery(m, C, theme);
  return m.build();
}

// --- The runner: a round "tuimelaar" with a visor, facing +x, feet at 0 ------------------------
export function runnerBody() {
  const m = new MeshBuilder();
  m.color('#ffffff', { tint: 1 }).sphere(0, 0.82, 0, 0.8, 12, 7);
  m.color('#ffffff', { tint: 1 }).cylinder(0, 0.8, 0, 0.8, 0.55, 12);
  m.color('#ffffff', { tint: 1 }).sphere(0, 1.34, 0, 0.78, 12, 7);
  m.color('#ffffff', { tint: 0.55 }).sphere(0.32, 0.8, 0, 0.55, 9, 5); // lighter belly
  // Visor with two eyes.
  m.color('#f6f2ea').orientedBox(0.52, 1.22, 0, 0.4, 0.5, 1.05, 0);
  m.color('#22242c').sphere(0.74, 1.48, -0.22, 0.11, 5, 4).sphere(0.74, 1.48, 0.22, 0.11, 5, 4);
  m.color('#ffffff').sphere(0.79, 1.52, -0.19, 0.04, 4, 3).sphere(0.79, 1.52, 0.25, 0.04, 4, 3);
  // A little antenna with a bobble.
  m.color('#22242c').box(-0.1, 2.0, 0, 0.06, 0.35, 0.06);
  m.color('#ffffff', { tint: 0.7 }).sphere(-0.1, 2.42, 0, 0.13, 6, 4);
  return m.build();
}

export function runnerFoot() {
  return new MeshBuilder().color('#2b2d36').box(0.08, 0, 0, 0.5, 0.22, 0.3).build();
}

export function runnerHand() {
  return new MeshBuilder().color('#ffffff', { tint: 0.85 }).sphere(0, 0, 0, 0.2, 6, 4).build();
}

export function ringMesh() {
  const m = new MeshBuilder().color('#ffffff', { emissive: 0.7, tint: 1 });
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const p = (a, r) => [Math.cos(a) * r, 0.05, Math.sin(a) * r];
    m.face([p(a0, 0.85), p(a0, 1), p(a1, 1), p(a1, 0.85)], [0, 1, 0]);
  }
  return m.build();
}
