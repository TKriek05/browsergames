// shared/pads.js is the one source for on-screen buttons: the game's own
// touch buttons and the phone controller page use the same list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PADS, phonePad } from '../shared/pads.js';
import { BTN } from '../shared/messages.js';
import { GAME_IDS, CATALOG } from '../shared/catalog.js';

const BITS = new Set(Object.values(BTN));

test('every client with touch buttons reads them from shared/pads.js', async () => {
  for (const id of GAME_IDS) {
    const { meta } = await import(`../public/games/${id}/client.js`);
    if (!meta.touchButtons) {
      assert.ok(!Object.hasOwn(PADS, id), `${id}: an entry in PADS but no touchButtons`);
      continue;
    }
    assert.ok(Object.hasOwn(PADS, id), `${id}: touchButtons without an entry in shared/pads.js`);
    assert.equal(meta.touchButtons, PADS[id].buttons, `${id}: touchButtons must be PADS.${id}.buttons`);
  }
});

test('pad entries are valid: known bits, short unique labels, real-time games only', () => {
  for (const [id, p] of Object.entries(PADS)) {
    assert.ok(GAME_IDS.includes(id), `${id}: not in the catalog`);
    assert.equal(CATALOG[id].kind, 'realtime', `${id}: the phone only drives real-time games`);
    assert.ok(p.buttons.length <= 6, `${id}: at most 6 buttons`);
    const labels = new Set();
    for (const b of p.buttons) {
      assert.ok(BITS.has(b.bit), `${id}: unknown bit ${b.bit}`);
      assert.ok(b.label.length > 0 && b.label.length <= 9, `${id}: label ${b.label}`);
      assert.ok(!labels.has(b.label), `${id}: label ${b.label} twice`);
      labels.add(b.label);
    }
    assert.equal(new Set(p.buttons.map((b) => b.bit)).size, p.buttons.length, `${id}: a bit twice`);
  }
});

test('phonePad: games to play with the phone, the rest on the screen', () => {
  for (const id of ['kartrace', 'tumble', 'bomber', 'tag', 'brawl']) assert.ok(phonePad(id), id);
  for (const id of ['tanks', 'paintball', 'chess', 'quiz', 'toString', 'nope']) assert.equal(phonePad(id), null, id);
});
