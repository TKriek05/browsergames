// The client Session keeps the START and the last board snapshot of one game
// only. On a shared screen the main player's START mounts the pane of a guest
// whose own socket may still be at the end of the previous game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { startTestServer, createRoom } from './helpers.js';
import { Session } from '../public/js/core/session.js';
import artillery from '../server/games/artillery.js';
import { S2C } from '../shared/messages.js';

function wired() {
  const handlers = new Map();
  const net = {
    on: (t, fn) => handlers.set(t, [...(handlers.get(t) ?? []), fn]),
    emit: (t, m) => (handlers.get(t) ?? []).forEach((fn) => fn(m)),
  };
  const session = new Session({ seatKey: null });
  session._wire(net);
  return { net, session };
}

test('nothing of a finished game reaches the next one', () => {
  const dom = installFakeDom();
  const { net, session } = wired();
  const first = { game: 'blocks', n: 1, settings: {} };
  const second = { game: 'kartrace', n: 2, settings: {} };
  net.emit(S2C.START, first);
  net.emit(S2C.SNAP, { state: 'old' });
  assert.equal(session.inGame(first), true);
  assert.equal(session.lastSnap.state, 'old');
  // The main player already has the START of game 2, this socket has not.
  assert.equal(session.inGame(second), false, 'its snapshot is of game 1');
  net.emit(S2C.END, { results: null });
  assert.equal(session.lastSnap, null);
  assert.equal(session.lastStart, null);
  net.emit(S2C.START, second);
  assert.equal(session.inGame(second), true);
  dom.restore();
});

test('Knalkanon after a reload: a pane that is mounted later still gets the terrain', () => {
  const dom = installFakeDom();
  const { net, session } = wired();
  // The real server module: the terrain goes along once after a reconnect.
  const players = ['p1', 'p2'].map((id, i) => ({ id, name: id, color: i, isBot: false, connected: true, role: 'player' }));
  const game = artillery.create({ gamePlayers: () => players, emit() {} }, { seed: 7 });
  const snap = () => net.emit(S2C.SNAP, JSON.parse(JSON.stringify({ state: game.snapshot(players[0]) })));
  net.emit(S2C.START, { game: 'artillery', n: 1 });
  snap();
  net.emit(S2C.START, { game: 'artillery', n: 1 }); // the page reloaded
  game.onReconnect(players[0]);
  snap();
  const { terrain } = session.lastSnap.state;
  assert.equal(terrain.length, 720);
  game.wind = 3;
  snap(); // the next tick, without the terrain
  assert.equal(game.snapshot(players[0]).terrain, undefined);
  assert.deepEqual(session.lastSnap.state.terrain, terrain);
  assert.equal(session.lastSnap.state.wind, 3, 'the rest is the newest');
  // Another terrain replaces it; nothing goes along to the next game.
  game.rev++;
  game.terrain = game.terrain.map((y) => y + 1);
  snap();
  assert.equal(session.lastSnap.state.terrain[0], terrain[0] + 1);
  net.emit(S2C.START, { game: 'artillery', n: 2 });
  assert.equal(session.lastSnap, null);
  dom.restore();
});

test('the same game again is another game: START counts them, a rejoin does not', async () => {
  const server = await startTestServer();
  try {
    const host = await createRoom(server, 'Host', 'tag');
    host.send('addBot', {});
    const seen = [];
    for (let i = 0; i < 2; i++) {
      host.send('start');
      seen.push((await host.waitType('start')).n);
      const room = server.rooms.rooms.get(host.code);
      assert.equal(room.startPayload().n, seen.at(-1), 'after a reload: the same number');
      host.send('toLobby');
      await host.waitType('end');
    }
    assert.deepEqual(seen, [1, 2]);
    host.close();
  } finally {
    await server.close();
  }
});
