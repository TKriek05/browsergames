// The client statistics module (public/js/core/stats.js): only allowed,
// anonymous fields reach Umami, and nothing breaks without it.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { track, payload, gameStarted, gameEnded, partyMode } from '../public/js/core/stats.js';

const ALLOWED = {
  game_start: ['game', 'players', 'bots', 'mode'],
  game_end: ['game', 'players', 'duur', 'afgemaakt'],
  party_mode: ['mode'],
};
const SECRETS = ['Timon', 'KXQF', 'tok_9f8e7d6c5b4a', 'hallo allemaal', 'e2e4'];

function fakeUmami() {
  const sent = [];
  globalThis.umami = { track: (name, data) => sent.push({ name, data }) };
  return sent;
}

afterEach(() => {
  delete globalThis.umami;
});

function assertClean(sent) {
  for (const { name, data } of sent) {
    assert.ok(Object.hasOwn(ALLOWED, name), name);
    for (const key of Object.keys(data)) assert.ok(ALLOWED[name].includes(key), `${name}.${key}`);
    for (const value of Object.values(data)) {
      assert.ok(['string', 'number'].includes(typeof value), `${name}: ${typeof value}`);
      if (typeof value === 'string') assert.ok(value.length <= 32);
    }
    const text = JSON.stringify(data);
    for (const secret of SECRETS) assert.ok(!text.includes(secret), `${name} leaks ${secret}`);
  }
}

const room = (over = {}) => ({
  code: 'KXQF',
  state: 'lobby',
  hostId: 'p1',
  party: { mode: 'tournament' },
  players: [
    { id: 'p1', name: 'Timon', role: 'player', bot: null },
    { id: 'p2', name: 'Bot', role: 'player', bot: 'hard' },
    { id: 'p3', name: 'Kijker', role: 'spectator', bot: null },
  ],
  ...over,
});
const session = (r, me = 'p1') => ({ me, room: r, token: 'tok_9f8e7d6c5b4a', get isHost() { return this.room?.hostId === this.me; } });

test('without window.umami nothing happens and nothing throws', () => {
  delete globalThis.umami;
  assert.equal(track('game_start', { game: 'chess' }), false);
  const s = session(room());
  assert.doesNotThrow(() => {
    partyMode(s);
    gameStarted(s, { game: 'chess' });
    gameEnded(s, { reason: 'finished' });
    gameStarted(null, null);
    gameEnded(undefined, undefined);
    partyMode({});
  });
});

test('a broken or odd umami never throws', () => {
  globalThis.umami = { track: () => { throw new Error('offline'); } };
  assert.equal(track('game_start', { game: 'chess' }), false);
  globalThis.umami = { track: 'nope' };
  assert.equal(track('game_start', { game: 'chess' }), false);
  globalThis.umami = null;
  assert.equal(track('game_start', { game: 'chess' }), false);
});

test('payload keeps only the allowed fields, whatever is passed in', () => {
  const sent = fakeUmami();
  const evil = {
    game: 'chess', players: 2, bots: 1, mode: 'free', duur: 61.4, afgemaakt: true,
    name: 'Timon', code: 'KXQF', room: 'KXQF', token: 'tok_9f8e7d6c5b4a', chat: 'hallo allemaal', move: 'e2e4',
    url: 'https://x/?room=KXQF', names: ['Timon'], results: { rows: [{ name: 'Timon' }] },
  };
  for (const name of Object.keys(ALLOWED)) assert.equal(track(name, evil), true);
  assert.equal(track('chat', evil), false, 'unknown events are dropped');
  assert.equal(track('toString', evil), false);
  assertClean(sent);
  assert.deepEqual(sent.map((e) => e.data), [
    { game: 'chess', players: 2, bots: 1, mode: 'free' },
    { game: 'chess', players: 2, duur: 61, afgemaakt: 'ja' },
    { mode: 'free' },
  ]);
});

test('values that are not short ids or small numbers are dropped', () => {
  assert.deepEqual(payload('game_start', { game: 'Timon KXQF', players: 2.5, bots: -1, mode: { a: 1 } }), {});
  assert.deepEqual(payload('game_start', { game: 'x'.repeat(40), players: '2', bots: 99 }), {});
  assert.deepEqual(payload('game_end', { duur: Infinity, afgemaakt: 'ja' }), {});
  assert.deepEqual(payload('game_end', { duur: 1e9 }), { duur: 6 * 60 * 60 });
  assert.equal(payload('nope', {}), null);
});

test('host flow: party mode, start with counts, end with duration', () => {
  const sent = fakeUmami();
  const r = room();
  const s = session(r);
  partyMode(s);
  partyMode(s); // same mode: nothing new
  gameStarted(s, { game: 'checkers4', settings: { secret: 'KXQF' } });
  gameStarted(s, { game: 'checkers4' }); // reconnect within the page
  gameEnded(s, { reason: 'aborted', results: { rows: [{ name: 'Timon' }] } });
  gameEnded(s, { reason: 'finished' }); // no matching start
  s.room = { ...r, party: { mode: 'vote' } };
  partyMode(s);
  assertClean(sent);
  assert.deepEqual(sent.map((e) => e.name), ['party_mode', 'game_start', 'game_end', 'party_mode']);
  assert.deepEqual(sent[1].data, { game: 'checkers4', players: 1, bots: 1, mode: 'tournament' });
  assert.equal(sent[2].data.afgemaakt, 'nee');
  assert.equal(sent[2].data.players, 1);
  assert.ok(Number.isInteger(sent[2].data.duur));
  assert.deepEqual(sent[3].data, { mode: 'vote' });
});

test('a missed END does not block or distort the next game', () => {
  const sent = fakeUmami();
  const s = session(room({ code: 'MNPQ' }));
  partyMode(s);
  gameStarted(s, { game: 'chess' });
  s.room = room({ code: 'MNPQ', state: 'playing' });
  partyMode(s);
  gameStarted(s, { game: 'chess' }); // reconnect during the game: still the same one
  s.room = room({ code: 'MNPQ' }); // the game ended while the host was offline: no END
  partyMode(s);
  gameStarted(s, { game: 'reversi' });
  s.room = room({ code: 'MNPQ', state: 'playing' });
  partyMode(s);
  gameEnded(s, { reason: 'finished' });
  assertClean(sent);
  assert.deepEqual(sent.map((e) => [e.name, e.data.game]), [
    ['party_mode', undefined], ['game_start', 'chess'], ['game_start', 'reversi'], ['game_end', 'reversi'],
  ]);
});

test('only the host reports, and a rejoin into a running game is not a start', () => {
  const sent = fakeUmami();
  const guest = session(room({ code: 'ABCD' }), 'p2');
  partyMode(guest);
  gameStarted(guest, { game: 'chess' });
  gameEnded(guest, { reason: 'finished' });
  const rejoin = session(room({ code: 'EFGH', state: 'playing' }));
  partyMode(rejoin); // new room: its mode counts once
  gameStarted(rejoin, { game: 'chess' });
  gameEnded(rejoin, { reason: 'finished' });
  assert.deepEqual(sent.map((e) => e.name), ['party_mode']);
});
