// Games that read the controller themselves (ctx.gamepad): Raak de Roos,
// Knalkanon and Quizkoorts, with a real PadReader on a fake Gamepad.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { PAD_BUTTONS, gamepadSpec } from '../shared/gamepads.js';
import { Gamepads, PadReader } from '../public/js/core/gamepad.js';

const dom = installFakeDom();
test.after(() => dom.restore());
window.isSecureContext = true;
let pad = null;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });

const noopCtx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
const session = { me: 'p1', room: { players: [{ id: 'p1', name: 'Ik', color: 0 }] } };

async function mount(id, state) {
  pad = {
    index: 0, id: 'Xbox (STANDARD GAMEPAD)', mapping: 'standard', connected: true, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  };
  const pads = new Gamepads({ store: { get: (k, d) => d, set() {} } });
  pads.poll();
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { style: {}, width: 960, height: 540 });
  const sent = [];
  const { createGame } = await import(`../public/games/${id}/client.js`);
  const game = createGame();
  game.mount(
    { canvas, ctx: noopCtx, width: 960, height: 540, glCanvas: null, toLogical: (x, y) => ({ x, y }) },
    { send: (t, m) => sent.push(m.data) },
    { session, sfx: { play() {} }, side: document.createElement('aside'), reducedMotion: true, gamepad: new PadReader(gamepadSpec(id), pads) },
  );
  game.onSnapshot({ state });
  const run = (n = 1) => { for (let i = 0; i < n; i++) game.update(1 / 60); };
  const set = (name, on) => { pad.buttons[PAD_BUTTONS[name]] = { pressed: on, value: on ? 1 : 0 }; };
  return { game, sent, pads, run, set };
}

const RANGE = { phase: 'shoot', end: 1, ends: 3, distance: 30, t: 0, left: 30, wind: 0, archers: [{ id: 'p1', lane: 0, left: 3, score: 0 }] };

test('Raak de Roos: hold and let go shoots; B, a menu or a lost controller does not', async () => {
  for (const how of ['release', 'B', 'menu', 'unplug']) {
    const t = await mount('archery', RANGE);
    t.run(60);
    t.set('RT', true);
    t.run(120);
    if (how === 'B') t.set('B', true);
    if (how === 'menu') t.pads.capture(true);
    if (how === 'unplug') pad = null;
    t.run(3);
    if (pad) t.set('RT', false);
    t.run(10);
    assert.equal(t.sent.length, how === 'release' ? 1 : 0, how);
    t.game.unmount();
  }
});

test('Knalkanon: stick aims, X changes the weapon, A fires once', async () => {
  const t = await mount('artillery', {
    phase: 'aim', turn: 'p1', theme: 'gras', wind: 0, round: 1, rounds: 3, left: 30, terrain: new Array(720).fill(100),
    cannons: [{ id: 'p1', x: 100, y: 100, angle: 45, power: 50, hp: 100, weapon: 0, ammo: [-1, 2, 1], alive: true }],
  });
  pad.axes = [-1, 0, 0, 0];
  t.run(30);
  pad.axes = [0, -1, 0, 0];
  t.run(30);
  pad.axes = [0, 0, 0, 0];
  t.set('X', true);
  t.run(5);
  t.set('X', false);
  t.set('A', true);
  t.run(20);
  const fired = t.sent.filter((d) => d.type === 'fire');
  assert.equal(fired.length, 1);
  assert.ok(fired[0].angle > 45 && fired[0].power > 50, JSON.stringify(fired[0]));
  assert.equal(fired[0].weapon, 1);
  t.game.unmount();
});
