// Snoepsprint: candy land over chocolate milk.
import { axle, bars, alongBars, banks, beside, planks, rod } from './parts.js';

const SWEETS = ['#ff6fa8', '#ffd84a', '#6fd8c0', '#9b7bff', '#ff8f4a', '#7cc8ff'];

export const theme = {
  sky: ['#8fd4f5', '#ffe3ef'], fog: ['#fbdfe9', 80, 240],
  light: { dir: [-0.4, -1, -0.35], color: '#fff6ea', ambient: '#b4a0b4' },
  sun: { dir: [0.35, 0.4, -0.8], radius: 0.05, top: '#fffbe8', bottom: '#ffd9c0' },
  clouds: { count: 10, color: '#ffffff', shade: '#ffd3e4', seed: 41 },
  pit: '#7a4630', pitDeep: '#5e3322', pitZ: -6.5, stripe: '#ff6fa8',
  looks: {
    start: ['#d9709a', '#d9608c'], checkpoint: ['#4fb09c', '#2f8472'], finish: ['#ffffff', '#d9608c'],
    floor: ['#ffd84a', '#d9a81a'], licorice: ['#3a2c3c', '#241a28'], candycane: ['#ffffff', '#ffffff'],
    jelly: ['#ff5f7a', '#d63e5c'], wafer: ['#e2b06a', '#b98446'], biscuit: ['#d99a54', '#a86e34'],
  },
  bars: { lolly: '#9b7bff', gumball: '#ff8f4a', sweeper: '#9b7bff', post: '#ffffff' },
};

export const boxes = {
  candycane(m, g) {
    m.color('#e8384f');
    for (let z = -g.d / 2 + 0.6; z < g.d / 2; z += 1.6) m.box(g.ox, g.oy - g.th, g.oz + z, g.w + 0.03, g.th + 0.03, 0.7);
  },
  jelly(m, g) {
    m.color('#ff8fa2', { emissive: 0.25 }).box(g.ox, g.oy, g.oz, g.w * 0.8, 0.06, g.d * 0.75);
    m.color('#ffffff', { emissive: 0.4 }).box(g.ox - g.w * 0.25, g.oy + 0.06, g.oz - g.d * 0.2, g.w * 0.2, 0.02, 0.2);
    m.color('#fff4d8').cylinder(g.ox, g.oy - g.th - 0.5, g.oz, g.w * 0.55, 0.5, 14);
  },
  wafer(m, g) {
    planks(m, g, '#b98446', 1.2, 0.12);
    for (let x = -g.w / 2 + 1; x < g.w / 2; x += 1.2) m.box(g.ox + x, g.oy, g.oz, 0.12, 0.03, g.d);
  },
  biscuit(m, g) {
    m.color('#5e3322');
    for (let i = 0; i < 9; i++) m.sphere(g.ox + (g.rnd() - 0.5) * g.w * 0.85, g.oy - 0.08, g.oz + (g.rnd() - 0.5) * g.d * 0.8, 0.2, 6, 4);
  },
};

export const hazards = {
  lolly(m, h, col) {
    bars(m, h, '#ffffff', '#ff6fa8');
    alongBars(h, 0.96, (x, z) => m.color(col).sphere(x, h.zh / 2, z, 0.52, 9, 6));
    axle(m, h, '#ffffff', col);
    m.color(col).sphere(0, h.post - h.z0 + 0.5, 0, 1, 10, 7);
  },
  gumball(m, h, col) {
    rod(m, h, '#ffffff', 0.14);
    m.color(col).sphere(0, -h.L, 0, h.r, 12, 8);
    m.color('#ffd0a8', { emissive: 0.3 }).sphere(-h.r * 0.4, -h.L + h.r * 0.45, h.r * 0.6, 0.22, 6, 4);
  },
};

export function scenery(m, C, th, rnd) {
  const len = C.length;
  banks(m, len, 17, -4, '#d9789c', '#e092b2');
  // Lollipops, gumdrops and ice creams.
  beside(rnd, 34, len, 20, 48, (x, z, s, i) => {
    const h = 6 + rnd() * 7;
    const c = SWEETS[i % SWEETS.length];
    m.color('#ffffff').cylinder(x, -4, z, 0.25, h, 6);
    m.color(c).wheel(x, h - 3, z, 2.2, 0.7, 16, c);
    m.color('#ffffff').wheel(x, h - 3, z, 1.35, 0.76, 16, SWEETS[(i + 2) % SWEETS.length]);
  });
  beside(rnd, 50, len, 18, 44, (x, z, s, i) => {
    const r = 0.8 + rnd() * 1.4;
    m.color(SWEETS[i % SWEETS.length]).sphere(x, -4 + r * 0.3, z, r, 8, 5);
  });
  beside(rnd, 8, len, 26, 42, (x, z) => {
    m.color('#e2b06a').cone(x, 4, z, 2.4, -8, 10);
    m.color('#fff0d8').sphere(x, 5, z, 2.5, 10, 6);
    m.color('#ff8fb8').sphere(x, 7.6, z, 2, 10, 6);
    m.color('#e8384f').sphere(x, 9.8, z, 0.6, 8, 5);
  });
  // Marshmallows floating in the chocolate milk.
  beside(rnd, 20, len, 9, 15, (x, z, s, i) => m.color(i % 3 ? '#ffffff' : '#ffc4da').cylinder(x, th.pitZ - 0.3, z, 0.9, 0.9, 10));
  // A layer cake behind the finish.
  const zc = -(len + 40);
  for (let i = 0; i < 4; i++) {
    m.color(i % 2 ? '#ffffff' : '#ff8fb8').cylinder(0, -4 + i * 6, zc, 24 - i * 5, 6, 20, { top: '#fff4f8' });
    for (let a = 0; a < 12; a++) m.color(SWEETS[a % 6]).sphere(Math.cos((a / 12) * 6.283) * (22.5 - i * 5), 2.4 + i * 6, zc + Math.sin((a / 12) * 6.283) * (22.5 - i * 5), 0.9, 7, 5);
  }
}
