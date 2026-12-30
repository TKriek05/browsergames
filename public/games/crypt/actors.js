// Krochtkruipers: heroes, monsters, helpers, shots and marks on the floor, all
// as small vector drawings. Everything stands at (x, y) = its feet.
import { CLASSES, FOE_STATE as ST, SHOT, ZONE, HELPER } from '../../../shared/games/crypt.js';

const INK = '#14131c';
const TAU = Math.PI * 2;

function oval(c, x, y, rx, ry, fill, line = INK, w = 1.1) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = fill;
  c.fill();
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = w;
    c.stroke();
  }
}
// pts: flat list x, y, …
function shape(c, pts, fill, line = INK, w = 1.1) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = w;
    c.lineJoin = 'round';
    c.stroke();
  }
}
function stroke(c, pts, color, w) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}
export function shadow(c, x, y, r) {
  c.fillStyle = 'rgba(0, 0, 0, 0.35)';
  c.beginPath();
  c.ellipse(x, y + 1, r, r * 0.45, 0, 0, TAU);
  c.fill();
}

const SKIN = '#e9bb93';

// --- Heroes: head gear and weapon per class -----------------------------------------------
const HEAD = [
  (c) => { // Knekelaar: a skull cap with horns
    shape(c, [-5, -15, -4, -20, 0, -21.5, 4, -20, 5, -15], '#e9ecd8');
    shape(c, [-5, -18, -9, -23, -4, -20], '#e9ecd8');
    shape(c, [5, -18, 9, -23, 4, -20], '#e9ecd8');
  },
  (c) => { // Vonkenaar: a bent pointed hat
    shape(c, [-8, -16, 8, -16, 4, -19, 2, -27, -4, -30, -3, -19], '#c8542f');
    stroke(c, [-4, -18, 4, -18], '#ffd23e', 1.4);
  },
  (c) => { // Beukelaar: an iron cap with a nose guard and a braid
    shape(c, [-6, -15, -5, -20, 0, -22, 5, -20, 6, -15], '#9aa3b5');
    stroke(c, [0, -20, 0, -13.5], '#6d7589', 1.6);
    stroke(c, [-5, -13, -7, -9, -6, -6], '#d8803a', 2);
  },
  (c) => { // Schemerling: a deep hood, two eyes
    shape(c, [-7, -10, -7, -18, -1, -24, 6, -18, 7, -10], '#4a3370');
    oval(c, 0, -14.5, 4, 3.8, '#170f26', null);
    c.fillStyle = '#e6b8ff';
    c.fillRect(-2.4, -15.4, 1.5, 1.5);
    c.fillRect(1.2, -15.4, 1.5, 1.5);
  },
  (c) => { // Mosmeester: a mushroom cap
    shape(c, [-9, -16, -7, -21, 0, -24, 7, -21, 9, -16], '#b6574a');
    oval(c, -3, -20, 1.4, 1.1, '#f6ead2', null);
    oval(c, 3, -19, 1.7, 1.2, '#f6ead2', null);
  },
  (c) => { // Kruitkop: a wide hat with a fuse
    oval(c, 0, -17, 9, 2.6, '#2f4a56');
    shape(c, [-5, -17, -4, -22, 4, -22, 5, -17], '#3d6170');
    stroke(c, [4, -21, 7, -24, 6, -27], '#e8d6a4', 1.2);
    oval(c, 6, -27.5, 1.4, 1.4, '#ff9a3e', null);
  },
];
const ROBE = ['#6d7d5b', '#d9783a', '#8f3f3a', '#5a4187', '#4f8a4c', '#4d8296'];
// Drawn pointing right, turned to the aim. k: 1 → 0 right after an attack.
const WEAPON = [
  (c, k) => { stroke(c, [2, 0, 13 + k * 3, 0], '#e9ecd8', 2.4); oval(c, 14 + k * 3, 0, 2.4, 2.4, '#e9ecd8'); },
  (c, k) => { stroke(c, [0, 0, 13, 0], '#7a5230', 2); oval(c, 15, 0, 2.2 + k * 2, 2.2 + k * 2, '#ffd23e', '#ff8a3e'); },
  (c) => { stroke(c, [0, 0, 15, 0], '#7a5230', 2.2); shape(c, [10, -1, 12, -7, 18, -5, 18, 3, 11, 2], '#d5dbe6'); },
  (c, k) => { stroke(c, [2, 0, 9, 0], '#2a1c40', 2.4); shape(c, [9, -2, 16 + k * 4, 0, 9, 2], '#c79bff'); },
  (c, k) => { stroke(c, [0, 0, 8, -1, 14, 0], '#6b4a2a', 2.4); oval(c, 14, 0, 2 + k, 2 + k, '#a8f07a', '#3c6a30'); },
  (c, k) => { stroke(c, [0, 1, 5, 0], '#7a5230', 3.4); stroke(c, [5 - k * 3, 0, 14 - k * 3, 0], '#8d97a8', 3.6); },
];

// o: { cls, aim, moving, color, swing (1 → 0), whirl, fury, dash, down, revive (0..1) }
export function drawHero(c, x, y, o, t) {
  const C = CLASSES[o.cls];
  shadow(c, x, y, 8);
  // A ring in the player's colour.
  c.strokeStyle = o.color;
  c.lineWidth = 1.6;
  c.beginPath();
  c.ellipse(x, y + 1, 9.5, 4.8, 0, 0, TAU);
  c.stroke();
  if (o.down) {
    c.save();
    c.translate(x, y - 2);
    c.rotate(-Math.PI / 2);
    c.globalAlpha = 0.85;
    c.translate(0, 8);
    body(c, o, 0);
    c.restore();
    if (o.revive > 0) {
      c.strokeStyle = '#9dff8a';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, y - 4, 14, -Math.PI / 2, -Math.PI / 2 + TAU * o.revive);
      c.stroke();
    }
    return;
  }
  if (o.whirl) {
    c.strokeStyle = 'rgba(235, 240, 250, 0.75)';
    c.lineWidth = 3;
    for (let i = 0; i < 2; i++) {
      const a = t * 18 + i * Math.PI;
      c.beginPath();
      c.arc(x, y - 6, 33, a, a + 1.5);
      c.stroke();
    }
  }
  const back = Math.sin(o.aim) < -0.2;
  const hop = o.moving ? Math.abs(Math.sin(t * 13)) * 2 : Math.sin(t * 3) * 0.4;
  c.save();
  c.translate(x, y - hop);
  if (o.dash) c.globalAlpha = 0.6;
  if (o.fury) {
    c.shadowColor = '#ff5a3e';
    c.shadowBlur = 8;
  }
  if (back) weapon(c, o, C);
  c.save();
  if (Math.cos(o.aim) < 0) c.scale(-1, 1);
  body(c, o, o.moving ? Math.sin(t * 13) * 2.4 : 0);
  c.restore();
  if (!back) weapon(c, o, C);
  c.restore();
}

function body(c, o, stride) {
  stroke(c, [-2.5, -3, -2.5 + stride, 0], INK, 2.6);
  stroke(c, [2.5, -3, 2.5 - stride, 0], INK, 2.6);
  shape(c, [-4.5, -12, 4.5, -12, 7, -2, -7, -2], ROBE[o.cls]);
  stroke(c, [-5.6, -6.5, 5.6, -6.5], INK, 1.3);
  oval(c, 0, -14.5, 4.6, 4.4, SKIN);
  c.fillStyle = INK;
  c.fillRect(1, -15, 1.3, 1.8);
  c.fillRect(3, -15, 1.3, 1.8);
  HEAD[o.cls](c);
}

function weapon(c, o, C) {
  const arc = C.basic.kind === 'arc';
  c.save();
  c.translate(0, -7);
  c.rotate(o.aim + (arc ? (o.swing > 0 ? 1.25 - (1 - o.swing) * 2.5 : -0.7) : 0));
  c.translate(3 - (arc ? 0 : o.swing * 2), 0);
  WEAPON[o.cls](c, o.swing);
  c.restore();
  if (arc && o.swing > 0.15) {
    c.strokeStyle = `rgba(255, 240, 215, ${o.swing * 0.8})`;
    c.lineWidth = 5 * o.swing + 1;
    c.beginPath();
    c.arc(0, -5, C.basic.range - 5, o.aim - C.basic.half, o.aim + C.basic.half);
    c.stroke();
  }
}

// --- Monsters -----------------------------------------------------------------------------------
// o: { type, state, left (looks left), hit (1 → 0), rot, angry, walk (phase) }
export function drawFoe(c, x, y, o, t) {
  const spawn = o.state === ST.SPAWN;
  const wind = o.state === ST.WINDUP;
  shadow(c, x, y, [6, 7, 7, 9, 12, 20][o.type]);
  c.save();
  c.translate(x, y);
  if (spawn) {
    c.globalAlpha = 0.45;
    c.scale(1, 0.55);
  }
  if (wind) c.translate(Math.sin(t * 60) * 0.8, 0);
  if (o.left) c.scale(-1, 1);
  FOE_ART[o.type](c, o, t, wind);
  c.restore();
  if (o.state === ST.FROZEN) {
    const r = [7, 9, 9, 11, 15, 24][o.type];
    c.fillStyle = 'rgba(160, 225, 255, 0.5)';
    shape(c, [x - r, y, x - r * 0.8, y - r * 1.5, x, y - r * 2.1, x + r * 0.8, y - r * 1.5, x + r, y], 'rgba(160, 225, 255, 0.45)', '#d8f4ff', 1);
  }
  if (o.rot) {
    for (let i = 0; i < 2; i++) {
      const k = (t * 0.9 + i * 0.5 + x * 0.01) % 1;
      c.globalAlpha = 1 - k;
      oval(c, x + (i ? 4 : -4), y - 6 - k * 14, 1.7, 1.7, '#c79bff', null);
    }
    c.globalAlpha = 1;
  }
}

const pale = (o, color) => (o.hit > 0.3 ? '#ffffff' : color);
const FOE_ART = [
  function rat(c, o, t, wind) {
    const s = Math.sin(o.walk * 0.5) * 1.5;
    stroke(c, [-6, -3, -11, -5 + s, -14, -3], '#c98b8b', 1.6);
    oval(c, -1, -4, 7, 4, pale(o, '#8a6f62'));
    shape(c, [3, -7, 11, -3.5, 4, -1], pale(o, '#8a6f62'));
    oval(c, 3, -8, 2, 2, '#c98b8b');
    c.fillStyle = wind ? '#ffffff' : '#ff5a5a';
    c.fillRect(6, -5.4, 1.7, 1.7);
  },
  function rammelaar(c, o, t, wind) {
    const s = Math.sin(o.walk * 0.35) * 2.5;
    const bone = pale(o, '#ded9c3');
    stroke(c, [-2, -6, -2 + s, 0], bone, 2);
    stroke(c, [2, -6, 2 - s, 0], bone, 2);
    stroke(c, [0, -6, 0, -13], bone, 2.4);
    stroke(c, [-4, -11, 4, -11], bone, 1.6);
    stroke(c, [-3, -8.5, 3, -8.5], bone, 1.6);
    if (wind) stroke(c, [4, -12, 5, -20, 9, -24], '#a86b3c', 2.6);
    else stroke(c, [4, -11, 9, -8, 14, -10], '#a86b3c', 2.6);
    oval(c, 0, -17, 4.8, 4.4, bone);
    c.fillStyle = INK;
    c.fillRect(0, -18.5, 2, 2.4);
    c.fillRect(3, -18.5, 1.6, 2.4);
  },
  function spuwer(c, o, t, wind) {
    const g = pale(o, '#8fb04a');
    shape(c, [-7, 0, -6, -8, 0, -12, 6, -8, 7, 0], g);
    oval(c, 1, -13, 6, 5, g);
    oval(c, 5, -11.5, wind ? 3.6 : 2, wind ? 3.6 : 1.8, wind ? '#e4ff6a' : '#33401a');
    c.fillStyle = '#fff6c2';
    c.fillRect(0, -16.5, 2, 2);
    c.fillRect(4, -17, 2, 2);
  },
  function zwelbuik(c, o, t, wind) {
    const k = wind ? 1.25 + Math.sin(t * 40) * 0.08 : 1 + Math.sin(t * 4) * 0.04;
    stroke(c, [-4, -3, -4, 0], INK, 2.4);
    stroke(c, [4, -3, 4, 0], INK, 2.4);
    oval(c, 0, -9 * k, 9.5 * k, 8.5 * k, pale(o, wind ? '#ff8a5a' : '#c77a8f'));
    oval(c, -3, -11 * k, 2, 1.6, '#e8b0b8', null);
    oval(c, 4, -6 * k, 1.4, 1.2, '#e8b0b8', null);
    c.fillStyle = INK;
    c.fillRect(2, -13 * k, 2, 2.6);
    c.fillRect(6, -13 * k, 2, 2.6);
  },
  function steenlomp(c, o, t, wind) {
    const g = pale(o, '#7d8494');
    const lift = wind ? -12 : Math.sin(o.walk * 0.25) * 2;
    shape(c, [-6, 0, -7, -6, -1, -6, -1, 0], g);
    shape(c, [1, 0, 1, -6, 7, -6, 7, 0], g);
    shape(c, [-11, -8, -9, -20, 0, -24, 9, -20, 11, -8, 5, -4, -5, -4], g);
    stroke(c, [-5, -18, -2, -13, -6, -9], '#565d6c', 1.2);
    oval(c, -13, -9 + lift, 4.5, 5, g);
    oval(c, 13, -9 + lift, 4.5, 5, g);
    c.fillStyle = wind ? '#ff5a3e' : '#ffc14d';
    c.fillRect(1, -19, 3, 2.4);
    c.fillRect(6, -18.5, 2.4, 2.4);
  },
  function baas(c, o, t, wind) {
    // The cellar king: a fat cloak, a crown of candles.
    const robe = pale(o, o.angry ? '#8a2f45' : '#5a3f7a');
    const sway = Math.sin(t * 3) * 1.5;
    shape(c, [-20, 0, -17, -22, -8, -34, 8, -34, 17, -22, 20, 0, 12, 3, 5, 0, -3, 3, -11, 0], robe);
    shape(c, [-6, -30, 6, -30, 9, -2, -9, -2], '#2b1f3c');
    stroke(c, [-16, -20, -22, wind ? -36 : -12 + sway], robe, 6);
    stroke(c, [16, -20, 22, wind ? -36 : -12 - sway], robe, 6);
    oval(c, -22, wind ? -38 : -10 + sway, 3.6, 3.6, '#d9cfa8');
    oval(c, 22, wind ? -38 : -10 - sway, 3.6, 3.6, '#d9cfa8');
    oval(c, 0, -37, 10, 9, pale(o, '#d9cfa8'));
    c.fillStyle = INK;
    c.fillRect(-1, -40, 4, 5);
    c.fillRect(5, -40, 3.4, 5);
    c.fillStyle = o.angry ? '#ff5a3e' : '#ffd23e';
    c.fillRect(0.5, -38.5, 1.8, 2);
    c.fillRect(6, -38.5, 1.6, 2);
    stroke(c, [-1, -31.5, 7, -31.5], INK, 1.4);
    shape(c, [-10, -42, 10, -42, 9, -46, -9, -46], '#c9962f');
    for (const x of [-7, 0, 7]) {
      stroke(c, [x, -46, x, -51], '#f3ead0', 3);
      oval(c, x, -54 + Math.sin(t * 11 + x) * 0.6, 1.6, 2.6, '#ffb03e', null);
    }
  },
];

// --- Helpers ----------------------------------------------------------------------------------
export function drawHelper(c, kind, x, y, hp, color, t, left) {
  shadow(c, x, y, 6);
  c.save();
  c.translate(x, y);
  if (left) c.scale(-1, 1);
  if (kind === HELPER.KNEKEL) {
    const s = Math.sin(t * 12 + x) * 2;
    stroke(c, [-1.5, -5, -1.5 + s, 0], '#f2f0df', 1.8);
    stroke(c, [1.5, -5, 1.5 - s, 0], '#f2f0df', 1.8);
    stroke(c, [0, -5, 0, -10], color, 4);
    stroke(c, [3, -8, 10, -11], '#f2f0df', 1.8);
    oval(c, 0, -13, 3.8, 3.5, '#f2f0df');
    c.fillStyle = '#3c8f5a';
    c.fillRect(0.4, -14, 1.5, 1.8);
    c.fillRect(2.6, -14, 1.2, 1.8);
  } else if (kind === HELPER.PLANT) {
    const s = Math.sin(t * 3 + x) * 1.2;
    shape(c, [-7, 0, -4, -4, 0, -1, 4, -4, 7, 0], '#4f8a4c');
    stroke(c, [0, -2, s, -9], '#3c6a30', 2.6);
    oval(c, s + 1, -13, 5.4, 4.8, '#e05a7a');
    shape(c, [s + 2, -14, s + 9, -16.5, s + 3, -12.5, s + 9, -10, s + 2, -11], '#f7d9a0');
  } else {
    // A straw doll on a stick with a fuse.
    stroke(c, [0, 0, 0, -8], '#7a5230', 2);
    stroke(c, [-6, -9, 6, -9], '#d9b25a', 2.6);
    shape(c, [-3.5, -5, 3.5, -5, 3, -12, -3, -12], '#c0504a');
    oval(c, 0, -15, 3.8, 3.8, '#e8cc7a');
    stroke(c, [0, -18, 2, -21], '#f3ead0', 1);
    oval(c, 2, -21.5, 1.2 + Math.sin(t * 20) * 0.4, 1.4, '#ff9a3e', null);
  }
  c.restore();
  if (hp < 0.99) {
    c.fillStyle = 'rgba(0, 0, 0, 0.6)';
    c.fillRect(x - 6, y - 22, 12, 2.4);
    c.fillStyle = color;
    c.fillRect(x - 5.5, y - 21.6, 11 * hp, 1.6);
  }
}

// --- Shots (x, y at hand height) ------------------------------------------------------------------
export function drawShot(c, kind, x, y, a, t) {
  c.save();
  c.translate(x, y - 6);
  c.rotate(a);
  switch (kind) {
    case SHOT.BONE:
      c.rotate(t * 16);
      stroke(c, [-4, 0, 4, 0], '#f2f0df', 2.2);
      oval(c, -4, 0, 1.8, 1.8, '#f2f0df', null);
      oval(c, 4, 0, 1.8, 1.8, '#f2f0df', null);
      break;
    case SHOT.SPARK:
      shape(c, [5, 0, -2, -2.4, -9, 0, -2, 2.4], '#ffd23e', '#ff8a3e');
      break;
    case SHOT.FIREBALL:
      shape(c, [4, -5, -13, 0, 4, 5], '#ff7a2e', null);
      oval(c, 2, 0, 5.6, 5.6, '#ff9a3e', '#ff5a2e');
      oval(c, 3, 0, 2.6, 2.6, '#fff0a8', null);
      break;
    case SHOT.CURSE:
      oval(c, 0, 0, 3.4, 3.4, '#9a5cf0', '#3a1f66');
      oval(c, -5, 0, 1.8, 1.8, 'rgba(180, 130, 255, 0.6)', null);
      break;
    case SHOT.THORN:
      shape(c, [6, 0, -4, -2.6, -2, 0, -4, 2.6], '#a8f07a', '#3c6a30');
      break;
    case SHOT.PELLET:
      oval(c, 0, 0, 1.8, 1.8, '#e6edf5', null);
      stroke(c, [-7, 0, -2, 0], 'rgba(230, 237, 245, 0.45)', 1.2);
      break;
    case SHOT.SEED:
      oval(c, 0, 0, 2.8, 2, '#f7d9a0', '#7a5230');
      break;
    case SHOT.BOSS:
      oval(c, 0, 0, 5, 5, '#ff5a7a', '#5a1030', 1.4);
      oval(c, 0, 0, 2.2, 2.2, '#ffe0e6', null);
      break;
    default: // spit
      oval(c, 0, 0, 4, 3.6, '#d6ff5a', '#4a5a1a', 1.3);
  }
  c.restore();
}

// --- Marks on the floor. k: progress 0..1 ------------------------------------------------------------
export function drawZone(c, kind, x, y, r, k, t) {
  if (kind === ZONE.SLAM) {
    c.fillStyle = 'rgba(255, 70, 60, 0.16)';
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    c.fillStyle = 'rgba(255, 70, 60, 0.34)';
    c.beginPath();
    c.arc(x, y, r * k, 0, TAU);
    c.fill();
    c.strokeStyle = '#ff6a5a';
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.stroke();
  } else if (kind === ZONE.HEAL) {
    c.fillStyle = `rgba(134, 230, 122, ${0.2 * (1 - k * 0.6)})`;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    c.strokeStyle = 'rgba(190, 255, 170, 0.7)';
    c.lineWidth = 1.2;
    c.setLineDash([5, 5]);
    c.stroke();
    c.setLineDash([]);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + t * 0.4;
      oval(c, x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86, 2.4, 2, i % 2 ? '#ffb7d0' : '#fff0a8', null);
    }
  } else if (kind === ZONE.HEART) {
    const s = 1 + Math.sin(t * 5) * 0.08;
    if (k > 0.75 && Math.sin(t * 14) < 0) return; // about to go
    shadow(c, x, y, 5);
    c.save();
    c.translate(x, y - 5);
    c.scale(s, s);
    c.fillStyle = '#ff4d6d';
    c.strokeStyle = INK;
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(0, 5);
    c.bezierCurveTo(-8, -1, -4, -7, 0, -2.5);
    c.bezierCurveTo(4, -7, 8, -1, 0, 5);
    c.fill();
    c.stroke();
    c.restore();
  } else {
    // Powder keg: the ring shows how far it reaches.
    c.strokeStyle = 'rgba(255, 190, 90, 0.55)';
    c.lineWidth = 1.2;
    c.setLineDash([4, 4]);
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.stroke();
    c.setLineDash([]);
    shadow(c, x, y, 7);
    shape(c, [x - 5, y - 1, x - 6, y - 6, x - 5, y - 12, x + 5, y - 12, x + 6, y - 6, x + 5, y - 1], '#8a5a34');
    stroke(c, [x - 5.6, y - 4, x + 5.6, y - 4], '#4a4f5c', 1.4);
    stroke(c, [x - 5.6, y - 9, x + 5.6, y - 9], '#4a4f5c', 1.4);
    oval(c, x, y - 13 - (1 - k) * 5, 2, 2.4 + Math.sin(t * 30) * 0.7, '#ffd23e', '#ff8a3e');
  }
}
