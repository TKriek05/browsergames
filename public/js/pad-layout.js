// Where everything goes on the phone controller (pure: no DOM, tested in
// test/pad-ergonomics.test.js). Input: a PADS entry (shared/pads.js) and the
// free area in CSS px. Output: rectangles in that area.
//
// Landscape, right-handed (left-handed mirrors everything):
// - stick: left part; the base floats to where the thumb lands, at rest it
//   waits low on the left, in thumb reach;
// - main action: the biggest button, in the bottom right corner under the
//   thumb; the other buttons smaller on an arc above and left of it;
// - shoulder buttons (L/R …) at the top edge, for the index fingers;
// - nothing in the middle of the screen, generous gaps between buttons.
// Portrait works too (same corners), with a hint to turn the phone.
import { BTN } from '../../shared/messages.js';

export const PAD_SIZES = Object.freeze({ S: 0.85, M: 1, L: 1.15 });
export const MIN_TAP = 56; // px: every button at least this big
export const MIN_MAIN = 72; // px: the main action at least this big
export const MIN_GAP = 12; // px between two buttons

const BASE = Object.freeze({
  main: 94, // diameter of the main button
  btn: 68, // diameter of the other buttons
  shoulderW: 124,
  shoulderH: 60,
  gap: 18,
  margin: 14,
  stick: 72, // radius of the stick base
  knob: 30,
});
const ARC_FROM = 182; // degrees, screen coordinates (180 = left, 270 = up)
const ARC_TO = 272;

// Font size (px) at which a label stays inside its button; r is a button from
// padLayout. Widths of bold capitals in em, on the wide side (system fonts differ).
const WIDE = Object.freeze({ W: 1.12, M: 1.02, I: 0.4, ' ': 0.36, 1: 0.7, 2: 0.7 });
const LETTER = 0.75;
const FONT_MAX = Object.freeze({ main: 16, btn: 13, shoulder: 13 });
export function labelSize(label, r) {
  const max = FONT_MAX[r.kind] ?? 13;
  if (!label) return max;
  // Inside the border, and in a circle a line is a little shorter than the diameter.
  const room = r.round ? (r.w - 8) * 0.96 - 4 : r.w - 16;
  return Math.min(max, Math.floor((room / [...label].reduce((n, c) => n + (WIDE[c] ?? LETTER), 0)) * 10) / 10);
}

const rect = (x, y, w, h) => ({ x, y, w, h });

export function overlaps(a, b, gap = 0) {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

// Round buttons are rectangles here; for the gap between two circles the
// distance of the centres counts (test helper too).
export function circleGap(a, b) {
  const d = Math.hypot(a.x + a.w / 2 - (b.x + b.w / 2), a.y + a.h / 2 - (b.y + b.h / 2));
  return d - a.w / 2 - b.w / 2;
}

function arcButtons(list, s, w, h, m, g = BASE.gap * s) {
  const main = list.find((b) => b.main) ?? list[0];
  const rest = list.filter((b) => b !== main);
  const D = BASE.main * s;
  const d = BASE.btn * s;
  const cx = w - m - D / 2;
  const cy = h - m - D / 2;
  const out = [];
  if (main) out.push({ ...pick(main), kind: 'main', round: true, ...rect(cx - D / 2, cy - D / 2, D, D) });
  const n = rest.length;
  if (n) {
    const step = n > 1 ? (ARC_TO - ARC_FROM) / (n - 1) : 0;
    const chord = n > 1 ? (d + g) / (2 * Math.sin(((step / 2) * Math.PI) / 180)) : 0;
    const R = Math.max(D / 2 + d / 2 + g, chord);
    rest.forEach((b, i) => {
      const deg = n === 1 ? 218 : ARC_FROM + i * step;
      const a = (deg * Math.PI) / 180;
      const x = cx + R * Math.cos(a);
      const y = cy + R * Math.sin(a);
      out.push({ ...pick(b), kind: 'btn', round: true, ...rect(x - d / 2, y - d / 2, d, d) });
    });
  }
  return out;
}

function shoulderButtons(list, s, w, m) {
  const sw = Math.max(MIN_TAP * 2, BASE.shoulderW * s);
  const sh = Math.max(MIN_TAP, BASE.shoulderH * s);
  const out = [];
  let leftUsed = false;
  list.forEach((b, i) => {
    // L on the left, R on the right; others: first left, second right.
    const left = b.bit === BTN.L ? true : b.bit === BTN.R ? false : !leftUsed && i === 0;
    if (left) leftUsed = true;
    out.push({ ...pick(b), kind: 'shoulder', round: false, ...rect(left ? m : w - m - sw, m, sw, sh) });
  });
  return out;
}

function slideShoulders(buttons, s) {
  const g = BASE.gap * s;
  const arc = buttons.filter((b) => b.kind !== 'shoulder');
  return buttons.map((b) => {
    if (b.kind !== 'shoulder') return b;
    const hits = arc.filter((a) => overlaps(a, b, MIN_GAP));
    if (!hits.length) return b;
    const right = b.x + b.w / 2 > Math.min(...arc.map((a) => a.x));
    const x = right ? Math.min(...hits.map((a) => a.x)) - g - b.w : Math.max(...hits.map((a) => a.x + a.w)) + g;
    return { ...b, x };
  });
}

function pick(b) {
  return { bit: b.bit, label: b.label };
}

// The middle of a landscape screen stays free (no button between the thumbs).
export const MIDDLE = Object.freeze({ from: 0.38, to: 0.62 });

function bad(buttons, w, h) {
  const landscape = w >= h;
  for (let i = 0; i < buttons.length; i++) {
    const a = buttons[i];
    if (a.x < 0 || a.y < 0 || a.x + a.w > w || a.y + a.h > h) return true;
    if (landscape && a.x < w * MIDDLE.to && a.x + a.w > w * MIDDLE.from) return true;
    for (let j = i + 1; j < buttons.length; j++) {
      const b = buttons[j];
      const gap = a.round && b.round ? circleGap(a, b) : overlaps(a, b, MIN_GAP) ? -1 : MIN_GAP;
      if (gap < MIN_GAP) return true;
    }
  }
  return false;
}

// spec: PADS entry. opts: { w, h, hand: 'right' | 'left', size: 'S' | 'M' | 'L' }.
export function padLayout(spec, { w, h, hand = 'right', size = 'M' } = {}) {
  const landscape = w >= h;
  const m = BASE.margin;
  const mode = spec?.mode ?? 'stick';
  const list = spec?.buttons ?? [];
  const out = { landscape, mode, scale: 1, stick: null, look: null, trackpad: null, buttons: [] };

  if (mode === 'buttons') {
    // Big answer tiles, 2 × 2 (they may fill the screen: no stick here).
    const g = BASE.gap;
    const cols = landscape ? 2 : 1;
    const rows = Math.ceil(list.length / cols);
    const bw = (w - g * (cols + 1)) / cols;
    const bh = (h - g * (rows + 1)) / rows;
    out.buttons = list.map((b, i) => ({
      ...pick(b), kind: 'answer', round: false,
      ...rect(g + (i % cols) * (bw + g), g + Math.floor(i / cols) * (bh + g), bw, bh),
    }));
    return out;
  }

  // Pick the biggest scale (from the chosen size down) at which nothing
  // overlaps; never below the minimum tap sizes.
  const want = PAD_SIZES[size] ?? 1;
  const minScale = Math.max(MIN_MAIN / BASE.main, MIN_TAP / BASE.btn);
  const arcList = list.filter((b) => !b.shoulder);
  const shoulders = list.filter((b) => b.shoulder);
  let s = Math.max(want, minScale);
  let buttons;
  for (;;) {
    buttons = [...arcButtons(arcList, s, w, h, m), ...shoulderButtons(shoulders, s, w, m)];
    if (!bad(buttons, w, h) || s <= minScale) break;
    s = Math.max(minScale, s - 0.03);
  }
  // A low screen (browser bar showing): the top of the arc reaches the top
  // edge. Slide a shoulder button inward along the top edge, past the arc
  // buttons under it; it stays at the top, out of the middle.
  if (bad(buttons, w, h)) buttons = slideShoulders(buttons, s);
  // Four buttons on the arc of a small phone (Kermisknokkers): the smallest
  // gap keeps them out of the middle of the screen.
  if (bad(buttons, w, h)) {
    const tight = [...arcButtons(arcList, s, w, h, m, MIN_GAP + 0.01), ...shoulderButtons(shoulders, s, w, m)];
    if (!bad(tight, w, h)) buttons = tight;
  }
  out.scale = s;
  out.buttons = buttons;

  // Left part: the stick. Its base rests low on the left.
  const sr = BASE.stick * Math.min(s, 1.1);
  const zoneW = landscape ? w * 0.46 : w * 0.5;
  const zoneY = landscape ? 0 : h * 0.35;
  if (mode === 'stick' || mode === 'twin') {
    const home = { x: m + sr + 10, y: h - m - sr - 10 };
    if (!landscape) {
      // A narrow screen: the arc reaches over the corner. Rest above it.
      const base = () => rect(home.x - sr, home.y - sr, sr * 2, sr * 2);
      const hit = () => buttons.some((b) => (b.round ? circleGap(b, base()) < 4 : overlaps(b, base(), 4)));
      while (home.y - sr > zoneY + 4 && hit()) home.y -= 4;
    }
    out.stick = {
      zone: rect(0, zoneY, zoneW, h - zoneY),
      home,
      radius: sr,
      knob: BASE.knob * Math.min(s, 1.1),
    };
  }
  if (mode === 'twin') {
    out.look = { zone: rect(zoneW, 0, w - zoneW, h), kind: spec.look, radius: sr, knob: BASE.knob * Math.min(s, 1.1) };
  }
  if (mode === 'pointer') {
    // The trackpad takes everything left of (or, in portrait, above) the buttons.
    const left = Math.min(...buttons.map((b) => b.x));
    const top = Math.min(...buttons.map((b) => b.y));
    const g = BASE.gap;
    out.trackpad = landscape ? rect(m, m, Math.max(80, left - 2 * g - m), h - 2 * m) : rect(m, m, w - 2 * m, Math.max(80, top - 2 * g - m));
  }

  return hand === 'left' ? mirror(out, w) : out;
}

function mirror(out, w) {
  const flip = (r) => (r ? { ...r, x: w - r.x - r.w } : r);
  return {
    ...out,
    buttons: out.buttons.map(flip),
    trackpad: flip(out.trackpad),
    stick: out.stick && { ...out.stick, zone: flip(out.stick.zone), home: { x: w - out.stick.home.x, y: out.stick.home.y } },
    look: out.look && { ...out.look, zone: flip(out.look.zone) },
  };
}
