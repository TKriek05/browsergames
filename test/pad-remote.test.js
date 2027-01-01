// The phone page in the lobby: a remote control (public/js/pad-remote.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { createPadRemote } from '../public/js/pad-remote.js';
import { BTN } from '../shared/messages.js';
import { PAD_MODE } from '../shared/binary.js';

function fakeSender() {
  const log = [];
  return {
    log,
    setMode: (m) => log.push(['mode', m]),
    setStick: (x, y) => log.push(['stick', x, y]),
    press: (b) => log.push(['press', b]),
    release: (b) => log.push(['release', b]),
    cancel: () => log.push(['cancel']),
  };
}

function pointer(el, type, id = 1) {
  const e = new Event(type, { cancelable: true });
  Object.assign(e, { pointerId: id, button: 0 });
  el.dispatchEvent(e);
  return e;
}

test('remote: cross = stick ±1, OK/Terug/Menu = A/B/Start, let go on release and on destroy', async () => {
  const dom = installFakeDom({ touch: true });
  const realNow = performance.now;
  let now = 0;
  performance.now = () => now;
  const area = document.createElement('div');
  const sender = fakeSender();
  const presses = [];
  const remote = createPadRemote(area, sender, { onPress: (k) => presses.push(k) });
  assert.deepEqual(sender.log.shift(), ['mode', PAD_MODE.STICK]);
  const all = remote.root.findAll('button');
  const byDir = (d) => all.find((b) => b.getAttribute('data-dir') === d);
  const byText = (t) => all.find((b) => b.textContent === t);
  assert.equal(all.length, 7, 'four arrows, Menu, Terug, OK');

  pointer(byDir('right'), 'pointerdown');
  now += 100;
  pointer(byDir('right'), 'pointerup');
  pointer(byDir('up'), 'pointerdown', 2);
  now += 100;
  pointer(byDir('up'), 'pointercancel', 2);
  assert.deepEqual(sender.log.splice(0), [['stick', 1, 0], ['stick', 0, 0], ['stick', 0, -1], ['stick', 0, 0]]);
  // A very short tap: the arrow stays down for one packet.
  pointer(byDir('down'), 'pointerdown');
  pointer(byDir('down'), 'pointerup');
  assert.deepEqual(sender.log.splice(0), [['stick', 0, 1]]);
  await new Promise((r) => setTimeout(r, 90));
  assert.deepEqual(sender.log.splice(0), [['stick', 0, 0]]);

  for (const [text, bit] of [['OK', BTN.A], ['Terug', BTN.B], ['Menu', BTN.START]]) {
    pointer(byText(text), 'pointerdown');
    pointer(byText(text), 'pointerup');
    assert.deepEqual(sender.log.splice(0), [['press', bit], ['release', bit]], text);
  }
  assert.deepEqual(presses, ['dir', 'dir', 'dir', 'main', 'small', 'small']);
  assert.ok(byText('OK').classList.contains('remote__ok'), 'OK is the red one');

  // Held while the page changes: let go without acting.
  pointer(byText('OK'), 'pointerdown');
  sender.log.length = 0;
  remote.destroy();
  assert.deepEqual(sender.log, [['cancel'], ['stick', 0, 0], ['mode', PAD_MODE.NONE]]);
  assert.equal(area.childNodes.length, 0);
  performance.now = realNow;
  dom.restore();
});
