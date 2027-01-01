// Moving the focus with a controller (public/js/gamepad-nav.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextTarget, createRepeater, createGamepadNav } from '../public/js/gamepad-nav.js';
import { PAD_BUTTONS } from '../shared/gamepads.js';
import { installFakeDom } from './fake-dom.js';

const r = (x, y, w = 100, h = 40) => ({ x, y, w, h });
const bit = (n) => 1 << PAD_BUTTONS[n];

test('nextTarget: the neighbour in a grid, nothing past the edge', () => {
  const grid = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) grid.push(r(x * 120, y * 60));
  const from = grid[4];
  assert.equal(nextTarget(from, grid, 1, 0), 5);
  assert.equal(nextTarget(from, grid, -1, 0), 3);
  assert.equal(nextTarget(from, grid, 0, 1), 7);
  assert.equal(nextTarget(from, grid, 0, -1), 1);
  assert.equal(nextTarget(grid[2], grid, 1, 0), -1);
});

test('nextTarget: down reaches a button that is not straight below', () => {
  assert.equal(nextTarget(r(0, 0), [r(400, 100), r(150, 100)], 0, 1), 1);
});

test('repeater: one step, then repeating while held; a fresh d-pad press always steps', () => {
  const rep = createRepeater();
  assert.equal(rep.step(0, 0, 0, bit('Down')).dy, 1);
  assert.equal(rep.step(100, 0, 0, bit('Down')).dy, 0);
  assert.equal(rep.step(400, 0, 0, bit('Down')).dy, 1);
  assert.equal(rep.step(420, 0, 0, bit('Down')).dy, 0);
  assert.equal(rep.step(430, 0, 0, 0).dy, 0);
  assert.equal(rep.step(440, 0.3, 0, 0).dx, 0, 'a drifting stick is no step');
  assert.equal(rep.step(450, 0, 1, 0).dy, 1);
  assert.equal(rep.step(460, 0, 0, bit('Down'), bit('Down')).dy, 1);
});

// The router with a page of buttons that never move.
function setup(options = {}) {
  const dom = installFakeDom();
  const frames = [];
  const old = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  globalThis.requestAnimationFrame = (f) => frames.push(f);
  globalThis.cancelAnimationFrame = () => {};
  const root = document.createElement('main');
  const add = (tag, y, type, { offLimits = false } = {}) => {
    const el = document.createElement(tag);
    if (type) el.type = type;
    el.options = [];
    el.isConnected = true;
    el.clicks = 0;
    el.addEventListener('click', () => el.clicks++);
    el.getBoundingClientRect = () => ({ left: 0, top: y, width: 100, height: 40 });
    el.getClientRects = () => [1];
    el.scrollIntoView = () => {};
    el.closest = (sel) => (offLimits && sel === '[data-pad="no"]' ? el : null);
    el.matches = () => false;
    root.append(el);
    return el;
  };
  root.querySelectorAll = () => root.childNodes;
  root.querySelector = () => null;
  document.querySelectorAll = () => [];
  document.querySelector = () => null;
  document.getElementById = () => root;
  document.body.dataset.view = 'lobby';
  const sink = { tapped: 0 };
  const pads = {
    connected: true, remote: false, raw: 0, lx: 0, ly: 0, rx: 0, ry: 0, name: 'x', kind: 'xbox', captured: false,
    sink: () => sink, dropSink() {}, poll() {}, onChange: () => () => {}, usedWithin: () => false,
    capture(on) { pads.captured = on; },
  };
  const calls = [];
  const host = { padScope: () => null, padSystem: () => false, onGamepad: (went) => calls.push(went) };
  const focused = [];
  const nav = createGamepadNav({ host, overlay: { hidden: true }, pads, onFocus: (el, remote) => focused.push([el, remote]), ...options });
  let now = 0;
  const frame = () => frames.splice(0).forEach((f) => f((now += 16)));
  const tap = (name) => {
    sink.tapped = pads.raw = bit(name);
    frame();
    pads.raw = 0;
    frame();
  };
  return { add, tap, frame, pads, sink, calls, focused, done() {
    nav.destroy();
    [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = old;
    dom.restore();
  } };
}

test('d-pad walks the buttons and A presses the one with the focus', () => {
  const t = setup();
  const a = t.add('button', 0);
  const b = t.add('button', 60);
  a.focus();
  t.frame();
  assert.equal(t.pads.captured, true, 'the lobby has the controller, not a game');
  t.tap('Down');
  assert.equal(document.activeElement, b);
  t.tap('A');
  assert.deepEqual([a.clicks, b.clicks], [0, 1]);
  t.done();
});

test('typing in a text field: the stick does not take the focus, the d-pad does', () => {
  const t = setup();
  const field = t.add('input', 0, 'text');
  const b = t.add('button', 60);
  field.focus();
  t.frame();
  t.pads.ly = 1;
  t.frame();
  assert.equal(document.activeElement, field);
  t.pads.ly = 0;
  t.frame();
  t.tap('Down');
  assert.equal(document.activeElement, b);
  t.done();
});

test('in a game without a menu everything goes to the game', () => {
  const t = setup();
  const a = t.add('button', 0);
  a.focus();
  document.body.dataset.view = 'game';
  t.frame();
  assert.equal(t.pads.captured, false);
  t.tap('A');
  assert.equal(a.clicks, 0);
  assert.ok(t.calls.includes(bit('A')));
  t.done();
});

test('"press a button" for a controller: that press does not click the focused button', () => {
  let waiting = true;
  const t = setup({ busy: () => waiting });
  const b = t.add('button', 0);
  b.focus();
  t.frame();
  // The page sees the press first …
  t.sink.tapped = t.pads.raw = bit('A');
  t.frame();
  // … then the lobby takes it and stops waiting, with A still held.
  waiting = false;
  t.frame();
  t.pads.raw = 0;
  t.frame();
  assert.equal(b.clicks, 0);
  t.tap('A');
  assert.equal(b.clicks, 1, 'the next press counts again');
  // The lobby was first and A was let go within one frame.
  waiting = true;
  t.frame();
  waiting = false;
  t.sink.tapped = bit('A');
  t.frame();
  assert.equal(b.clicks, 1);
  t.done();
});

test('the nav of a splitscreen pane: only its game, silent while a menu is open', () => {
  let menu = false;
  const t = setup({ pane: { blocked: () => menu } });
  const b = t.add('button', 0);
  b.focus();
  t.tap('A');
  assert.deepEqual([b.clicks, t.calls.length, t.pads.captured], [0, 0, true], 'the lobby is not its business');
  document.body.dataset.view = 'game';
  t.frame();
  t.tap('A');
  assert.ok(t.calls.includes(bit('A')));
  assert.equal(t.pads.captured, false);
  menu = true;
  t.calls.length = 0;
  t.tap('A');
  assert.deepEqual([b.clicks, t.calls.length, t.pads.captured], [0, 0, true]);
  t.done();
});

test('phone remote: never reaches [data-pad="no"] (kick, leave, pairing), a real controller does', () => {
  const t = setup();
  const a = t.add('button', 0);
  const kick = t.add('button', 60, null, { offLimits: true });
  const c = t.add('button', 120);
  a.focus();
  t.pads.remote = true;
  t.frame();
  t.tap('Down');
  assert.equal(document.activeElement, c, 'skips the button out of reach');
  assert.deepEqual(t.focused.at(-1), [c, true]);
  // The focus was left on it by the mouse: OK from the phone does not press it.
  kick.focus();
  t.tap('A');
  assert.equal(kick.clicks, 0);
  assert.notEqual(document.activeElement, kick);
  // A real controller in the same place does reach it.
  t.pads.remote = false;
  a.focus();
  t.tap('Down');
  assert.equal(document.activeElement, kick);
  t.tap('A');
  assert.equal(kick.clicks, 1);
  t.done();
});
