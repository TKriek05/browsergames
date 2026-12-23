// The "Besturing" component (public/js/controls-panel.js) in a stand-in DOM:
// H toggles, typing ignores H, '?' (Shift) does nothing, Esc closes (but not
// the Esc that releases the mouse), the first-time flash happens once per
// game, aria-expanded follows, and closing gives the keyboard back to the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { createControlsOverlay, controlsBlock, controlsList, isToggleKey, markSeen } from '../public/js/controls-panel.js';

function setup(t, { seen = ['paintball', 'hide', 'brawl'], touch = false } = {}) {
  const dom = installFakeDom({ touch });
  dom.store.set('arcade:controlsSeen', JSON.stringify(Object.fromEntries(seen.map((id) => [id, 1]))));
  const made = [];
  const make = (id = 'paintball', opts) => {
    const c = createControlsOverlay(id, opts);
    if (c) made.push(c);
    return c;
  };
  t.after(() => {
    for (const c of made) c.destroy();
    dom.restore();
  });
  return { ...dom, make };
}
const expanded = (c) => c.button.getAttribute('aria-expanded');

test('only a plain H is the shortcut', () => {
  assert.equal(isToggleKey({ code: 'KeyH', key: 'h' }), true);
  assert.equal(isToggleKey({ code: 'KeyH', key: 'H', shiftKey: true }), false);
  assert.equal(isToggleKey({ code: 'Slash', key: '?', shiftKey: true }), false);
  assert.equal(isToggleKey({ code: 'KeyH', key: 'h', ctrlKey: true }), false);
});

test('H opens and closes the overlay; aria-expanded follows', (t) => {
  const s = setup(t);
  const c = s.make();
  assert.equal(c.isOpen(), false);
  assert.equal(expanded(c), 'false');
  const e = s.key({ code: 'KeyH', key: 'h' });
  assert.equal(c.isOpen(), true);
  assert.equal(expanded(c), 'true');
  assert.equal(e.defaultPrevented, true);
  s.key({ code: 'KeyH', key: 'h', repeat: true });
  assert.equal(c.isOpen(), true, 'holding H does not flicker');
  s.key({ code: 'KeyH', key: 'h' });
  assert.equal(c.isOpen(), false);
  assert.equal(expanded(c), 'false');
});

test('? (Shift + /) does not open it: Shift belongs to the game', (t) => {
  const s = setup(t);
  const c = s.make('hide');
  s.key({ code: 'Slash', key: '?', shiftKey: true });
  s.key({ code: 'KeyH', key: 'H', shiftKey: true });
  assert.equal(c.isOpen(), false);
});

test('typing in a text field or a dialog ignores H', (t) => {
  const s = setup(t);
  const c = s.make();
  const input = s.doc.createElement('input');
  s.key({ code: 'KeyH', key: 'h' }, input);
  const dialog = s.doc.createElement('dialog');
  const inDialog = s.doc.createElement('button');
  dialog.append(inDialog);
  s.key({ code: 'KeyH', key: 'h' }, inDialog);
  assert.equal(c.isOpen(), false);
});

test('Esc closes it, but not the Esc that released the mouse', (t) => {
  const s = setup(t);
  const c = s.make();
  c.open();
  // Mouse captured: this Esc is the browser's (it releases the mouse).
  s.doc.pointerLockElement = s.doc.body;
  s.key({ key: 'Escape', code: 'Escape' });
  assert.equal(c.isOpen(), true);
  // The lock ends with that Esc: an Esc right after it still is that one.
  s.doc.pointerLockElement = null;
  s.doc.dispatchEvent(new Event('pointerlockchange'));
  s.key({ key: 'Escape', code: 'Escape' });
  assert.equal(c.isOpen(), true);
  return new Promise((resolve) => setTimeout(() => {
    s.key({ key: 'Escape', code: 'Escape' });
    assert.equal(c.isOpen(), false, 'the second Esc closes');
    resolve();
  }, 300));
});

test('Esc does nothing while it is closed', (t) => {
  const s = setup(t);
  const c = s.make();
  const e = s.key({ key: 'Escape', code: 'Escape' });
  assert.equal(c.isOpen(), false);
  assert.equal(e.defaultPrevented, false);
});

test('the first-time flash happens once per game (controlsSeen)', (t) => {
  const s = setup(t, { seen: [] });
  const a = s.make('tanks');
  assert.equal(a.isOpen(), true);
  assert.ok(a.panel.classList.contains('is-flash'), 'flash lets clicks through (CSS)');
  assert.deepEqual(JSON.parse(s.store.get('arcade:controlsSeen')), { tanks: 1 });
  const b = s.make('tanks');
  assert.equal(b.isOpen(), false, 'second start: no flash');
  const other = s.make('kartrace');
  assert.equal(other.isOpen(), true, 'another game flashes once too');
  assert.deepEqual(JSON.parse(s.store.get('arcade:controlsSeen')), { tanks: 1, kartrace: 1 });
  // Opening by hand ends the flash state.
  a.close();
  a.open();
  assert.equal(a.panel.classList.contains('is-flash'), false);
});

test('markSeen survives broken storage values', (t) => {
  const s = setup(t);
  s.store.set('arcade:controlsSeen', '[1,2]');
  assert.equal(markSeen('tanks'), true);
  assert.equal(markSeen('tanks'), false);
  s.store.set('arcade:controlsSeen', '{not json');
  assert.equal(markSeen('tanks'), true);
});

test('closing gives the keyboard back to the game (Space must reach it again)', (t) => {
  const s = setup(t);
  let focused = 0;
  const c = s.make('paintball', { focusGame: () => { focused++; s.doc.activeElement = s.doc.body; } });
  // Keyboard user: Tab to the button, Enter opens, Enter again closes.
  c.button.focus();
  c.button.click();
  assert.equal(c.isOpen(), true);
  c.button.click();
  assert.equal(c.isOpen(), false);
  assert.equal(focused, 1);
  assert.equal(s.doc.activeElement, s.doc.body);
  // The × button.
  c.open();
  const close = c.panel.findAll('.ctl-overlay__close')[0];
  close.focus();
  close.click();
  assert.equal(c.isOpen(), false);
  assert.equal(focused, 2);
  // Closing with H while the focus is in the game: leave it there.
  c.open();
  s.key({ code: 'KeyH', key: 'h' });
  assert.equal(focused, 2);
});

test('a mouse press on the buttons does not take the focus', (t) => {
  const s = setup(t);
  const c = s.make();
  for (const btn of [c.button, c.panel.findAll('.ctl-overlay__close')[0]]) {
    const e = new Event('mousedown', { cancelable: true });
    btn.dispatchEvent(e);
    assert.equal(e.defaultPrevented, true);
  }
});

test('lobby block and list: lists, groups, touch only on touch screens', (t) => {
  const s = setup(t);
  assert.equal(controlsBlock('tictactoe'), null);
  const block = controlsBlock('brawl');
  assert.equal(block.getAttribute('data-game'), 'brawl');
  assert.ok(block.findAll('ul').length > 0, 'rows are a list');
  const titles = (el) => el.findAll('.ctl__title').map((x) => x.textContent);
  assert.ok(!titles(block).includes('Touch'));
  const onTouch = controlsList('brawl', { touch: true });
  assert.equal(titles(onTouch)[0], 'Touch', 'touch group first on a touch screen');
  assert.ok(s.doc.body);
});
