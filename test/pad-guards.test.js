// Guards for the phone's virtual pointer in the game code itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function sources(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(p));
    else if (p.endsWith('.js')) out.push([p, readFileSync(p, 'utf8')]);
  }
  return out;
}
const GAMES = sources('public/games');

test('a host action inside the game area is out of reach of the phone (data-pad="no")', () => {
  let found = 0;
  for (const [file, src] of GAMES) {
    // Every element that sends C2S.TO_LOBBY (back to the lobby for everyone).
    for (const m of src.matchAll(/h\('button', \{[^}]*?C2S\.TO_LOBBY[^}]*\}/g)) {
      found++;
      assert.match(m[0], /'data-pad': 'no'/, `${file}: a button with C2S.TO_LOBBY without 'data-pad': 'no'`);
    }
  }
  assert.ok(found >= 1, 'the board kit has a "Terug naar lobby" button');
  const kit = readFileSync('public/games/board/kit.js', 'utf8');
  assert.match(kit, /'data-key': 'lobby', 'data-pad': 'no'/);
});

test('setPointerCapture only for real events (the virtual pointer id would throw)', () => {
  for (const [file, src] of GAMES) {
    for (const line of src.split('\n')) {
      if (line.includes('setPointerCapture')) assert.match(line, /e\.isTrusted/, `${file}: ${line.trim()}`);
    }
  }
});
