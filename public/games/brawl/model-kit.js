// Rammelrand model kit: the shapes the fighter models are made of (shared by
// models.js, the sets and every roster/<id>.js).
export const TAU = Math.PI * 2;
export const INK = '#26222b';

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
export function eyes(m, x, y, z, r) {
  for (const s of [-1, 1]) {
    m.color('#fffdf6').sphere(x, y, z * s, r, 9, 6);
    m.color(INK).sphere(x + r * 0.45, y, (z + r * 0.62) * s, r * 0.52, 7, 5);
  }
}
