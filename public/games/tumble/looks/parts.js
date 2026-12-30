// Tuimelrace: small building blocks the look files share (3D coordinates:
// the course runs into the screen, game y = -z).
const TAU = Math.PI * 2;

// The axle of a sweeping bar, from just under the bar up to its post height.
export function axle(m, h, color, top = color) {
  m.color(color).cylinder(0, -0.2, 0, 0.6, h.post - h.z0 + 0.2, 10, { top });
}

// Angle of arm a of a sweeper (yaw) or a wheel (roll).
export const armAngle = (h, a) => (a / (2 * h.arms)) * TAU;

// Every arm of a sweeper as a plain bar, with an optional stripe.
export function bars(m, h, color, stripe = null, opts = {}) {
  for (let a = 0; a < h.arms; a++) {
    const yaw = armAngle(h, a);
    m.color(color, opts).orientedBox(0, 0, 0, h.L * 2, h.zh, h.r * 2, yaw);
    if (stripe) m.color(stripe, opts).orientedBox(0, h.zh * 0.35, 0, h.L * 2 + 0.02, h.zh * 0.3, h.r * 2 + 0.02, yaw);
  }
}

// fn(x, z, side) at distance t (0..1) along both halves of every sweeper arm.
export function alongBars(h, t, fn) {
  for (let a = 0; a < h.arms; a++) {
    const yaw = armAngle(h, a);
    for (const s of [-1, 1]) fn(Math.cos(yaw) * h.L * t * s, -Math.sin(yaw) * h.L * t * s, s, yaw);
  }
}

// One arm of a wheel turning about the z axis: a slab from t0 to t1 (± L),
// half thickness r, half depth w.
export function wheelSlab(m, ang, t0, t1, r, w) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const p = (t, n, z) => [t * c - n * s, t * s + n * c, z];
  m.face([p(t0, -r, w), p(t1, -r, w), p(t1, r, w), p(t0, r, w)], [0, 0, 1]);
  m.face([p(t0, -r, -w), p(t0, r, -w), p(t1, r, -w), p(t1, -r, -w)], [0, 0, -1]);
  m.face([p(t0, -r, -w), p(t1, -r, -w), p(t1, -r, w), p(t0, -r, w)], [s, -c, 0]);
  m.face([p(t0, r, -w), p(t0, r, w), p(t1, r, w), p(t1, r, -w)], [-s, c, 0]);
  m.face([p(t1, -r, -w), p(t1, r, -w), p(t1, r, w), p(t1, -r, w)], [c, s, 0]);
  m.face([p(t0, -r, -w), p(t0, -r, w), p(t0, r, w), p(t0, r, -w)], [-c, -s, 0]);
}

export function wheelArms(m, h, color) {
  m.color(color);
  for (let a = 0; a < h.arms; a++) wheelSlab(m, armAngle(h, a), -h.L, h.L, h.r, h.w);
}

// A flat ring (rim) about the z axis.
export function rim(m, R, r, w, n = 24) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const b = ((i + 1) / n) * TAU;
    const p = (t, q, z) => [Math.cos(t) * q, Math.sin(t) * q, z];
    m.face([p(a, R - r, w), p(b, R - r, w), p(b, R, w), p(a, R, w)], [0, 0, 1]);
    m.face([p(a, R - r, -w), p(b, R - r, -w), p(b, R, -w), p(a, R, -w)], [0, 0, -1]);
    m.face([p(a, R, w), p(b, R, w), p(b, R, -w), p(a, R, -w)], [Math.cos(a), Math.sin(a), 0]);
    m.face([p(a, R - r, w), p(b, R - r, w), p(b, R - r, -w), p(a, R - r, -w)], [-Math.cos(a), -Math.sin(a), 0]);
  }
}

// The rod of a pendulum, from the pivot down to its head.
export function rod(m, h, color, w = 0.2) {
  m.color(color).box(0, -h.L, 0, w, h.L, w);
}

// Lines across a floor every `step`.
export function planks(m, g, color, step = 1, width = 0.08) {
  m.color(color);
  for (let z = -g.d / 2 + step / 2; z < g.d / 2; z += step) m.box(g.ox, g.oy, g.oz + z, g.w, 0.03, width);
}

// Land on both sides of the course: from |x| = from outwards.
export function banks(m, len, from, y, color, top) {
  for (const s of [-1, 1]) m.color(color).box(s * (from + 45), y - 4, -len / 2, 90, 4, len + 180, { top });
}

// n spots beside the course: fn(x, z, s) with |x| between lo and hi.
export function beside(rnd, n, len, lo, hi, fn) {
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? -1 : 1;
    fn(s * (lo + rnd() * (hi - lo)), -(rnd() * (len + 50) - 15), s, i);
  }
}
