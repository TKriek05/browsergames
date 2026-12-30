// A cancelled press (the phone's virtual pointer sends pointercancel when the
// phone is locked, turned or goes quiet) must never act in a trackpad game:
// no arrow, no shot, no dragging on. Every 'pointer' game in shared/pads.js is
// covered here: the drag games by mounting them, the rest by their handlers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fake-dom.js';
import { PADS } from '../shared/pads.js';
import { ARC } from '../shared/games/archery.js';

const dom = installFakeDom();
test.after(() => dom.restore());

const noopCtx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
function view(width, height) {
  const canvas = document.createElement('canvas');
  canvas.style = {};
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: noopCtx, width, height, glCanvas: null, toLogical: (x, y) => ({ x, y }) };
}
function pointer(target, type, x = 100, y = 100, button = 0) {
  const e = new Event(type, { cancelable: true });
  Object.assign(e, { clientX: x, clientY: y, button, buttons: type === 'pointerdown' ? 1 : 0, pointerId: 4242, pointerType: 'mouse' });
  target.dispatchEvent(e);
}
const session = { me: 'p1', room: { players: [{ id: 'p1', name: 'Ik', color: 0 }] } };
const sfx = { play() {} };

test('Raak de Roos: drawing the bow and a cancel shoots no arrow (pointerup does)', async () => {
  const { createGame } = await import('../public/games/archery/client.js');
  for (const end of ['pointercancel', 'pointerup']) {
    const sent = [];
    const v = view(480, 270);
    const game = createGame();
    game.mount(v, { send: (t, m) => sent.push(m.data) }, { session, sfx, keyboard: true, reducedMotion: true });
    game.onSnapshot({ state: { phase: 'shoot', end: 1, ends: 3, distance: 30, t: 0, left: 30, wind: 0, archers: [{ id: 'p1', lane: 0, left: 3, score: 0 }] } });
    for (let i = 0; i < 60; i++) game.update(1 / 60); // past the gap between arrows
    pointer(v.canvas, 'pointerdown');
    for (let i = 0; i < Math.ceil(ARC.MIN_DRAW * 60 * 3) + 30; i++) game.update(1 / 60);
    pointer(v.canvas, end);
    for (let i = 0; i < 10; i++) game.update(1 / 60);
    if (end === 'pointercancel') assert.deepEqual(sent, [], 'a cancel shot an arrow');
    else assert.equal(sent.length, 1, 'the test can see a shot');
    game.unmount();
  }
});

test('Knalkanon: after a cancel, moving the pointer no longer aims', async () => {
  const { createGame } = await import('../public/games/artillery/client.js');
  const aimAfter = async (end) => {
    const sent = [];
    const v = view(960, 540);
    const game = createGame();
    game.mount(v, { send: (t, m) => sent.push(m.data) }, { session, sfx, keyboard: true, side: document.createElement('aside'), reducedMotion: true });
    game.onSnapshot({ state: {
      phase: 'aim', turn: 'p1', theme: 'gras', wind: 0, round: 1, rounds: 3, left: 30, terrain: new Array(720).fill(100),
      cannons: [{ id: 'p1', x: 100, y: 100, angle: 45, power: 50, hp: 100, weapon: 0, ammo: [-1, 2, 1], alive: true }],
    } });
    pointer(v.canvas, 'pointerdown', 200, 200);
    pointer(window, end, 200, 200);
    pointer(v.canvas, 'pointermove', 600, 500); // no button down any more
    dom.key({ key: ' ', code: 'Space' });
    game.unmount();
    return sent.find((d) => d.type === 'fire');
  };
  const cancelled = await aimAfter('pointercancel');
  const released = await aimAfter('pointerup');
  assert.ok(released && cancelled, 'fired with Space');
  assert.deepEqual([cancelled.angle, cancelled.power], [released.angle, released.power], 'a cancel still left the drag on');
});

// The other pointer games act on click / pointerdown (a cancel never comes
// before those) or handle pointercancel themselves. Guard: a handler for
// pointercancel is never the same function that acts on pointerup, unless
// a test above proves it harmless or it checks the event type itself.
const SHARED_OK = {
  artillery: 'up only ends the drag (test above)',
  minigolf: "onUp shoots only when e.type === 'pointerup'",
};
test('no pointer game treats pointercancel as a release', () => {
  for (const [id, spec] of Object.entries(PADS)) {
    if (spec.mode !== 'pointer') continue;
    const src = readFileSync(`public/games/${id}/client.js`, 'utf8');
    const up = [...src.matchAll(/addEventListener\('pointerup', (\w+)\)/g)].map((m) => m[1]);
    const cancel = [...src.matchAll(/addEventListener\('pointercancel', (\w+)\)/g)].map((m) => m[1]);
    for (const fn of cancel) {
      if (up.includes(fn)) assert.ok(SHARED_OK[id], `${id}: '${fn}' handles pointerup and pointercancel alike`);
    }
    if (id === 'minigolf') assert.match(src, /if \(e\.type === 'pointerup'\) shoot\(\)/);
    // Dragging on window/canvas until pointerup must also stop on pointercancel.
    if (up.length) assert.ok(cancel.length, `${id}: listens to pointerup but not to pointercancel`);
  }
});
