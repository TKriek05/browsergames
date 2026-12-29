// Limits per connection and per address: reading, heartbeat, logging,
// joining with a room code and kicks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startTestServer, TestClient, createRoom, joinRoom, sleep } from './helpers.js';
import { Connection, MAX_QUEUED_BYTES } from '../server/connection.js';
import { createLogger } from '../server/log.js';
import { createRefusalLog } from '../server/refusals.js';
import { IpLimiter, JOIN_LIMITS } from '../server/ratelimit.js';
import { ERR } from '../shared/messages.js';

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

test('the heartbeat only trusts the answer to its own ping', async () => {
  const server = await startTestServer({ timing: { heartbeatMs: 100 } });
  let talk;
  try {
    const good = await createRoom(server, 'Leest');
    const quiet = await joinRoom(server, good.code, 'Leest niet');
    quiet.ws._socket.pause();
    talk = setInterval(() => {
      quiet.send('ping', { c: 1 });
      quiet.ws.pong();
      quiet.ws.pong('12345678');
    }, 20);
    const room = server.rooms.rooms.get(good.code);
    const seat = room.findById(quiet.id);
    assert.ok(await until(() => !seat.connected), 'closed although it still sends');
    assert.ok(room.findById(good.id).connected, 'a client that answers stays');
    assert.ok(room.findById(quiet.id), 'the seat is kept for a reconnect');
    quiet.close();
    good.close();
  } finally {
    clearInterval(talk);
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
    const refused = await new TestClient(server, { origin: 'http://127.0.0.1:1' }).open().catch((e) => e);
    assert.equal(refused.status, 403);
    assert.ok(lines.some((l) => l.startsWith('refused') && l.includes('"example":"ip"')));
    assert.ok(lines.some((l) => l.startsWith('room created')) && lines.some((l) => l.startsWith('closing abusive')));
    for (const l of lines.filter((x) => !x.includes('luistert'))) assert.ok(!l.includes('127.0.0.1'), l);
  } finally {
    await server.close();
  }
});

test('wrong room codes: a longer wait every time, forgotten after a while', () => {
  const l = new IpLimiter();
  let now = 1_000_000;
  for (let i = 0; i < l.missBurst; i++) l.joinMissed('a', now);
  assert.equal(l.joinBlocked('a', now), false, 'some typing errors are fine');
  const waits = [];
  for (let i = 0; i < 4; i++) {
    while (!l.joinBlocked('a', now)) l.joinMissed('a', now);
    const start = now;
    while (l.joinBlocked('a', now)) now += 1000;
    waits.push(now - start);
  }
  assert.deepEqual(waits, [10_000, 20_000, 40_000, 80_000]);
  assert.equal(l.joinBlocked('b', now), false, 'other addresses are not affected');
  l.sweep(now + 20 * 60_000);
  assert.ok(l.ips.has('a'), 'still remembered');
  l.sweep(now + JOIN_LIMITS.forgetMs + 1000);
  assert.ok(!l.ips.has('a'));
});

test('wrong room codes also count for the wider IPv6 network', () => {
  const l = new IpLimiter();
  const now = 1_000_000;
  const key = (n) => `2001:db8:1:${n.toString(16)}::/64`;
  const total = l.missBurst * JOIN_LIMITS.wider;
  for (let i = 0; i < total; i++) l.joinMissed(key(i), now);
  assert.equal(l.joinBlocked(key(0), now), false);
  l.joinMissed(key(total), now);
  assert.equal(l.joinBlocked(key(total + 1), now), true, 'every address in the /48 waits');
  assert.equal(l.joinBlocked('2001:db8:2:1::/64', now), false, 'another network does not');
  assert.equal(l.joinBlocked('192.0.2.1', now), false);
});

test('after a restart a full group behind one address can start again', async () => {
  const maxConnPerIp = 24;
  const server = await startTestServer({ maxConnPerIp });
  const ip = '192.0.2.40';
  try {
    const group = await Promise.all(Array.from({ length: maxConnPerIp }, () => new TestClient(server, { ip }).open()));
    for (const c of group) {
      c.send('join', { code: 'KXQF', name: 'Gast', token: 'x'.repeat(24) }); // a room and token from before
      assert.equal((await c.waitType('error')).code, ERR.ROOM_NOT_FOUND);
    }
    group[0].send('create', { game: 'tag', name: 'Host' });
    const { room } = await group[0].waitType('joined');
    group[1].send('join', { code: room.code === 'KXQF' ? 'KXQG' : 'KXQF', name: 'Gast' });
    assert.equal((await group[1].waitType('error')).code, ERR.ROOM_NOT_FOUND, 'a typing error is still fine');
    group[1].send('join', { code: room.code, name: 'Gast' });
    assert.equal((await group[1].waitType('joined')).room.code, room.code);
    for (const c of group) c.close();
  } finally {
    await server.close();
  }
});

test('after many wrong codes only a session token still gets in', async () => {
  const server = await startTestServer({ maxConnPerIp: 2 });
  try {
    const host = await createRoom(server, 'Host');
    const ip = '192.0.2.10';
    const guest = await joinRoom(server, host.code, 'Gast', undefined, { ip });
    const wrong = host.code === 'KXQF' ? 'KXQG' : 'KXQF';
    const c = await new TestClient(server, { ip }).open();
    const answer = async (payload) => {
      c.send('join', { name: 'Test', ...payload });
      const m = await c.waitFor((x) => x.t === 'error' || x.t === 'joined');
      return m.code ?? m.t;
    };
    for (let i = 0; i <= server.rooms.ipLimiter.missBurst; i++) assert.equal(await answer({ code: wrong }), ERR.ROOM_NOT_FOUND);
    assert.equal(await answer({ code: wrong }), ERR.JOIN_LIMITED);
    assert.equal(await answer({ code: host.code }), ERR.JOIN_LIMITED, 'the same answer for a right code');
    assert.equal(await answer({ code: host.code, token: guest.token }), 'joined');
    const other = await joinRoom(server, host.code, 'Ander', undefined, { ip: '192.0.2.11' });
    assert.equal(other.joinResult.t, 'joined');
  } finally {
    await server.close();
  }
});

test('a kicked player cannot come back right away, housemates can', async () => {
  const server = await startTestServer();
  const join = (code, ip, token) => joinRoom(server, code, 'Gast', token, { ip });
  try {
    const host = await createRoom(server, 'Host');
    const home = '192.0.2.20';
    const one = await join(host.code, home);
    const two = await join(host.code, home);
    host.send('kick', { id: one.id });
    await one.waitClose();
    const again = await join(host.code, home);
    assert.equal(again.joinResult.t, 'joined', 'someone from the same home is still in the room');
    for (const c of [two, again]) {
      host.send('kick', { id: c.id });
      await c.waitClose();
    }
    const refused = await join(host.code, home);
    assert.equal(refused.joinResult.code, ERR.KICKED);
    assert.equal((await join(host.code, home, again.token)).joinResult.code, ERR.KICKED, 'the old seat is gone');
    assert.equal((await join(host.code, '192.0.2.21')).joinResult.t, 'joined');
    const room = server.rooms.rooms.get(host.code);
    assert.equal(room.isBarred(home), true);
    assert.equal(room.isBarred(home, Date.now() + 6 * 60_000), false, 'for a few minutes');
    assert.ok(!JSON.stringify(room.publicState()).includes('192.0.2'), 'addresses stay on the server');
  } finally {
    await server.close();
  }
});
