// Rammelrand input (public/games/brawl/steer.js): W/↑ jumps after a short
// wait unless an attack key comes with it, and only once per press.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSteer, JUMP_GRACE } from '../public/games/brawl/steer.js';
import { BTN } from '../shared/messages.js';
import { ACT } from '../shared/games/brawl-fighters.js';

const s = { act: ACT.IDLE, t: 0, face: 1 };
// Hold W for n ticks (with these extra buttons from tick `at`), then let go for `after` ticks.
function run(st, n, { buttons = 0, at = 0, after = 6 } = {}) {
  const out = [];
  for (let i = 0; i < n + after; i++) {
    const held = i < n;
    const b = held && i >= at ? buttons : 0;
    const c = st.steer({ ax: 0, ay: held ? -1 : 0, buttons: b }, held, true, s);
    out.push({ ...c });
  }
  return out;
}
const jumps = (out) => out.filter((c) => c.buttons & BTN.X).length;

test('holding W jumps once, after the wait', () => {
  const out = run(createSteer(), 20);
  assert.equal(jumps(out), 1);
  assert.ok(out[JUMP_GRACE - 1].buttons & BTN.X, 'jumps when the wait is over');
  for (let i = 0; i < JUMP_GRACE - 1; i++) assert.equal(out[i].buttons & BTN.X, 0);
});

test('a quick tap of W still jumps; every new press jumps again', () => {
  const st = createSteer();
  assert.equal(jumps(run(st, 1)), 1);
  assert.equal(jumps(run(st, 1)), 1);
  assert.equal(jumps(run(st, 12)), 1);
});

test('W with an attack key is an up attack, not a jump; the stick stays up', () => {
  for (const b of [BTN.A, BTN.B, BTN.R, BTN.L]) {
    const out = run(createSteer(), 10, { buttons: b, at: 1 });
    assert.equal(jumps(out), 0);
    assert.equal(out[1].ay, -1);
    assert.ok(out[1].buttons & b);
  }
});

test('Space jumps at once and the stick is not touched by the wait', () => {
  const st = createSteer();
  const c = st.steer({ ax: 1, ay: 0, buttons: BTN.X }, false, true, s);
  assert.ok(c.buttons & BTN.X);
  assert.equal(c.ax, 1);
  // Not the keyboard (gamepad, touch): up never jumps by itself.
  const g = createSteer();
  let n = 0;
  for (let i = 0; i < 10; i++) if (g.steer({ ax: 0, ay: -1, buttons: 0 }, true, false, s).buttons & BTN.X) n++;
  assert.equal(n, 0);
});
