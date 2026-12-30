// Ergonomics of the phone controller (public/js/pad-layout.js), for every
// game, common phone sizes, both hands and all three button sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padLayout, labelSize, PAD_SIZES, MIN_TAP, MIN_MAIN, MIN_GAP, MIDDLE, overlaps, circleGap } from '../public/js/pad-layout.js';
import { PADS } from '../shared/pads.js';

// Free area under the header (CSS px): small, medium and big phones.
// 240 px: a low phone with the browser bar showing (the lowest we support).
const LANDSCAPE = [[568, 240], [640, 240], [667, 240], [740, 240], [844, 240], [568, 262], [640, 300], [740, 318], [844, 330], [932, 372]];
const PORTRAIT = [[320, 500], [375, 600], [430, 800]];

function* layouts(sizes) {
  for (const [id, spec] of Object.entries(PADS)) {
    for (const [w, h] of sizes) {
      for (const hand of ['right', 'left']) {
        for (const size of Object.keys(PAD_SIZES)) yield { id, spec, w, h, hand, size, L: padLayout(spec, { w, h, hand, size }) };
      }
    }
  }
}

const where = (c) => `${c.id} ${c.w}×${c.h} ${c.hand} ${c.size}`;

test('every button is a big enough tap target, the main action biggest', () => {
  for (const c of layouts([...LANDSCAPE, ...PORTRAIT])) {
    for (const b of c.L.buttons) {
      assert.ok(Math.min(b.w, b.h) >= MIN_TAP, `${where(c)}: ${b.label} ${b.w}×${b.h}`);
      if (b.kind === 'main') {
        assert.ok(b.w >= MIN_MAIN, `${where(c)}: main ${b.label} ${b.w}`);
        for (const o of c.L.buttons) if (o !== b && o.round) assert.ok(o.w < b.w, `${where(c)}: ${o.label} not smaller than the main action`);
      }
    }
  }
});

test('buttons never overlap and keep a gap, and stay on the screen', () => {
  for (const c of layouts([...LANDSCAPE, ...PORTRAIT])) {
    const bs = c.L.buttons;
    for (const b of bs) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= c.w + 0.01 && b.y + b.h <= c.h + 0.01, `${where(c)}: ${b.label} off screen`);
    for (let i = 0; i < bs.length; i++) {
      for (let j = i + 1; j < bs.length; j++) {
        const [a, b] = [bs[i], bs[j]];
        if (a.round && b.round) assert.ok(circleGap(a, b) >= MIN_GAP - 0.01, `${where(c)}: ${a.label}/${b.label} too close`);
        else assert.ok(!overlaps(a, b, MIN_GAP - 0.01), `${where(c)}: ${a.label}/${b.label} overlap`);
      }
    }
  }
});

test('landscape: nothing in the middle; main action in the thumb corner, shoulders at the top', () => {
  for (const c of layouts(LANDSCAPE)) {
    if (c.spec.mode === 'buttons') continue;
    const band = { x: c.w * MIDDLE.from, y: 0, w: c.w * (MIDDLE.to - MIDDLE.from), h: c.h };
    for (const b of c.L.buttons) assert.ok(!overlaps(b, band), `${where(c)}: ${b.label} in the middle of the screen`);
    const main = c.L.buttons.find((b) => b.kind === 'main');
    if (main) {
      const right = c.hand === 'right';
      const cornerX = right ? c.w - (main.x + main.w) : main.x;
      assert.ok(cornerX < 30 && c.h - (main.y + main.h) < 30, `${where(c)}: main action not in the corner`);
      for (const b of c.L.buttons) {
        if (b.kind !== 'btn') continue;
        assert.ok(b.y + b.h / 2 <= main.y + main.h / 2 + 1, `${where(c)}: ${b.label} below the main action`);
      }
    }
    for (const b of c.L.buttons) if (b.kind === 'shoulder') assert.ok(b.y < 30, `${where(c)}: shoulder ${b.label} not at the top`);
  }
});

test('stick on the thumb side, controls on the other; left-handed mirrors', () => {
  for (const c of layouts(LANDSCAPE)) {
    const { stick, look, trackpad } = c.L;
    const right = c.hand === 'right';
    if (c.spec.mode === 'stick' || c.spec.mode === 'twin') {
      assert.ok(stick, where(c));
      const z = stick.zone;
      assert.ok(right ? z.x === 0 : z.x + z.w === c.w, `${where(c)}: stick zone side`);
      assert.ok(right ? stick.home.x < c.w * 0.3 : stick.home.x > c.w * 0.7, `${where(c)}: stick home`);
      assert.ok(stick.home.y > c.h * 0.5, `${where(c)}: stick rests low, in thumb reach`);
      for (const b of c.L.buttons) if (b.kind !== 'shoulder') assert.ok(!overlaps(b, z), `${where(c)}: ${b.label} on the stick`);
    } else assert.equal(stick, null);
    if (c.spec.mode === 'twin') assert.ok(look && look.zone.w > c.w * 0.4, where(c));
    if (c.spec.mode === 'pointer') {
      assert.ok(trackpad && trackpad.w >= c.w * 0.45, `${where(c)}: trackpad big enough`);
      for (const b of c.L.buttons) assert.ok(!overlaps(b, trackpad), `${where(c)}: ${b.label} on the trackpad`);
    }
  }
});

test('Quizkoorts: four big answer tiles', () => {
  for (const [w, h] of [...LANDSCAPE, ...PORTRAIT]) {
    const L = padLayout(PADS.quiz, { w, h });
    assert.equal(L.buttons.length, 4);
    for (const b of L.buttons) assert.ok(b.w >= 120 && b.h >= MIN_TAP, `${w}×${h}: ${b.label}`);
  }
});

test('a bigger size gives bigger buttons where there is room', () => {
  const small = padLayout(PADS.kartrace, { w: 932, h: 372, size: 'S' });
  const big = padLayout(PADS.kartrace, { w: 932, h: 372, size: 'L' });
  assert.ok(big.buttons[0].w > small.buttons[0].w);
});

test('labels stay readable inside their button; a longer label gets smaller letters', () => {
  for (const c of layouts([...LANDSCAPE, ...PORTRAIT])) {
    for (const b of c.L.buttons) {
      if (b.kind === 'answer') continue;
      assert.ok(b.label.length <= 6, `${c.id}: ${b.label} is too long for a round button`);
      const px = labelSize(b.label, b);
      assert.ok(px >= 8.5 && px <= 16, `${where(c)}: ${b.label} ${px}px`);
    }
  }
  const r = { kind: 'btn', round: true, w: 60, h: 60 };
  assert.ok(labelSize('SPRING', r) < labelSize('ROL', r));
  assert.ok(labelSize('ZWAAR', r) < labelSize('SLAAN', r), 'a W is wide');
});

test('portrait: the resting stick is not under a button', () => {
  for (const c of layouts([[375, 600], [390, 760], [430, 800]])) {
    if (!c.L.stick) continue;
    const { home, radius } = c.L.stick;
    const base = { x: home.x - radius, y: home.y - radius, w: radius * 2, h: radius * 2 };
    for (const b of c.L.buttons) if (b.round) assert.ok(circleGap(b, base) > 0, `${where(c)}: ${b.label}`);
  }
});
