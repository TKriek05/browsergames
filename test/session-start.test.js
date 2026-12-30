// The client Session keeps the START and the last board snapshot of one game
// only. On a shared screen the main player's START mounts the pane of a guest
// whose own socket may still be at the end of the previous game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { startTestServer, createRoom } from './helpers.js';
import { Session } from '../public/js/core/session.js';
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
