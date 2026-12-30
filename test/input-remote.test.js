// Input merges a paired phone (setRemote) with keyboard and touch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { BTN } from '../shared/messages.js';
import { PAD_STALE_MS } from '../shared/constants.js';

const dom = installFakeDom();
const { Input, DEFAULT_KEYS } = await import('../public/js/core/input.js');

let now = 1000;
const realNow = performance.now.bind(performance);
performance.now = () => now;
test.after(() => {
  performance.now = realNow;
  dom.restore();
});

test('phone and keyboard together: buttons OR, the phone stick wins off centre', () => {
  const input = new Input();
  dom.key({ code: 'ArrowLeft' });
  input.setRemote(0, 0, BTN.A);
  let s = input.sample();
  assert.equal(s.ax, -1, 'keyboard stick while the phone stick is centred');
  assert.equal(s.buttons, BTN.A);
  input.setRemote(0.5, 0, BTN.B);
  dom.key({ code: 'Space' });
  s = input.sample();
  assert.equal(s.ax, 0.5);
  assert.equal(s.buttons, BTN.A | BTN.B);
  input.destroy();
});

test('a quick tap on the phone between two samples still counts', () => {
  const input = new Input();
  input.setRemote(0, 0, BTN.X);
  input.setRemote(0, 0, 0);
  assert.equal(input.sample().buttons, BTN.X);
  assert.equal(input.sample().buttons, 0, 'only once');
  input.destroy();
});

test('no news from the phone for a while: everything released', () => {
  const input = new Input();
  input.setRemote(1, 0, BTN.A);
  assert.equal(input.sample().buttons, BTN.A);
  now += PAD_STALE_MS - 100;
  assert.equal(input.sample().buttons, BTN.A, 'still fresh');
  now += 200;
  const s = input.sample();
  assert.deepEqual([s.buttons, s.ax], [0, 0]);
  input.destroy();
});

test('the phone right stick feeds rx/ry like a gamepad, and is released when stale', () => {
  const input = new Input();
  input.setRemote(0, 0, 0, 1, 0.8, -0.6); // PAD_MODE.STICK
  let s = input.sample();
  assert.deepEqual([s.rx, s.ry], [0.8, -0.6]);
  input.setRemote(0, 0, 0, 0, 0.5, 0.5); // no second stick: rx/ry ignored
  s = input.sample();
  assert.deepEqual([s.rx, s.ry], [0, 0]);
  input.setRemote(0, 0, 0, 1, 1, 0);
  now += PAD_STALE_MS + 1;
  s = input.sample();
  assert.deepEqual([s.rx, s.ry], [0, 0]);
  input.destroy();
});

test('look movement of the phone adds up until takeLook, and never counts twice', () => {
  const input = new Input();
  input.setRemote(0, 0, 0, 2, 10, -4); // PAD_MODE.DELTA
  input.setRemote(0, 0, 0, 2, 5, 1);
  const s = input.sample();
  assert.deepEqual([s.rx, s.ry], [0, 0], 'a delta is no stick');
  const l = input.takeLook();
  assert.deepEqual([l.x, l.y], [15, -3]);
  const again = input.takeLook();
  assert.deepEqual([again.x, again.y], [0, 0]);
  input.destroy();
});

test('look movement is bounded and dropped when the phone goes quiet', () => {
  const input = new Input();
  for (let i = 0; i < 50; i++) input.setRemote(0, 0, 0, 2, 127, 0);
  assert.ok(input.takeLook().x <= 600);
  input.setRemote(0, 0, 0, 2, 50, 0);
  now += PAD_STALE_MS + 1;
  input.sample();
  assert.equal(input.takeLook().x, 0);
  input.destroy();
});

test('a tap on an on-screen button shorter than a tick still counts, once', () => {
  const input = new Input();
  input.setTouch(0, 0, BTN.X);
  input.setTouch(0, 0, 0);
  assert.equal(input.sample().buttons, BTN.X);
  assert.equal(input.sample().buttons, 0);
  input.setTouch(0, 0, BTN.A); // held: on in every sample
  input.sample();
  assert.equal(input.sample().buttons, BTN.A);
  input.setTouch(0, 0, 0);
  input.destroy();
});

test('Ctrl or Cmd with a game key is a browser shortcut: not blocked, no action', () => {
  const input = new Input({ ...DEFAULT_KEYS, X: ['KeyV'], Y: ['KeyC'] });
  for (const mod of ['ctrlKey', 'metaKey']) {
    for (const code of ['KeyV', 'KeyC']) {
      assert.equal(dom.key({ code, [mod]: true }).defaultPrevented, false, `${mod} + ${code}`);
      assert.equal(input.sample().buttons, 0, `${mod} + ${code}`);
    }
  }
  // Without a modifier (and with Shift, a game key itself) they work as before.
  assert.equal(dom.key({ code: 'KeyV' }).defaultPrevented, true);
  dom.key({ code: 'KeyC', shiftKey: true });
  assert.equal(input.sample().buttons, BTN.X | BTN.Y);
  input.destroy();
});
