// Splitscreen: every game says what it needs on a shared screen (catalog `split`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, SPLIT, SPLIT_TESTED } from '../shared/catalog.js';

const VALUES = ['grid', 'shared', 'turn', false];

test('every game has a split value', () => {
  for (const g of Object.values(CATALOG)) {
    assert.ok(VALUES.includes(g.split), `${g.id}: split = ${g.split}`);
  }
  assert.deepEqual(Object.keys(SPLIT).sort(), Object.keys(CATALOG).sort(), 'no split entry for an unknown game');
});

test('games with secret information are marked; the MVP list can be played on one screen', () => {
  for (const id of ['battleship', 'pesten', 'hide', 'quiz']) assert.equal(CATALOG[id].split, false, id);
  for (const id of SPLIT_TESTED) {
    assert.ok(CATALOG[id]?.available, id);
    assert.notEqual(CATALOG[id].split, false, id);
  }
});
