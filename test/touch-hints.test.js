// On a phone the games explain the joystick and the on-screen buttons, never
// keys that are not there.
//
// Part of the game night harness (docs/plan-telefoon-beter.md, phase T0). The
// touch texts are phase T2: until then these tests are a `todo` (they run and
// report, but do not fail `npm test`). T2 removes the todo marks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawOverlay, phaseBanner } from '../public/games/hide/overlay.js';
import { drawHud } from '../public/games/tumble/hud.js';
import { createPaintHud } from '../public/games/paintball/hud.js';
import { createDogHud } from '../public/games/dogfight/hud.js';
import { HIDE_PHASE as PH, HIDER_MODE as MODE, PROP_TYPES } from '../shared/games/hide.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';

const T2 = 'fase T2 (docs/plan-telefoon-beter.md)';
const KEYS = /spatie|shift|wasd|pijltjes|muis|klik|\bQ\/E\b|\bR =|— E/i;

// A canvas context that only remembers the texts.
function recorder() {
  const texts = [];
  const ctx = new Proxy({}, {
    get: (o, k) => {
      if (k === 'fillText') return (s) => texts.push(String(s));
      if (k === 'measureText') return (s) => ({ width: String(s).length * 5 });
      return k in o ? o[k] : () => {};
    },
    set: (o, k, v) => { o[k] = v; return true; },
  });
  return { ctx, texts };
}

function hideTexts(touch, { phase, mode, seeker = false }) {
  const texts = [];
  const hud = new Proxy({}, { get: () => (...args) => texts.push(...args.filter((a) => typeof a === 'string')) });
  drawOverlay(hud, {
    L: { phase, round: 1, rounds: 2, seeker: seeker ? 0 : 1, players: [] },
    t: { type: [0], found: [0] }, me: 0, seeker, mine: seeker ? null : { mode, spot: 0 }, left: 10, labels: [],
    aimTarget: 0, takeTarget: mode === MODE.ROAM ? 0 : -1, myType: 0, kinds: PROP_TYPES.map(() => 1), checked: [0],
    hex: () => '#fff', nameOf: () => 'Speler', mouseHint: false, touch,
  });
  return texts;
}

test('Verstoppertje explains the touch buttons on a phone', { todo: T2 }, () => {
  const states = [
    { phase: PH.HIDE, mode: MODE.ROAM }, { phase: PH.HIDE, mode: MODE.SET }, { phase: PH.SEEK, mode: MODE.SET },
    { phase: PH.SEEK, seeker: true },
  ];
  for (const s of states) {
    assert.ok(hideTexts(false, s).some((x) => KEYS.test(x)), 'keys with a keyboard');
    assert.deepEqual(hideTexts(true, s).filter((x) => KEYS.test(x)), []);
  }
  assert.doesNotMatch(phaseBanner(PH.HIDE, -1, 1, 0, () => 'Speler', true).sub, KEYS);
});

test('Tuimelrace, Spetterveld and Luchtgevecht explain the touch buttons on a phone', { todo: T2 }, () => {
  for (const touch of [false, true]) {
    const { ctx, texts } = recorder();
    drawHud(ctx, 480, 270, {
      L: { phase: ARCADE_PHASE.COUNTDOWN, num: 0, total: 1 }, C: { name: 'Baan' }, rows: [], feed: [], left: 3, intro: true, touch, me: 0,
    });
    createPaintHud({ ctx, width: 480, height: 270 }).ammo(0, 0, '#fff', false, touch);
    createDogHud({ ctx, width: 480, height: 270 }).lock(100, 100, 1, true, touch);
    assert.equal(texts.filter((x) => KEYS.test(x)).length, touch ? 0 : 4, texts.join(' | '));
  }
});
