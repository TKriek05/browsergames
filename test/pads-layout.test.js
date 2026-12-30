// shared/pads.js: what the phone controller does in every game of the
// catalog, and the one source for the touch buttons of the real-time games.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PADS, PAD_MODES, phonePad, ANSWER_BITS } from '../shared/pads.js';
import { BTN } from '../shared/messages.js';
import { GAME_IDS, CATALOG } from '../shared/catalog.js';

const BITS = new Set(Object.values(BTN));

test('every game in the catalog has a phone layout', () => {
  for (const id of GAME_IDS) assert.ok(phonePad(id), `${id}: no entry in shared/pads.js (the phone must work in every game)`);
  for (const id of Object.keys(PADS)) assert.ok(GAME_IDS.includes(id), `${id}: not in the catalog`);
});

test('every client with touch buttons reads them from shared/pads.js', async () => {
  for (const id of GAME_IDS) {
    const { meta } = await import(`../public/games/${id}/client.js`);
    if (!meta.touchButtons) continue;
    assert.equal(meta.touchButtons, PADS[id].buttons, `${id}: touchButtons must be PADS.${id}.buttons`);
  }
});

test('the mode fits the game: Input games stick/twin, the rest pointer or buttons', async () => {
  for (const id of GAME_IDS) {
    const { meta } = await import(`../public/games/${id}/client.js`);
    const p = PADS[id];
    assert.ok(PAD_MODES.includes(p.mode), `${id}: mode ${p.mode}`);
    if (p.mode === 'stick' || p.mode === 'twin') {
      assert.equal(CATALOG[id].kind, 'realtime', `${id}: a stick only drives real-time games`);
      assert.notEqual(meta.input, false, `${id}: a stick needs Input`);
    }
    if (p.mode === 'twin') assert.ok(p.look === 'delta' || p.look === 'stick', `${id}: look`);
    else assert.equal(p.look, undefined, `${id}: look only in twin mode`);
    if (p.mode === 'pointer') {
      assert.equal(p.buttons[0].bit, BTN.A, `${id}: the first pointer button is the left mouse button`);
      for (const b of p.buttons) assert.ok(b.bit === BTN.A || b.bit === BTN.B, `${id}: a pointer only has a left and a right button`);
    }
  }
});

test('pad entries are valid: known bits, short unique labels, one main action', () => {
  for (const [id, p] of Object.entries(PADS)) {
    assert.ok(p.buttons.length <= 6, `${id}: at most 6 buttons`);
    const labels = new Set();
    for (const b of p.buttons) {
      assert.ok(BITS.has(b.bit), `${id}: unknown bit ${b.bit}`);
      assert.ok(b.label.length > 0 && b.label.length <= 9, `${id}: label ${b.label}`);
      assert.ok(!labels.has(b.label), `${id}: label ${b.label} twice`);
      labels.add(b.label);
      assert.ok(!(b.main && b.shoulder), `${id}: ${b.label} main and shoulder`);
      if (b.shoulder) assert.ok(p.mode === 'stick' || p.mode === 'twin', `${id}: shoulder buttons only next to a stick`);
    }
    assert.equal(new Set(p.buttons.map((b) => b.bit)).size, p.buttons.length, `${id}: a bit twice`);
    const mains = p.buttons.filter((b) => b.main).length;
    if (p.mode === 'buttons') assert.equal(mains, 0, `${id}: answer buttons are equal`);
    else assert.equal(mains, p.buttons.length ? 1 : 0, `${id}: exactly one main action`);
    assert.ok(p.buttons.filter((b) => b.shoulder).length <= 2, `${id}: two shoulders at most`);
  }
});

// On the touch screen up to three buttons are a plain row, aligned right (game.css):
// the last one sits in the thumb corner, the first one nearest the joystick.
test('Tuimelrace and Verstoppertje: the main action in the thumb corner, OOG away from it', () => {
  for (const id of ['tumble', 'hide']) {
    const bs = PADS[id].buttons;
    assert.ok(bs.length <= 3 || bs.length === 4, id);
    assert.ok(bs.at(-1).main, `${id}: main action last (thumb corner)`);
  }
  assert.equal(PADS.tumble.buttons[0].label, 'OOG', 'OOG furthest from the thumb');
  assert.ok(PADS.tumble.buttons.some((b) => b.bit === BTN.Y), 'a button to set the camera straight (C)');
});

// Where game.css puts the main action of the on-screen buttons (without touch: 'arc'):
// up to three = a row aligned right, the last one in the thumb corner; four = two
// rows of two (main last, or main first with the reversed rule); five = the low block
// filled from the thumb corner (main first).
const MAIN_IN_CORNER = (n, i) => (n <= 3 ? i === n - 1 : n === 4 ? i === 0 || i === 3 : n === 5 ? i === 0 : false);
// Known: their main action is not yet in the thumb corner on the touch screen.
const NOT_YET = ['blocks', 'rocks', 'brawl'];

test('touch screen: the main action sits in the thumb corner (arc or a game.css rule)', async () => {
  const wrong = [];
  for (const id of GAME_IDS) {
    const { meta } = await import(`../public/games/${id}/client.js`);
    const bs = meta.touchButtons ?? [];
    if (bs.length < 2 || PADS[id].touch === 'arc') continue;
    if (!MAIN_IN_CORNER(bs.length, bs.findIndex((b) => b.main))) wrong.push(id);
  }
  assert.deepEqual(wrong.sort(), [...NOT_YET].sort(), 'fixed one? take it off NOT_YET');
});

test('Quizkoorts: four answer buttons in the order A, B, C, D', () => {
  assert.equal(PADS.quiz.mode, 'buttons');
  assert.deepEqual(PADS.quiz.buttons.map((b) => b.bit), ANSWER_BITS);
  assert.deepEqual(PADS.quiz.buttons.map((b) => b.label), ['A', 'B', 'C', 'D']);
});

test('phonePad: only own keys of PADS', () => {
  for (const id of ['toString', 'nope', '__proto__', '', null, undefined, 5]) assert.equal(phonePad(id), null, String(id));
  assert.equal(phonePad('paintball').look, 'delta');
  assert.equal(phonePad('tanks').look, 'stick');
  assert.equal(phonePad('mines').mode, 'pointer');
});
