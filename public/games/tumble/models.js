// Tuimelrace in 3D: themes per course and the low-poly meshes (floors per
// look, obstacles, the runner, scenery). Game (x, y, z) → 3D (x, z, -y):
// the course runs into the screen (-z), height is up.
import { MeshBuilder } from '../../js/gl/mesh.js';
import { createRng } from '../../../shared/rng.js';
import { HZ } from '../../../shared/physics/tumble.js';

// Sky, light and the colours of every floor look, per course.
export const THEMES = {
  fabriek: {
    sky: ['#7cc6f2', '#fde7c8'], fog: ['#f6dcc0', 90, 260],
    light: { dir: [-0.45, -1, -0.3], color: '#fff6e6', ambient: '#a8a2b8' },
    sun: { dir: [0.4, 0.42, -0.8], radius: 0.05, top: '#fffbe8', bottom: '#ffd9a0' },
    clouds: { count: 9, color: '#ffffff', shade: '#f2dccb', seed: 12 },
    pit: '#e2559a', pitDeep: '#b63578', pitZ: -6.5, ground: '#d9c7a8',
    looks: {
      start: ['#ffd23e', '#d9a81a'], checkpoint: ['#5cc8ff', '#2f8fc4'], finish: ['#ffffff', '#3a3a4a'],
      floor: ['#ffd23e', '#d9a81a'], belt: ['#3b3f4c', '#2a2d36'], rail: ['#e8423f', '#b52b29'], tile: ['#3e7bff', '#2a56c0'],
      metal: ['#9fb0c4', '#6f8096'], lift: ['#ff9a3e', '#c96a1c'], turntable: ['#b77dff', '#7f4cc4'],
    },
    bars: { sweeper: '#e8423f', sweeperHigh: '#3e7bff', windmill: '#5dd46a', hammer: '#ff9a3e', ball: '#e8423f', post: '#f4f0e6' },
  },
  kasteel: {
    sky: ['#5f9bd6', '#e4eef4'], fog: ['#d9e4ea', 100, 280],
    light: { dir: [-0.6, -1, -0.2], color: '#fff3dc', ambient: '#8e9aa8' },
    sun: { dir: [-0.5, 0.38, -0.75], radius: 0.05, top: '#fffbe8', bottom: '#ffe0a8' },
    clouds: { count: 12, color: '#ffffff', shade: '#d6dde6', seed: 5 },
    pit: '#2f6f78', pitDeep: '#1d4d55', pitZ: -6.5, ground: '#5d8f45',
    looks: {
      start: ['#b9b2a4', '#8c8576'], checkpoint: ['#c9a24a', '#8c6d28'], finish: ['#c9a24a', '#6d5420'],
      floor: ['#b9b2a4', '#8c8576'], bridge: ['#9a6a3c', '#6a4426'], seesaw: ['#b07a44', '#6a4426'], stone: ['#a8a196', '#7d766a'],
      wall: ['#a29b8e', '#77705f'], tower: ['#c9a24a', '#6d5420'], rail: ['#8c8576', '#6d675b'],
    },
    bars: { hammer: '#6b6f78', ball: '#3d4048', sweeper: '#8a5a2b', windmill: '#8a5a2b', post: '#5e3c23', sweeperHigh: '#8a5a2b' },
  },
  wolken: {
    sky: ['#58a8f0', '#ffe9f4'], fog: ['#f3e6f4', 110, 300],
    light: { dir: [-0.35, -1, -0.45], color: '#f4eee6', ambient: '#8a8aac' },
    sun: { dir: [0.3, 0.5, -0.8], radius: 0.06, top: '#fffef0', bottom: '#ffe3f2' },
    clouds: { count: 16, color: '#ffffff', shade: '#e8dcf0', seed: 21, height: 0.2 },
    pit: '#6fa6e0', pitDeep: '#ffffff', pitZ: -26, ground: null,
    looks: {
      start: ['#f07ab4', '#c45a8e'], checkpoint: ['#f5c842', '#c99a1e'], finish: ['#f5b82e', '#c98a12'],
      floor: ['#7fb4ec', '#5a84c4'], cloud: ['#7fb4ec', '#5a84c4'], stone: ['#7cc44a', '#7a5a3a'], rainbow: ['#ff6b6b', '#c94c6a'],
      cloudTilt: ['#a98ae8', '#7c5fc0'], lift: ['#4fc4ea', '#2f94bc'], rail: ['#ffffff', '#dcd8ee'],
    },
    bars: { sweeper: '#ff9ad5', sweeperHigh: '#8fd1ff', windmill: '#ffd23e', hammer: '#b78cff', ball: '#b78cff', post: '#ffffff' },
  },
};

const RAINBOW = ['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#9775fa'];

// A floor/wall box in local space: top at y = 0, centred on x/z.
export function boxMesh(b, theme) {
  const m = new MeshBuilder();
  addBox(m, b, theme, 0, 0, 0);
  return m.build();
}

// Box at (ox, oy, oz) (3D); the details depend on its look.
export function addBox(m, b, theme, ox, oy, oz) {
  const [top, side] = theme.looks[b.look] ?? theme.looks.floor;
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
  }
}

// Belt stripes (scrolled by the scene).
export function beltStripes(b) {
  const m = new MeshBuilder().color('#ffd23e');
  for (let z = -b.hy; z <= b.hy - 0.5; z += 2) {
    m.face([[-b.hx * 0.9, 0.03, z], [0, 0.03, z - 0.6], [0, 0.03, z - 0.2], [-b.hx * 0.9, 0.03, z + 0.4]], [0, 1, 0]);
    m.face([[0, 0.03, z - 0.6], [b.hx * 0.9, 0.03, z], [b.hx * 0.9, 0.03, z + 0.4], [0, 0.03, z - 0.2]], [0, 1, 0]);
  }
  return m.build();
}

// The moving part of a hazard in local space (pivot at the origin).
export function hazardMesh(h, theme) {
  const m = new MeshBuilder();
  const col = theme.bars[h.look] ?? theme.bars.sweeper;
  if (h.type === HZ.SWEEP) {
    for (let a = 0; a < h.arms; a++) {
      const yaw = (a / (2 * h.arms)) * Math.PI * 2;
      m.color(col).orientedBox(0, 0, 0, h.L * 2, h.zh, h.r * 2, yaw);
      m.color('#ffffff').orientedBox(0, h.zh * 0.35, 0, h.L * 2 + 0.02, h.zh * 0.3, h.r * 2 + 0.02, yaw);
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
    m.color('#4a4d55').box(0, -h.L, 0, 0.25, h.L, 0.25);
    if (h.look === 'ball') m.color(col).sphere(0, -h.L, 0, h.r, 10, 7);
    else {
      m.color(col).wheel(0, -h.L, 0, h.r, h.w * 2, 10, '#ffffff');
      m.color('#ffffff').wheel(0, -h.L, 0, h.r + 0.05, 0.3, 10);
    }
  }
  return m.build();
}

// Fixed parts around a hazard (supports), in world space.
function addHazardFrame(m, h, theme) {
  const post = theme.bars.post;
  if (h.type === HZ.WHEEL) {
    m.color(post).box(h.cx - h.L - 1.6, -8, -h.cy, 0.9, h.cz + 8.4, 0.9).box(h.cx + h.L + 1.6, -8, -h.cy, 0.9, h.cz + 8.4, 0.9);
    m.color(post).box(h.cx, h.cz - 0.25, -h.cy, h.L * 2 + 4, 0.5, 0.4);
  } else if (h.type === HZ.HAMMER) {
    const reach = h.L * 1.05 + 2;
    m.color(post).box(h.cx - reach, -8, -h.cy, 0.9, h.cz + 8.6, 0.9).box(h.cx + reach, -8, -h.cy, 0.9, h.cz + 8.6, 0.9);
    m.color(post).box(h.cx, h.cz, -h.cy, reach * 2 + 0.9, 0.7, 0.9);
  }
}

// Everything that never moves: static floors, supports, the pit and scenery.
export function buildWorld(C, theme) {
  const m = new MeshBuilder();
  for (const b of C.boxes) {
    if (b.P || b.look === 'belt' || b.look === 'hidden') continue;
    addBox(m, b, theme, b.cx, b.z, -b.cy);
    // Pillars under raised floors.
    if (b.z > 0.5 && b.look !== 'cloud') m.color(theme.looks[b.look]?.[1] ?? '#888888').box(b.cx, -10, -b.cy, Math.min(2, b.hx), 10 + b.z - b.th, Math.min(2, b.hy));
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

function scenery(m, C, theme) {
  const rnd = createRng(C.seed * 7 + C.id.length);
  const len = C.length;
  if (C.id === 'fabriek') {
    // Factory halls, chimneys, giant toy blocks and gears beside the course.
    for (let y = -20; y < len + 40; y += 24) {
      for (const s of [-1, 1]) {
        const x = s * (34 + rnd() * 10);
        m.color('#c9b8a0').box(x, -7, -y, 16, 14 + rnd() * 8, 20, { top: '#8c7a66' });
        if (rnd() < 0.6) m.color('#9a3b32').cylinder(x + s * 4, 0, -y - 4, 1.6, 26 + rnd() * 10, 10, { top: '#3a3a44' });
      }
    }
    const toys = ['#e8423f', '#3e7bff', '#ffd23e', '#5dd46a', '#ff9a3e', '#b77dff'];
    for (let i = 0; i < 40; i++) {
      const s = rnd() < 0.5 ? -1 : 1;
      const x = s * (12 + rnd() * 14);
      const y = rnd() * len;
      const size = 1.5 + rnd() * 3;
      m.color(toys[i % toys.length]).orientedBox(x, -7, -y, size, size + 7, size, rnd() * 3);
      if (rnd() < 0.4) m.color(toys[(i + 2) % toys.length]).sphere(x, size, -y, size * 0.45, 8, 5);
    }
    for (let i = 0; i < 10; i++) {
      const s = i % 2 ? -1 : 1;
      m.color('#9fb0c4').wheel(s * (20 + rnd() * 6), 4 + rnd() * 8, -rnd() * len, 3 + rnd() * 2, 0.8, 12, '#6f8096');
    }
  } else if (C.id === 'kasteel') {
    // Grass banks, towers with pointed roofs, the castle at the end.
    m.color(theme.ground).box(-62, -7, -len / 2, 90, 4, len + 160).box(62, -7, -len / 2, 90, 4, len + 160);
    for (let y = -10; y < len + 30; y += 18) {
      for (const s of [-1, 1]) {
        const x = s * (22 + rnd() * 8);
        const h = 13 + rnd() * 10;
        m.color('#a29b8e').cylinder(x, -3, -y, 3.2, h, 10, { top: '#8c8576' });
        m.color('#b83a3a').cone(x, h - 3, -y, 3.8, 5 + rnd() * 3, 10);
      }
    }
    for (let i = 0; i < 50; i++) {
      const s = rnd() < 0.5 ? -1 : 1;
      const x = s * (19 + rnd() * 40);
      const y = rnd() * (len + 40);
      m.color('#3f7a35').cone(x, -3, -y, 1.6 + rnd(), 4 + rnd() * 3, 6);
    }
    m.color('#a29b8e').box(0, 0, -(len + 30), 60, 22, 14, { top: '#8c8576' });
    for (let x = -28; x <= 28; x += 4) m.color('#a29b8e').box(x, 22, -(len + 30) + 6, 2, 2, 2);
  } else {
    // A sea of clouds below, puffs and floating islands around.
    m.color('#ffffff');
    for (let i = 0; i < 90; i++) {
      const x = (rnd() - 0.5) * 220;
      const y = rnd() * (len + 120) - 40;
      const r = 3 + rnd() * 5;
      const base = Math.abs(x) < 12 + r ? -24 : -18; // deeper right under the course
      m.color(rnd() < 0.3 ? '#f4ecff' : '#ffffff').sphere(x, base - r * 0.3 + rnd() * 3, -y, r, 8, 5);
    }
    for (let i = 0; i < 12; i++) {
      const s = i % 2 ? -1 : 1;
      const x = s * (26 + rnd() * 30);
      const y = rnd() * len;
      const z = 6 + rnd() * 18;
      const r = 3 + rnd() * 3;
      m.color('#7bbf4a').cylinder(x, z, -y, r, 1, 8, { top: '#8ed35a' });
      m.color('#9a7a5a').cone(x, z, -y, r, -r * 1.6, 8);
      m.color('#3f7a35').cone(x, z + 1, -y, 1.2, 3, 6);
    }
    // A rainbow arc behind the finish.
    const zf = -(len + 50);
    for (let i = 0; i < RAINBOW.length; i++) {
      const R = 40 - i * 1.6;
      const r = R - 1.6;
      m.color(RAINBOW[i], { emissive: 0.4 });
      for (let a = 0; a < 24; a++) {
        const t0 = (a / 24) * Math.PI;
        const t1 = ((a + 1) / 24) * Math.PI;
        const p = (t, rr) => [Math.cos(t) * rr, Math.sin(t) * rr - 8, zf];
        m.face([p(t0, R), p(t1, R), p(t1, r), p(t0, r)], [0, 0, 1]);
      }
    }
  }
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
