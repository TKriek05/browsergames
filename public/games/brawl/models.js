// Rammelrand models: the fighters come from their own files (roster/<id>.js);
// here are gloves and shoes, the small effect meshes and the power-ups.
// Both sides of a fighter have a face, because the camera looks at them from the side.
import { MeshBuilder } from '../../js/gl/mesh.js';
import { CLIENT_ROSTER } from './roster/index.js';
import { TAU, INK, lathe, bar } from './model-kit.js';

export { lathe, bar };

export function fighterBody(id) {
  const m = new MeshBuilder();
  CLIENT_ROSTER[id].body(m);
  return m.build();
}
export function fighterStriker(id) {
  const m = new MeshBuilder();
  CLIENT_ROSTER[id].striker(m);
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
