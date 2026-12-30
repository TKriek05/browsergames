// The phone side of the packet (public/js/pad-sender.js): movement goes out
// once, what does not fit follows, a quick tap is never lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ByteReader, decodePad, PAD_MODE } from '../shared/binary.js';
import { BTN } from '../shared/messages.js';

let now = 0;
const frames = [];
globalThis.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
globalThis.cancelAnimationFrame = () => {};
const realNow = performance.now.bind(performance);
performance.now = () => now;
test.after(() => { performance.now = realNow; });
const { createPadSender } = await import('../public/js/pad-sender.js');

function setup() {
  const sent = [];
  const net = {
    isOpen: true,
    sendBinary(bytes) {
      const r = new ByteReader(bytes);
      r.u8();
      r.u8();
      const s = {};
      decodePad(r, s);
      sent.push(s);
    },
  };
  return { sender: createPadSender(net), sent };
}
// Run animation frames, 30 ms apart, until nothing is scheduled.
function flush() {
  for (let i = 0; i < 20 && frames.length; i++) {
    now += 30;
    frames.splice(0).forEach((f) => f());
  }
}

test('movement goes out once; more than fits in a packet follows in the next', () => {
  const { sender, sent } = setup();
  sender.setMode(PAD_MODE.DELTA);
  sender.start();
  sender.addDelta(100, 0);
  sender.addDelta(200, -10.6);
  flush();
  const moves = sent.filter((s) => s.rx || s.ry);
  assert.deepEqual(moves.map((s) => s.rx), [127, 127, 46]);
  assert.equal(moves.reduce((a, s) => a + s.ry, 0), -11);
  assert.ok(sent.every((s) => s.mode === PAD_MODE.DELTA));
  sender.stop();
});

test('a tap is sent pressed once, then released', () => {
  const { sender, sent } = setup();
  sender.start();
  sent.length = 0;
  sender.tap(BTN.A);
  flush();
  assert.deepEqual(sent.map((s) => s.buttons), [BTN.A, 0]);
  sender.press(BTN.B);
  sender.release(BTN.B);
  flush();
  assert.deepEqual(sent.slice(2).map((s) => s.buttons), [BTN.B, 0], 'down and up between two packets still counts');
  sender.stop();
});

test('right stick in STICK mode; stop sends one released state', () => {
  const { sender, sent } = setup();
  sender.setMode(PAD_MODE.STICK);
  sender.start();
  sender.setRight(1, -0.5);
  sender.setStick(0, 1);
  sender.press(BTN.A);
  flush();
  const last = sent.at(-1);
  assert.deepEqual([last.mode, last.rx, last.ay, last.buttons], [PAD_MODE.STICK, 1, 1, BTN.A]);
  sender.stop();
  const end = sent.at(-1);
  assert.deepEqual([end.buttons, end.ax, end.ay, end.rx, end.ry], [0, 0, 0, 0, 0]);
  assert.equal(end.mode, PAD_MODE.CANCEL, 'stopping (phone locked) cancels, it is no release');
  const n = sent.length;
  sender.addDelta(5, 5);
  flush();
  assert.equal(sent.length, n, 'quiet after stop');
});

test('cancel: one packet with PAD_MODE.CANCEL and the button up, then the normal mode again', () => {
  const { sender, sent } = setup();
  sender.setMode(PAD_MODE.DELTA);
  sender.start();
  sender.press(BTN.A);
  flush();
  sender.cancel(BTN.A);
  sender.addDelta(10, 0);
  flush();
  const i = sent.findIndex((s) => s.mode === PAD_MODE.CANCEL);
  assert.ok(i > 0);
  assert.equal(sent[i].buttons, 0);
  assert.deepEqual([sent[i + 1].mode, sent[i + 1].rx], [PAD_MODE.DELTA, 10], 'movement follows in the next packet');
  sender.stop();
});
