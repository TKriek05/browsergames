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

// The phone as remote control in the lobby presses real buttons of the screen
// (gamepad-nav.js). Kick, leave, pairing, splitscreen guests and names are
// out of its reach: [data-pad="no"] (docs/plan-telefoon-beter.md §3.4).
test('lobby: kick, leave, pairing and names are out of reach of the phone remote', () => {
  const lobby = readFileSync('public/js/lobby.js', 'utf8');
  const lines = lobby.split('\n');
  const keyed = (key) => lines.filter((l) => l.includes(`'data-key': ${key}`));
  for (const key of ['`kick-${p.id}`', "'leave'", "'pad'"]) {
    const found = keyed(key);
    assert.ok(found.length >= 1, `lobby.js: no element with data-key ${key}`);
    for (const l of found) assert.match(l, /'data-pad': 'no'/, `lobby.js: ${key} without 'data-pad': 'no'`);
  }
  // Every place that sends a kick is inside such a button.
  assert.equal((lobby.match(/C2S\.KICK/g) ?? []).length, 1);
  assert.ok(lobby.indexOf("'data-pad': 'no', 'aria-label': `Verwijder ${p.name} uit de kamer`") < lobby.indexOf('C2S.KICK'));
  assert.match(lobby, /'aria-label': 'Nieuwe bijnaam'[^}]*'data-pad': 'no'/);
  const padLink = readFileSync('public/js/pad-link.js', 'utf8');
  assert.match(padLink, /class: 'padlink papier'[^}]*'data-pad': 'no'/, 'the pairing block');
  const local = readFileSync('public/js/local-lobby.js', 'utf8');
  assert.match(local, /class: 'panel local'[^}]*'data-pad': 'no'/, 'the splitscreen block (until phase M5)');
  assert.match(local, /'aria-label': 'Nieuwe naam'[^}]*'data-pad': 'no'/);
  // The logo in the top bar leaves the page (link to /).
  assert.match(readFileSync('public/index.html', 'utf8'), /<a class="topbar__brand[^>]*data-pad="no"/);  // The confirm dialogs of a kick and of removing a splitscreen player: the
  // phone can cancel them, never confirm (someone at the screen may open them).
  assert.match(lobby, /label: 'Verwijder', value: true[^]*?pad: false,\s*\}\);\s*if \(ok\) this\.send\(C2S\.KICK/);
  assert.match(local, /label: 'Haal weg', value: true[^]*?pad: false,\s*\}\);\s*if \(ok\) party\.remove/);
  const ui = readFileSync('public/js/core/ui.js', 'utf8');
  assert.match(ui, /if \(!pad \|\| document\.activeElement\?\.closest\?\.\('\[data-pad="no"\]'\)\) dlg\.setAttribute\('data-pad', 'no'\)/);
});

test('only one place turns phone input into the remote, and only outside a game', () => {
  let found = 0;
  for (const [file, src] of sources('public/js')) {
    if (!src.includes('setRemote(p.buttons')) continue;
    found++;
    assert.equal(file, join('public/js/hub.js'));
    assert.match(src, /session\.on\('pad', \(p\) => \{\n\s+if \(current === 'game'/);
  }
  assert.equal(found, 1);
});
