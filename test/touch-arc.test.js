// On-screen touch buttons of Kart and Luchtgevecht (PADS touch: 'arc'): the
// same arc as the phone controller, so the two never drift apart, and the
// same ergonomics (tap sizes, gaps, main action in the thumb corner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PADS } from '../shared/pads.js';
import { padLayout, MIN_TAP, MIN_MAIN, MIN_GAP, MIDDLE, circleGap } from '../public/js/pad-layout.js';
import { installFakeDom } from './fake-dom.js';

const first = installFakeDom(); // ui.js looks at document when it loads
const { arcPlaces } = await import('../public/js/core/touch.js');
first.restore();

const ARC = Object.keys(PADS).filter((id) => PADS[id].touch === 'arc');
// The touch layer (game area minus the HUD) on phones and tablets, landscape.
const SIZES = [[568, 240], [640, 240], [667, 270], [740, 300], [844, 338], [932, 378], [1024, 716], [1366, 972]];

test('Kart and Luchtgevecht use the arc on the touch screen', () => {
  assert.ok(ARC.includes('kartrace') && ARC.includes('dogfight'), ARC.join());
  for (const id of ARC) assert.ok(PADS[id].mode === 'stick' || PADS[id].mode === 'twin', id);
});

test('touch buttons in the game stand exactly where the phone controller has them', () => {
  for (const id of ARC) {
    for (const [w, h] of SIZES) {
      const phone = padLayout(PADS[id], { w, h }).buttons.map(({ bit, x, y, w: bw }) => ({ bit, x, y, bw }));
      const game = arcPlaces(PADS[id].buttons, w, h).map(({ bit, x, y, w: bw }) => ({ bit, x, y, bw }));
      assert.deepEqual(game, phone, `${id} ${w}×${h}`);
    }
  }
});

test('the arc on the touch screen: tap sizes, gaps, main in the thumb corner, the rest smaller and above', () => {
  for (const id of ARC) {
    for (const [w, h] of SIZES) {
      const where = `${id} ${w}×${h}`;
      const bs = arcPlaces(PADS[id].buttons, w, h);
      const main = bs.find((b) => b.kind === 'main');
      assert.equal(main.bit, PADS[id].buttons.find((b) => b.main).bit, where);
      assert.ok(main.w >= MIN_MAIN, `${where}: main ${main.w}`);
      assert.ok(w - (main.x + main.w) < 30 && h - (main.y + main.h) < 30, `${where}: main in the corner`);
      for (const b of bs) {
        assert.ok(b.w >= MIN_TAP, `${where}: ${b.label} ${b.w}`);
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= w + 0.01 && b.y + b.h <= h + 0.01, `${where}: ${b.label} off screen`);
        assert.ok(b.x >= w * MIDDLE.to - 0.01, `${where}: ${b.label} reaches the joystick side`);
        if (b === main) continue;
        assert.ok(b.w < main.w, `${where}: ${b.label} smaller`);
        assert.ok(b.y + b.h / 2 <= main.y + main.h / 2 + 1, `${where}: ${b.label} not below the main action`);
        for (const o of bs) if (o !== b) assert.ok(circleGap(b, o) >= MIN_GAP - 0.01, `${where}: ${b.label}/${o.label}`);
      }
    }
  }
});

test('game.css: the arc buttons are placed by touch.js, the joystick zone stays left of them', () => {
  const css = readFileSync('public/css/game.css', 'utf8');
  assert.match(css, /\.touch__buttons--arc \.touch__btn \{ position: absolute;/);
  const zone = Number(/\.touch__zone \{[^}]*width: (\d+)%/.exec(css)[1]);
  assert.ok(zone / 100 <= MIDDLE.to, `joystick zone ${zone}% may not reach the buttons`);
  assert.match(readFileSync('public/js/core/gamehost.js', 'utf8'), /arc: this\.padSpec\?\.touch === 'arc'/);
});
