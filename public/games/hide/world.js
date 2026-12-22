// Verstoppertje: the static world of a map as one mesh (render space: x,
// height, game y). The house is a doll's house without a ceiling: wooden
// floors, kitchen tiles, a carpet, wallpaper and furniture. The garden has
// mown grass, hedges, a fence, a shed, a pond, vegetable beds and trees.
import { MeshBuilder } from '../../js/gl/mesh.js';

export const HIDE_THEMES = {
  huis: {
    sky: ['#8ec4ea', '#f4e6c6'], fog: ['#efe1c2', 260, 900],
    light: { dir: [-0.42, -1, -0.28], color: '#fff1d6', ambient: '#8f847a' },
    outside: '#7fae5a',
    floors: [
      { x0: 0, y0: 0, x1: 120, y1: 80, kind: 'planks', a: '#b98552', b: '#a87444' },
      { x0: 120, y0: 0, x1: 200, y1: 80, kind: 'tiles', a: '#ece6d8', b: '#9fb4c4' },
      { x0: 0, y0: 80, x1: 80, y1: 140, kind: 'carpet', a: '#7f8fb5', b: '#8d9cc0' },
      { x0: 80, y0: 80, x1: 200, y1: 140, kind: 'planks', a: '#9b6e45', b: '#8c6039' },
    ],
  },
  tuin: {
    sky: ['#6fb6ee', '#dff0ff'], fog: ['#dcefd8', 280, 950],
    light: { dir: [-0.5, -1, -0.2], color: '#fff6e0', ambient: '#7f8f86' },
    outside: '#5f9a44',
    floors: [{ x0: 0, y0: 0, x1: 220, y1: 160, kind: 'lawn', a: '#6aa94c', b: '#62a046' }],
    paths: [[110, 3, 124, 157], [3, 52, 120, 64]],
  },
};

const FLOOR_Y = 0;

export function buildWorld(map) {
  const th = HIDE_THEMES[map.key];
  const b = new MeshBuilder();
  // Ground around the map (a little lower: no z-fighting with the floors).
  b.color(th.outside).box(map.width / 2, -1.2, map.height / 2, map.width + 400, 1, map.height + 400, { bottom: false });
  for (const f of th.floors) floor(b, f);
  for (const p of th.paths ?? []) {
    b.color('#d8c9a3').box((p[0] + p[2]) / 2, FLOOR_Y, (p[1] + p[3]) / 2, p[2] - p[0], 0.08, p[3] - p[1], { bottom: false });
  }
  for (const s of map.solids) solid(b, s, map);
  return b.build();
}

function floor(b, f) {
  const w = f.x1 - f.x0;
  const d = f.y1 - f.y0;
  if (f.kind === 'tiles') {
    for (let x = f.x0; x < f.x1; x += 8) {
      for (let y = f.y0; y < f.y1; y += 8) {
        b.color(((x - f.x0) / 8 + (y - f.y0) / 8) % 2 ? f.b : f.a).box(x + 4, FLOOR_Y - 0.4, y + 4, 8, 0.4, 8, { bottom: false });
      }
    }
    return;
  }
  if (f.kind === 'planks') {
    let i = 0;
    for (let y = f.y0; y < f.y1; y += 5, i++) b.color(i % 3 === 1 ? f.b : f.a).box(f.x0 + w / 2, FLOOR_Y - 0.4, y + 2.5, w, 0.4, 5, { bottom: false });
    return;
  }
  if (f.kind === 'lawn') {
    let i = 0;
    for (let x = f.x0; x < f.x1; x += 10, i++) b.color(i % 2 ? f.b : f.a).box(x + 5, FLOOR_Y - 0.4, f.y0 + d / 2, 10, 0.4, d, { bottom: false });
    return;
  }
  b.color(f.a).box(f.x0 + w / 2, FLOOR_Y - 0.4, f.y0 + d / 2, w, 0.4, d, { bottom: false });
  b.color(f.b).box(f.x0 + w / 2, FLOOR_Y - 0.35, f.y0 + d / 2, w * 0.6, 0.4, d * 0.6, { bottom: false });
}

// One solid by its kind. Boxes are { x0, y0, x1, y1, h } in game space.
function solid(b, s, map) {
  const cx = (s.x0 + s.x1) / 2;
  const cz = (s.y0 + s.y1) / 2;
  const w = s.x1 - s.x0;
  const d = s.y1 - s.y0;
  const long = w > d;
  switch (s.kind) {
    case 'outer':
    case 'wall':
      b.color(s.kind === 'outer' ? '#d9c6a2' : '#e8d9b5').box(cx, 0, cz, w, s.h, d, { top: '#5e3c23' });
      b.color('#f6f0e2').box(cx, 0, cz, w + 0.5, 1.6, d + 0.5, { bottom: false });
      if (s.kind === 'outer') windows(b, s, map);
      return;
    case 'sofa':
      b.color('#5b7f6e').box(cx, 0, cz, w, 4, d).box(cx, 4, s.y0 + 2, w, 5, 4).box(s.x0 + 1.5, 4, cz, 3, 2.6, d).box(s.x1 - 1.5, 4, cz, 3, 2.6, d);
      b.color('#6d9381').box(cx - w / 4, 4, cz + 1, w / 2 - 3.2, 1.2, d - 5).box(cx + w / 4, 4, cz + 1, w / 2 - 3.2, 1.2, d - 5);
      return;
    case 'coffee':
    case 'table':
    case 'desk':
    case 'island': {
      const top = s.kind === 'island' ? '#e8e2d4' : s.kind === 'coffee' ? '#6e4426' : '#8a5a34';
      if (s.kind === 'island') b.color('#7d8f9e').box(cx, 0, cz, w - 1, s.h - 1, d - 1);
      else {
        b.color('#5e3c23');
        for (const [x, z] of [[s.x0 + 1, s.y0 + 1], [s.x1 - 1, s.y0 + 1], [s.x0 + 1, s.y1 - 1], [s.x1 - 1, s.y1 - 1]]) b.box(x, 0, z, 1, s.h - 1, 1);
      }
      b.color(top).box(cx, s.h - 1, cz, w, 1, d);
      return;
    }
    case 'bookcase':
    case 'shelf': {
      b.color('#6e4426').box(cx, 0, cz, w, s.h, d);
      const colors = ['#c0392b', '#2e86ab', '#e0b33a', '#3f8f5a', '#7d4fa0', '#d9783a'];
      for (let row = 0; row < 3; row++) {
        const y = 2 + row * (s.h / 3.2);
        for (let i = 0; i < Math.floor(w / 2.2); i++) {
          b.color(colors[(i * 7 + row * 3) % colors.length]);
          const bx = s.x0 + 1.4 + i * 2.2;
          if (long) b.box(bx, y, s.y1 + 0.1, 1.6, 3.5 + ((i * 13) % 4) * 0.4, 0.4, { bottom: false });
        }
      }
      return;
    }
    case 'counter':
      b.color('#8fa3b3').box(cx, 0, cz, w, s.h - 1, d);
      b.color('#efe9dc').box(cx, s.h - 1, cz, w + 0.6, 1, d + 0.6);
      b.color('#c9ced2').box(cx + 20, s.h, cz, 8, 0.4, 5).box(cx - 22, s.h, cz, 6, 2.5, 5);
      return;
    case 'bed':
      if (map.key === 'tuin') {
        b.color('#8a5a34').box(cx, 0, cz, w, s.h, d, { top: '#5a3d26' });
        b.color('#4f9a45');
        for (let i = 0; i < 6; i++) b.sphere(s.x0 + 4 + (i % 2) * (w - 8), s.h + 0.6, s.y0 + 4 + Math.floor(i / 2) * ((d - 8) / 2), 1.6, 6, 3);
        return;
      }
      b.color('#6e4426').box(cx, 0, cz, w, 3, d).box(cx, 0, s.y0 + 1, w, 9, 2);
      b.color('#f4f1e8').box(cx, 3, cz, w - 1, 2.4, d - 2);
      b.color('#c44f5a').box(cx, 3.2, cz + d * 0.15, w - 0.6, 2.5, d * 0.62);
      b.color('#ffffff').box(cx, 5.2, s.y0 + 5, w * 0.7, 1.6, 4);
      return;
    case 'wardrobe':
      b.color('#7d4a28').box(cx, 0, cz, w, s.h, d, { top: '#6b3f22' });
      b.color('#5a321b').box(cx, 2, s.y0 - 0.1, 0.4, s.h - 4, 0.4, { bottom: false });
      return;
    case 'fence':
      b.color('#a8743f').box(cx, 0, cz, w, s.h, d, { top: '#8a5a34' });
      return;
    case 'hedge':
    case 'lowhedge':
      b.color('#3f7f3a').box(cx, 0, cz, w, s.h, d, { top: '#4f9a45' });
      return;
    case 'shed':
      b.color('#8a5a34').box(cx, 0, cz, w, 20, d);
      b.color('#5a6b78').wedge(cx, 20, cz, w + 3, 8, d + 3, 6);
      b.color('#6b3f22').box(cx, 0, s.y1 + 0.1, 8, 14, 0.3, { bottom: false });
      return;
    case 'pond':
      b.color('#9a9a92').box(cx, 0, cz, w, 1, d, { top: '#8a8a82' });
      b.color('#3e8fc0', { emissive: 0.15 }).box(cx, 0.6, cz, w - 3, 0.5, d - 3);
      return;
    case 'bench':
      b.color('#6b3f22').box(s.x0 + 2, 0, cz, 1, 4, d).box(s.x1 - 2, 0, cz, 1, 4, d);
      b.color('#a8743f').box(cx, 4, cz, w, 0.8, d).box(cx, 4.8, s.y0 + 0.5, w, 4, 0.8);
      return;
    case 'tree':
      b.color('#6b4424').cylinder(cx, 0, cz, 2.8, 20, 7);
      b.color('#3f8a3a').sphere(cx, 27, cz, 9.5, 8, 5);
      b.color('#4f9a45').sphere(cx + 4, 32, cz - 2, 6.5, 7, 4).sphere(cx - 5, 30, cz + 3, 6, 7, 4);
      return;
    default:
      b.color('#8a5a34').box(cx, 0, cz, w, s.h, d);
  }
}

// Bright window panes on the inside of the outer walls.
function windows(b, s, map) {
  const w = s.x1 - s.x0;
  const d = s.y1 - s.y0;
  b.color('#cfe9ff', { emissive: 0.7 });
  if (w > d) {
    const z = s.y0 < 5 ? s.y1 + 0.05 : s.y0 - 0.05;
    for (let x = 25; x < map.width - 10; x += 45) b.box(x, 10, z, 12, 11, 0.1, { bottom: false });
  } else {
    const x = s.x0 < 5 ? s.x1 + 0.05 : s.x0 - 0.05;
    for (let z = 30; z < map.height - 10; z += 50) b.box(x, 10, z, 0.1, 11, 12, { bottom: false });
  }
}
