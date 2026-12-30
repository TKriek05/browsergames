// The letter on a player's fiche (public/js/lobby-bits.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial } from '../public/js/lobby-bits.js';

test('first letter, upper case, also for accents, emoji and empty names', () => {
  assert.equal(initial('timon'), 'T');
  assert.equal(initial('  émile'), 'É');
  assert.equal(initial('😀 Bo'), '😀'); // a whole code point, never half a surrogate pair
  assert.equal(initial(''), '?');
  assert.equal(initial(null), '?');
});
