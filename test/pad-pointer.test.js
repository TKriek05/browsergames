// The virtual pointer on the laptop (public/js/pad-pointer.js): the phone
// trackpad moves an arrow and clicks, only inside the game area.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVirtualPointer, VPOINTER_ID } from '../public/js/pad-pointer.js';
import { BTN } from '../shared/messages.js';
import { PAD_STALE_MS } from '../shared/constants.js';

const DELTA = 2;
const CANCEL = 3;

class FakeEvent {
  constructor(type, init) {
    Object.assign(this, init);
    this.type = type;
  }
}

function el(name, { tag = 'DIV', field = false } = {}) {
  return {
    name, tagName: tag, events: [], children: [], parent: null,
    classList: { add() {}, remove() {} }, dataset: {}, style: {}, hidden: false,
    setAttribute() {}, append(c) { c.parent = this; this.children.push(c); }, remove() {},
    contains(o) { for (let n = o; n; n = n.parent) if (n === this) return true; return false; },
    closest(sel) { return field && sel.includes('input') ? this : null; },
    dispatchEvent(e) { this.events.push(e); return true; },
  };
}

// Game area 0..400 × 0..300: a canvas on the left, a side panel with a button
// and an input field on the right; the HUD is outside the area.
function setup() {
  const root = el('root');
  const area = el('area');
  const canvas = el('canvas', { tag: 'CANVAS' });
  const button = el('button', { tag: 'BUTTON' });
  const field = el('field', { tag: 'INPUT', field: true });
  const hud = el('hud');
  root.append(area);
  root.append(hud);
  area.append(canvas);
  area.append(button);
  area.append(field);
  area.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 });
  const doc = {
    createElement: () => el('arrow'),
    elementFromPoint: (x, y) => (y < 0 ? hud : x < 300 ? canvas : y < 150 ? button : field),
  };
  const win = { PointerEvent: FakeEvent, MouseEvent: FakeEvent, performance: { now: () => 0 } };
  const vp = createVirtualPointer(area, { root, doc, win });
  return { vp, canvas, button, field, hud, doc };
}

const HOVER = new Set(['pointerover', 'pointerenter', 'pointerout', 'pointerleave']);
const types = (target) => target.events.map((e) => e.type).filter((t) => !HOVER.has(t));
const plain = (target) => target.events.filter((e) => !HOVER.has(e.type));
const hovers = (target) => target.events.map((e) => e.type).filter((t) => HOVER.has(t));
const state = (buttons, rx = 0, ry = 0) => ({ buttons, ax: 0, ay: 0, mode: rx || ry ? DELTA : 0, rx, ry });

test('starts in the middle, moves with the trackpad and stays inside the game area', () => {
  const { vp, canvas } = setup();
  vp.feed(state(0, 10, 0));
  assert.deepEqual([vp.x, vp.y], [200 + 16, 150]);
  assert.deepEqual(types(canvas), ['pointermove']);
  const e = plain(canvas)[0];
  assert.equal(e.pointerId, VPOINTER_ID);
  assert.equal(e.pointerType, 'mouse');
  assert.equal(e.movementX, 16);
  for (let i = 0; i < 20; i++) vp.feed(state(0, -127, -127));
  assert.deepEqual([vp.x, vp.y], [0, 0], 'clamped to the area');
  for (let i = 0; i < 20; i++) vp.feed(state(0, 127, 127));
  assert.deepEqual([vp.x, vp.y], [399, 299]);
  vp.destroy();
});

test('a tap is down, up and click where the arrow is', () => {
  const { vp, canvas } = setup();
  vp.feed(state(BTN.A));
  vp.feed(state(0));
  assert.deepEqual(types(canvas), ['pointerdown', 'pointerup', 'click']);
  assert.equal(plain(canvas)[0].button, 0);
  assert.equal(plain(canvas)[0].buttons, 1);
  assert.equal(plain(canvas)[0].clientX, 200);
  vp.destroy();
});

test('holding the button and moving is a drag: every event to where it went down', () => {
  const { vp, canvas, button } = setup();
  vp.feed(state(BTN.A));
  vp.feed(state(BTN.A, 80, 0)); // now over the side panel button
  vp.feed(state(0));
  assert.deepEqual(types(canvas), ['pointerdown', 'pointermove', 'pointerup']);
  assert.equal(plain(canvas)[1].buttons, 1);
  assert.deepEqual(types(button), [], 'no click on another element after a drag');
  vp.destroy();
});

test('a long press is a right click (contextmenu)', () => {
  const { vp, canvas } = setup();
  vp.feed(state(BTN.B));
  vp.feed(state(0));
  assert.deepEqual(types(canvas), ['pointerdown', 'contextmenu', 'pointerup']);
  assert.equal(plain(canvas)[0].button, 2);
  vp.destroy();
});

test('buttons in the game area can be clicked, form fields never', () => {
  const { vp, button, field } = setup();
  vp.feed(state(0, 70, -40)); // over the button
  vp.feed(state(BTN.A));
  vp.feed(state(0));
  assert.deepEqual(types(button), ['pointermove', 'pointerdown', 'pointerup', 'click']);
  vp.feed(state(0, 0, 60)); // over the input field
  vp.feed(state(BTN.A));
  vp.feed(state(0));
  assert.deepEqual(types(field), [], 'no events to a form field (no focus theft)');
  vp.destroy();
});

test('reset (phone gone) cancels: no pointerup, no click', () => {
  const { vp, canvas } = setup();
  vp.feed(state(BTN.A));
  assert.equal(vp.pressed, true);
  vp.reset();
  assert.equal(vp.pressed, false);
  assert.deepEqual(types(canvas), ['pointerdown', 'pointercancel']);
  vp.feed(state(0));
  assert.deepEqual(types(canvas), ['pointerdown', 'pointercancel'], 'nothing after the reset');
  vp.destroy();
});

test('a held button is let go when the phone goes quiet', async () => {
  const { vp, canvas } = setup();
  vp.feed(state(BTN.A));
  await new Promise((r) => setTimeout(r, PAD_STALE_MS + 50));
  assert.equal(vp.pressed, false);
  assert.deepEqual(types(canvas), ['pointerdown', 'pointercancel']);
  vp.destroy();
});

test('host actions marked data-pad="no" are out of reach', () => {
  const { vp, button } = setup();
  button.closest = (sel) => (sel.includes('[data-pad="no"]') ? button : null);
  vp.feed(state(0, 70, -40));
  vp.feed(state(BTN.A));
  vp.feed(state(0));
  assert.deepEqual(types(button), []);
  vp.destroy();
});

test('PAD_MODE.CANCEL (phone locked, touch cancelled) cancels a press: no pointerup, no click', () => {
  const { vp, canvas } = setup();
  vp.feed(state(BTN.A));
  vp.feed({ buttons: 0, ax: 0, ay: 0, mode: CANCEL, rx: 0, ry: 0 });
  assert.deepEqual(types(canvas), ['pointerdown', 'pointercancel']);
  vp.destroy();
});

test('after a reset a button still held counts again only after it was let go', () => {
  const { vp, canvas } = setup();
  vp.feed(state(BTN.A));
  vp.reset(); // wifi hiccup: stale
  vp.feed(state(BTN.A)); // the same press, still held
  vp.feed(state(0));
  assert.deepEqual(types(canvas), ['pointerdown', 'pointercancel'], 'no second press, no click');
  vp.feed(state(BTN.A));
  vp.feed(state(0));
  assert.deepEqual(types(canvas).slice(2), ['pointerdown', 'pointerup', 'click'], 'a new press works');
  vp.destroy();
});

test('hover moves like a mouse: leave the old element, enter the new one, and leave on reset', () => {
  const { vp, canvas, button } = setup();
  vp.feed(state(0, 5, 0));
  assert.deepEqual(hovers(canvas), ['pointerover', 'pointerenter']);
  vp.feed(state(0, 70, -40)); // to the side panel button
  assert.deepEqual(hovers(canvas), ['pointerover', 'pointerenter', 'pointerout', 'pointerleave']);
  assert.deepEqual(hovers(button), ['pointerover', 'pointerenter']);
  assert.equal(button.events.find((e) => e.type === 'pointerleave'), undefined);
  vp.reset();
  assert.deepEqual(hovers(button), ['pointerover', 'pointerenter', 'pointerout', 'pointerleave'], 'the floating disc goes away');
  const leave = button.events.find((e) => e.type === 'pointerleave');
  assert.equal(leave.bubbles, false);
  vp.destroy();
});

// A tiny selector matcher (tag, [attr], [attr="v"], :disabled, comma lists),
// so the test checks what the pointer really skips, not the selector text.
function matches(node, sel) {
  return sel.split(',').map((x) => x.trim()).some((one) => {
    const m = /^([a-z]*)(?:\[([a-z-]+)(?:="([^"]*)")?\])?(:disabled)?$/i.exec(one);
    if (!m) throw new Error(`selector not understood by the test: ${one}`);
    const [, tag, attr, val, dis] = m;
    if (tag && node.tagName !== tag.toUpperCase()) return false;
    if (attr && (val === undefined ? !(attr in node.attrs) : node.attrs[attr] !== val)) return false;
    if (dis && !node.disabled) return false;
    return !!(tag || attr || dis);
  });
}

test('the pointer never acts on form fields, labels, links, disabled or data-pad="no" (each part)', () => {
  const cases = [
    ['input', 'INPUT', {}], ['textarea', 'TEXTAREA', {}], ['select', 'SELECT', {}], ['label', 'LABEL', {}],
    ['link', 'A', { href: '#' }], ['contenteditable', 'DIV', { contenteditable: '' }],
    ['disabled button', 'BUTTON', {}, true], ['aria-disabled', 'BUTTON', { 'aria-disabled': 'true' }],
    ['host action', 'BUTTON', { 'data-pad': 'no' }],
    // Inside one of them counts too (a span in a label).
    ['span in a data-pad="no" button', 'SPAN', {}, false, { 'data-pad': 'no' }],
  ];
  for (const [name, tag, attrs, disabled = false, parentAttrs = null] of cases) {
    const { vp, canvas, doc } = setup();
    const area = canvas.parent;
    const target = el(name, { tag });
    target.attrs = attrs;
    target.disabled = disabled;
    let parent = area;
    if (parentAttrs) {
      parent = el('wrap', { tag: 'BUTTON' });
      parent.attrs = parentAttrs;
      area.append(parent);
    }
    parent.append(target);
    for (const n of [target, parent, canvas]) {
      n.attrs ??= {};
      n.closest = function closest(sel) {
        for (let x = this; x && x !== area; x = x.parent) if (matches({ attrs: {}, ...x }, sel)) return x;
        return null;
      };
    }
    doc.elementFromPoint = () => target;
    vp.feed(state(0, 5, 0));
    vp.feed(state(BTN.A));
    vp.feed(state(0));
    vp.feed(state(BTN.B));
    vp.feed(state(0));
    assert.deepEqual(target.events.map((e) => e.type), [], `${name}: got events`);
    assert.deepEqual(parent === area ? [] : parent.events.map((e) => e.type), [], `${name}: parent got events`);
    vp.destroy();
  }
  // And a plain button in the game area does get them (the test can tell).
  const { vp, canvas, doc } = setup();
  const ok = el('ok', { tag: 'BUTTON' });
  ok.attrs = {};
  canvas.parent.append(ok);
  ok.closest = function closest(sel) { return matches(this, sel) ? this : null; };
  doc.elementFromPoint = () => ok;
  vp.feed(state(BTN.A));
  vp.feed(state(0));
  assert.deepEqual(types(ok), ['pointerdown', 'pointerup', 'click']);
  vp.destroy();
});
