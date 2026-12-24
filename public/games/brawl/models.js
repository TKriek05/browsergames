// Rammelrand models: the four fighters (facing +x, feet at y = 0), what they
// hit with, gloves and shoes, and the small effect meshes. Both sides of a
// fighter have a face, because the camera looks at them from the side.
import { MeshBuilder } from '../../js/gl/mesh.js';

const TAU = Math.PI * 2;
const INK = '#26222b';

// Turned shape: profile = [[radius, y], …] from bottom to top.
export function lathe(m, x, y, z, profile, seg = 14) {
  for (let j = 0; j < profile.length - 1; j++) {
    const [r0, h0] = profile[j];
    const [r1, h1] = profile[j + 1];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * TAU;
      const a1 = ((i + 1) / seg) * TAU;
      const am = (a0 + a1) / 2;
      const P = (r, a, h) => [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r];
      const n = [Math.cos(am) * (h1 - h0), r0 - r1, Math.sin(am) * (h1 - h0)];
      if (r0 < 1e-4) m.face([P(r1, a0, h1), P(r1, a1, h1), P(0, 0, h0)], n);
      else if (r1 < 1e-4) m.face([P(r0, a0, h0), P(r0, a1, h0), P(0, 0, h1)], n);
      else m.face([P(r0, a0, h0), P(r0, a1, h0), P(r1, a1, h1), P(r1, a0, h1)], n);
    }
  }
  return m;
}

// A round bar between two points.
export function bar(m, a, b, r, seg = 6) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d) || 1;
  const u = d.map((v) => v / len);
  const up = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const s = [u[1] * up[2] - u[2] * up[1], u[2] * up[0] - u[0] * up[2], u[0] * up[1] - u[1] * up[0]];
  const sl = Math.hypot(...s);
  const e = s.map((v) => v / sl);
  const f = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]];
  const ring = (c, i) => {
    const t = (i / seg) * TAU;
    return [0, 1, 2].map((k) => c[k] + (e[k] * Math.cos(t) + f[k] * Math.sin(t)) * r);
  };
  for (let i = 0; i < seg; i++) {
    const t = ((i + 0.5) / seg) * TAU;
    m.face([ring(a, i), ring(b, i), ring(b, i + 1), ring(a, i + 1)], [0, 1, 2].map((k) => e[k] * Math.cos(t) + f[k] * Math.sin(t)));
  }
  const caps = [[a, -1], [b, 1]];
  for (const [c, dir] of caps) m.face(Array.from({ length: seg }, (_, i) => ring(c, i)), u.map((v) => v * dir));
  return m;
}

// An eye on both flanks: white ball, pupil looking forward.
function eyes(m, x, y, z, r) {
  for (const s of [-1, 1]) {
    m.color('#fffdf6').sphere(x, y, z * s, r, 9, 6);
    m.color(INK).sphere(x + r * 0.45, y, (z + r * 0.62) * s, r * 0.52, 7, 5);
  }
}

const BODIES = {
  wekker(m) {
    const cy = 1.02;
    m.color('#ffffff', { tint: 1 }).wheel(0, cy, 0, 0.78, 0.7, 22, '#fff4d8');
    m.color('#d9b25a').wheel(0, cy, 0, 0.82, 0.12, 22);
    for (const s of [-1, 1]) {
      // Hour marks and the two hands (they double as eyebrows).
      const z = 0.355 * s;
      m.color(INK);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        m.box(Math.cos(a) * 0.65, cy + Math.sin(a) * 0.65 - 0.03, z, i % 3 ? 0.04 : 0.09, i % 3 ? 0.05 : 0.09, 0.03);
      }
      bar(m, [0.02, cy + 0.3, z * 1.12], [0.34, cy + 0.42, z * 1.12], 0.035, 4);
      bar(m, [-0.02, cy + 0.3, z * 1.12], [-0.3, cy + 0.44, z * 1.12], 0.035, 4);
      m.color('#fffdf6').sphere(0.2, cy + 0.13, z, 0.15, 9, 6).sphere(-0.17, cy + 0.13, z, 0.15, 9, 6);
      m.color(INK).sphere(0.27, cy + 0.12, z + 0.1 * s, 0.075, 6, 5).sphere(-0.1, cy + 0.12, z + 0.1 * s, 0.075, 6, 5);
      m.color('#a33a2c').box(0.08, cy - 0.32, z, 0.3, 0.1, 0.05);
    }
    // Bells with the clapper between them.
    for (const s of [-1, 1]) {
      bar(m.color('#8d7a4a'), [s * 0.36, cy + 0.66, 0], [s * 0.48, cy + 0.98, 0], 0.05);
      lathe(m.color('#e8c566'), s * 0.5, cy + 0.86, 0, [[0.33, 0], [0.31, 0.12], [0.2, 0.25], [0, 0.31]], 14);
    }
    bar(m.color('#5d5548'), [0, cy + 0.7, 0], [0, cy + 1.05, 0], 0.045);
    m.sphere(0, cy + 1.08, 0, 0.1, 7, 5);
    m.color('#8d7a4a').wheel(-0.86, cy, 0, 0.2, 0.08, 8); // winding key
  },
  kabouter(m) {
    lathe(m.color('#ffffff', { tint: 0.85 }), 0, 0.28, 0, [[0.5, 0], [0.62, 0.25], [0.55, 0.62], [0.38, 0.95]], 14);
    m.color('#3a2c22');
    lathe(m, 0, 0.55, 0, [[0.625, 0], [0.63, 0.14]], 14);
    m.color('#e8c566').box(0.6, 0.55, 0, 0.1, 0.15, 0.2);
    m.color('#f0b894').sphere(0.03, 1.38, 0, 0.4, 12, 8);
    m.color('#f08d74').sphere(0.44, 1.34, 0, 0.15, 8, 6);
    // Beard: a big tuft forward and down, with a moustache.
    lathe(m.color('#f6f3ea'), 0.16, 0.72, 0, [[0, 0], [0.22, 0.14], [0.38, 0.42], [0.36, 0.56]], 10);
    m.sphere(0.36, 1.2, 0.17, 0.15, 7, 5).sphere(0.36, 1.2, -0.17, 0.15, 7, 5);
    eyes(m, 0.2, 1.5, 0.27, 0.12);
    // Hat, bent over at the tip.
    lathe(m.color('#ffffff', { tint: 1 }), 0, 1.6, 0, [[0.47, 0], [0.42, 0.14], [0.27, 0.46], [0.15, 0.72]], 14);
    bar(m, [0, 2.28, 0], [-0.28, 2.5, 0], 0.13, 8);
    m.color('#fff6dd').sphere(-0.36, 2.54, 0, 0.13, 8, 6);
    lathe(m.color('#fff6dd'), 0, 1.56, 0, [[0.48, 0], [0.5, 0.09], [0.45, 0.16]], 14);
  },
  ketel(m) {
    const p = [[0.6, 0], [0.84, 0.16], [0.9, 0.5], [0.78, 0.88], [0.5, 1.1]];
    lathe(m.color('#ffffff', { tint: 1 }), 0, 0.26, 0, p, 18);
    lathe(m.color('#f4efe2'), 0, 0.6, 0, [[0.905, 0], [0.915, 0.08], [0.905, 0.16]], 18);
    lathe(m.color('#ffffff', { tint: 0.75 }), 0, 1.34, 0, [[0.54, 0], [0.5, 0.08], [0.2, 0.22], [0, 0.24]], 16);
    m.color(INK).sphere(0, 1.66, 0, 0.12, 8, 6);
    // Spout in front with a dark mouth.
    bar(m.color('#ffffff', { tint: 1 }), [0.7, 0.82, 0], [1.2, 1.3, 0], 0.19, 10);
    bar(m, [1.17, 1.27, 0], [1.26, 1.36, 0], 0.23, 10);
    m.color(INK).sphere(1.27, 1.37, 0, 0.13, 7, 5);
    // Handle over the top.
    m.color('#3f2a1e');
    let prev = null;
    for (let i = 0; i <= 10; i++) {
      const a = 0.12 + (i / 10) * (Math.PI - 0.24);
      const c = [Math.cos(a) * 0.72, 1.18 + Math.sin(a) * 0.82, 0];
      if (prev) bar(m, prev, c, i > 3 && i < 9 ? 0.09 : 0.05, 6);
      prev = c;
    }
    eyes(m, 0.42, 1.06, 0.62, 0.15);
    for (const s of [-1, 1]) bar(m.color(INK), [0.24, 1.3, 0.66 * s], [0.62, 1.2, 0.62 * s], 0.045, 5); // cross eyebrows
  },
  bezem(m) {
    // Bristles as the skirt, a wooden head with a face, the stick on top.
    const seg = 20;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU;
      const r = 0.6 + (i % 3) * 0.06;
      bar(m.color(i % 2 ? '#e3bd62' : '#cfa14a'), [Math.cos(a) * r * 1.05, 0.16 + (i % 4) * 0.04, Math.sin(a) * r * 0.75], [Math.cos(a) * 0.36, 1.05, Math.sin(a) * 0.28], 0.1, 5);
    }
    lathe(m.color('#c08f3e'), 0, 0.3, 0, [[0.44, 0], [0.36, 0.7]], 12);
    lathe(m.color('#ffffff', { tint: 1 }), 0, 0.92, 0, [[0.42, 0], [0.45, 0.1], [0.42, 0.2]], 14);
    lathe(m.color('#a9713e'), 0, 1.1, 0, [[0.4, 0], [0.43, 0.28], [0.34, 0.54], [0.12, 0.66]], 14);
    bar(m.color('#c48a4f'), [0, 1.7, 0], [-0.06, 2.75, 0], 0.095, 8);
    m.color('#ffffff', { tint: 1 }).sphere(-0.06, 2.78, 0, 0.13, 8, 6);
    bar(m, [-0.03, 2.05, 0], [-0.04, 2.2, 0], 0.13, 8);
    eyes(m, 0.18, 1.42, 0.29, 0.14);
    m.color('#6e3f1f').sphere(0.44, 1.3, 0, 0.11, 7, 5);
  },
  schaar(m) {
    // An open pair of scissors standing upright: two blades, a pivot, two loops as legs.
    const py = 0.98;
    for (const s of [-1, 1]) {
      const blade = [[s * 0.02, py - 0.05], [s * 0.3, 1.98], [s * 0.1, py + 0.12]];
      m.color('#cfd6dc');
      for (const z of [-0.05, 0.05]) m.face(blade.map(([x, y]) => [x, y, z]), [0, 0, z]);
      m.color('#9aa5ae').face([[s * 0.3, 1.98, -0.05], [s * 0.3, 1.98, 0.05], [s * 0.02, py - 0.05, 0.05], [s * 0.02, py - 0.05, -0.05]], [s, 0, 0]);
      // Handle: a ring of rubber-coated bars, in the colour of the player.
      const cx = s * 0.2, cy = 0.4;
      m.color('#ffffff', { tint: 1 });
      let prev = null;
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * TAU;
        const c = [cx + Math.cos(a) * 0.17, cy + Math.sin(a) * 0.3, 0];
        if (prev) bar(m, prev, c, 0.07, 5);
        prev = c;
      }
      bar(m.color('#aab4bc'), [s * 0.02, py - 0.05, 0], [cx, cy + 0.3, 0], 0.07, 5);
    }
    m.color('#ffffff', { tint: 1 }).wheel(0, py, 0, 0.27, 0.34, 14, '#e8c566');
    m.color(INK).wheel(0, py, 0, 0.07, 0.4, 6);
    eyes(m, 0.1, py + 0.02, 0.17, 0.11);
    for (const s of [-1, 1]) bar(m.color(INK), [-0.08, py + 0.18, 0.19 * s], [0.24, py + 0.1, 0.19 * s], 0.035, 4);
  },
  gieter(m) {
    // A zinc watering can: a drum, a long spout with a rose, handles at the back and top.
    lathe(m.color('#ffffff', { tint: 1 }), 0, 0.2, 0, [[0.62, 0], [0.76, 0.1], [0.78, 0.9], [0.66, 1.3]], 16);
    lathe(m.color('#9fb0ba'), 0, 0.2, 0, [[0.77, 0.55], [0.79, 0.62], [0.77, 0.7]], 16);
    lathe(m.color('#7d909c'), 0, 1.5, 0, [[0.68, -0.2], [0.7, 0], [0.5, 0.1], [0.34, 0.1], [0, 0.05]], 16);
    m.color('#5b6a74').cylinder(0.14, 1.52, 0, 0.19, 0.12, 8);
    bar(m.color('#ffffff', { tint: 1 }), [0.62, 0.55, 0], [1.34, 1.64, 0], 0.15, 8);
    lathe(m.color('#7d909c'), 1.36, 1.6, 0, [[0.1, 0], [0.34, 0.2], [0.3, 0.3], [0, 0.34]], 12);
    m.color(INK).sphere(1.44, 1.78, 0, 0.07, 5, 4).sphere(1.3, 1.82, 0.1, 0.05, 5, 4).sphere(1.3, 1.82, -0.1, 0.05, 5, 4);
    m.color('#3f5a4a');
    let prev = null;
    for (let i = 0; i <= 10; i++) {
      const a = -0.5 + (i / 10) * 2.3;
      const c = [-0.82 - Math.cos(a) * 0.38 + 0.38, 0.75 + Math.sin(a) * 0.62, 0];
      if (prev) bar(m, prev, c, 0.06, 5);
      prev = c;
    }
    bar(m, [-0.5, 1.45, 0], [0.5, 1.6, 0], 0.06, 5);
    eyes(m, 0.28, 0.98, 0.7, 0.15);
    for (const s of [-1, 1]) bar(m.color(INK), [0.1, 1.2, 0.76 * s], [0.5, 1.12, 0.74 * s], 0.045, 5);
  },
};

// What they hit with: along +x from the hand at the origin, ± 1.1 long.
const STRIKERS = {
  wekker(m) { // the clapper
    bar(m.color('#8d7a4a'), [-0.1, 0, 0], [0.8, 0, 0], 0.055);
    m.color('#e8c566').sphere(0.92, 0, 0, 0.27, 10, 7);
  },
  kabouter(m) { // a garden spade
    bar(m.color('#b07a43'), [-0.45, 0, 0], [0.62, 0, 0], 0.06);
    bar(m, [-0.45, 0, -0.16], [-0.45, 0, 0.16], 0.055);
    m.color('#aeb8c2').box(0.86, -0.27, 0, 0.5, 0.54, 0.07);
    m.color('#8f9aa6').face([[1.11, -0.27, 0.036], [1.34, 0, 0], [1.11, 0.27, 0.036]], [0, 0, 1]).face([[1.11, -0.27, -0.036], [1.34, 0, 0], [1.11, 0.27, -0.036]], [0, 0, -1]);
  },
  ketel(m) { // a soup ladle
    bar(m.color('#aeb8c2'), [-0.25, 0, 0], [0.75, 0, 0], 0.06);
    lathe(m.color('#c9d1d8'), 1.0, -0.2, 0, [[0, 0], [0.24, 0.07], [0.33, 0.26], [0.34, 0.36]], 12);
    lathe(m.color('#6f7a86'), 1.0, -0.2, 0, [[0.34, 0.36], [0, 0.2]], 12);
  },
  bezem(m) { // the dustpan
    bar(m.color('#5b6673'), [-0.2, 0, 0], [0.42, 0, 0], 0.075);
    m.color('#ffffff', { tint: 0.8 }).box(0.8, -0.34, 0, 0.75, 0.68, 0.06);
    m.color('#e9edf0').box(0.46, -0.36, 0, 0.08, 0.72, 0.34).box(0.82, -0.38, 0.1, 0.72, 0.06, 0.22).box(0.82, 0.32, 0.1, 0.72, 0.06, 0.22);
  },
  schaar(m) { // a needle-sharp cutting blade
    m.color('#cfd6dc');
    for (const z of [-0.04, 0.04]) m.face([[-0.2, -0.09, z], [1.15, 0, z], [-0.2, 0.11, z]], [0, 0, z]);
    m.color('#9aa5ae').box(0.45, -0.1, 0, 1.3, 0.025, 0.08);
    m.color('#ffffff', { tint: 0.8 }).box(-0.28, -0.1, 0, 0.18, 0.22, 0.14);
  },
  gieter(m) { // a plant sprayer
    bar(m.color('#7ec4a0'), [-0.25, 0, 0], [0.45, 0, 0], 0.1, 8);
    m.color('#e9edf0').box(0.55, -0.06, 0, 0.5, 0.28, 0.26);
    bar(m.color('#e9edf0'), [0.78, 0, 0], [1.0, 0, 0], 0.07, 6);
    m.color('#5b6a74').sphere(1.04, 0, 0, 0.11, 7, 5);
    bar(m.color('#d44a3a'), [0.3, -0.2, 0], [0.18, -0.46, 0], 0.045, 5);
    m.color('#cfe9f5').sphere(1.22, 0.04, 0, 0.1, 6, 4).sphere(1.34, 0.1, 0.05, 0.06, 5, 4);
  },
};

export function fighterBody(id) {
  const m = new MeshBuilder();
  BODIES[id](m);
  return m.build();
}
export function fighterStriker(id) {
  const m = new MeshBuilder();
  STRIKERS[id](m);
  return m.build();
}
export const glove = () => new MeshBuilder().color('#fdf6e6').sphere(0, 0, 0, 0.19, 9, 6).build();
export const shoe = () => {
  const m = new MeshBuilder().color('#4a3326').sphere(0.09, 0.14, 0, 0.2, 8, 5);
  return m.color('#2b1e17').box(0.07, 0, 0, 0.46, 0.09, 0.28).build();
};
export const bubble = () => new MeshBuilder().color('#ffffff', { tint: 0.75, emissive: 0.55 }).sphere(0, 0, 0, 1, 18, 11).build();

// A crescent in the x/y plane, opening backwards: the trail of a blow.
export function crescent() {
  const m = new MeshBuilder().color('#ffffff', { emissive: 1, tint: 0.35 });
  const n = 14;
  const span = 1.9;
  for (let i = 0; i < n; i++) {
    const p = (j, k) => {
      const u = j / n;
      const a = (u - 0.5) * span;
      const r = 1 - k * 0.42 * Math.sin(u * Math.PI);
      return [Math.cos(a) * r, Math.sin(a) * r, 0];
    };
    const quad = [p(i, 0), p(i + 1, 0), p(i + 1, 1), p(i, 1)];
    m.face(quad, [0, 0, 1]).face(quad, [0, 0, -1]);
  }
  return m.build();
}

// Marker over your own fighter.
export const arrow = () => new MeshBuilder().color('#ffffff', { tint: 1, emissive: 0.8 }).cone(0, 0, 0, 0.26, -0.42, 4).build();

// Team band around the feet: a standing strip, so it shows from the side too.
export function teamRing() {
  const m = new MeshBuilder();
  m.color('#ffffff', { tint: 1, emissive: 0.55 });
  const N = 20;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const b = ((i + 1) / N) * Math.PI * 2;
    bar(m, [Math.cos(a) * 0.95, 0.1, Math.sin(a) * 0.95], [Math.cos(b) * 0.95, 0.1, Math.sin(b) * 0.95], 0.1, 5);
  }
  return m.build();
}

// The hammer power-up held in the hand: along +x from the grip at the origin.
export function bigHammer() {
  const m = new MeshBuilder();
  bar(m.color('#a9713e'), [-0.15, 0, 0], [1.0, 0, 0], 0.07, 8);
  m.color('#6b4527').sphere(-0.17, 0, 0, 0.09, 6, 4);
  m.color('#59636c').box(1.0, -0.35, 0, 0.55, 0.7, 0.55);
  m.color('#8a96a0').box(1.0, 0.3, 0, 0.6, 0.12, 0.6).box(1.0, -0.46, 0, 0.6, 0.12, 0.6);
  m.color('#d1495b').box(0.62, -0.06, 0, 0.1, 0.12, 0.13);
  return m.build();
}

// Power-ups: tape, hammer, bubble wrap, bomb, star.
export function itemMesh(kind) {
  const m = new MeshBuilder();
  if (kind === 1) {
    const n = 18;
    m.color('#d8a24a');
    for (let i = 0; i < n; i++) {
      const p = (j, r, z) => [Math.cos((j / n) * TAU) * r, Math.sin((j / n) * TAU) * r, z];
      const mid = [Math.cos(((i + 0.5) / n) * TAU), Math.sin(((i + 0.5) / n) * TAU), 0];
      m.face([p(i, 0.55, -0.2), p(i + 1, 0.55, -0.2), p(i + 1, 0.55, 0.2), p(i, 0.55, 0.2)], mid);
      m.face([p(i, 0.3, -0.2), p(i + 1, 0.3, -0.2), p(i + 1, 0.3, 0.2), p(i, 0.3, 0.2)], mid.map((v) => -v));
      for (const z of [-0.2, 0.2]) m.face([p(i, 0.3, z), p(i + 1, 0.3, z), p(i + 1, 0.55, z), p(i, 0.55, z)], [0, 0, z]);
    }
  } else if (kind === 2) {
    bar(m.color('#a9713e'), [0, -0.52, 0], [0, 0.35, 0], 0.07, 8);
    m.color('#59636c').box(0, 0.05, 0, 0.9, 0.5, 0.46);
    m.color('#8a96a0').box(-0.5, 0.05, 0, 0.1, 0.5, 0.52).box(0.5, 0.05, 0, 0.1, 0.5, 0.52);
    m.color('#d1495b').box(0, -0.52, 0, 0.18, 0.1, 0.18);
  } else if (kind === 3) {
    m.color('#bfe6f5').box(0, -0.5, 0, 0.9, 1, 0.16);
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const z of [-1, 1]) m.color('#e6f7ff').sphere(x * 0.28, y * 0.3, z * 0.09, 0.13, 7, 5);
  } else if (kind === 4) {
    m.color('#2b2a30').sphere(0, -0.02, 0, 0.5, 14, 9);
    m.color('#4a4a55').sphere(-0.16, 0.16, 0.26, 0.14, 6, 4).sphere(-0.16, 0.16, -0.26, 0.14, 6, 4);
    m.color('#6a6a76').cylinder(0, 0.4, 0, 0.14, 0.12, 8);
    bar(m.color('#c9b48a'), [0, 0.5, 0], [0.12, 0.66, 0], 0.035, 4);
    bar(m, [0.12, 0.66, 0], [0.3, 0.7, 0], 0.035, 4);
    m.color('#ffb23a', { emissive: 1 }).octa(0.34, 0.72, 0, 0.1);
  } else {
    // A fat five-pointed star, extruded.
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = Math.PI / 2 + (i / 10) * TAU;
      const r = i % 2 ? 0.27 : 0.6;
      return [Math.cos(a) * r, Math.sin(a) * r + 0.03];
    });
    for (const z of [-0.15, 0.15]) {
      m.color(z > 0 ? '#ffd24a' : '#f5c23c', { emissive: 0.25 });
      for (let i = 0; i < 10; i++) m.face([[0, 0.03, z * 1.5], [...pts[i], z], [...pts[(i + 1) % 10], z]], [0, 0, z]);
    }
    m.color('#e8a92e', { emissive: 0.15 });
    for (let i = 0; i < 10; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % 10];
      m.face([[x0, y0, -0.15], [x1, y1, -0.15], [x1, y1, 0.15], [x0, y0, 0.15]], [(y1 - y0), -(x1 - x0), 0]);
    }
    m.color(INK).sphere(0.1, 0.1, 0.22, 0.05, 5, 4).sphere(-0.1, 0.1, 0.22, 0.05, 5, 4).sphere(0.1, 0.1, -0.22, 0.05, 5, 4).sphere(-0.1, 0.1, -0.22, 0.05, 5, 4);
  }
  return m.build();
}
