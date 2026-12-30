// The Tuimelrace client itself (public/games/tumble/client.js) against the
// real server module, in a fake DOM: the camera without WebGL, pushing in
// first person and giving the mouse back. The 3D scene is a stand-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import tumble from '../server/games/tumble.js';
import { createGame, meta } from '../public/games/tumble/client.js';
import { Input } from '../public/js/core/input.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { ByteReader, ByteWriter, decodeInput } from '../shared/binary.js';
import { TB } from '../shared/physics/tumble.js';
import { installFakeDom } from './fake-dom.js';

// Swallows every call and property: canvas context, sounds, 3D scene.
const dummy = (own = {}) => new Proxy(own, {
  get: (o, k) => (k in o ? o[k] : () => ({ width: 0, addColorStop() {} })),
  set: (o, k, v) => { o[k] = v; return true; },
});

function setup(t, { webgl }) {
  const dom = installFakeDom();
  const canvas = document.createElement('canvas');
  canvas.style = {};
  canvas.requestPointerLock = () => { dom.doc.pointerLockElement = canvas; };
  dom.doc.exitPointerLock = () => { dom.doc.pointerLockElement = null; };
  const players = [0, 1].map((slot) => ({ id: `h${slot}`, slot, name: `Mens${slot}`, color: slot, role: 'player', isBot: false, connected: true }));
  const room = { clock: 0, gamePlayers: () => players, now: () => room.clock, emit() {}, endGame() {} };
  const game = tumble.create(room, { seed: 3, course: 'fabriek' });
  const input = new Input(meta.keys);
  const sent = [];
  const net = { serverNow: () => room.clock, sendBinary(buf) {
    const inp = {};
    assert.ok(decodeInput(new ByteReader(buf.subarray(2)), inp)); // after type and version
    sent.push(inp);
    game.onInput(players[0], { ...inp });
  } };
  const client = createGame({ makeScene: () => (webgl ? dummy({ begin: () => true, groundPoint: () => false, project: () => null }) : null) });
  client.mount(
    { canvas, glCanvas: document.createElement('canvas'), ctx: dummy(), width: 480, height: 270, toLogical: (x, y) => ({ x, y }) },
    net,
    { input, sfx: dummy(), session: { myPlayer: players[0], room: { players } }, reducedMotion: true },
  );
  t.after(() => {
    client.unmount();
    input.destroy();
    dom.restore();
  });
  const h = {
    dom, canvas, game, input, sent, me: game.ents[0],
    // One tick: server, snapshot, client, a frame. Returns the input that was sent, if any.
    step() {
      room.clock += TB.DT * 1000;
      game.tick(TB.DT);
      const w = new ByteWriter(1024);
      game.snapshot(w, players[0]);
      client.onSnapshot({ reader: new ByteReader(w.toBytes()), time: room.clock });
      sent.length = 0;
      client.update(TB.DT);
      client.render(1);
      return sent[0];
    },
    fire(target, type, props) {
      target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0 }, props));
    },
    keyup: (code) => dom.win.dispatchEvent(Object.assign(new Event('keyup'), { code })),
    firstPerson() {
      dom.key({ code: 'KeyV' });
      h.keyup('KeyV');
      h.step();
      assert.equal(canvas.dataset.view, 'first');
    },
  };
  while (game.phase !== ARCADE_PHASE.PLAY) h.step();
  h.step();
  return h;
}

// Everything that turns the camera, then: which way does "up" go?
function turnAndRun(h) {
  h.dom.key({ code: 'KeyE' });
  const end = performance.now() + 60;
  while (performance.now() < end) h.step();
  h.keyup('KeyE');
  const finger = { pointerType: 'touch', pointerId: 7 };
  h.fire(h.canvas, 'pointerdown', finger);
  h.fire(window, 'pointermove', { ...finger, clientX: 60 });
  h.fire(window, 'pointerup', finger);
  h.fire(h.canvas, 'mousedown', { button: 2, buttons: 2 });
  h.fire(window, 'mousemove', { buttons: 2, clientX: 60 });
  h.fire(window, 'mouseup', { button: 2, buttons: 0 });
  h.input.state.rx = 1;
  h.input.look.x = 60;
  h.step();
  h.dom.key({ code: 'ArrowUp' });
  return h.step();
}

test('without WebGL 2 nothing turns the running direction: up stays up', (t) => {
  const h = setup(t, { webgl: false });
  const inp = turnAndRun(h);
  assert.equal(inp.ax, 0);
  assert.equal(inp.ay, -1);
  h.keyup('ArrowUp');
  h.dom.key({ code: 'KeyV' });
  h.step();
  assert.equal(h.canvas.dataset.view, undefined, 'no first person either');
});

test('with WebGL 2 the same movements do turn it', (t) => {
  const inp = turnAndRun(setup(t, { webgl: true }));
  assert.ok(Math.abs(inp.ax) > 0.3, `ax ${inp.ax}`);
});

test('first person: holding push while standing still does not make you walk', (t) => {
  const h = setup(t, { webgl: true });
  h.firstPerson();
  for (let i = 0; i < 5; i++) h.step();
  h.input.look.x = 200; // look to the right with the phone
  h.step();
  h.dom.key({ code: 'ShiftLeft' });
  const first = h.step();
  assert.ok(first.ax > 0.1, 'the push goes where you look');
  h.step(); // the server has it now
  const { x, y } = h.me.s;
  let pushes = 0;
  for (let i = 0; i < TB.PUSH_COOL * 2; i++) {
    const inp = h.step();
    assert.deepEqual([inp.ax, inp.ay], [0, 0], `tick ${i}: stands still`);
    if (h.me.s.cool === TB.PUSH_COOL) pushes++;
  }
  assert.ok(Math.hypot(h.me.s.x - x, h.me.s.y - y) < 1, 'only the lunge of the push itself');
  assert.ok(pushes <= 1, 'holding is one push');
  // Pressing again while the push recovers does nothing either.
  h.keyup('ShiftLeft');
  h.step();
  h.dom.key({ code: 'ShiftLeft' });
  assert.ok(Math.abs(h.step().ax) > 0.1, 'ready again: a new push');
  h.keyup('ShiftLeft');
  h.step();
  h.dom.key({ code: 'ShiftLeft' });
  const again = h.step();
  assert.deepEqual([again.ax, again.ay], [0, 0], 'still recovering');
});

test('the mouse is given back when you finish, at the end and when you leave first person', async (t) => {
  const caught = (h) => h.dom.doc.pointerLockElement === h.canvas;
  const start = (sub) => {
    const h = setup(sub, { webgl: true });
    h.firstPerson();
    h.fire(h.canvas, 'mousedown');
    h.step();
    assert.ok(caught(h), 'a click catches the mouse, and it stays caught');
    return h;
  };
  await t.test('finish', (sub) => {
    const h = start(sub);
    h.me.done = true;
    h.step();
    assert.equal(caught(h), false);
    h.fire(h.canvas, 'mousedown');
    assert.equal(caught(h), false, 'a click does not catch it again');
  });
  await t.test('end of the game without finishing', (sub) => {
    const h = start(sub);
    h.game._checkEnd = () => {};
    h.game.phase = ARCADE_PHASE.END;
    h.game.phaseEnd = h.game.time + 60;
    h.step();
    assert.equal(caught(h), false);
    h.fire(h.canvas, 'mousedown');
    assert.equal(caught(h), false, 'a click does not catch it again');
  });
  await t.test('leaving first person, also when the browser grants the lock late', (sub) => {
    const h = start(sub);
    h.dom.key({ code: 'KeyV' });
    h.step();
    assert.equal(caught(h), false);
    h.dom.doc.pointerLockElement = h.canvas; // asked for before V, granted now
    h.step();
    assert.equal(caught(h), false);
  });
});

test('after the finish V / OOG does not switch to a view that never shows', (t) => {
  const h = setup(t, { webgl: true });
  h.me.done = true;
  h.step();
  h.dom.key({ code: 'KeyV' });
  h.step();
  h.keyup('KeyV');
  assert.equal(h.canvas.dataset.view, undefined, 'no switch, no banner');
  h.me.done = false; // racing again (a new course): V works
  h.step();
  h.firstPerson();
});
