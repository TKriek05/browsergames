// The client statistics module (public/js/core/stats.js): only allowed,
// anonymous fields reach Umami, and nothing breaks without it.
import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  track, payload, gameStarted, gameEnded, roomChanged, failed, reconnected, device, SETTLE_MS,
} from '../public/js/core/stats.js';
import { ERR } from '../shared/messages.js';
import { CATALOG } from '../shared/catalog.js';

const ALLOWED = {
  lobby: ['players', 'bots', 'kijkers'],
  party_mode: ['mode', 'order', 'lengte', 'pool'],
  game_gekozen: ['game', 'via'],
  game_start: ['game', 'players', 'bots', 'mode', 'kaart', 'variant', 'telefoon', 'telefoons', 'lokaal'],
  game_end: ['game', 'players', 'duur', 'afgemaakt'],
  pad_koppelen: ['telefoons'],
  pad_ontkoppelen: ['telefoons'],
  reconnect: ['fase', 'game'],
  fout: ['code'],
  apparaat: ['touch', 'scherm'],
};
const SECRETS = ['Timon', 'KXQF', 'tok_9f8e7d6c5b4a', 'hallo allemaal', 'e2e4'];

function fakeUmami() {
  const sent = [];
  globalThis.umami = { track: (name, data) => sent.push({ name, data }) };
  return sent;
}

mock.timers.enable({ apis: ['setTimeout'] });
afterEach(() => {
  mock.timers.tick(SETTLE_MS); // nothing pending into the next test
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
    roomChanged(s, null);
    mock.timers.tick(SETTLE_MS);
    gameStarted(s, { game: 'chess' });
    gameEnded(s, { reason: 'finished' });
    gameStarted(null, null);
    gameEnded(undefined, undefined);
    roomChanged({});
    roomChanged(null);
    roomChanged(session({ code: 'QQQQ', state: 'lobby', players: null }));
    reconnected(s);
    reconnected(null);
    failed('KICKED');
    failed(undefined);
    device(true, 800);
    device(undefined, NaN);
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
    order: 'vote', lengte: 7, pool: 12, kijkers: 1, via: 'stemmen', kaart: 'canyon', variant: 'coop', telefoon: true, telefoons: 2, lokaal: 3,
    fase: 'spel', touch: false, scherm: 'groot',
    name: 'Timon', code: 'KXQF', room: 'KXQF', token: 'tok_9f8e7d6c5b4a', chat: 'hallo allemaal', move: 'e2e4',
    url: 'https://x/?room=KXQF', names: ['Timon'], results: { rows: [{ name: 'Timon' }] },
  };
  for (const name of Object.keys(ALLOWED)) assert.equal(track(name, evil), true);
  assert.equal(track('chat', evil), false, 'unknown events are dropped');
  assert.equal(track('toString', evil), false);
  assertClean(sent);
  assert.deepEqual(Object.fromEntries(sent.map((e) => [e.name, e.data])), {
    lobby: { players: 2, bots: 1, kijkers: 1 },
    party_mode: { mode: 'free', order: 'vote', lengte: 7, pool: 12 },
    game_gekozen: { game: 'chess', via: 'stemmen' },
    game_start: { game: 'chess', players: 2, bots: 1, mode: 'free', kaart: 'canyon', variant: 'coop', telefoon: 'ja', telefoons: 2, lokaal: 3 },
    game_end: { game: 'chess', players: 2, duur: 61, afgemaakt: 'ja' },
    pad_koppelen: { telefoons: 2 },
    pad_ontkoppelen: { telefoons: 2 },
    reconnect: { fase: 'spel', game: 'chess' },
    fout: {}, // KXQF is no error code
    apparaat: { touch: 'nee', scherm: 'groot' },
  });
});

// Every field of every event, filled with things that may never leave the page.
for (const [name, fields] of Object.entries(ALLOWED)) {
  test(`${name}: names, codes, tokens, chat and free text never get through`, () => {
    for (const bad of [...SECRETS, 'timon', 'kxqf', ['chess'], { toString: () => 'chess' }, 'constructor', -1, 1e6, null]) {
      const out = payload(name, Object.fromEntries([...fields, 'name', 'code2'].map((f) => [f, bad])));
      delete out.duur; // a duration may be 1e6: it is capped
      assert.deepEqual(out, {}, `${name}: ${JSON.stringify(bad)}`);
    }
  });
}

test('values that are not short ids or small numbers are dropped', () => {
  assert.deepEqual(payload('game_start', { game: 'Timon KXQF', players: 2.5, bots: -1, mode: { a: 1 } }), {});
  assert.deepEqual(payload('game_start', { game: 'x'.repeat(40), players: '2', bots: 99 }), {});
  assert.deepEqual(payload('game_end', { duur: Infinity, afgemaakt: 'ja' }), {});
  assert.deepEqual(payload('game_end', { duur: 1e9 }), { duur: 6 * 60 * 60 });
  assert.equal(payload('nope', {}), null);
});

const settle = () => mock.timers.tick(SETTLE_MS);
// Applies a room update like session.js does.
function update(s, over) {
  const prev = s.room;
  s.room = { ...prev, ...over };
  roomChanged(s, prev);
}

test('host flow: lobby, party mode, start with settings and phones, end with duration', () => {
  const sent = fakeUmami();
  const s = session(room({ game: 'kartrace', phones: 1, party: { mode: 'tournament', order: 'random', length: 7, pool: ['chess', 'ludo'] } }));
  roomChanged(s, null);
  roomChanged(s, s.room); // same room: nothing new
  assert.equal(sent.length, 0, 'waits until the lobby settles');
  settle();
  gameStarted(s, { game: 'kartrace', settings: { track: 'canyon', laps: 3, items: true, secret: 'KXQF' } });
  gameStarted(s, { game: 'kartrace' }); // reconnect within the page
  gameEnded(s, { reason: 'aborted', results: { rows: [{ name: 'Timon' }] } });
  gameEnded(s, { reason: 'finished' }); // no matching start
  assertClean(sent);
  assert.deepEqual(sent.map((e) => e.name), ['lobby', 'party_mode', 'game_start', 'game_end']);
  assert.deepEqual(sent[0].data, { players: 1, bots: 1, kijkers: 1 });
  assert.deepEqual(sent[1].data, { mode: 'tournament', order: 'random', lengte: 7, pool: 2 });
  assert.deepEqual(sent[2].data, { game: 'kartrace', players: 1, bots: 1, mode: 'tournament', kaart: 'canyon', telefoon: 'ja', telefoons: 1, lokaal: 1 });
  assert.equal(sent[3].data.afgemaakt, 'nee');
  assert.equal(sent[3].data.players, 1);
  assert.ok(Number.isInteger(sent[3].data.duur));
});

test('a lobby that fills up counts once; a quick start sends it first', () => {
  const sent = fakeUmami();
  const s = session(room({ code: 'FGHJ', players: [{ id: 'p1', role: 'player', bot: null }], party: { mode: 'free' } }));
  roomChanged(s, null);
  for (let n = 2; n <= 4; n++) {
    mock.timers.tick(SETTLE_MS - 1);
    update(s, { players: [...s.room.players, { id: `p${n}`, role: 'player', bot: null }] });
  }
  gameStarted(s, { game: 'ludo' });
  settle();
  assertClean(sent);
  assert.deepEqual(sent.map((e) => e.name), ['lobby', 'party_mode', 'game_start']);
  assert.equal(sent[0].data.players, 4);
  assert.deepEqual(sent[2].data, { game: 'ludo', players: 4, bots: 0, mode: 'free', telefoon: 'nee', telefoons: 0, lokaal: 1 });
});

test('kaart and variant: only the setting that matters in this game', () => {
  const sent = fakeUmami();
  const s = session(room({ code: 'BRWL' }));
  const start = (game, settings) => {
    sent.length = 0;
    gameStarted(s, { game, settings });
    gameEnded(s, { reason: 'finished' });
    const { kaart, variant } = sent.find((e) => e.name === 'game_start').data;
    return [kaart, variant];
  };
  roomChanged(s, null);
  assert.deepEqual(start('brawl', { mode: 'parcours', stage: 'zolder', course: 'klusdag' }), ['klusdag', 'parcours']);
  assert.deepEqual(start('brawl', { mode: 'levens', stage: 'zolder', course: 'klusdag' }), ['zolder', 'levens']);
  assert.deepEqual(start('kartrace', { track: 'zolder' }), [undefined, undefined], 'a value of another game');
  assert.deepEqual(start('chess', { map: 'stad' }), [undefined, undefined]);
  assertClean(sent);
  // Every map and variant of the catalog gets through as it is.
  for (const g of Object.values(CATALOG)) {
    for (const x of g.settings.filter((o) => ['track', 'map', 'arena', 'landscape'].includes(o.key))) {
      for (const o of x.options) assert.equal(payload('game_start', { kaart: o.value }).kaart, o.value);
    }
  }
});

test('game_gekozen: by the host, by votes or by a draw, only the final choice', () => {
  const sent = fakeUmami();
  const s = session(room({ code: 'GKZN', game: 'chess', party: { mode: 'free', draws: 0 } }));
  roomChanged(s, null);
  update(s, { game: 'ludo' });
  update(s, { game: 'goose' });
  settle();
  update(s, { game: 'reversi', party: { mode: 'vote', draws: 0 } });
  settle();
  update(s, { game: 'quiz', party: { mode: 'vote', draws: 1 } });
  settle();
  assertClean(sent);
  assert.deepEqual(sent.filter((e) => e.name === 'game_gekozen').map((e) => [e.data.game, e.data.via]), [
    ['goose', 'host'], ['reversi', 'stemmen'], ['quiz', 'willekeurig'],
  ]);
});

test('phones: pairing and unpairing with the number left, also during a game', () => {
  const sent = fakeUmami();
  const s = session(room({ code: 'PHNE', phones: 1 })); // already paired when we came in
  roomChanged(s, null);
  update(s, { phones: 2 });
  update(s, { phones: 2 });
  update(s, { state: 'playing', phones: 1 });
  assertClean(sent);
  assert.deepEqual(sent.map((e) => [e.name, e.data.telefoons]), [['pad_koppelen', 2], ['pad_ontkoppelen', 1]]);
});

test('a missed END does not block or distort the next game', () => {
  const sent = fakeUmami();
  const s = session(room({ code: 'MNPQ' }));
  roomChanged(s, null);
  gameStarted(s, { game: 'chess' });
  update(s, { state: 'playing' });
  gameStarted(s, { game: 'chess' }); // reconnect during the game: still the same one
  update(s, { state: 'lobby' }); // the game ended while the host was offline: no END
  gameStarted(s, { game: 'reversi' });
  update(s, { state: 'playing' });
  gameEnded(s, { reason: 'error' });
  assertClean(sent);
  assert.deepEqual(sent.slice(2).map((e) => [e.name, e.data.game ?? e.data.code]), [
    ['game_start', 'chess'], ['game_start', 'reversi'], ['game_end', 'reversi'], ['fout', 'SPEL_GESTOPT'],
  ]);
});

test('only the host reports the room, and a rejoin into a running game is not a start', () => {
  const sent = fakeUmami();
  const guest = session(room({ code: 'ABCD', game: 'chess' }), 'p2');
  roomChanged(guest, null);
  update(guest, { game: 'ludo', phones: 1 });
  gameStarted(guest, { game: 'ludo' });
  gameEnded(guest, { reason: 'finished' });
  settle();
  assert.deepEqual(sent, []);
  // The host leaves: the new host only tells what changed from here on.
  update(guest, { hostId: 'p2' });
  settle();
  assert.deepEqual(sent, []);
  update(guest, { players: guest.room.players.slice(1) });
  settle();
  assert.deepEqual(sent, [{ name: 'lobby', data: { players: 0, bots: 1, kijkers: 1 } }]);

  sent.length = 0;
  const rejoin = session(room({ code: 'EFGH', state: 'playing' }));
  roomChanged(rejoin, null);
  gameStarted(rejoin, { game: 'chess' });
  gameEnded(rejoin, { reason: 'finished' });
  settle();
  assert.deepEqual(sent, []);
});

test('leaving before the lobby settles sends nothing', () => {
  const sent = fakeUmami();
  const s = session(room({ code: 'LEAV' }));
  roomChanged(s, null);
  s.room = null;
  settle();
  assert.deepEqual(sent, []);
});

test('reconnect, fout and apparaat: this page, without any text', () => {
  const sent = fakeUmami();
  const s = session(room({ code: 'RCNN', game: 'fish', state: 'playing' }), 'p2');
  reconnected(s);
  reconnected(session(null));
  failed(ERR.ROOM_FULL);
  failed('Deze kamer KXQF zit vol');
  failed(null);
  device(true, 844);
  device(false, 1920); // once per page load
  assertClean(sent);
  assert.deepEqual(sent, [
    { name: 'reconnect', data: { fase: 'spel', game: 'fish' } },
    { name: 'fout', data: { code: 'ROOM_FULL' } },
    { name: 'apparaat', data: { touch: 'ja', scherm: 'klein' } },
  ]);
  for (let i = 0; i < 50; i++) failed(ERR.RATE_LIMITED);
  assert.ok(sent.length <= 22, 'a loop of errors is capped');
});
