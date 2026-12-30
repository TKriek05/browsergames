// The phone packet (BIN.PAD_IN / PAD_OUT): size, round trip and clamping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ByteWriter, ByteReader, encodePad, decodePad, PAD_BYTES, PAD_MODE } from '../shared/binary.js';
import { BIN, BTN } from '../shared/messages.js';
import { PROTOCOL_VERSION } from '../shared/constants.js';

const w = new ByteWriter(16);
function roundTrip(s) {
  const bytes = encodePad(w, BIN.PAD_IN, 7, s);
  assert.equal(bytes.length, PAD_BYTES);
  const r = new ByteReader(bytes);
  assert.equal(r.u8(), BIN.PAD_IN);
  assert.equal(r.u8(), PROTOCOL_VERSION);
  const out = {};
  assert.ok(decodePad(r, out));
  return out;
}

test('a phone packet is small: 10 bytes', () => {
  assert.ok(PAD_BYTES <= 12);
  assert.equal(PAD_BYTES, 10);
});

test('round trip: stick, buttons, second stick and look/trackpad deltas', () => {
  const a = roundTrip({ buttons: 5, ax: 1, ay: -0.5, mode: PAD_MODE.STICK, rx: -1, ry: 0.25 });
  assert.equal(a.seq, 7);
  assert.equal(a.buttons, 5);
  assert.equal(a.ax, 1);
  assert.ok(Math.abs(a.ay + 0.5) < 0.01);
  assert.equal(a.mode, PAD_MODE.STICK);
  assert.equal(a.rx, -1);
  assert.ok(Math.abs(a.ry - 0.25) < 0.01);
  const d = roundTrip({ buttons: 0, ax: 0, ay: 0, mode: PAD_MODE.DELTA, rx: 12.4, ry: -99.6 });
  assert.deepEqual([d.mode, d.rx, d.ry], [PAD_MODE.DELTA, 12, -100]);
  const c = roundTrip({ buttons: 0, ax: 0.5, ay: 0, mode: PAD_MODE.CANCEL, rx: 50, ry: 50 });
  assert.deepEqual([c.mode, c.rx, c.ry], [PAD_MODE.CANCEL, 0, 0], 'a cancel carries no movement');
  const n = roundTrip({ buttons: 1, ax: 0, ay: 0 });
  assert.deepEqual([n.mode, n.rx, n.ry], [PAD_MODE.NONE, 0, 0]);
});

test('every value is clamped: axes, deltas, unknown bits and modes, NaN', () => {
  const a = roundTrip({ buttons: 0xffff, ax: 7, ay: -Infinity, mode: PAD_MODE.STICK, rx: NaN, ry: 3 });
  assert.equal(a.buttons, 0x7f);
  assert.deepEqual([a.ax, a.ay, a.rx, a.ry], [1, 0, 0, 1]);
  const d = roundTrip({ buttons: 0, ax: 0, ay: 0, mode: PAD_MODE.DELTA, rx: 1e6, ry: -1e6 });
  assert.deepEqual([d.rx, d.ry], [127, -127]);
  const u = roundTrip({ buttons: 0, ax: 0, ay: 0, mode: 42, rx: 1, ry: 1 });
  assert.deepEqual([u.mode, u.rx, u.ry], [PAD_MODE.NONE, 0, 0]);
  // Raw bytes: -128 never comes out, an unknown mode is no second stick.
  const out = {};
  assert.ok(decodePad(new ByteReader(Uint8Array.from([1, 0, 0, 0x80, 0x80, 1, 0x80, 0x80])), out));
  assert.deepEqual([out.ax, out.ay, out.rx, out.ry], [-1, -1, -1, -1]);
  assert.ok(decodePad(new ByteReader(Uint8Array.from([1, 0, 0, 0, 0, 200, 50, 50])), out));
  assert.deepEqual([out.mode, out.rx, out.ry], [0, 0, 0]);
});

test('a packet of the wrong size is malformed', () => {
  for (const n of [5, 7, 9]) assert.equal(decodePad(new ByteReader(new Uint8Array(n)), {}), false, `${n} bytes`);
});

test('a laptop that lags behind misses nothing: movement adds up, taps and a cancel stay', async () => {
  const { mergePad } = await import('../server/room-pad.js');
  const held = { seq: 1, buttons: BTN.A, ax: 0, ay: 0, mode: PAD_MODE.DELTA, rx: 100, ry: -5 };
  mergePad(held, { seq: 2, buttons: 0, ax: 0.5, ay: 0, mode: PAD_MODE.DELTA, rx: 50, ry: -5 });
  assert.deepEqual([held.buttons, held.ax, held.rx, held.ry, held.mode], [BTN.A, 0.5, 127, -10, PAD_MODE.DELTA]);
  mergePad(held, { seq: 3, buttons: 0, ax: 0, ay: 0, mode: PAD_MODE.CANCEL, rx: 0, ry: 0 });
  mergePad(held, { seq: 4, buttons: 0, ax: 0, ay: 0, mode: PAD_MODE.DELTA, rx: 3, ry: 0 });
  assert.equal(held.mode, PAD_MODE.CANCEL, 'a cancel is never lost');
  const stick = { seq: 1, buttons: 0, ax: 0, ay: 0, mode: PAD_MODE.STICK, rx: 1, ry: 0 };
  mergePad(stick, { seq: 2, buttons: 2, ax: 0, ay: 0, mode: PAD_MODE.STICK, rx: -0.5, ry: 0.5 });
  assert.deepEqual([stick.buttons, stick.rx, stick.ry], [2, -0.5, 0.5], 'a stick takes the newest');
});
