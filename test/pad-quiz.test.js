// Quizkoorts with the phone: the four answer buttons reach the game through
// onPad (gamehost.js, PADS mode 'buttons'). A new press answers once; a
// button still held when the next question comes answers nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { BTN } from '../shared/messages.js';

const dom = installFakeDom();
test.after(() => dom.restore());
const { createGame } = await import('../public/games/quiz/client.js');

function mounted() {
  const sent = [];
  const canvas = document.createElement('canvas');
  const view = { canvas, ctx: null, width: 960, height: 540, toLogical: (x, y) => ({ x, y }) };
  const net = { send: (t, msg) => sent.push(msg?.data) };
  const session = { me: 'p1', room: { players: [{ id: 'p1', name: 'Ik', color: 0 }] } };
  const game = createGame();
  game.mount(view, net, { session, sfx: { play() {} }, reducedMotion: true });
  return { game, sent };
}

const question = (q) => ({
  state: {
    phase: 'ask', q, left: 10, mine: -1, correct: -1,
    question: { text: 'Vraag?', answers: ['a', 'b', 'c', 'd'] },
    players: [{ id: 'p1', score: 0, pick: -1 }],
  },
});
const pad = (buttons) => ({ buttons, ax: 0, ay: 0, mode: 0, rx: 0, ry: 0 });

test('a press on the phone answers: B = the second answer, once', () => {
  const { game, sent } = mounted();
  game.onSnapshot(question(0));
  game.onPad(pad(BTN.B));
  game.onPad(pad(BTN.B)); // still held (heartbeat)
  game.onPad(pad(BTN.B | BTN.X)); // and another one: already answered
  assert.deepEqual(sent, [{ type: 'answer', a: 1 }]);
  game.unmount();
});

test('every button is its own answer (A B C D = 0 1 2 3)', () => {
  for (const [bit, a] of [[BTN.A, 0], [BTN.B, 1], [BTN.X, 2], [BTN.Y, 3]]) {
    const { game, sent } = mounted();
    game.onSnapshot(question(0));
    game.onPad(pad(bit));
    assert.deepEqual(sent, [{ type: 'answer', a }]);
    game.unmount();
  }
});

test('a button held over into the next question answers nothing; a new press does', () => {
  const { game, sent } = mounted();
  game.onSnapshot(question(0));
  game.onPad(pad(BTN.A));
  game.onSnapshot(question(1));
  game.onPad(pad(BTN.A)); // still the same press
  assert.equal(sent.length, 1);
  game.onPad(pad(0));
  game.onPad(pad(BTN.Y));
  assert.deepEqual(sent.at(-1), { type: 'answer', a: 3 });
  game.unmount();
});
