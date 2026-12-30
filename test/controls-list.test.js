// The controls lists (shared/controls.js): valid structure, only real games,
// and the touch buttons named in a list really exist in that game's client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CONTROLS, getControls, keycaps, altKey } from '../shared/controls.js';
import { FIGHTERS } from '../shared/games/brawl-fighters.js';
import { CATALOG, GAME_IDS } from '../shared/catalog.js';
import { PADS } from '../shared/pads.js';

const DEVICES = new Set(['keys', 'mouse', 'touch', 'pad']);
const nonEmpty = (s) => typeof s === 'string' && s.trim().length > 0;

test('every game id in shared/controls.js exists in the catalog', () => {
  for (const id of Object.keys(CONTROLS)) assert.ok(GAME_IDS.includes(id), `${id} is not in the catalog`);
});

test('every catalog game with an entry has a valid structure', () => {
  for (const id of GAME_IDS) {
    const c = getControls(id);
    if (!c) continue;
    assert.ok(CATALOG[id].available, `${id}: entry for a game that is not available`);
    assert.ok(Array.isArray(c.groups) && c.groups.length > 0, `${id}: no groups`);
    for (const g of c.groups) {
      assert.ok(nonEmpty(g.title), `${id}: group without title`);
      assert.ok(g.device === undefined || DEVICES.has(g.device), `${id}/${g.title}: unknown device ${g.device}`);
      assert.ok(Array.isArray(g.rows) && g.rows.length > 0, `${id}/${g.title}: no rows`);
      const seen = new Set();
      for (const r of g.rows) {
        assert.ok(nonEmpty(r.text), `${id}/${g.title}: row without text`);
        assert.ok(Array.isArray(r.keys) && r.keys.length > 0, `${id}/${g.title}: "${r.text}" has no keys`);
        for (const alt of r.keys) {
          const caps = keycaps(alt);
          assert.ok(caps.length > 0 && caps.every(nonEmpty), `${id}/${g.title}: empty key in "${r.text}"`);
          const k = altKey(alt);
          assert.ok(!seen.has(k), `${id}/${g.title}: key ${k} appears twice`);
          seen.add(k);
        }
      }
    }
    if (c.tips !== undefined) {
      assert.ok(Array.isArray(c.tips) && c.tips.every(nonEmpty), `${id}: tips must be non-empty strings`);
    }
  }
});

test('an unknown game returns null', () => {
  assert.equal(getControls('toString'), null);
  assert.equal(getControls('nope'), null);
});

test('Rammelrand: the list only promises what some fighter in the roster can do', () => {
  const stat = (key) => FIGHTERS.some((F) => F[key] > 0);
  const can = {
    zweven: stat('glide'), muursprong: stat('wallJump'), luchtdash: stat('airDash'), klimmen: stat('climb'),
    hurken: stat('crouch'), 'lading bewaren': FIGHTERS.some((F) => F.moves.some((m) => m?.store)),
  };
  const text = JSON.stringify(getControls('brawl'));
  for (const [word, ok] of Object.entries(can)) assert.ok(ok || !text.includes(word), `"${word}": no fighter does that`);
  for (const id of GAME_IDS) if (id !== 'brawl') assert.ok(!/zweven|vechters/.test(JSON.stringify(getControls(id))), `${id}: text of Rammelrand`);
});

// Touch buttons as the client declares them: from shared/pads.js
// (`touchButtons: PADS.<id>.buttons`) or `{ label: 'VUUR', bit: … }` in its files.
function touchLabels(id) {
  const dir = new URL(`../public/games/${id}/`, import.meta.url);
  const labels = new Set((Object.hasOwn(PADS, id) ? PADS[id].buttons : []).map((b) => b.label));
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.js')) continue;
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/\{\s*label:\s*'([^']+)',\s*bit:/g)) labels.add(m[1]);
  }
  return labels;
}

test('on-screen buttons named in a touch group exist in the client', () => {
  for (const [id, c] of Object.entries(CONTROLS)) {
    const labels = touchLabels(id);
    for (const g of c.groups) {
      if (g.device !== 'touch') continue;
      for (const r of g.rows) {
        for (const alt of r.keys) {
          for (const cap of keycaps(alt)) {
            // Upper-case labels are on-screen buttons; 'Joystick', 'Sleep' … are gestures.
            if (cap !== cap.toUpperCase()) continue;
            assert.ok(labels.has(cap), `${id}: touch button ${cap} is not in the client`);
          }
        }
      }
    }
  }
});

// --- Keyboard rows against the clients' key maps ----------------------------------------------
// Which actions of its key map (meta.keys or DEFAULT_KEYS) each game really uses.
const DIRS = ['up', 'down', 'left', 'right'];
const USED = {
  tag: DIRS, snake: DIRS, paddle: DIRS,
  duckshoot: [...DIRS, 'A', 'B'], tanks: [...DIRS, 'A'], kartrace: [...DIRS, 'A', 'B', 'X'],
  breakout: ['left', 'right', 'A'], bomber: [...DIRS, 'A'], blocks: [...DIRS, 'A', 'B', 'X', 'Y'],
  minigolf: [...DIRS, 'A', 'B'], invaders: ['left', 'right', 'A'], rocks: ['left', 'right', 'up', 'A', 'B'],
  penguins: [...DIRS, 'A'], fish: [...DIRS, 'A'], kladder: [...DIRS, 'A'], tumble: [...DIRS, 'A', 'B'],
  ghosts: DIRS, paintball: 'all', hide: 'all', dogfight: 'all', brawl: 'all', duel: 'all', crypt: 'all',
};
// Keys a game handles itself, outside the key map (labels as in shared/controls.js).
// Games with meta.input === false have only these.
const BOARD = ['↑', '←', '↓', '→', 'Enter', 'Spatie']; // public/games/board/kit.js
const OWN_KEYS = {
  duckshoot: ['R'],
  archery: ['W', 'A', 'S', 'D', '↑', '←', '↓', '→', 'Spatie', 'Enter'],
  artillery: ['A', 'D', '↑', '←', '↓', '→', '1', '2', '3', 'Spatie', 'Enter'],
  ...Object.fromEntries(['tictactoe', 'reversi', 'memory'].map((id) => [id, BOARD])),
  ...Object.fromEntries(['checkers', 'checkers4', 'chess'].map((id) => [id, [...BOARD, 'Esc']])),
  connect4: ['←', '→', 'Enter', 'Spatie'],
  ludo: ['←', '→', 'Enter', 'Spatie', '1', '2', '3', '4'],
  goose: ['Enter', 'Spatie'],
  battleship: [...BOARD, 'R'],
  pesten: ['←', '→', 'Enter', 'Spatie', 'Esc'],
  quiz: ['1', '2', '3', '4', 'A', 'B', 'C', 'D'],
  mines: ['↑', '←', '↓', '→', 'Enter', 'Spatie', 'F'],
};
// Mouse words that may sit in a keyboard row as one more alternative.
const POINTER_WORDS = new Set(['Klik']);

function labelOf(code) {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^(Digit|Numpad)[0-9]$/.test(code)) return code.slice(-1);
  return {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Spatie', Enter: 'Enter',
    ShiftLeft: 'Shift', ShiftRight: 'Shift', PageUp: 'PgUp', PageDown: 'PgDn',
  }[code] ?? code;
}

// Every keycap in the keyboard groups of an entry ('1–9' stands for 1 … 9).
function keyboardLabels(entry) {
  const out = new Set();
  for (const g of entry.groups) {
    if ((g.device ?? 'keys') !== 'keys') continue;
    for (const r of g.rows) {
      for (const alt of r.keys) {
        for (const cap of keycaps(alt)) {
          const range = /^(\d)–(\d)$/.exec(cap);
          if (range) for (let n = Number(range[1]); n <= Number(range[2]); n++) out.add(String(n));
          else out.add(cap);
        }
      }
    }
  }
  return out;
}

const { DEFAULT_KEYS } = await import('../public/js/core/input.js');
const metas = {};
for (const id of Object.keys(CONTROLS)) metas[id] = (await import(`../public/games/${id}/client.js`)).meta;

test('the keyboard rows match the key map of each client', () => {
  for (const [id, entry] of Object.entries(CONTROLS)) {
    const meta = metas[id];
    const own = OWN_KEYS[id] ?? [];
    const shown = keyboardLabels(entry);
    const allowed = new Set(own);
    if (meta.input !== false) {
      assert.ok(USED[id], `${id}: add the actions it uses to USED`);
      const map = meta.keys ?? DEFAULT_KEYS;
      for (const codes of Object.values(map)) for (const c of codes) allowed.add(labelOf(c));
      const used = USED[id] === 'all' ? Object.keys(map) : USED[id];
      for (const action of used) {
        assert.ok(map[action], `${id}: USED names unknown action ${action}`);
        for (const code of map[action]) assert.ok(shown.has(labelOf(code)), `${id}: ${code} (${action}) is not in the list`);
      }
    } else {
      assert.ok(OWN_KEYS[id], `${id}: without Input, list its keys in OWN_KEYS`);
      for (const k of own) assert.ok(shown.has(k), `${id}: ${k} is not in the list`);
    }
    for (const label of shown) {
      if (POINTER_WORDS.has(label)) continue;
      assert.ok(allowed.has(label), `${id}: ${label} in the list is not a key of this game`);
    }
  }
});

test('H is no game key anywhere (it opens the controls overlay)', async () => {
  assert.ok(!Object.values(DEFAULT_KEYS).flat().includes('KeyH'));
  const root = new URL('../public/games/', import.meta.url);
  for (const id of GAME_IDS) {
    const { meta } = await import(`../public/games/${id}/client.js`);
    if (meta.keys) assert.ok(!Object.values(meta.keys).flat().includes('KeyH'), `${id}: KeyH in meta.keys`);
  }
  // Own key handlers (by code or by key).
  for (const dir of readdirSync(root)) {
    let files = [];
    try { files = readdirSync(new URL(`${dir}/`, root)).filter((f) => f.endsWith('.js')); } catch { continue; }
    for (const f of files) {
      const src = readFileSync(new URL(`${dir}/${f}`, root), 'utf8');
      assert.ok(!/KeyH|key === '[hH]'|'[hH]': /.test(src), `${dir}/${f} uses H as a key`);
    }
  }
});
