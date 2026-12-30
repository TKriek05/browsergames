// Kermisknokkers: the fairground at dusk. Two wide layers drawn once at the
// screen's resolution and slid along with the camera: far (sky, big wheel,
// tents in the distance; moves at half speed) and near (stalls, string
// lights, the cobbled square and its fences; moves with the fighters).
import { DUEL } from '../../../shared/games/duel.js';

export const VIEW_W = 11; // world units across the screen
export const FLOOR_Y = 236; // screen y of the floor
const SPAN = DUEL.WALL + 2.5; // the near layer covers -SPAN..SPAN
const LEFT_ROOM = VIEW_W / 2 - 0.9; // the left fighter stays this close to the camera

// Where the camera wants to be: the middle of the two fighters (at lo and hi),
// within `range`. Touch buttons over the right side leave only `room` world
// units right of the middle: then look past the fence so the right fighter
// stays clear of them, as long as the left one keeps in the picture.
export function cameraTarget(lo, hi, range, room = Infinity) {
  const cam = Math.max(-range, Math.min(range, (lo + hi) / 2));
  if (hi - cam <= room) return cam;
  return Math.max(cam, Math.min(hi - room, lo + LEFT_ROOM, SPAN - VIEW_W / 2));
}
const FAR_PARALLAX = 0.45;
const TAU = Math.PI * 2;

// A layer `lw` logical pixels wide, as tall as the view, sharp on this screen.
function wideLayer(view, lw, draw) {
  let canvas = null;
  let key = '';
  return {
    lw,
    blit(ctx, srcX) {
      const scale = view.canvas.width / view.width;
      const k = `${view.canvas.width}x${view.canvas.height}`;
      if (!canvas || key !== k) {
        key = k;
        canvas = canvas ?? document.createElement('canvas');
        canvas.width = Math.ceil(lw * scale);
        canvas.height = view.canvas.height;
        const c = canvas.getContext('2d');
        c.setTransform(scale, 0, 0, view.canvas.height / view.height, 0, 0);
        draw(c);
      }
      const sx = Math.max(0, Math.min(lw - view.width, srcX));
      ctx.drawImage(canvas, sx * scale, 0, view.width * scale, canvas.height, 0, 0, view.width, view.height);
    },
  };
}

export function createStage(view) {
  const K = view.width / VIEW_W;
  const camRange = DUEL.WALL - VIEW_W / 2 + 0.6;
  const farW = Math.ceil(view.width + camRange * 2 * K * FAR_PARALLAX) + 2;
  const nearW = Math.ceil(SPAN * 2 * K);
  const far = wideLayer(view, farW, (c) => drawFar(c, farW, view.height));
  const near = wideLayer(view, nearW, (c) => drawNear(c, nearW, view.height, K));
  return {
    K,
    camRange,
    // camX: the world x in the middle of the screen.
    draw(ctx, camX) {
      far.blit(ctx, (camX + camRange) * K * FAR_PARALLAX);
      near.blit(ctx, (camX + SPAN) * K - view.width / 2);
    },
  };
}

function drawFar(c, w, h) {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#1d2350');
  sky.addColorStop(0.45, '#6a3f78');
  sky.addColorStop(0.75, '#e0785a');
  sky.addColorStop(1, '#f2b26b');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  // Stars (fixed pattern, no randomness needed).
  c.fillStyle = 'rgba(255, 245, 220, 0.8)';
  for (let i = 0; i < 40; i++) {
    const x = (i * 97.3) % w;
    const y = ((i * 53.7) % 70) + 4;
    c.fillRect(x, y, i % 3 === 0 ? 1.4 : 0.9, i % 3 === 0 ? 1.4 : 0.9);
  }
  // Big wheel.
  const wx = w * 0.32;
  const wy = 112;
  const r = 70;
  c.strokeStyle = '#3a2350';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(wx, wy, r, 0, TAU);
  c.stroke();
  c.lineWidth = 1.2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    c.beginPath();
    c.moveTo(wx, wy);
    c.lineTo(wx + Math.cos(a) * r, wy + Math.sin(a) * r);
    c.stroke();
  }
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(wx - 34, 230);
  c.lineTo(wx, wy);
  c.lineTo(wx + 34, 230);
  c.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.13;
    const gx = wx + Math.cos(a) * r;
    const gy = wy + Math.sin(a) * r;
    c.fillStyle = ['#ffd23e', '#ff6f91', '#7fd3ff'][i % 3];
    c.beginPath();
    c.arc(gx, gy, 2.2, 0, TAU);
    c.fill();
    c.fillStyle = '#3a2350';
    c.fillRect(gx - 5, gy + 2, 10, 7);
  }
  // A roller coaster track far away.
  c.strokeStyle = '#4b2d5c';
  c.lineWidth = 2;
  c.beginPath();
  const cx0 = w * 0.6;
  c.moveTo(cx0, 200);
  for (let x = 0; x <= 220; x += 6) c.lineTo(cx0 + x, 170 - Math.sin(x / 30) * 35 - (x < 60 ? x * 0.5 : 30));
  c.stroke();
  c.lineWidth = 1;
  for (let x = 0; x <= 220; x += 18) {
    const y = 170 - Math.sin(x / 30) * 35 - (x < 60 ? x * 0.5 : 30);
    c.beginPath();
    c.moveTo(cx0 + x, y);
    c.lineTo(cx0 + x, 230);
    c.stroke();
  }
  // Distant tent roofs.
  for (let i = 0; i < 7; i++) {
    const x = (i * w) / 6 - 20;
    c.fillStyle = i % 2 ? '#5a2f5e' : '#4a2a58';
    c.beginPath();
    c.moveTo(x - 40, 210);
    c.lineTo(x, 172 + (i % 3) * 6);
    c.lineTo(x + 40, 210);
    c.fill();
  }
  c.fillStyle = '#3c2448';
  c.fillRect(0, 205, w, h - 205);
}

function drawNear(c, w, h, K) {
  const X = (x) => (x + SPAN) * K; // world x → layer x
  // Stalls along the back of the square.
  const stalls = [
    ['#d8333f', '#fff4e6', 'LOTEN'], ['#2a7fc4', '#ffd23e', 'OLIEBOLLEN'], ['#1f8a5b', '#fff4e6', 'SCHIETTENT'],
    ['#ff8fc0', '#ffffff', 'SNOEP'], ['#e0a321', '#7a3b2a', 'GRIJPERS'], ['#5b2a86', '#ffd23e', 'WAARZEGSTER'],
  ];
  const n = stalls.length;
  for (let i = 0; i < n; i++) {
    const [a, b, label] = stalls[i];
    const x0 = X(-SPAN + 0.6 + (i * (SPAN * 2 - 1.2)) / n);
    const sw = ((SPAN * 2 - 1.2) / n) * K - 10;
    const top = 150;
    c.fillStyle = '#2c1a30';
    c.fillRect(x0, top + 18, sw, FLOOR_Y - top - 18);
    c.fillStyle = '#f7d79a';
    c.fillRect(x0 + 6, top + 30, sw - 12, 28);
    // Striped awning with a scalloped edge.
    const stripes = 8;
    for (let s = 0; s < stripes; s++) {
      c.fillStyle = s % 2 ? b : a;
      c.fillRect(x0 + (s * sw) / stripes, top, sw / stripes + 0.5, 18);
      c.beginPath();
      c.arc(x0 + ((s + 0.5) * sw) / stripes, top + 18, sw / stripes / 2, 0, Math.PI);
      c.fill();
    }
    c.fillStyle = '#1d1220';
    c.font = '700 9px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, x0 + sw / 2, top + 44);
  }
  // String lights.
  for (let seg = -SPAN; seg < SPAN; seg += 3) {
    const xa = X(seg);
    const xb = X(seg + 3);
    c.strokeStyle = '#2a1c2c';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(xa, 40);
    c.quadraticCurveTo((xa + xb) / 2, 70, xb, 40);
    c.stroke();
    for (let i = 1; i < 8; i++) {
      const f = i / 8;
      const x = xa + (xb - xa) * f;
      const y = 40 + 4 * 30 * f * (1 - f) * 0.5 * 2;
      c.fillStyle = 'rgba(255, 220, 120, 0.25)';
      c.beginPath();
      c.arc(x, y + 3, 4.5, 0, TAU);
      c.fill();
      c.fillStyle = ['#ffd23e', '#ff6f91', '#7fd3ff', '#9dff8a'][i % 4];
      c.beginPath();
      c.arc(x, y + 3, 2, 0, TAU);
      c.fill();
    }
  }
  // The square: cobbles in rows, darker towards the front.
  const floor = c.createLinearGradient(0, FLOOR_Y, 0, h);
  floor.addColorStop(0, '#8c6f5a');
  floor.addColorStop(1, '#5a4538');
  c.fillStyle = floor;
  c.fillRect(0, FLOOR_Y, w, h - FLOOR_Y);
  c.strokeStyle = 'rgba(40, 26, 22, 0.35)';
  c.lineWidth = 0.8;
  for (let row = 0; row < 5; row++) {
    const y = FLOOR_Y + 3 + row * 7 + row * row;
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
    const step = 12 + row * 4;
    for (let x = (row % 2) * step * 0.5; x < w; x += step) {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x, y + 7 + row);
      c.stroke();
    }
  }
  c.fillStyle = 'rgba(255, 240, 210, 0.25)';
  c.fillRect(0, FLOOR_Y, w, 1.5);
  // Fences at both ends of the fighting area.
  for (const side of [-1, 1]) {
    const fx = X(side * (DUEL.WALL + 0.15));
    c.fillStyle = '#e9e2d0';
    for (let i = 0; i < 4; i++) {
      const x = fx + side * i * 7;
      c.fillRect(x - 2, FLOOR_Y - 46, 4, 46);
    }
    c.fillStyle = '#d8333f';
    c.fillRect(Math.min(fx, fx + side * 24) - 3, FLOOR_Y - 40, 30, 5);
    c.fillRect(Math.min(fx, fx + side * 24) - 3, FLOOR_Y - 22, 30, 5);
  }
}
