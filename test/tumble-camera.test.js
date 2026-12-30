// Tuimelrace camera (public/games/tumble/camera.js) and turning it with the
// mouse or a finger (look.js): the stick follows the camera, the walking
// speed stays the same, first person sits on the runner, clicks and drags do
// not get mixed up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAM, createCamera, wrap } from '../public/games/tumble/camera.js';
import { createLook } from '../public/games/tumble/look.js';
import { quantizeAxis } from '../shared/binary.js';
import { installFakeDom } from './fake-dom.js';

const near = (a, b, msg, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} ≠ ${b}`);
const at = () => ({ x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 0 });
const QUARTER = Math.PI / 2;

test('straight ahead the stick goes through untouched', () => {
  const c = createCamera();
  const out = {};
  for (const [ax, ay] of [[0, -1], [1, 0], [-0.6, 0.8], [0, 0]]) {
    c.toWorld(ax, ay, out);
    assert.equal(quantizeAxis(out.ax), quantizeAxis(ax));
    assert.equal(quantizeAxis(out.ay), quantizeAxis(ay));
  }
});

test('forward is where the camera looks, at every angle, at the same speed', () => {
  const c = createCamera();
  const out = {};
  const p = at();
  for (let i = 0; i < 24; i++) {
    c.yaw = wrap((i / 24) * Math.PI * 2);
    c.toWorld(0, -1, out); // stick up
    c.place(0, 50, 0, 0, 50, 0, p);
    const d = Math.hypot(p.tx - p.x, p.ty - p.y);
    // Game world: x = ax, y = -ay.
    near(out.ax, (p.tx - p.x) / d, `x at ${c.yaw}`);
    near(-out.ay, (p.ty - p.y) / d, `y at ${c.yaw}`);
    c.toWorld(0.6, 0.8, out);
    near(Math.hypot(out.ax, out.ay), 1, 'length');
  }
  // Turned a quarter to the right: up = to the right in the world, right = back.
  c.yaw = QUARTER;
  c.toWorld(0, -1, out);
  near(out.ax, 1, 'right');
  c.toWorld(1, 0, out);
  near(-out.ay, -1, 'back');
});

test('turning wraps, looking up and down has limits, recenter looks along the course', () => {
  const c = createCamera();
  c.turn(7, 0);
  near(c.yaw, 7 - Math.PI * 2, 'wrapped');
  c.turn(0, -9);
  assert.equal(c.lift, CAM.LIFT_MAX);
  c.turn(0, 9);
  assert.equal(c.lift, CAM.LIFT_MIN);
  c.toggle();
  c.turn(0, 9);
  assert.equal(c.pitch, CAM.PITCH_MAX);
  c.turn(0, -9);
  assert.equal(c.pitch, CAM.PITCH_MIN);
  c.recenter();
  assert.deepEqual([c.yaw, c.lift, c.pitch, c.first], [0, 0, CAM.EYE_PITCH, true]);
});

test('the chase camera stays above the runner and behind him, whatever you do', () => {
  const c = createCamera();
  const p = at();
  for (c.yaw = -3; c.yaw <= 3; c.yaw += 0.25) {
    for (c.lift = CAM.LIFT_MIN; c.lift <= CAM.LIFT_MAX; c.lift += 0.1) {
      c.place(5, 40, 2, 5, 40, 2, p);
      assert.ok(p.z > 2 + 3, 'above his head');
      const back = -((p.x - 5) * Math.sin(c.yaw) + (p.y - 40) * Math.cos(c.yaw));
      assert.ok(back > 4 && back < 15, `behind: ${back}`);
    }
  }
});

test('first person: glides to the eyes, at once with reduced motion, back when you finished', () => {
  const p = at();
  const c = createCamera();
  c.toggle();
  c.update(CAM.SWITCH_S / 2, true);
  near(c.blend, 0.5, 'half way');
  c.update(1, true);
  assert.equal(c.blend, 1);
  c.place(0, 0, 0, 3, 41, 2, p);
  assert.deepEqual([p.x, p.y, p.z, p.fov], [3, 41, 2 + CAM.EYE, CAM.EYE_FOV]);
  assert.ok(p.ty > 41 && p.tz < p.z, 'forward and a little down');
  c.update(1, false); // finished or watching
  assert.equal(c.blend, 0);
  assert.equal(c.first, true, 'the choice is kept for the next course');
  const still = createCamera({ reducedMotion: true });
  still.toggle();
  still.update(0.001, true);
  assert.equal(still.blend, 1);
});

function setup(t, first) {
  const dom = installFakeDom();
  t.after(() => dom.restore());
  const canvas = document.createElement('canvas');
  canvas.style = {};
  const state = { first };
  const look = createLook(canvas, { firstPerson: () => state.first });
  const fire = (target, type, props) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0 }, props));
  return { canvas, look, state, fire };
}

test('chase camera: only the right button drags, the left one is left alone', (t) => {
  const { canvas, look, fire } = setup(t, false);
  fire(canvas, 'mousedown', { button: 0 });
  assert.equal(look.dragging, false);
  fire(canvas, 'mousedown', { button: 2, buttons: 2, clientX: 100, clientY: 100 });
  assert.equal(look.dragging, true);
  fire(window, 'mousemove', { buttons: 2, clientX: 200, clientY: 90 });
  const m = look.take();
  assert.ok(m.x > 0.3 && m.y > 0, 'right and up');
  assert.equal(look.take().x, 0, 'taken once');
  fire(window, 'mouseup', { button: 2, buttons: 0 });
  assert.equal(look.dragging, false);
  assert.deepEqual({ ...look.takeClicks() }, { jump: false, push: false });
  look.destroy();
  fire(canvas, 'mousedown', { button: 2 });
  assert.equal(look.dragging, false, 'destroyed');
});

test('first person without pointer lock: a click jumps, a drag only looks', (t) => {
  const { canvas, look, fire } = setup(t, true); // no requestPointerLock here
  fire(canvas, 'mousedown', {}); // finds out that there is no lock
  fire(window, 'mouseup', { buttons: 0 });
  look.takeClicks();
  fire(canvas, 'mousedown', {});
  fire(window, 'mousemove', { clientX: 60 });
  fire(window, 'mouseup', { buttons: 0 });
  assert.equal(look.takeClicks().jump, false, 'a drag is no jump');
  assert.ok(look.take().x > 0);
  fire(canvas, 'mousedown', {});
  fire(window, 'mouseup', { buttons: 0 });
  assert.equal(look.takeClicks().jump, true);
});

test('touch: a finger turns the camera, the mouse events after a tap do nothing', (t) => {
  const { canvas, look, fire } = setup(t, true);
  const finger = { pointerType: 'touch', pointerId: 7 };
  fire(canvas, 'pointerdown', finger);
  fire(window, 'pointermove', { ...finger, pointerId: 8, clientX: 90 });
  assert.equal(look.take().x, 0, 'the joystick finger does not turn');
  fire(window, 'pointermove', { ...finger, clientX: 40 });
  assert.ok(look.take().x > 0);
  fire(window, 'pointerup', finger);
  fire(canvas, 'mousedown', {});
  fire(window, 'mouseup', { buttons: 0 });
  assert.deepEqual({ ...look.takeClicks() }, { jump: false, push: false });
});
