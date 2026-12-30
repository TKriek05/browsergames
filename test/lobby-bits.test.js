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

test('receipt headline: one winner, shared win, draw, empty', async () => {
  const { receiptHeadline } = await import('../public/js/lobby-bits.js');
  const one = receiptHeadline([{ name: 'Bo', rank: 1 }, { name: 'An', rank: 2 }]);
  assert.equal(one.text, 'Bo wint');
  assert.equal(one.winner.name, 'Bo');
  const two = receiptHeadline([{ name: 'Bo', rank: 1 }, { name: 'An', rank: 1 }, { name: 'Cas', rank: 3 }]);
  assert.deepEqual([two.text, two.winner, two.tied], ['Bo en An winnen', null, false]);
  const draw = receiptHeadline([{ name: 'Bo', rank: 1 }, { name: 'An', rank: 1 }]);
  assert.deepEqual([draw.text, draw.tied], ['Allemaal op plek 1', true]); // also co-op (Krochtkruipers)
  const three = receiptHeadline([{ name: 'Bo', rank: 1 }, { name: 'An', rank: 1 }, { name: 'Cas', rank: 1 }, { name: 'Dex', rank: 4 }]);
  assert.equal(three.text, 'Bo, An en Cas winnen');
  assert.equal(receiptHeadline([]).text, '');
  assert.equal(receiptHeadline([{ name: 'Solo', rank: 1 }]).text, 'Solo wint');
});
