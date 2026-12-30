// Kermiskolder: a fairground at dusk above a pit full of balls.
import { axle, bars, alongBars, banks, planks, rim, wheelArms } from './parts.js';

const PAINT = ['#e8384f', '#ffd23e', '#3e9bff', '#5dd46a', '#ff8f3e', '#c06bff'];
const BULB = { emissive: 1 };

export const theme = {
  sky: ['#2c3a78', '#f29a8a'], fog: ['#b87a90', 90, 260],
  light: { dir: [-0.45, -1, -0.3], color: '#ffe8d0', ambient: '#8c86ac' },
  sun: { dir: [-0.5, 0.12, -0.8], radius: 0.06, top: '#ffe0b0', bottom: '#ff8a6a' },
  clouds: { count: 8, color: '#e8a8b0', shade: '#9a6a90', seed: 85 },
  pit: '#3e6fd8', pitDeep: '#ffd23e', pitZ: -6.5, noPillar: ['droptower'],
  looks: {
    start: ['#e8384f', '#a8243a'], checkpoint: ['#5cc8ff', '#2f8fc4'], finish: ['#ffffff', '#a8243a'],
    floor: ['#ffd23e', '#c99a1e'], carousel: ['#f4dcb4', '#c8402f'], dodgemfloor: ['#6a7488', '#3a4256'], dodgem: ['#e8384f', '#a8243a'],
    bouncy: ['#ff8f3e', '#d0602a'], droptower: ['#c06bff', '#7a3ab8'], boardwalk: ['#c99a62', '#8a6238'],
  },
  bars: { horses: '#e0b040', teacup: '#5cc8ff', bigwheel: '#e8384f', sweeper: '#e0b040', post: '#f4ecdc' },
};

export const boxes = {
  carousel(m, g) {
    // Wedges of the round floor.
    for (let i = 0; i < 12; i++) m.color(i % 2 ? '#e8384f' : '#ffd23e').orientedBox(g.ox, g.oy, g.oz, Math.min(g.w, g.d) * 0.94, 0.02 + i * 0.002, 0.3, (i / 12) * Math.PI);
  },
  dodgemfloor(m, g) {
    m.color('#8a94a8');
    for (let z = -g.d / 2 + 1; z < g.d / 2; z += 2) m.box(g.ox, g.oy, g.oz + z, g.w, 0.02, 0.06);
    m.color('#ffd23e').box(g.ox - g.w / 2 + 0.15, g.oy, g.oz, 0.3, 0.05, g.d).box(g.ox + g.w / 2 - 0.15, g.oy, g.oz, 0.3, 0.05, g.d);
  },
  dodgem(m, g) {
    const c = PAINT[Math.floor(g.rnd() * PAINT.length)];
    m.color('#22242c').box(g.ox, g.oy - g.th, g.oz, g.w + 0.3, 0.4, g.d + 0.3);
    m.color(c).box(g.ox, g.oy - 0.6, g.oz, g.w + 0.04, 0.62, g.d + 0.04);
    m.color('#ffffff').box(g.ox, g.oy + 0.02, g.oz, 0.5, 0.03, g.d);
    m.color('#8a94a8').box(g.ox + g.w * 0.35, g.oy, g.oz, 0.08, 3, 0.08);
    m.color('#ffe9a0', BULB).sphere(g.ox + g.w * 0.35, g.oy + 3.1, g.oz, 0.16, 6, 4);
  },
  bouncy(m, g) {
    m.color('#ffd23e');
    for (let x = -g.w / 2 + 0.8; x < g.w / 2; x += 1.6) m.box(g.ox + x, g.oy - 0.02, g.oz, 0.7, 0.07, g.d * 0.94);
    m.color('#e8384f');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.sphere(g.ox + sx * g.w * 0.48, g.oy - 0.5, g.oz + sz * g.d * 0.46, 0.6, 8, 5);
  },
  droptower(m, g) {
    m.color('#ffd23e').box(g.ox, g.oy, g.oz, g.w * 0.7, 0.03, 0.25).box(g.ox, g.oy, g.oz, 0.25, 0.03, g.d * 0.7);
    m.color('#ffe9a0', BULB);
    for (const sx of [-1, 1]) for (let i = -1; i <= 1; i++) m.sphere(g.ox + sx * g.w * 0.5, g.oy - 0.4, g.oz + i * g.d * 0.35, 0.18, 6, 4);
  },
  boardwalk: (m, g) => planks(m, g, '#8a6238', 1),
};

export const hazards = {
  horses(m, h, col) {
    bars(m, h, col, '#ffffff');
    // Horses on poles at the ends of the arms.
    alongBars(h, 0.8, (x, z, s, yaw) => {
      m.color('#ffffff').orientedBox(x, 0.7, z, 0.6, 0.7, 1.5, yaw);
      m.color('#ffffff').orientedBox(x - Math.sin(yaw) * -0.8 * s, 1.2, z - Math.cos(yaw) * -0.8 * s, 0.4, 0.8, 0.5, yaw);
      m.color('#e8384f').orientedBox(x, 1.38, z, 0.64, 0.12, 0.7, yaw);
      m.color('#e0b040').box(x, 0, z, 0.1, 4.4, 0.1);
    });
    axle(m, h, '#f4ecdc', '#e8384f');
    const top = h.post - h.z0;
    m.color('#e8384f').cylinder(0, top + 1.2, 0, 3.2, 0.5, 12).cone(0, top + 1.7, 0, 3.2, 1.8, 12);
  },
  teacup(m, h, col) {
    bars(m, h, col, '#ffffff');
    alongBars(h, 0.78, (x, z) => m.color('#ffffff').cylinder(x, 0, z, 0.62, h.zh, 10, { top: '#c8783a' }));
    axle(m, h, '#ffffff', '#ff8f3e');
  },
  bigwheel(m, h, col, theme) {
    wheelArms(m, h, col);
    m.color('#ffd23e');
    rim(m, h.L * 0.7, 0.25, 0.2);
    m.color('#ffe9a0', BULB);
    for (let i = 0; i < 12; i++) m.sphere(Math.cos((i / 12) * 6.283) * h.L * 0.7, Math.sin((i / 12) * 6.283) * h.L * 0.7, 0.35, 0.18, 6, 4);
    m.color('#ffffff').wheel(0, 0, 0, 0.9, h.w * 2 + 0.4, 12, theme.bars.post);
  },
};

function tent(m, x, y, z, r, c) {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b = ((i + 1) / 12) * Math.PI * 2;
    const p = (t, q, h) => [x + Math.cos(t) * q, y + h, z + Math.sin(t) * q];
    m.color(i % 2 ? '#ffffff' : c);
    m.face([p(a, r, 0), p(b, r, 0), p(b, r, 4), p(a, r, 4)], [Math.cos(a), 0, Math.sin(a)]);
    m.face([p(a, r * 1.1, 4), p(b, r * 1.1, 4), [x, y + 4 + r * 0.9, z]], [Math.cos(a), 1, Math.sin(a)]);
  }
  m.color('#ffd23e').box(x + 0.7, y + 5 + r * 0.9, z, 1.4, 0.8, 0.06).box(x, y + 4 + r * 0.9, z, 0.1, 2, 0.1);
}

export function scenery(m, C, th, rnd) {
  const len = C.length;
  banks(m, len, 17, -3, '#6a5a4c', '#8a7460');
  // The ball pit.
  for (let i = 0; i < 420; i++) m.color(PAINT[i % PAINT.length]).octa((rnd() - 0.5) * 32, th.pitZ + rnd() * 0.3, -(rnd() * (len + 20) - 10), 0.7);
  for (let y = 0; y < len + 20; y += 22) for (const s of [-1, 1]) tent(m, s * (27 + rnd() * 6), -3, -y - rnd() * 6, 5 + rnd() * 2, PAINT[Math.floor(rnd() * 6)]);
  // Strings of bulbs along the course.
  for (const s of [-1, 1]) {
    for (let y = 0; y < len; y += 14) {
      m.color('#f4ecdc').cylinder(s * 18.5, -3, -y, 0.18, 11, 6);
      for (let i = 0; i < 7; i++) {
        const t = i / 7;
        m.color(PAINT[i % 6], BULB).octa(s * 18.5, 7.8 - Math.sin(t * Math.PI) * 1.6, -(y + t * 14), 0.24);
      }
    }
  }
  // A roller coaster track in the distance.
  for (const s of [-1, 1]) {
    const L = [];
    const R = [];
    for (let y = -20; y <= len + 40; y += 5) {
      const h = 12 + Math.sin(y * 0.09 + s) * 8 + Math.sin(y * 0.041) * 4;
      L.push([s * 52 - 1, h, -y]);
      R.push([s * 52 + 1, h, -y]);
      if (y % 10 === 0) m.color('#f4ecdc').box(s * 52, -3, -y, 0.4, h + 3, 0.4);
    }
    m.color('#e8384f').ribbon(L, R);
  }
  // The giant wheel behind the finish.
  const zw = -(len + 46);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const c = Math.cos(a) * 24;
    const q = Math.sin(a) * 24;
    m.color('#f4ecdc');
    m.face([[0, 24, zw], [0.5, 24.5, zw], [c + 0.4, 24 + q, zw], [c, 24 + q, zw]], [0, 0, 1]);
    const a2 = ((i + 1) / 16) * Math.PI * 2;
    m.face([[c, 24 + q, zw], [Math.cos(a2) * 24, 24 + Math.sin(a2) * 24, zw], [Math.cos(a2) * 23, 24 + Math.sin(a2) * 23, zw], [c * 0.96, 24 + q * 0.96, zw]], [0, 0, 1]);
    m.color(PAINT[i % 6]).box(c, 21.6 + q, zw + 0.5, 3, 2.4, 2.4);
    m.color('#ffe9a0', BULB).sphere(c, 24 + q, zw + 0.6, 0.5, 6, 4);
  }
  m.color('#8a94a8').box(-7, -3, zw - 1, 1, 28, 1).box(7, -3, zw - 1, 1, 28, 1).box(0, 23.5, zw - 1, 15, 1, 1);
}
