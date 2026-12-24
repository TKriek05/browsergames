// Limits per connection and per address: reading, heartbeat, logging,
// joining with a room code and kicks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startTestServer, TestClient, createRoom, joinRoom, sleep } from './helpers.js';
import { Connection, MAX_QUEUED_BYTES } from '../server/connection.js';
import { createLogger } from '../server/log.js';
import { createRefusalLog } from '../server/refusals.js';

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

test('refused connections: at most one short log line per minute', async () => {
  const lines = [];
  const log = { ...createLogger('silent'), info: (msg, data) => lines.push({ msg, data }) };
  const refusals = createRefusalLog(log, 50);
  refusals.add('origin', 'x'.repeat(5000));
  refusals.add('origin', 'https://b.example');
  refusals.add('too many connections');
  assert.equal(lines.length, 1);
  assert.ok(lines[0].data.example.length <= 101);
  assert.ok(await until(() => lines.length === 2));
  assert.deepEqual(lines[1].data, { origin: 1, 'too many connections': 1, example: 'https://b.example' });
  await sleep(120);
  assert.equal(lines.length, 2, 'silent when nothing happens');
  refusals.stop();
});

test('the connection limit also counts pages from another origin', async () => {
  const lines = [];
  const log = { ...createLogger('silent'), info: (msg, data) => lines.push(msg + JSON.stringify(data ?? '')) };
  const server = await startTestServer({ log, connectsPerMinute: 4 }); // 2 at once
  try {
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await new TestClient(server, { origin: 'https://other.example' }).open().catch((e) => e)).status);
    }
    assert.deepEqual(statuses, [403, 403, 429, 429]);
    assert.equal(lines.filter((l) => l.startsWith('refused')).length, 1);
  } finally {
    await server.close();
  }
});

test('logs never contain an address', async () => {
  const lines = [];
  const add = (msg, data) => lines.push(msg + JSON.stringify(data ?? ''));
  const server = await startTestServer({ log: { info: add, warn: add, error: add, debug: add, isDebug: true } });
  try {
    const c = await createRoom(server, 'Host');
    for (let i = 0; i < 60; i++) c.ws.send('{');
    await c.waitClose();
    assert.ok(lines.some((l) => l.startsWith('room created')) && lines.some((l) => l.startsWith('closing abusive')));
    for (const l of lines.filter((x) => !x.includes('luistert'))) assert.ok(!l.includes('127.0.0.1'), l);
  } finally {
    await server.close();
  }
});
