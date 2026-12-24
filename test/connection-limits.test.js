// Limits per connection and per address: reading, heartbeat, logging,
// joining with a room code and kicks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startTestServer, createRoom, joinRoom, sleep } from './helpers.js';
import { Connection, MAX_QUEUED_BYTES } from '../server/connection.js';
import { createLogger } from '../server/log.js';

const until = async (check, timeoutMs = 3000) => {
  const end = Date.now() + timeoutMs;
  while (!check() && Date.now() < end) await sleep(10);
  return check();
};

test('a connection that does not read is closed', () => {
  const ws = { readyState: 1, bufferedAmount: 0, sent: 0, terminated: false, send() { this.sent++; }, terminate() { this.terminated = true; this.readyState = 2; } };
  const conn = new Connection(ws, 'test', createLogger('silent'));
  conn.send('notice', { text: 'hoi' });
  ws.bufferedAmount = MAX_QUEUED_BYTES;
  conn.sendRaw('x');
  assert.equal(ws.sent, 2, 'a slow client gets time to catch up');
  assert.equal(ws.terminated, false);
  ws.bufferedAmount = MAX_QUEUED_BYTES + 1;
  conn.send('notice', { text: 'hoi' });
  conn.sendRaw('x');
  assert.equal(ws.sent, 2);
  assert.equal(ws.terminated, true);
});

test('the heartbeat only trusts pongs', async () => {
  const server = await startTestServer({ timing: { heartbeatMs: 100 } });
  try {
    const good = await createRoom(server, 'Leest');
    const quiet = await joinRoom(server, good.code, 'Leest niet');
    quiet.ws._socket.pause();
    const talk = setInterval(() => quiet.send('ping', { c: 1 }), 20);
    const room = server.rooms.rooms.get(good.code);
    const seat = room.findById(quiet.id);
    assert.ok(await until(() => !seat.connected), 'closed although it still sends');
    clearInterval(talk);
    assert.ok(room.findById(good.id).connected, 'a client that answers stays');
    assert.ok(room.findById(quiet.id), 'the seat is kept for a reconnect');
    quiet.close();
    good.close();
  } finally {
    await server.close();
  }
});

test('addresses from one IPv6 network share their limits', async () => {
  const server = await startTestServer({ maxConnPerIp: 2 });
  const open = (ip) => new Promise((resolve) => {
    const ws = new WebSocket(server.wsUrl, { origin: server.origin, headers: { 'cf-connecting-ip': ip } });
    ws.on('open', () => resolve(101));
    ws.on('unexpected-response', (req, res) => resolve(res.statusCode));
    ws.on('error', () => {});
  });
  try {
    assert.equal(await open('2001:db8:1:2::1'), 101);
    assert.equal(await open('2001:db8:1:2::2'), 101);
    assert.equal(await open('2001:db8:1:2::3'), 429);
    assert.equal(await open('2001:db8:1:3::1'), 101, 'another network has its own limit');
  } finally {
    await server.close();
  }
});
