// Mouse controls shared by Spetterveld and Verstoppertje: clicks, drags and
// pointer lock, with a tiny stand-in for the DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createControls } from '../public/games/paintball/controls.js';

function setup(t, lock) {
  const canvas = new EventTarget();
  const doc = new EventTarget();
  const win = new EventTarget();
  const old = { document: globalThis.document, window: globalThis.window };
  Object.assign(globalThis, { document: doc, window: win });
  doc.pointerLockElement = null;
  doc.exitPointerLock = () => { doc.pointerLockElement = null; };
  const env = { asked: 0, lock };
  canvas.requestPointerLock = () => {
    env.asked++;
    return env.lock === 'refuse' ? Promise.reject(new Error('refused')) : Promise.resolve();
  };
  const c = createControls(canvas, false);
  t.after(() => {
    c.destroy();
    Object.assign(globalThis, old);
  });
  const fire = (target, type, props = {}) => target.dispatchEvent(Object.assign(new Event(type), { button: 0, buttons: 0, pointerType: 'mouse', pointerId: 1, movementX: 0, movementY: 0, ...props }));
  return {
    c, env,
    down: (p) => fire(canvas, 'pointerdown', { buttons: 1, ...p }),
    move: (x, y) => fire(win, 'pointermove', { buttons: 1, movementX: x, movementY: y }),
    up: (p) => fire(win, 'pointerup', p),
    cancel: () => fire(win, 'pointercancel'),
    click: async () => {
      fire(canvas, 'click');
      await new Promise((r) => setImmediate(r)); // let a refusal arrive
    },
    setLocked(on) {
      doc.pointerLockElement = on ? canvas : null;
      fire(doc, 'pointerlockchange');
    },
  };
}

test('the click that asks for pointer lock is not a click in the game', async (t) => {
  const s = setup(t, 'allow');
  s.down();
  s.up();
  await s.click();
  assert.equal(s.env.asked, 1);
  assert.equal(s.c.takeClick(), false);
  assert.equal(s.c.lockFailed, false);
});

test('locked: a tap shorter than a tick counts, once', (t) => {
  const s = setup(t, 'allow');
  s.setLocked(true);
  s.down();
  s.up();
  assert.equal(s.c.mouseFire, false, 'already released');
  assert.equal(s.c.takeClick(), true);
  assert.equal(s.c.takeClick(), false);
  s.down({ button: 2 });
  assert.equal(s.c.takeClick(), false, 'only the left button');
});

test('without pointer lock: dragging looks around, a click in place counts', async (t) => {
  const s = setup(t, 'refuse');
  s.down();
  s.up();
  await s.click();
  assert.equal(s.c.lockFailed, true);
  assert.equal(s.c.takeClick(), false);
  s.down();
  s.move(30, 4);
  s.up();
  assert.ok(s.c.take() > 0, 'looked around');
  assert.equal(s.c.takeClick(), false, 'a drag is not a click');
  s.down();
  s.move(2, 1);
  assert.equal(s.c.takeClick(), false, 'not before the release');
  s.up();
  assert.equal(s.c.takeClick(), true);
  s.down();
  s.cancel();
  assert.equal(s.c.takeClick(), false, 'cancelled');
});

test('holding the button keeps firing (Spetterveld), also without pointer lock', async (t) => {
  const s = setup(t, 'refuse');
  await s.click();
  s.down();
  assert.equal(s.c.mouseFire, true);
  s.up();
  assert.equal(s.c.mouseFire, false);
});

test('a refusal right after Esc does not switch pointer lock off for good', async (t) => {
  const s = setup(t, 'allow');
  await s.click();
  s.setLocked(true);
  s.down();
  s.setLocked(false); // Esc
  assert.equal(s.c.mouseFire, false);
  s.env.lock = 'refuse';
  await s.click();
  assert.equal(s.c.lockFailed, false);
  s.env.lock = 'allow';
  await s.click();
  assert.equal(s.env.asked, 3, 'the next click tries again');
});
