// Splitscreen: local players on one screen (docs/plan-splitscreen.md).
// Tokens, groups, leaving, kicks, host migration and what never gets logged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, TestClient, createRoom, joinRoom, sleep } from './helpers.js';
import { LocalTokens } from '../server/local.js';
import { ERR, CLOSE } from '../shared/messages.js';
import { MAX_LOCAL_PER_GROUP } from '../shared/constants.js';
import { checkCanStart, largestSeatedGroup } from '../shared/lobbyrules.js';
import { drawGame, availableGameIds } from '../shared/party.js';
import { getGame } from '../shared/catalog.js';
import { partyMethods } from '../server/room-party.js';

async function askLocal(main) {
  main.send('localToken');
  const msg = await main.waitFor((m) => m.t === 'localToken' || m.t === 'error');
  return msg.t === 'localToken' ? msg.token : msg;
}

// A second connection of the same device joins with the token.
async function addLocal(server, main, name = 'Speler 2', options) {
  const token = await askLocal(main);
  assert.equal(typeof token, 'string', JSON.stringify(token));
  const c = await new TestClient(server, options).open();
  c.send('join', { code: main.code, name, local: token });
  const msg = await c.waitFor((m) => m.t === 'joined' || m.t === 'error');
  c.joinResult = msg;
  if (msg.t === 'joined') {
    c.id = msg.you.id;
    c.token = msg.you.token;
    c.code = msg.room.code;
  }
  return c;
}

const roomOf = (server, code) => server.rooms.rooms.get(code);

test('a main player adds local players with one-time tokens; they show up as one group', async () => {
  const server = await startTestServer();
  try {
    const main = await createRoom(server, 'Speler', 'kartrace');
    const token = await askLocal(main);
    assert.match(token, /^[A-Za-z0-9_-]{22}$/);
    const g = await new TestClient(server).open();
    g.send('join', { code: main.code, name: 'Speler 2', local: token });
    const joined = await g.waitType('joined');
    const room = joined.room;
    assert.equal(room.players.find((p) => p.id === joined.you.id).group, main.id);
    assert.equal(room.players.find((p) => p.id === main.id).group, undefined, 'the main player has no group field');

    const again = await new TestClient(server).open();
    again.send('join', { code: main.code, name: 'Speler 3', local: token });
    assert.equal((await again.waitType('error')).code, ERR.LOCAL_EXPIRED, 'a token works once');
    const bad = await new TestClient(server).open();
    bad.send('join', { code: 'ZZZZ', name: 'X', local: 'A'.repeat(22) });
    assert.equal((await bad.waitType('error')).code, ERR.LOCAL_EXPIRED, 'unknown token, unknown room: the same answer');
    for (const c of [main, g, again, bad]) c.close();
  } finally {
    await server.close();
  }
});

test('a wrong local token is a strike, not a wrong room code', async () => {
  const server = await startTestServer();
  try {
    const main = await createRoom(server, 'Speler');
    for (let i = 0; i < 12; i++) {
      const c = await new TestClient(server, { ip: '203.0.113.9' }).open();
      c.send('join', { code: main.code, name: 'X', local: `${'B'.repeat(20)}${String(i).padStart(2, '0')}` });
      assert.equal((await c.waitType('error')).code, ERR.LOCAL_EXPIRED);
      c.close();
    }
    const after = await joinRoom(server, main.code, 'Gast', undefined, { ip: '203.0.113.9' });
    assert.equal(after.joinResult.t, 'joined', 'no join wait for that address');
    // Many wrong tokens on one connection: hung up.
    const c = await new TestClient(server).open();
    for (let i = 0; i < 60; i++) c.send('join', { code: main.code, name: 'X', local: 'C'.repeat(22) });
    assert.equal((await c.waitClose()).code, CLOSE.POLICY);
    main.close();
    after.close();
  } finally {
    await server.close();
  }
});

test('a token expires, belongs to its own room and only one is open per main player', async () => {
  const reg = new LocalTokens({ maxTokens: 3, ttlMs: 100 });
  const a = reg.issue('ABCD', 'p1', 0);
  const b = reg.issue('ABCD', 'p1', 10);
  assert.equal(reg.take(a, 20), null, 'a new token stops the older one');
  assert.deepEqual(reg.take(b, 20), { code: 'ABCD', playerId: 'p1' });
  const c = reg.issue('ABCD', 'p1', 0);
  assert.equal(reg.take(c, 150), null, 'expired');
  reg.issue('A', 'p1', 0);
  reg.issue('B', 'p1', 0);
  reg.issue('C', 'p1', 0);
  assert.equal(reg.issue('D', 'p1', 50), null, 'capped');
  assert.ok(reg.issue('D', 'p1', 200), 'a sweep makes room');
  const stored = JSON.stringify([...reg.tokens.keys(), ...reg.tokens.values()]);
  assert.ok(!stored.includes(b) && !stored.includes(c), 'only hashes are stored');

  const server = await startTestServer();
  try {
    const one = await createRoom(server, 'Een');
    const two = await createRoom(server, 'Twee');
    const token = await askLocal(one);
    const c2 = await new TestClient(server).open();
    c2.send('join', { code: two.code, name: 'X', local: token });
    assert.equal((await c2.waitType('error')).code, ERR.LOCAL_EXPIRED, 'not for another room');
    for (const c of [one, two, c2]) c.close();
  } finally {
    await server.close();
  }
});

test('at most four players per screen; a full room refuses; only the main player asks, in the lobby', async () => {
  const server = await startTestServer();
  try {
    const main = await createRoom(server, 'Speler', 'tag');
    const guests = [];
    for (let i = 2; i <= MAX_LOCAL_PER_GROUP; i++) {
      const g = await addLocal(server, main, `Speler ${i}`);
      assert.equal(g.joinResult.t, 'joined');
      guests.push(g);
    }
    assert.equal((await askLocal(main)).code, ERR.LOCAL_FULL, 'a fifth one does not fit');
    guests[0].send('localToken');
    assert.equal((await guests[0].waitType('error')).code, ERR.LOCAL_FULL, 'a guest cannot add players');

    // Room of six full of people: no token.
    const others = [await joinRoom(server, main.code, 'Een'), await joinRoom(server, main.code, 'Twee')];
    guests[0].send('localRemove', { id: guests[1].id }); // not its own guest: ignored
    await sleep(30);
    assert.equal(roomOf(server, main.code).players.length, 6);
    main.send('localRemove', { id: guests[2].id });
    await guests[2].waitFor((m) => m.t === 'room' && m.room === null);
    assert.equal(roomOf(server, main.code).players.length, 5);
    const token = await askLocal(main);
    const late = await joinRoom(server, main.code, 'Drie'); // the last place goes to someone else
    const g = await new TestClient(server).open();
    g.send('join', { code: main.code, name: 'Speler 4', local: token });
    assert.equal((await g.waitType('error')).code, ERR.ROOM_FULL);
    assert.equal((await askLocal(main)).code, ERR.LOCAL_FULL, 'full room: no token');

    // Not during a game.
    late.close();
    others[1].send('leave');
    await sleep(50);
    for (const c of [...others, ...guests.slice(0, 2)]) c.send('ready', { ready: true });
    await sleep(30);
    main.send('start');
    await main.waitType('start');
    assert.equal((await askLocal(main)).code, ERR.LOCAL_FULL, 'only in the lobby');
    for (const c of [main, ...guests, ...others, g]) c.close();
  } finally {
    await server.close();
  }
});

test('guests are never host; the main player leaving takes them along', async () => {
  const server = await startTestServer();
  try {
    const main = await createRoom(server, 'Speler', 'tag');
    const g2 = await addLocal(server, main, 'Speler 2');
    const g3 = await addLocal(server, main, 'Speler 3');
    const other = await joinRoom(server, main.code, 'Buur');
    g2.send('start');
    assert.equal((await g2.waitType('error')).code, ERR.NOT_HOST);

    main.send('leave');
    await g2.waitFor((m) => m.t === 'room' && m.room === null);
    await g3.waitFor((m) => m.t === 'room' && m.room === null);
    const room = roomOf(server, main.code);
    assert.deepEqual(room.players.map((p) => p.id), [other.id]);
    assert.equal(room.hostId, other.id, 'the host moves to someone from another screen');
    for (const c of [main, g2, g3, other]) c.close();
  } finally {
    await server.close();
  }
});

test('host migration skips guests; the main player timing out takes them along', async () => {
  const server = await startTestServer({ timing: { reconnectGraceMs: 150, hostMigrateDelayMs: 50 } });
  try {
    const host = await createRoom(server, 'Host', 'tag');
    const main = await joinRoom(server, host.code, 'Speler');
    const g2 = await addLocal(server, main, 'Speler 2');
    // The host drops; the guest joined later than the main player, but even
    // if the main player is gone too, a guest never becomes host.
    host.close();
    await sleep(120);
    const room = roomOf(server, host.code);
    assert.equal(room.hostId, main.id);
    main.close();
    await sleep(400);
    assert.ok(!room.players.some((p) => p.id === g2.id), 'the guest left with its main player');
    g2.close();
  } finally {
    await server.close();
  }
});

test('during a game a leaving main player and its guests are replaced by bots', async () => {
  const server = await startTestServer();
  try {
    const host = await createRoom(server, 'Host', 'tag');
    const main = await joinRoom(server, host.code, 'Speler');
    const g2 = await addLocal(server, main, 'Speler 2');
    for (const c of [main, g2]) c.send('ready', { ready: true });
    await sleep(30);
    host.send('start');
    await host.waitType('start');
    main.send('leave');
    await g2.waitFor((m) => m.t === 'room' && m.room === null);
    const state = await host.latestRoom(60);
    assert.equal(state.state, 'playing');
    for (const id of [main.id, g2.id]) {
      const p = state.players.find((x) => x.id === id);
      assert.equal(p.bot, 'normal');
      assert.equal(p.group, undefined, 'bots never belong to a group');
    }
    for (const c of [host, main, g2]) c.close();
  } finally {
    await server.close();
  }
});

test('kick: a guest alone and without bar, the main player with the whole screen and a bar', async () => {
  const server = await startTestServer();
  try {
    const host = await createRoom(server, 'Host', 'tag');
    const ip = { ip: '198.51.100.20' };
    const main = await joinRoom(server, host.code, 'Speler', undefined, ip);
    const g2 = await addLocal(server, main, 'Speler 2', ip);
    const g3 = await addLocal(server, main, 'Speler 3', ip);

    host.send('kick', { id: g2.id });
    assert.equal((await g2.waitType('error')).code, ERR.KICKED);
    await g2.waitClose();
    const back = await addLocal(server, main, 'Speler 2', ip);
    assert.equal(back.joinResult.t, 'joined', 'no bar after kicking a guest');

    host.send('kick', { id: main.id });
    for (const c of [main, g3, back]) {
      assert.equal((await c.waitType('error')).code, ERR.KICKED);
      await c.waitClose();
    }
    assert.deepEqual(roomOf(server, host.code).players.map((p) => p.id), [host.id]);
    const again = await joinRoom(server, host.code, 'Weer', undefined, ip);
    assert.equal(again.joinResult.code, ERR.KICKED, 'the address is barred');
    for (const c of [host, again]) c.close();
  } finally {
    await server.close();
  }
});

test('a guest reconnects with its own seat token and keeps its group', async () => {
  const server = await startTestServer();
  try {
    const main = await createRoom(server, 'Speler', 'tag');
    const g2 = await addLocal(server, main, 'Speler 2');
    g2.close();
    await sleep(30);
    const back = await joinRoom(server, main.code, 'Speler 2', g2.token);
    assert.equal(back.joinResult.t, 'joined');
    assert.equal(back.id, g2.id);
    assert.equal(back.joinResult.room.players.find((p) => p.id === g2.id).group, main.id);
    // A seat token wins over a (stale) local token.
    back.close();
    await sleep(30);
    const c = await new TestClient(server).open();
    c.send('join', { code: main.code, name: 'x', token: g2.token, local: 'D'.repeat(22) });
    assert.equal((await c.waitFor((m) => m.t === 'joined' || m.t === 'error')).t, 'joined');
    for (const x of [main, c]) x.close();
  } finally {
    await server.close();
  }
});

test('games with secret information do not start with two players of one screen in a seat', async () => {
  const server = await startTestServer();
  try {
    const main = await createRoom(server, 'Speler', 'battleship');
    const g2 = await addLocal(server, main, 'Speler 2');
    g2.send('ready', { ready: true });
    await sleep(30);
    main.send('start');
    const err = await main.waitType('error');
    assert.equal(err.code, ERR.CANNOT_START);
    assert.match(err.reason, /één scherm/);
    // The guest watches, a bot plays: fine.
    g2.send('role', { role: 'spectator' });
    main.send('addBot', {});
    await sleep(30);
    main.send('start');
    await main.waitType('start');
    for (const c of [main, g2]) c.close();
  } finally {
    await server.close();
  }
});

test('lobby rules: largest group, secret games, random draws skip them', () => {
  const p = (id, extra = {}) => ({ id, name: id, role: 'player', ready: true, connected: true, bot: null, ...extra });
  const room = (game, players) => ({ game, state: 'lobby', hostId: 'p1', players });
  const group = [p('p1'), p('p2', { group: 'p1' }), p('p3')];
  assert.equal(largestSeatedGroup(room('pesten', group)), 2);
  assert.equal(checkCanStart(room('pesten', group)).ok, false);
  assert.equal(checkCanStart(room('kartrace', group)).ok, true);
  const watching = [p('p1'), p('p2', { group: 'p1', role: 'spectator' }), p('p3')];
  assert.equal(checkCanStart(room('pesten', watching)).ok, true, 'a guest who watches is fine');

  const secret = availableGameIds().filter((id) => getGame(id).split === false);
  assert.ok(secret.includes('battleship') && secret.includes('pesten') && secret.includes('hide') && secret.includes('quiz'));
  for (let i = 0; i < 200; i++) {
    const id = drawGame(availableGameIds(), { humans: 2, bots: 0, shared: true, rng: () => i / 200 });
    assert.ok(!secret.includes(id), `drew ${id}`);
  }
  assert.equal(drawGame(['pesten'], { humans: 2, shared: true }), null, 'nothing else in the pool: no draw');
});

test('headcount: secret games only drop out when two from one screen want to play', () => {
  const count = (players) => partyMethods.headcount.call({ players });
  const p = (id, extra = {}) => ({ id, isBot: false, wantsToPlay: true, ...extra });
  assert.equal(count([p('p1'), p('p2', { group: 'p1' })]).shared, true);
  const r = count([p('p1', { wantsToPlay: false }), p('p2', { group: 'p1' }), p('p3')]);
  assert.equal(r.shared, false, 'the main player watches, one guest plays: like checkCanStart');
  assert.equal(r.humans, 2);
  assert.equal(count([p('p1'), p('p2', { group: 'p1', wantsToPlay: false }), p('p3')]).shared, false);
  assert.equal(count([p('p1', { wantsToPlay: false }), p('p2', { group: 'p1' }), p('p3', { group: 'p1' })]).shared, true, 'two guests');
});

test('local tokens never end up in a log line', async () => {
  const lines = [];
  const push = (m, d) => lines.push(m + JSON.stringify(d ?? {}));
  const log = { isDebug: true, error: push, warn: push, info: push, debug: push };
  const server = await startTestServer({ log });
  try {
    const main = await createRoom(server, 'Speler', 'kartrace');
    const secrets = [];
    const g2 = await addLocal(server, main, 'Speler 2');
    const used = await askLocal(main);
    secrets.push(used);
    const c = await new TestClient(server).open();
    c.send('join', { code: main.code, name: 'x', local: used });
    await c.waitType('joined');
    c.send('join', { code: main.code, name: 'x', local: used });
    await c.waitType('error');
    main.send('localRemove', { id: c.id });
    main.send('leave');
    await sleep(50);
    assert.ok(lines.some((l) => l.startsWith('local join')));
    for (const s of secrets) for (const l of lines) assert.ok(!l.includes(s), `secret in: ${l}`);
    for (const x of [main, g2, c]) x.close();
  } finally {
    await server.close();
  }
});

test('a guest whose seat is gone never comes back as a new player (seat: true)', async () => {
  const server = await startTestServer({ timing: { reconnectGraceMs: 100 } });
  try {
    const main = await createRoom(server, 'Speler', 'tag');
    const g2 = await addLocal(server, main, 'Speler 2');
    main.close();
    g2.close();
    await sleep(350); // grace over: the screen is gone
    const keep = await createRoom(server, 'Ander', 'tag'); // so the server has a room to look at
    const back = await new TestClient(server).open();
    back.send('join', { code: main.code, name: 'Speler 2', token: g2.token, seat: true });
    const msg = await back.waitFor((m) => m.t === 'joined' || m.t === 'error');
    assert.ok(msg.t === 'error' && [ERR.SEAT_GONE, ERR.ROOM_NOT_FOUND].includes(msg.code), JSON.stringify(msg));
    const room = roomOf(server, main.code);
    assert.ok(!room || !room.players.some((p) => p.name === 'Speler 2'), 'no new player');
    // In a room that still exists: SEAT_GONE, nobody added.
    const other = await joinRoom(server, keep.code, 'Buur');
    const ghost = await new TestClient(server).open();
    ghost.send('join', { code: keep.code, name: 'X', token: 'Q'.repeat(24), seat: true });
    assert.equal((await ghost.waitType('error')).code, ERR.SEAT_GONE);
    assert.equal(roomOf(server, keep.code).players.length, 2);
    for (const c of [back, keep, other, ghost]) c.close();
  } finally {
    await server.close();
  }
});

test('a kicked guest from another address is barred; tokens of a closed room stop', async () => {
  const server = await startTestServer();
  try {
    const host = await createRoom(server, 'Host', 'tag');
    const main = await joinRoom(server, host.code, 'Speler', undefined, { ip: '198.51.100.30' });
    const far = await addLocal(server, main, 'Elders', { ip: '203.0.113.40' });
    host.send('kick', { id: far.id });
    await far.waitClose();
    const again = await joinRoom(server, host.code, 'Elders', undefined, { ip: '203.0.113.40' });
    assert.equal(again.joinResult.code, ERR.KICKED, 'a token passed on does not get round the bar');
    for (const c of [host, main, again]) c.close();
  } finally {
    await server.close();
  }
  const reg = new LocalTokens({ maxTokens: 10 });
  const t = reg.issue('ABCD', 'p1');
  reg.issue('WXYZ', 'p1');
  reg.revokeCode('ABCD');
  assert.equal(reg.take(t), null);
  assert.equal(reg.size, 1);
});
