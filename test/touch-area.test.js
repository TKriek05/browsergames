// Where a game listens for taps next to its canvas (public/js/core/touch-area.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { touchArea, isGameTap } from '../public/js/core/touch-area.js';

const el = (cls, parent, tag = 'div') => {
  const n = document.createElement(tag);
  n.setAttribute('class', cls);
  parent?.append(n);
  return n;
};

test('one player listens on the game view, a pane of a split screen only on itself', () => {
  const { restore } = installFakeDom();
  try {
    const view = el('view view--game', null, 'section');
    const canvas = el('game-canvas', el('game__stage', view), 'canvas');
    assert.equal(touchArea(canvas), view);

    const split = el('view view--game', null, 'section');
    const panes = [1, 2].map(() => {
      const body = el('split__body', el('split__pane', split));
      return { body, canvas: el('game-canvas', el('game__stage', body), 'canvas') };
    });
    for (const p of panes) assert.equal(touchArea(p.canvas), p.body);
    assert.equal(touchArea(el('game-canvas', null, 'canvas')).className, 'game-canvas', 'a loose canvas: itself');

    // The phone panel and the canvas of the neighbour are not this game.
    const overlay = el('ctl-overlay pad-overlay', panes[0].body);
    assert.ok(isGameTap(panes[0].canvas, panes[0].canvas));
    assert.ok(!isGameTap(el('btn', overlay, 'button'), panes[0].canvas));
    assert.ok(!isGameTap(panes[1].canvas, panes[0].canvas));
  } finally {
    restore();
  }
});
