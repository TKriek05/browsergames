// Input merges a paired phone (setRemote) with keyboard and touch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { BTN } from '../shared/messages.js';
import { PAD_STALE_MS } from '../shared/constants.js';

const dom = installFakeDom();
const { Input } = await import('../public/js/core/input.js');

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
