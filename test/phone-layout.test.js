// Board games on a phone: the second (upright) size, taps that land on the
// right cell in both sizes, drawing without errors, and the long press.
//
// Part of the game night harness (docs/plan-telefoon-beter.md, phase T0). What
// phase T1 still has to build (upright sizes, pickSize, the long press) is
// marked `todo`: it runs and reports, but does not fail `npm test` yet. T1
// removes the todo marks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../shared/rng.js';
import * as canvasModule from '../public/js/core/canvas.js';

const T1 = 'fase T1 (docs/plan-telefoon-beter.md)';
const { pickSize } = canvasModule;

const GAMES = {
  mines: { seats: 6, settings: { size: 'groot' } },
  memory: { seats: 6, settings: { size: 'groot' } },
  goose: { seats: 6, settings: {} },
  pesten: { seats: 6, settings: { hand: 7, jokers: true } },
  battleship: { seats: 2, settings: {} },
};

// A 2D context that accepts everything.
const fakeCtx = () => new Proxy({}, {
  get: (o, key) => o[key] ?? (key === 'measureText' ? (t) => ({ width: String(t).length * 9 })
    : /Gradient/.test(String(key)) ? () => ({ addColorStop() {} }) : () => {}),
  set: (o, key, v) => { o[key] = v; return true; },
});

async function setup(id) {
  const [{ createGame }, { default: rules }] = await Promise.all([
    import(`../public/games/${id}/client.js`), import(`../shared/rules/${id}.js`)]);
  const { spec } = createGame();
  const { seats, settings } = GAMES[id];
  const state = rules.setup({ seats, settings, rng: createRng(5) });
  const view = rules.view(state, 0);
  const toMove = rules.toMove(state);
  const local = spec.initLocal?.() ?? {};
  const frame = ({ width: w, height: h }) => ({
    view, prev: view, w, h, you: 0, spectator: false, myTurn: toMove.includes(0), legal: rules.legalMoves(state, 0) ?? [],
    last: null, anim: 1, time: 1, hover: null, cursor: null, local, reduced: true, snap: { result: null, seats: [] },
    colorOf: () => '#ff0000', colorNameOf: () => 'Rood', nameOf: (s) => `Tante Willemijn ${s}`,
  });
  return { spec, frame, sizes: [{ width: spec.width, height: spec.height }, spec.portrait ?? null] };
}

// Which sizes to test: the wide one always, the upright one once T1 built it.
const SIZES = [['wide', 0], ['upright', 1]];
const hasPortrait = Object.fromEntries(await Promise.all(Object.keys(GAMES).map(async (id) => {
  const { createGame } = await import(`../public/games/${id}/client.js`);
  return [id, !!createGame().spec.portrait];
})));
const todoFor = (id, i) => (i === 1 && !hasPortrait[id] ? T1 : false);

test('the upright size is used when it fills more of the screen', { todo: !pickSize && T1 }, () => {
  const wide = { width: 900, height: 600 };
  const tall = { width: 480, height: 680 };
  assert.equal(pickSize([wide, tall], 374, 560), tall);
  assert.equal(pickSize([wide, tall], 548, 314), wide);
  assert.equal(pickSize([wide, tall], 1200, 800), wide);
});

for (const id of Object.keys(GAMES)) {
  for (const [name, i] of SIZES) {
    test(`${id}: draws in the ${name} size`, { todo: todoFor(id, i) }, async () => {
      const { spec, frame, sizes } = await setup(id);
      assert.ok(sizes[i], 'no upright size');
      spec.draw(fakeCtx(), frame(sizes[i]));
    });
  }
}

for (const [id, cells] of [['mines', 24 * 14], ['memory', 36], ['battleship', 100]]) {
  for (const [name, i] of SIZES) {
    test(`${id}: every cell can be tapped in the ${name} size`, { todo: todoFor(id, i) }, async () => {
      const { spec, frame, sizes } = await setup(id);
      const size = sizes[i];
      assert.ok(size, 'no upright size');
      const f = frame(size);
      const hit = new Set();
      for (let x = 2; x < size.width; x += 4) for (let y = 2; y < size.height; y += 4) hit.add(spec.pick(x, y, f));
      hit.delete(null);
      assert.deepEqual([...hit].sort((a, b) => a - b), Array.from({ length: cells }, (_, c) => c));
    });
  }
}

for (const [name, i] of SIZES) {
  test(`pesten: every card in the hand can be tapped in the ${name} size`, { todo: todoFor('pesten', i) }, async () => {
    const { spec, frame, sizes } = await setup('pesten');
    const size = sizes[i];
    assert.ok(size, 'no upright size');
    const f = frame(size);
    const hit = new Set();
    for (let x = 2; x < size.width; x += 4) {
      const t = spec.pick(x, size.height - 60, f);
      if (t) hit.add(t.hand);
    }
    assert.equal(hit.size, 7);
  });
}

// --- Long press -------------------------------------------------------------------
async function press(events) {
  const { createGame } = await import('../public/games/mines/client.js');
  const game = createGame();
  const handlers = {};
  const canvas = { style: {}, setAttribute() {}, removeEventListener() {}, addEventListener: (type, fn) => { (handlers[type] ??= []).push(fn); } };
  const seen = [];
  game.view = { canvas, toLogical: (x, y) => ({ x, y }) };
  game.snap = {};
  game.frame = () => ({});
  game.spec = { pick: () => 7, onPick: () => seen.push('veeg'), onAltPick: () => seen.push('vlag') };
  game._bindCanvas();
  for (const [type, wait = 0] of events) {
    for (const fn of handlers[type] ?? []) fn({ type, pointerType: 'touch', clientX: 1, clientY: 1, movementX: 0, movementY: 0, preventDefault() {} });
    if (wait) await new Promise((r) => setTimeout(r, wait));
  }
  for (const fn of game.cleanups) fn();
  return seen;
}

test('a long press places one flag, with or without the contextmenu of Android', { todo: T1 }, async () => {
  assert.deepEqual(await press([['pointerdown', 500], ['pointerup'], ['click']]), ['vlag']); // iOS
  assert.deepEqual(await press([['pointerdown', 500], ['contextmenu'], ['pointercancel']]), ['vlag']); // Android
  assert.deepEqual(await press([['pointerdown', 50], ['contextmenu', 500], ['pointerup'], ['click']]), ['vlag']); // Android, quicker
});

test('the first tap after a long press counts, also when that press gave no click', { todo: T1 }, async () => {
  assert.deepEqual(await press([['pointerdown', 500], ['contextmenu'], ['pointercancel'], ['pointerdown'], ['pointerup'], ['click']]), ['vlag', 'veeg']);
});
