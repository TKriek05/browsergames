// The controls lists (shared/controls.js): valid structure, only real games,
// and the touch buttons named in a list really exist in that game's client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CONTROLS, getControls, keycaps, altKey } from '../shared/controls.js';
import { CATALOG, GAME_IDS } from '../shared/catalog.js';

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

test('games without an entry return null', () => {
  assert.equal(getControls('tictactoe'), null);
  assert.equal(getControls('toString'), null);
  assert.equal(getControls('nope'), null);
});

// Touch buttons as the client declares them: `{ label: 'VUUR', bit: … }`.
function touchLabels(id) {
  const dir = new URL(`../public/games/${id}/`, import.meta.url);
  const labels = new Set();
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
