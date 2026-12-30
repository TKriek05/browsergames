// Splitscreen: the keyboard is player 1's. A game with key handlers of its own
// (not core/input.js) must ask ctx.keyboard first. And two instances of a game
// stand on one page: no fixed ids.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PADS } from '../shared/pads.js';

test('every key handler in a game is behind ctx.keyboard', () => {
  let found = 0;
  for (const e of readdirSync('public/games', { recursive: true })) {
    if (!e.endsWith('.js')) continue;
    const lines = readFileSync(join('public/games', e), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!/(addEventListener|\bon)\('key(down|up|press)'/.test(line)) return;
      found++;
      const near = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
      assert.match(near, /if \((\w+\.)?(keyboard|keys)\)/, `${e}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.ok(found >= 7, `only ${found} handlers found`);
});

test('no game gives an element a fixed id', () => {
  for (const e of readdirSync('public/games', { recursive: true })) {
    if (!e.endsWith('.js')) continue;
    const src = readFileSync(join('public/games', e), 'utf8');
    assert.doesNotMatch(src, /\bh\('[^']+',\s*\{[^{}]*\bid: '/, e);
    assert.doesNotMatch(src, /(\.id = |setAttribute\('id', )'/, e);
  }
});

// The phone's virtual pointer (pad-pointer.js) sends bubbling events: one on window
// would also hear the pointer of another pane (Knalkanon lost its aim that way).
test('games played with the phone pointer do not listen for pointerup/pointercancel on window', () => {
  for (const [id, pad] of Object.entries(PADS)) {
    if (pad.mode !== 'pointer') continue;
    const dir = join('public/games', id);
    let files;
    try { files = readdirSync(dir, { recursive: true }); } catch { continue; }
    for (const e of files) {
      if (!e.endsWith('.js')) continue;
      const src = readFileSync(join(dir, e), 'utf8');
      assert.doesNotMatch(src, /(window|document)\.addEventListener\('pointer(up|cancel)'/, `${id}/${e}`);
    }
  }
});
