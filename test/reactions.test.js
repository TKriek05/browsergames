// Quick reactions (shared/messages.js): short texts, same wire range.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('quick reactions are short texts and keep the 8-entry wire range', async () => {
  const { REACTIONS } = await import('../shared/messages.js');
  assert.equal(REACTIONS.length, 8); // index 0..7 on the wire: changing the count changes the protocol
  for (const r of REACTIONS) {
    assert.ok(r.length > 0 && r.length <= 13, r);
    assert.doesNotMatch(r, /\p{Extended_Pictographic}/u, `${r}: text, no emoji`);
  }
});
