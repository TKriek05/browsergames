// The server keeps running whatever happens in one room: people leave or are
// kicked in any phase of any game, or a game throws an error.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, createRoom, joinRoom, sleep } from './helpers.js';
import { Room } from '../server/room.js';
import { registry } from '../server/games/index.js';
import { shutdownAi } from '../server/ai/index.js';
import { availableGameIds } from '../shared/party.js';
import { C2S, ERR } from '../shared/messages.js';
import { ByteWriter, encodeInput } from '../shared/binary.js';

const SCOUT_S = 150; // how long we look for phases in each game
const AFTER_S = 8; // how long a game goes on after everyone left

after(() => shutdownAi());

const fakeConn = () => ({ send() {}, sendRaw() {}, error() {}, close() {}, backlogged: false, room: null, player: null });
const quietLog = { info() {}, warn() {}, debug() {}, error(msg, data) { throw new Error(`${msg}: ${data?.err}`); } };

// A room with a watching host, one human player and bots on every other seat.
// The tests run the ticks themselves; errors are not caught here.
function startRoom(gameId) {
  const room = new Room({ code: 'TEST', gameId, registry, creatorIp: 'test', timing: {}, log: quietLog });
  const host = room.addHuman(fakeConn(), 'Host');
  room.handle(host, { t: C2S.ROLE, role: 'spectator' });
  const guest = room.addHuman(fakeConn(), 'Gast');
  room.fillBots('easy');
  guest.ready = true;
  room.start(host);
  room.loop.stop();
  assert.equal(room.state, 'playing', `${gameId} starts`);
  return { room, host, guest };
}

// Splitscreen: one screen with a main player and two local guests (as many
// as fit get a seat; with secret information the guests watch), bots on the rest.
function startGroupRoom(gameId) {
  const room = new Room({ code: 'TEST', gameId, registry, creatorIp: 'test', timing: {}, log: quietLog, locals: null });
  const host = room.addHuman(fakeConn(), 'Host');
  room.handle(host, { t: C2S.ROLE, role: 'spectator' });
  const head = room.addHuman(fakeConn(), 'Hoofd');
  const guests = [room.addLocal(fakeConn(), 'Gast 2', head), room.addLocal(fakeConn(), 'Gast 3', head)];
  for (const g of guests) {
    if (room.meta.split === false) room.handle(g, { t: C2S.ROLE, role: 'spectator' });
    g.ready = true;
  }
  head.ready = true;
  room.fillBots('easy');
  room.start(host);
  room.loop.stop();
  assert.equal(room.state, 'playing', `${gameId} starts with a local group`);
  return { room, head, guests };
}

const yieldNow = () => new Promise((r) => setImmediate(r));

async function run(room, seconds, until = () => false) {
  const dt = 1 / room.loop.tickRate;
  for (let i = 0; i < seconds / dt && room.game; i++) {
    if (until(i)) return;
    room.game.tick(dt);
    if (i % 3 === 0) room.loop.sendSnapshot();
    if (i % 10 === 0) await yieldNow(); // bot moves of board games
  }
}

// One moment per phase, plus a few fixed ones for games without phases.
async function moments(gameId) {
  const { room } = startRoom(gameId);
  const seen = new Map([['start', () => true]]);
  await run(room, SCOUT_S, () => {
    const phase = room.game.phase;
    if (phase !== undefined && !seen.has(phase)) seen.set(phase, (game) => game.phase === phase);
    return false;
  });
  room.close('test');
  if (seen.size === 1) {
    for (const s of [1, 5, 15]) seen.set(`${s} s`, (game, i) => i >= s * room.loop.tickRate);
  }
  return seen;
}

for (const gameId of availableGameIds()) {
  test(`${gameId}: everyone can be kicked or leave in every phase`, async () => {
    for (const [name, reached] of await moments(gameId)) {
      // Kicks by the host: bots stay, a human is replaced by a bot.
      const a = startRoom(gameId);
      await run(a.room, SCOUT_S, (i) => reached(a.room.game, i));
      if (a.room.game) {
        const seats = a.room.seated.length;
        for (const p of a.room.seated) a.room.handle(a.host, { t: C2S.KICK, id: p.id });
        assert.equal(a.room.seated.length, seats, `${name}: seats stay taken`);
        assert.ok(a.guest.isBot, `${name}: a bot took over`);
        await run(a.room, AFTER_S);
      }
      a.room.close('test');

      // The game module itself also copes with every seat becoming empty.
      const b = startRoom(gameId);
      await run(b.room, SCOUT_S, (i) => reached(b.room.game, i));
      if (b.room.game) {
        for (const p of b.room.seated) b.room._remove(p);
        await run(b.room, AFTER_S);
      }
      b.room.close('test');

      // A main player leaves: its local guests go too, bots take the seats.
      const c = startGroupRoom(gameId);
      await run(c.room, SCOUT_S, (i) => reached(c.room.game, i));
      if (c.room.game) {
        c.room.vacate(c.head, 'left');
        for (const g of c.guests) assert.ok(g.isBot || !c.room.players.includes(g), `${name}: guest left with the group`);
        await run(c.room, AFTER_S);
      }
      c.room.close('test');
    }
  });
}

test('a kick during a turn does not stop the server', async () => {
  const server = await startTestServer();
  try {
    const host = await createRoom(server, 'Host', 'artillery');
    host.send('role', { role: 'spectator' });
    host.send('fillBots', { level: 'easy' });
    await sleep(50);
    host.send('start');
    await host.waitType('start');
    const room = server.rooms.rooms.get(host.code);
    const seats = room.seated.map((p) => p.id);
    for (const id of seats) host.send('kick', { id });
    await sleep(100);
    assert.deepEqual(room.seated.map((p) => p.id), seats, 'bots stay during a game');

    host.send('toLobby');
    await host.waitType('end');
    for (const id of seats) host.send('kick', { id });
    await sleep(100);
    assert.equal(room.seated.length, 0, 'in the lobby they can go');
    host.close();
  } finally {
    await server.close();
  }
});

test('a kicked player is replaced by a bot during a game', async () => {
  const server = await startTestServer();
  try {
    const host = await createRoom(server, 'Host');
    const guest = await joinRoom(server, host.code, 'Gast');
    guest.send('ready', { ready: true });
    await sleep(30);
    host.send('start');
    await host.waitType('start');
    host.send('kick', { id: guest.id });
    assert.equal((await guest.waitType('error')).code, ERR.KICKED);
    await guest.waitClose();
    const room = await host.latestRoom(60);
    assert.equal(room.state, 'playing');
    assert.equal(room.players.find((p) => p.id === guest.id).bot, 'normal');
    host.close();
  } finally {
    await server.close();
  }
});

test('an error in one game only ends the game in that room', async () => {
  const errors = [];
  const log = { info() {}, warn() {}, debug() {}, error: (msg, data) => errors.push({ msg, ...data }) };
  const server = await startTestServer({ log });
  const broken = () => { throw new Error('test error'); };
  const roomOf = (c) => server.rooms.rooms.get(c.code);
  const breakGame = {
    onLeave: (c, game, guest) => {
      game.onLeave = broken;
      roomOf(c).meta = { ...roomOf(c).meta, bots: false }; // no bot takes over the seat
      guest.send('leave');
    },
    onBotTakeover: (c, game, guest) => {
      game.onBotTakeover = broken;
      guest.send('leave');
    },
    onReconnect: (c, game, guest) => {
      game.onReconnect = broken;
      joinRoom(server, c.code, 'Gast', guest.token).then((again) => again.close());
    },
    onBotLevel: (c, game) => {
      game.onBotLevel = broken;
      c.send('botLevel', { id: roomOf(c).seated.find((p) => p.isBot).id, level: 'hard' });
    },
    tick: (c, game) => { game.tick = broken; },
    snapshot: (c, game) => { game.snapshot = broken; },
    input: (c, game) => {
      game.onInput = broken;
      c.ws.send(encodeInput(new ByteWriter(16), 1, { ax: 0, ay: 0, buttons: 0, aim: 0 }));
    },
    action: (c, game) => {
      game.onAction = broken;
      c.send('input', { data: { go: 1 } });
    },
    dispose: (c, game) => {
      game.tick = broken;
      game.dispose = broken;
    },
    update: (c, game) => {
      const room = roomOf(c);
      room.update = (now) => {
        delete room.update;
        return broken(now);
      };
      assert.ok(game);
    },
  };
  const play = async () => {
    const c = await createRoom(server, 'Host');
    const guest = await joinRoom(server, c.code, 'Gast');
    guest.send('ready', { ready: true });
    c.send('fillBots', { level: 'easy' });
    await sleep(30);
    c.send('start');
    await c.waitType('start');
    return { c, guest };
  };
  try {
    const { c: other, guest: otherGuest } = await play();
    for (const [where, sabotage] of Object.entries(breakGame)) {
      const { c, guest } = await play();
      sabotage(c, roomOf(c).game, guest);
      const end = await c.waitType('end');
      assert.equal(end.reason, 'error', where);
      await c.waitType('notice');
      const room = await c.latestRoom(60);
      assert.equal(room.state, 'lobby', `${where}: back in the lobby`);
      assert.ok(errors.some((e) => e.where === where || !where.startsWith('on')), `${where}: logged with its name`);
      c.close();
      guest.close();
    }
    assert.ok(errors.length >= Object.keys(breakGame).length && errors.every((e) => /test error/.test(e.err)), 'every error is logged');
    const before = other.binary.length;
    await sleep(200);
    assert.ok(other.binary.length > before, 'the other room keeps playing');
    other.close();
    otherGuest.close();
  } finally {
    await server.close();
  }
});

test('a kick is always completed, also when the game fails on it', async () => {
  const server = await startTestServer();
  try {
    const host = await createRoom(server, 'Host');
    const guest = await joinRoom(server, host.code, 'Gast', undefined, { ip: '192.0.2.30' });
    guest.send('ready', { ready: true });
    await sleep(30);
    host.send('start');
    await host.waitType('start');
    const room = server.rooms.rooms.get(host.code);
    room.game.onBotTakeover = () => { throw new Error('test error'); };
    host.send('kick', { id: guest.id });
    assert.equal((await guest.waitType('error')).code, ERR.KICKED);
    await guest.waitClose();
    assert.equal(room.state, 'lobby');
    assert.equal(room.isBarred('192.0.2.30'), true);
    host.close();
  } finally {
    await server.close();
  }
});

// Errors in the two places that do not run inside a tick, a snapshot or a message.
async function failingRoom(game, sabotage) {
  const errors = [];
  const log = { info() {}, warn() {}, debug() {}, error: (msg, data) => errors.push(data) };
  const server = await startTestServer({ log });
  try {
    const host = await createRoom(server, 'Host', game);
    host.send('role', { role: 'spectator' });
    host.send('fillBots', { level: 'easy' });
    await sleep(50);
    const room = server.rooms.rooms.get(host.code);
    room.module = { ...room.module, create: sabotage(room.module) };
    host.send('start');
    assert.equal((await host.waitType('end', 4000)).reason, 'error');
    await host.waitType('notice');
    assert.equal(room.state, 'lobby');
    assert.equal(room.game, null);
    host.close();
    return errors;
  } finally {
    await server.close();
  }
}

const testError = () => { throw new Error('test error'); };

test('a game that cannot be created: back to the lobby', async () => {
  const errors = await failingRoom('tag', () => testError);
  assert.deepEqual(errors.map((e) => e.where), ['create']);
});

test('an error in the move of a bot: back to the lobby', async () => {
  const errors = await failingRoom('connect4', (module) => (...args) => {
    const game = module.create(...args);
    game.rules = { ...game.rules, apply: testError };
    return game;
  });
  assert.deepEqual(errors.map((e) => e.where), ['bot move']);
});
