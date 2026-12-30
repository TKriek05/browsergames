// Splitscreen: the music belongs to the screen (split-host.js), a pane that
// goes must not stop it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';

test('unmounting a pane leaves the music on, an ordinary game stops it', async () => {
  const dom = installFakeDom();
  const old = { set: globalThis.setInterval, clear: globalThis.clearInterval };
  const running = new Set();
  globalThis.setInterval = () => {
    const id = { id: running.size + 1 };
    running.add(id);
    return id;
  };
  globalThis.clearInterval = (id) => running.delete(id);
  try {
    const { GameHost } = await import('../public/js/core/gamehost.js');
    const music = await import('../public/js/core/music.js');
    const root = () => dom.doc.createElement('div');
    const pane = { keyboard: true, pads: {}, ticker: null, header: root() };
    music.playMusic('tag');
    assert.equal(running.size, 1, 'the track is planned by one timer');
    new GameHost(root(), {}, { onLeave() {}, pane }).unmount();
    assert.equal(running.size, 1, 'still playing');
    new GameHost(root(), {}, { onLeave() {} }).unmount();
    assert.equal(running.size, 0);
  } finally {
    globalThis.setInterval = old.set;
    globalThis.clearInterval = old.clear;
    dom.restore();
  }
});
