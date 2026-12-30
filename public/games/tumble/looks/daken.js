// Dakenrace: the roofs of an old town in the evening sun.
import { axle, bars, alongBars, planks, rod } from './parts.js';

const BRICK = ['#b5654a', '#c98a5c', '#8f5a4c', '#d9b48a', '#a8705a'];
const TILES = ['#a8442f', '#8a3a34', '#5c5f6e', '#b85a34'];

export const theme = {
  sky: ['#5a6fb0', '#ffc48a'], fog: ['#f0b48e', 90, 270],
  light: { dir: [-0.65, -1, -0.15], color: '#ffe2bc', ambient: '#9088a4' },
  sun: { dir: [0.4, 0.14, -0.85], radius: 0.075, top: '#fff2c8', bottom: '#ff9a5a' },
  clouds: { count: 12, color: '#ffd8c0', shade: '#d89aa0', seed: 74 },
  pit: '#4a4858', pitDeep: '#38364a', pitZ: -13, noPillar: ['cradle', 'awning', 'scaffold'],
  looks: {
    start: ['#c46a4a', '#94604a'], checkpoint: ['#4f9fc4', '#94604a'], finish: ['#d8cdb8', '#8a8070'],
    floor: ['#c46a4a', '#94604a'], roof: ['#c46a4a', '#b08a6a'], flatroof: ['#a9a59c', '#b5654a'], chimney: ['#8f4a3a', '#a85a44'],
    awning: ['#f2ead8', '#c8402f'], cradle: ['#e0a83a', '#8a6a2a'], scaffold: ['#c9a066', '#7a5c38'],
  },
  bars: { aerial: '#d8dce4', wrecking: '#3a3d48', sweeper: '#d8dce4', post: '#e0a83a' },
};

function windows(m, x, y0, z, w, d, h, rnd, lit) {
  for (let y = y0 + 2; y < y0 + h - 1.6; y += 3.2) {
    for (let k = -d / 2 + 1.8; k < d / 2 - 0.8; k += 3) {
      m.color(rnd() < lit ? '#ffd98a' : '#3a3f55', { emissive: rnd() < lit ? 0.7 : 0 }).box(x, y, z + k, w + 0.08, 1.6, 1.1);
    }
  }
}

// A house under a walkable roof: walls down to the street.
function house(m, g) {
  const h = g.oy - g.th + 14;
  m.color(g.side).box(g.ox, -14, g.oz, g.w - 0.5, h, g.d - 0.5);
  windows(m, g.ox, -14, g.oz, g.w - 0.5, g.d - 0.5, h, g.rnd, 0.4);
}

export const boxes = {
  roof(m, g) {
    planks(m, g, '#a04e34', 0.9, 0.14);
    house(m, g);
  },
  flatroof(m, g) {
    planks(m, g, '#8a867e', 4);
    house(m, g);
  },
  chimney(m, g) {
    m.color('#5c3028').box(g.ox, g.oy, g.oz, g.w + 0.3, 0.3, g.d + 0.3);
    m.color('#2a2024').cylinder(g.ox, g.oy + 0.3, g.oz, 0.35, 0.6, 7);
  },
  awning(m, g) {
    m.color('#c8402f');
    for (let x = -g.w / 2 + 0.6; x < g.w / 2; x += 1.6) m.box(g.ox + x, g.oy - 0.02, g.oz, 0.8, 0.06, g.d);
    m.color('#5c5f6e').box(g.ox - g.w / 2, g.oy - 14, g.oz, 0.2, 13, 0.2).box(g.ox + g.w / 2, g.oy - 14, g.oz, 0.2, 13, 0.2);
  },
  cradle(m, g) {
    planks(m, g, '#8a6a2a', 1);
    m.color('#5c5f6e');
    for (const s of [-1, 1]) m.box(g.ox + s * (g.w / 2 - 0.1), g.oy, g.oz - g.d / 2 + 0.1, 0.06, 26, 0.06);
    m.color('#7cc8e8').cylinder(g.ox + g.w * 0.36, g.oy - g.th - 0.5, g.oz, 0.4, 0.5, 8);
  },
  scaffold(m, g) {
    planks(m, g, '#7a5c38', 1.2);
    m.color('#8a909c');
    for (let z = -g.d / 2; z <= g.d / 2; z += 6) for (const s of [-1, 1]) m.box(g.ox + s * (g.w / 2 + 0.15), -14, g.oz + z, 0.18, g.oy + 14.6, 0.18);
    for (let y = -10; y < g.oy - 1; y += 4) for (const s of [-1, 1]) m.box(g.ox + s * (g.w / 2 + 0.15), y, g.oz, 0.12, 0.12, g.d);
  },
};

export const hazards = {
  aerial(m, h, col) {
    bars(m, h, col, '#c8402f');
    for (const t of [0.4, 0.65, 0.9]) alongBars(h, t, (x, z, s, yaw) => m.color(col).orientedBox(x, h.zh, z, 0.12, 0.1, 1.8 - t, yaw));
    axle(m, h, '#5c5f6e');
    m.color(col).sphere(0, h.post - h.z0 + 0.7, 0, 0.7, 8, 5);
  },
  wrecking(m, h, col) {
    rod(m, h, '#5c5f6e', 0.16);
    m.color(col).sphere(0, -h.L, 0, h.r, 12, 8);
    m.color('#e0a83a').wheel(0, -h.L, 0, h.r + 0.04, 0.4, 14);
  },
};

function gable(m, x, y, z, w, d, h) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  m.face([[x0, y, z0], [x0, y, z1], [x, y + h, z1], [x, y + h, z0]], [-1, 1, 0]);
  m.face([[x1, y, z0], [x1, y, z1], [x, y + h, z1], [x, y + h, z0]], [1, 1, 0]);
  m.face([[x0, y, z1], [x1, y, z1], [x, y + h, z1]], [0, 0, 1]);
  m.face([[x0, y, z0], [x1, y, z0], [x, y + h, z0]], [0, 0, -1]);
}

export function scenery(m, C, th, rnd) {
  const len = C.length;
  // Two rows of houses on each side of the course, lower ones in front.
  for (let row = 0; row < 3; row++) {
    for (let y = -26; y < len + 70; y += 13) {
      for (const s of [-1, 1]) {
        const x = s * (24 + row * 17 + rnd() * 3);
        const h = 10 + row * 4 + rnd() * 5;
        m.color(BRICK[Math.floor(rnd() * BRICK.length)]).box(x, -14, -y, 13, h, 11.5);
        windows(m, x, -14, -y, 13, 11.5, h, rnd, 0.45);
        m.color(TILES[Math.floor(rnd() * TILES.length)]);
        gable(m, x, h - 14, -y, 14, 12.2, 4 + rnd() * 2);
        if (rnd() < 0.5) m.color('#8f4a3a').box(x + 3, h - 12, -y + 2, 1.2, 5, 1.2);
      }
    }
  }
  // The street with lanterns, cars parked along it.
  for (let y = -10; y < len; y += 16) {
    m.color('#2f2d3a').cylinder(11, -13, -y, 0.15, 6, 6);
    m.color('#ffe0a0', { emissive: 1 }).sphere(11, -6.8, -y, 0.5, 7, 5);
    m.color(['#4f9fc4', '#c8402f', '#e0a83a'][Math.floor(rnd() * 3)]).box(-12, -12.8, -y - 5, 2.2, 1.3, 4.4).box(-12, -11.6, -y - 5, 1.9, 0.9, 2.4);
  }
  // The church tower behind the square.
  const zt = -(len + 34);
  m.color('#c9a88a').box(0, -14, zt, 12, 44, 12);
  m.color('#5c5f6e').cone(0, 30, zt, 9, 20, 4);
  m.color('#fff4d8', { emissive: 0.5 }).wheel(0, 22, zt + 6.1, 3.6, 0.3, 20, '#fff4d8');
  m.color('#2a2430').box(0, 22, zt + 6.4, 0.3, 2.8, 0.1).box(0.9, 21.9, zt + 6.4, 1.8, 0.3, 0.1);
}
