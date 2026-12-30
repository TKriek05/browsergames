// The lobby block "Spelers op dit scherm": when does player 1 hear that they
// need a phone or controller too?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';

const first = installFakeDom(); // the modules look at window when they load
const { needsPad, localBlock } = await import('../public/js/local-lobby.js');
first.restore();

const partyOf = ({ game = 'kartrace', mode = 'free', role = 'player', guests = 1, hasPad = false } = {}) => {
  const session = (id, name) => ({
    me: id, pad: { paired: false, connected: false }, on() {}, send() {},
    room: { game, party: { mode }, players: [] },
    myPlayer: { id, name, color: 0, role },
  });
  return {
    main: session('p1', 'Anna'),
    guests: Array.from({ length: guests }, (_, i) => session(`p${i + 2}`, `Speler ${i + 2}`)),
    busy: false, waitingPad: null, blockReason: () => '', padOf: () => -1, mainHasPad: () => hasPad,
  };
};

test('a tablet: player 1 needs a phone or controller for games with a stick, until there is one', () => {
  const dom = installFakeDom({ touch: true });
  try {
    for (const game of ['kartrace', 'brawl', 'tanks', 'paintball']) assert.ok(needsPad(partyOf({ game })), game);
    for (const game of ['connect4', 'ludo', 'archery', 'quiz']) assert.ok(!needsPad(partyOf({ game })), `${game}: tapping works`);
    assert.ok(needsPad(partyOf({ game: 'connect4', mode: 'random' })), 'the next game is not known yet');
    assert.ok(!needsPad(partyOf({ hasPad: true })), 'has one');
    assert.ok(!needsPad(partyOf({ guests: 0 })), 'alone: touch buttons');
    assert.ok(!needsPad(partyOf({ role: 'spectator' })), 'only watching');
    const button = (party) => localBlock(party).findAll('button').some((b) => b.dataset.key === 'local-main-pad' || b.getAttribute('data-key') === 'local-main-pad');
    const party = partyOf();
    assert.match(localBlock(party).textContent, /Anna, jij hebt ook een telefoon of controller nodig/);
    assert.ok(button(party), 'with a button to pair the phone');
    assert.doesNotMatch(localBlock(partyOf({ hasPad: true })).textContent, /jij hebt ook/);
  } finally {
    dom.restore();
  }
});

test('a laptop has a keyboard: no message', () => {
  const dom = installFakeDom();
  try {
    assert.ok(!needsPad(partyOf()));
  } finally {
    dom.restore();
  }
});

test('a greyed-out "Speler toevoegen" always says why, also before the first guest', () => {
  const dom = installFakeDom();
  try {
    const party = { ...partyOf({ guests: 0 }), blockReason: () => 'De kamer is vol.' };
    const block = localBlock(party);
    const add = block.findAll('button').find((b) => (b.dataset?.key ?? b.getAttribute('data-key')) === 'local-add');
    assert.ok(add.disabled || add.getAttribute('disabled') !== null);
    assert.equal(add.getAttribute('aria-describedby'), 'local-reason');
    const why = block.findAll('p').find((p) => p.id === 'local-reason' || p.getAttribute('id') === 'local-reason');
    assert.ok(why, 'the paragraph the button points at is there');
    assert.equal(why.textContent, 'De kamer is vol.');
  } finally {
    dom.restore();
  }
});
