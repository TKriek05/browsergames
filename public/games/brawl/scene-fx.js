// Rammelrand effects: sparks, dust, the move effects on the hit circles, the
// bomb, the deciding blow. Particles only (two pools: fire is additive, smoke
// normal); fewer and calmer with reduced motion.
import { BLAST } from '../../../shared/maps/brawl-stages.js';

const TAU = Math.PI * 2;
const SPARK = ['#fff6d0', '#ffd45c', '#ff8a3c'];
// What a move leaves behind on its hit circle, per fx name: [pool, colour, size, life, speed, gravity]
const MOVE_FX = {
  ring: ['fire', '#ffe9a8', 0.26, 0.3, 3, 0],
  sand: ['smoke', '#e9cf94', 0.3, 0.5, 2, -8],
  steam: ['smoke', '#f4f8fb', 0.45, 0.8, 1.5, 3],
  dust: ['smoke', null, 0.36, 0.45, 2.5, -2],
  slash: ['fire', '#ffffff', 0.18, 0.18, 1, 0],
  water: ['smoke', '#8fd3f0', 0.22, 0.5, 3, -22],
  spark: ['fire', '#ffd45c', 0.16, 0.25, 6, -6],
};

export function createFx(fire, smoke, LIFT, calm, dustColor) {
  const rnd = () => Math.random() - 0.5;
  const fx = {
    shake: 0,
    flash: 0, // white flash over everything (the deciding blow, a bomb)
    hit(x, y, power, color) {
      const n = calm ? 5 : Math.round(8 + power * 1.8);
      for (let i = 0; i < n; i++) {
        const q = Math.random() * TAU;
        const v = (5 + Math.random() * 12) * (0.6 + power / 18);
        fire.spawn(x, y + LIFT + 1.1, 0.8, Math.cos(q) * v, Math.sin(q) * v, Math.random() * 3, 0.22 + Math.random() * 0.25, SPARK[i % 3], 0.2 + power * 0.018, -12, 0.9);
      }
      // The impact flash: one big short star.
      fire.spawn(x, y + LIFT + 1.1, 0.9, 0, 0, 0, 0.13, '#fff8e0', 1.4 + power * 0.16, 0, 1);
      if (power > 12) fire.spawn(x, y + LIFT + 1.1, 1, 0, 0, 0, 0.08, '#ffffff', 2.6 + power * 0.1, 0, 1);
      for (let i = 0; i < (calm ? 2 : 6); i++) smoke.spawn(x, y + LIFT + 1, 0.4, rnd() * 12, Math.random() * 9, rnd() * 4, 0.9, color, 0.2, -26, 0.97);
    },
    blocked(x, y) {
      for (let i = 0; i < (calm ? 3 : 10); i++) fire.spawn(x, y + LIFT + 1, 1, rnd() * 14, (Math.random() - 0.2) * 10, 0, 0.25, '#e8fbff', 0.22, 0, 0.88);
    },
    dust(x, y, n = 6) {
      const c = dustColor();
      for (let i = 0; i < (calm ? 2 : n); i++) {
        const s = i % 2 ? 1 : -1;
        smoke.spawn(x + s * 0.3, y + LIFT + 0.12, 0.5, s * (1.5 + Math.random() * 3), Math.random() * 1.4, 0, 0.4, c, 0.36, 0, 0.88);
      }
    },
    tech(x, y) {
      for (let i = 0; i < (calm ? 4 : 14); i++) {
        const q = (i / 14) * TAU;
        fire.spawn(x, y + LIFT + 0.5, 0.6, Math.cos(q) * 6, Math.abs(Math.sin(q)) * 5, 0, 0.3, '#bff3ff', 0.2, 0, 0.9);
      }
    },
    // The move's own effect at a hit circle (x, y in the world).
    move(name, x, y, r, dir) {
      const d = MOVE_FX[name];
      if (!d || calm || Math.random() > 0.6) return;
      const pool = d[0] === 'fire' ? fire : smoke;
      const q = Math.random() * TAU;
      const rr = Math.random() * r;
      pool.spawn(x + Math.cos(q) * rr, y + LIFT + Math.sin(q) * rr, 0.6, dir * d[4] * Math.random() + rnd() * d[4], rnd() * d[4], 0, d[3], d[1] ?? dustColor(), d[2], d[5], 0.94);
    },
    // Over the edge: a jet of confetti back into the picture.
    ko(x, y, color) {
      const ex = Math.max(BLAST.L + 1, Math.min(BLAST.R - 1, x));
      const ey = Math.max(-9, Math.min(BLAST.T - 1, y));
      const d = Math.hypot(ex, ey - 3) || 1;
      const ux = -ex / d;
      const uy = (3 - ey) / d;
      for (let i = 0; i < (calm ? 24 : 130); i++) {
        const v = 8 + Math.random() * 42;
        const s = rnd() * 9;
        const list = i % 3 ? fire : smoke;
        list.spawn(ex, ey + LIFT, 0, ux * v - uy * s, uy * v + ux * s, rnd() * 7, 0.5 + Math.random() * 0.7, i % 3 === 1 ? '#fff6d8' : color, 0.5 + Math.random() * 0.5, -6, 0.93);
      }
    },
    boom(x, y, R) {
      for (let i = 0; i < (calm ? 20 : 90); i++) {
        const q = Math.random() * TAU;
        const v = 4 + Math.random() * 18;
        fire.spawn(x, y + LIFT + 0.6, 0.4, Math.cos(q) * v, Math.sin(q) * v * 0.8 + 3, rnd() * 4, 0.3 + Math.random() * 0.5, SPARK[i % 3], 0.4 + Math.random() * 0.5, -6, 0.9);
      }
      for (let i = 0; i < (calm ? 8 : 40); i++) {
        const q = Math.random() * TAU;
        smoke.spawn(x + Math.cos(q) * R * 0.4, y + LIFT + 0.6 + Math.abs(Math.sin(q)) * R * 0.4, 0, Math.cos(q) * 4, 2 + Math.random() * 4, 0, 1 + Math.random() * 0.8, '#5b5551', 0.7 + Math.random() * 0.6, 2, 0.95);
      }
      fire.spawn(x, y + LIFT + 0.8, 1, 0, 0, 0, 0.18, '#fff3c4', R * 1.2, 0, 1);
      fx.flash = Math.max(fx.flash, calm ? 0.25 : 0.5);
    },
    fuse(x, y) {
      if (!calm || Math.random() < 0.3) fire.spawn(x, y + LIFT, 0.5, rnd() * 3, 2 + Math.random() * 2, 0, 0.25, SPARK[(Math.random() * 3) | 0], 0.14, -8, 0.9);
    },
    pick(x, y, color) {
      fire.burst(x, y + LIFT + 1, 0.4, color, calm ? 8 : 26, { speed: 8, life: 0.6, size: 0.28, gravity: -4, up: 1 });
    },
    star(x, y, h) {
      if (calm ? Math.random() < 0.85 : Math.random() < 0.4) return;
      fire.spawn(x + rnd() * 1.4, y + LIFT + Math.random() * h, 0.7, rnd(), 1.5, 0, 0.4, SPARK[(Math.random() * 2) | 0], 0.2, 0, 0.95);
    },
    // A trail behind whoever flies fast.
    trail(x, y, color) {
      smoke.spawn(x, y + LIFT + 1, 0, 0, 0.4, 0, 0.55, '#f3ead8', 0.75, 0, 0.94);
      if (!calm) fire.spawn(x, y + LIFT + 1, 0.2, 0, 0, 0, 0.3, color, 0.4, 0, 0.9);
    },
    wind(cx, dir) {
      for (let i = 0; i < (calm ? 1 : 4); i++) smoke.spawn(cx - dir * 24 + rnd() * 6, LIFT + Math.random() * 16 - 2, rnd() * 6, dir * (18 + Math.random() * 10), rnd() * 2, 0, 1.4, '#ffffff', 0.12, 0, 1);
    },
    update(step) {
      fx.shake = Math.max(0, fx.shake - step * 3.2);
      fx.flash = Math.max(0, fx.flash - step * 2.2);
    },
  };
  return fx;
}
