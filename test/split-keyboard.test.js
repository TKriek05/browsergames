// Splitscreen: the keyboard is player 1's. A game with key handlers of its own
// (not core/input.js) must ask ctx.keyboard first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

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
