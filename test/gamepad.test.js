// Real controllers: button maps for every game (shared/gamepads.js) and the
// shared layer (public/js/core/gamepad.js) with a fake Gamepad API.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CATALOG } from '../shared/catalog.js';
import { getControls } from '../shared/controls.js';
import { BTN } from '../shared/messages.js';
import { GAMEPADS, GAMEPAD_MODES, PAD_BUTTONS, gamepadGroup, gamepadSpec, padKind, padLabel } from '../shared/gamepads.js';
import { Gamepads, PadReader, deadzone } from '../public/js/core/gamepad.js';

const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
let plugged = [];
let reduced = false;
const rumbles = [];

function fake(index = 0, { id = XBOX, mapping = 'standard' } = {}) {
  const p = {
    index, id, mapping, connected: true, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    vibrationActuator: { playEffect: (type, o) => { rumbles.push([index, type, o.duration]); return Promise.resolve(); } },
    down(...names) { for (const n of names) p.buttons[PAD_BUTTONS[n]] = { pressed: true, value: 1 }; return p; },
    up(...names) { for (const n of names) p.buttons[PAD_BUTTONS[n]] = { pressed: false, value: 0 }; return p; },
  };
  return p;
}
const store = () => {
  const m = new Map();
  return { get: (k, d) => (m.has(k) ? m.get(k) : d), set: (k, v) => m.set(k, v) };
};
const make = () => new Gamepads({ store: store() });

Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [...plugged, null] } });
globalThis.window = { isSecureContext: true, matchMedia: () => ({ matches: reduced }) };
beforeEach(() => {
  plugged = [];
  reduced = false;
  rumbles.length = 0;
  window.isSecureContext = true;
});

test('every game in the catalog has a gamepad map and a controller group in its controls', () => {
  for (const g of Object.values(CATALOG).filter((x) => x.available)) {
    const spec = gamepadSpec(g.id);
    assert.ok(spec, `${g.id}: no entry in GAMEPADS`);
    assert.ok(GAMEPAD_MODES.includes(spec.mode), `${g.id}: ${spec.mode}`);
    const groups = getControls(g.id)?.groups.filter((x) => x.device === 'pad') ?? [];
    assert.equal(groups.length, 1, `${g.id}: one controller group`);
    assert.deepEqual(groups[0], gamepadGroup(g.id));
    const keys = groups[0].rows.flatMap((r) => r.keys.flat());
    assert.ok(keys.includes('Start') && keys.includes('Select'), `${g.id}: menu and list`);
  }
  for (const id of Object.keys(GAMEPADS)) assert.ok(CATALOG[id]?.available, `${id} is not in the catalog`);
});

test('maps only use known buttons, one job per button, and leave Start and Select alone', () => {
  for (const [id, spec] of Object.entries(GAMEPADS)) {
    const used = new Set();
    for (const r of spec.rows) {
      if (!r.bit && !r.action && !r.dir) continue;
      for (const name of r.on) {
        if (PAD_BUTTONS[name] === undefined) continue; // a stick
        assert.ok(!['Start', 'Select'].includes(name), `${id}: ${name} belongs to the menu`);
        assert.ok(!used.has(name), `${id}: ${name} does two things`);
        used.add(name);
      }
    }
  }
});

test('only the shared layer reads the Gamepad API', () => {
  const files = readdirSync('public', { recursive: true }).filter((f) => f.endsWith('.js') && !f.startsWith('vendor'));
  const hits = files.filter((f) => /navigator\.getGamepads/.test(readFileSync(`public/${f}`, 'utf8').replace(/\/\/.*$/gm, '')));
  assert.deepEqual(hits, ['js/core/gamepad.js']);
});

test('button names follow the make of the controller', () => {
  assert.equal(padKind(XBOX), 'xbox');
  assert.equal(padKind('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'playstation');
  assert.equal(padLabel('A', 'xbox').text, 'A');
  assert.notEqual(padLabel('A', 'playstation').text, 'A');
  assert.ok(padLabel('A', 'playstation').spoken.length > 1, 'a symbol has a spoken name');
});

test('dead zone: nothing near the middle, no jump at the edge, full at the rim, direction kept', () => {
  const o = { x: 0, y: 0 };
  deadzone(0.1, 0.1, 0.18, o);
  assert.deepEqual(o, { x: 0, y: 0 });
  deadzone(0.19, 0, 0.18, o);
  assert.ok(o.x > 0 && o.x < 0.05);
  deadzone(0.97, 0, 0.18, o);
  assert.equal(o.x, 1);
  deadzone(0.5, -0.5, 0.18, o);
  assert.ok(Math.abs(o.x + o.y) < 1e-12 && o.x > 0);
  deadzone(1, 1, 0.18, o);
  assert.ok(Math.hypot(o.x, o.y) <= 1 + 1e-12);
});

test('Kart: triggers and buttons give the same bits as the keys', () => {
  plugged = [fake()];
  const pads = make();
  const r = new PadReader(gamepadSpec('kartrace'), pads);
  plugged[0].down('RT');
  assert.ok(r.sample().buttons & BTN.A, 'RT = gas');
  plugged[0].up('RT');
  assert.equal(r.sample().buttons, 0);
  plugged[0].axes = [-1, -1, 0, 0];
  const s = r.sample();
  assert.ok(s.ax < -0.5, 'steers');
  assert.equal(s.ay, 0, 'the stick does not brake');
});

test('a tap between two ticks is seen exactly once', () => {
  plugged = [fake()];
  const pads = make();
  const r = new PadReader(gamepadSpec('paintball'), pads);
  plugged[0].down('RT');
  pads.poll();
  plugged[0].up('RT');
  pads.poll();
  assert.ok(r.sample().buttons & BTN.A);
  assert.equal(r.sample().buttons, 0);
});

test('hot-plug: coming and going, everything lets go, held on connect is no press', () => {
  const pads = make();
  const changes = [];
  pads.onChange((p) => changes.push(p.connected));
  const r = new PadReader(gamepadSpec('duel'), pads);
  assert.equal(r.sample().active, false);
  plugged = [fake().down('A')];
  pads.poll();
  assert.equal(pads.connected, true);
  assert.equal(r.went('A'), false);
  plugged[0].down('LT');
  assert.ok(r.sample().buttons);
  plugged = [];
  const s = r.sample();
  assert.deepEqual([s.buttons, s.ax, s.active, pads.connected], [0, 0, false, false]);
  assert.deepEqual(changes, [true, false]);
});

test('two controllers: the last one used, or the one you chose', () => {
  plugged = [fake(0), fake(1)];
  const pads = make();
  pads.poll();
  assert.equal(pads.index, 0);
  plugged[1].down('A');
  pads.poll();
  assert.equal(pads.index, 1);
  plugged[1].up('A');
  pads.poll();
  assert.equal(pads.index, 1, 'stays');
  pads.choose(0);
  plugged[1].down('B');
  pads.poll();
  assert.equal(pads.index, 0);
  assert.equal(pads.raw, 0);
});

test('a menu keeps the controller from the game; held buttons count after letting go', () => {
  plugged = [fake()];
  const pads = make();
  const r = new PadReader(gamepadSpec('paintball'), pads);
  pads.capture(true);
  plugged[0].down('A');
  assert.equal(r.sample().buttons, 0);
  pads.capture(false);
  assert.equal(r.sample().buttons, 0, 'still held from the menu');
  plugged[0].up('A');
  r.sample();
  plugged[0].down('A');
  assert.notEqual(r.sample().buttons, 0);
  // And the press that started the game is no shot.
  const next = new PadReader(gamepadSpec('paintball'), pads);
  assert.equal(next.sample().buttons, 0);
});

test('unknown layout: axes that rest at -1 (triggers) do not turn you', () => {
  plugged = [fake(0, { id: 'USB Gamepad', mapping: '' })];
  plugged[0].axes = [0, 0, -1, -1];
  const pads = make();
  pads.poll();
  assert.deepEqual([pads.rx, pads.ry], [0, 0]);
  plugged[0].axes = [0, 0, 0, 0];
  pads.poll();
  plugged[0].axes = [0, 0, 1, 0];
  pads.poll();
  assert.equal(pads.rx, 1);
});

test('vibration: only for the player who uses it, off with the setting or reduced motion', () => {
  plugged = [fake()];
  const pads = make();
  pads.poll();
  assert.equal(pads.rumble('hit'), false, 'not used yet');
  plugged[0].down('A');
  pads.poll();
  assert.equal(pads.rumble('hit'), true);
  assert.equal(pads.rumble('nope'), false);
  reduced = true;
  assert.equal(pads.rumble('hit'), false);
  reduced = false;
  pads.set('rumble', false);
  assert.equal(pads.rumble('hit'), false);
  assert.equal(rumbles.length, 1);
});

test('no secure context: no controller, no errors', () => {
  window.isSecureContext = false;
  plugged = [fake()];
  const pads = make();
  pads.poll();
  assert.deepEqual([pads.supported, pads.connected], [false, false]);
});

test('settings from storage are checked', () => {
  const s = store();
  s.set('gamepad', { dead: 'constructor', sens: 7, rumble: 'yes' });
  assert.deepEqual(new Gamepads({ store: s }).settings, { dead: 'normal', sens: 'normal', rumble: true });
});

// --- The phone as remote control in the lobby (setRemote) ----------------------
import { PAD_STALE_MS } from '../shared/constants.js';
import { REMOTE_INDEX } from '../public/js/core/gamepad.js';

function withClock(fn) {
  const real = performance.now;
  let t = 1000;
  performance.now = () => t;
  try {
    fn((ms) => { t += ms; });
  } finally {
    performance.now = real;
  }
}

test('phone remote: one more controller; cross = d-pad, OK/Terug/Menu = A/B/Start', () => withClock((wait) => {
  const pads = make();
  const sink = pads.sink();
  const changes = [];
  pads.onChange((p) => changes.push([p.connected, p.remote]));
  pads.setRemote(BTN.A, 0, 0); // its first packet is a press (a quick tap right after a game)
  assert.deepEqual([pads.connected, pads.remote, pads.index, pads.name], [true, true, REMOTE_INDEX, 'Telefoon']);
  assert.equal(sink.tapped, 1 << PAD_BUTTONS.A);
  sink.tapped = 0;
  assert.deepEqual(pads.list(), [], 'never in the list of real controllers (settings, vibration)');
  pads.setRemote(0, 1, 0);
  assert.equal(pads.raw, 1 << PAD_BUTTONS.Right);
  sink.tapped = 0;
  pads.setRemote(BTN.A | BTN.B | BTN.START, 0, -1);
  assert.equal(sink.tapped, (1 << PAD_BUTTONS.A) | (1 << PAD_BUTTONS.B) | (1 << PAD_BUTTONS.Start) | (1 << PAD_BUTTONS.Up));
  assert.equal(pads.rumble('hit'), false);
  // Silence: the phone is gone after PAD_STALE_MS, nothing stays held.
  wait(PAD_STALE_MS + 1);
  pads.poll();
  assert.deepEqual([pads.connected, pads.raw], [false, 0]);
  pads.setRemote(0, 0, 0);
  pads.clearRemote();
  assert.equal(pads.connected, false);
  assert.deepEqual(changes, [[true, true], [false, false], [true, true], [false, false]]);
}));

test('phone remote and a real controller: whoever pressed last drives, also past a chosen controller', () => withClock(() => {
  plugged = [fake(0)];
  const pads = make();
  pads.poll();
  pads.choose(0);
  pads.setRemote(0, 0, 0);
  assert.equal(pads.index, 0, 'a silent phone takes nothing over');
  pads.setRemote(BTN.A, 0, 0);
  assert.equal(pads.remote, true);
  pads.setRemote(0, 0, 0);
  assert.equal(pads.remote, true, 'stays');
  plugged[0].down('B');
  pads.poll();
  assert.deepEqual([pads.index, pads.remote], [0, false]);
}));

test('a splitscreen instance (accept) never sees the phone remote', () => withClock(() => {
  const pads = new Gamepads({ store: store(), accept: (i) => i === 0 });
  pads.setRemote(BTN.A, 1, 0);
  assert.equal(pads.connected, false);
}));
