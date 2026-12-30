// Krochtkruipers: the room itself. Floor, walls and pits are drawn once per
// room on a layer; the darkness with its pools of light goes on top of the
// monsters every frame, at a quarter of the resolution.
import { COLS, ROWS, TILE, ROOM_W, ROOM_H, T } from '../../../shared/maps/crypt-rooms.js';
import { createRng } from '../../../shared/rng.js';
import { CRYPT } from '../../../shared/games/crypt.js';

// One look per floor, the last one is for the boss.
export const THEMES = [
  { name: 'De kelder', floor: '#4b5163', alt: '#454b5c', line: '#3a4050', top: '#262a38', face: '#3b4256', edge: '#5b6580', pit: '#12202c', pitEdge: '#2c5566', speck: '#5a6176', torch: '#ffb45a', dark: '12, 14, 24' },
  { name: 'De wortelgang', floor: '#4a5646', alt: '#444f41', line: '#384335', top: '#222b24', face: '#3a4a39', edge: '#5d7655', pit: '#141f14', pitEdge: '#3f6a3a', speck: '#6b8558', torch: '#c9f07a', dark: '10, 18, 14' },
  { name: 'De gloeikloof', floor: '#574844', alt: '#50423f', line: '#403431', top: '#2b2022', face: '#4b3532', edge: '#7a5145', pit: '#5a1d10', pitEdge: '#ff7a2e', speck: '#6d5650', torch: '#ff8a4a', dark: '22, 11, 12' },
  { name: 'De troonzaal', floor: '#4d4560', alt: '#463f58', line: '#393249', top: '#231d33', face: '#3e3357', edge: '#6f5a94', pit: '#1a1228', pitEdge: '#5a3f86', speck: '#5d5475', torch: '#d79bff', dark: '15, 10, 26' },
];

export function themeOf(depth, boss) {
  return THEMES[boss ? 3 : Math.min(2, Math.floor(depth / CRYPT.ROOMS_PER_FLOOR))];
}

const WALL_H = 9; // how much of a wall's front you see
const LIGHT = 0.25; // resolution of the light layer

export function createWorld(view) {
  const layer = document.createElement('canvas');
  const light = document.createElement('canvas');
  light.width = Math.ceil(view.width * LIGHT);
  light.height = Math.ceil(view.height * LIGHT);
  const lctx = light.getContext('2d');
  const glow = glowSprite();
  let map = null;
  let theme = THEMES[0];
  let scale = 0;
  let torches = [];

  function paint() {
    scale = Math.max(1, Math.min(3, view.canvas.width / view.width));
    layer.width = Math.round(ROOM_W * scale);
    layer.height = Math.round(ROOM_H * scale);
    const c = layer.getContext('2d');
    c.setTransform(scale, 0, 0, scale, 0, 0);
    drawRoom(c, map, theme);
  }

  return {
    get theme() { return theme; },
    setRoom(m, depth, boss) {
      map = m;
      theme = themeOf(depth, boss);
      torches = placeTorches(map);
      paint();
    },
    draw(ctx) {
      if (Math.abs(scale - Math.max(1, Math.min(3, view.canvas.width / view.width))) > 0.05) paint(); // resized
      ctx.drawImage(layer, 0, 0, ROOM_W, ROOM_H);
    },
    flames(ctx, t, calm) {
      for (const [x, y] of torches) {
        const k = calm ? 1 : 1 + Math.sin(t * 9 + x) * 0.18;
        ctx.fillStyle = theme.torch;
        ctx.beginPath();
        ctx.ellipse(x, y - 1, 2.2, 3.6 * k, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath();
        ctx.ellipse(x, y, 1, 1.8 * k, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    // lamps: flat list [x, y, radius, …] in room coordinates; deep: 0..1 extra dark.
    darkness(ctx, zoom, camX, camY, lamps, n, deep, t, calm) {
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, light.width, light.height);
      lctx.fillStyle = `rgba(${theme.dark}, ${0.6 + deep * 0.25})`;
      lctx.fillRect(0, 0, light.width, light.height);
      lctx.globalCompositeOperation = 'destination-out';
      const k = LIGHT * zoom;
      const spot = (x, y, r) => lctx.drawImage(glow, (x - camX - r) * k, (y - camY - r) * k, r * 2 * k, r * 2 * k);
      for (const [x, y] of torches) spot(x, y, 58 + (calm ? 0 : Math.sin(t * 7 + x) * 3));
      for (let i = 0; i < n; i += 3) spot(lamps[i], lamps[i + 1], lamps[i + 2]);
      ctx.drawImage(light, 0, 0, view.width, view.height);
    },
  };
}

function glowSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,1)');
  r.addColorStop(0.45, 'rgba(0,0,0,0.75)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return c;
}

function placeTorches(map) {
  const out = [];
  for (const x of [5, 13, 22, 30]) if (map.tiles[COLS + x] === T.FLOOR) out.push([(x + 0.5) * TILE, TILE - 3]);
  for (const x of [9, 26]) out.push([(x + 0.5) * TILE, ROOM_H - TILE + 6]);
  return out;
}

function drawRoom(c, { tiles, deco }, th) {
  const rng = createRng(deco);
  const at = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS ? T.WALL : tiles[y * COLS + x]);
  c.fillStyle = th.floor;
  c.fillRect(0, 0, ROOM_W, ROOM_H);
  // Flagstones of uneven sizes, with cracks and pebbles.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const a = rng();
      const b = rng();
      if (tiles[y * COLS + x] !== T.FLOOR) continue;
      const px = x * TILE;
      const py = y * TILE;
      if (a < 0.4) {
        c.fillStyle = th.alt;
        c.fillRect(px, py, TILE, TILE);
      }
      c.strokeStyle = th.line;
      c.lineWidth = 0.8;
      c.beginPath();
      if ((x + (y >> 1)) % 2 === 0) { c.moveTo(px, py + 1); c.lineTo(px, py + TILE); }
      if (y % 2 === 0) { c.moveTo(px, py); c.lineTo(px + TILE, py); }
      if (b < 0.07) { c.moveTo(px + 3, py + 4); c.lineTo(px + 7, py + 8); c.lineTo(px + 6, py + 13); }
      c.stroke();
      if (b > 0.9) {
        c.fillStyle = th.speck;
        c.beginPath();
        c.arc(px + a * 12 + 2, py + b * 10, 1.1, 0, Math.PI * 2);
        c.arc(px + a * 9 + 5, py + b * 12, 0.8, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  // Pits: a dark hole with a lit rim.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (at(x, y) !== T.PIT) continue;
      const px = x * TILE;
      const py = y * TILE;
      c.fillStyle = th.pit;
      c.fillRect(px, py, TILE + 0.5, TILE + 0.5);
      if (at(x, y - 1) !== T.PIT) {
        c.fillStyle = th.line;
        c.fillRect(px, py, TILE + 0.5, 5);
        c.fillStyle = th.pitEdge;
        c.fillRect(px, py, TILE + 0.5, 1.2);
      }
      c.fillStyle = th.pitEdge;
      if (at(x, y + 1) !== T.PIT) c.fillRect(px, py + TILE - 0.8, TILE + 0.5, 0.8);
      if (at(x - 1, y) !== T.PIT) c.fillRect(px, py, 0.8, TILE);
      if (at(x + 1, y) !== T.PIT) c.fillRect(px + TILE - 0.8, py, 0.8, TILE);
    }
  }
  // Walls: a dark top and, above open floor, a lighter front with bricks.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (at(x, y) !== T.WALL) continue;
      const px = x * TILE;
      const py = y * TILE;
      c.fillStyle = th.top;
      c.fillRect(px, py, TILE + 0.5, TILE + 0.5);
      c.fillStyle = th.edge;
      if (at(x, y - 1) !== T.WALL) c.fillRect(px, py, TILE + 0.5, 1);
      if (at(x - 1, y) !== T.WALL) c.fillRect(px, py, 1, TILE);
      if (at(x + 1, y) !== T.WALL) c.fillRect(px + TILE - 1, py, 1, TILE);
      if (at(x, y + 1) === T.WALL) continue;
      const fy = py + TILE - WALL_H;
      c.fillStyle = th.face;
      c.fillRect(px, fy, TILE + 0.5, WALL_H);
      c.fillStyle = th.top;
      c.fillRect(px, fy + 4, TILE, 0.8);
      c.fillRect(px + (x % 2 ? 4 : 10), fy, 0.8, 4);
      c.fillRect(px + (x % 2 ? 11 : 3), fy + 4, 0.8, 5);
      c.fillStyle = th.edge;
      c.fillRect(px, fy, TILE + 0.5, 0.9);
      // Shadow on the floor in front.
      if (y + 1 < ROWS) {
        c.fillStyle = 'rgba(0, 0, 0, 0.28)';
        c.fillRect(px, py + TILE, TILE + 0.5, 4);
      }
    }
  }
}
