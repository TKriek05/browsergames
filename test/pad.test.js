// Phone as controller: pairing, routing, cleanup and what the phone may see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, TestClient, createRoom, joinRoom, sleep } from './helpers.js';
import { PadRegistry } from '../server/pads.js';
import { BIN, ERR, CLOSE } from '../shared/messages.js';
import { PROTOCOL_VERSION } from '../shared/constants.js';
import { ByteWriter, ByteReader, encodePad, decodePad } from '../shared/binary.js';

const writer = new ByteWriter(16);
const padBytes = (seq, buttons, ax = 0, ay = 0, type = BIN.PAD_IN, extra = {}) =>
  Buffer.from(encodePad(writer, type, seq, { buttons, ax, ay, ...extra }));

async function askToken(laptop) {
  laptop.send('padToken');
  return (await laptop.waitType('padToken')).token;
}

async function openPhone(server, payload, options) {
  const phone = await new TestClient(server, options).open();
  phone.send('padPair', payload);
  phone.answer = await phone.waitFor((m) => m.t === 'padOk' || m.t === 'error');
  return phone;
}

async function pair(server, laptop, options) {
  const token = await askToken(laptop);
  const phone = await openPhone(server, { token }, options);
  assert.equal(phone.answer.t, 'padOk', JSON.stringify(phone.answer));
  await laptop.waitFor((m) => m.t === 'padState' && m.connected);
  return phone;
}

// PAD_OUT frames the laptop received so far (drained).
function padOuts(client) {
  const out = [];
  client.binary = client.binary.filter((b) => {
    if (b[0] !== BIN.PAD_OUT) return true;
    const r = new ByteReader(b);
    r.u8();
    r.u8();
    const s = {};
    decodePad(r, s);
    out.push(s);
    return false;
  });
  return out;
}

const until = async (check, timeoutMs = 2000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (check()) return;
    await sleep(10);
  }
  assert.fail('timeout');
};

const roomOf = (server, code) => server.rooms.rooms.get(code);

test('a phone pairs with a one-time token and gets only its own summary', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const token = await askToken(laptop);
    assert.match(token, /^[A-Za-z0-9_-]{22}$/);
    const phone = await openPhone(server, { token });
    const ok = phone.answer;
    assert.equal(ok.t, 'padOk');
    assert.deepEqual(Object.keys(ok).sort(), ['color', 'game', 'name', 'phase', 'resume', 't', 'v']);
    assert.deepEqual([ok.game, ok.phase, ok.name], ['kartrace', 'lobby', 'Speler']);
    assert.match(ok.resume, /^[A-Za-z0-9_-]{24}$/);
    const state = await laptop.waitType('padState');
    assert.deepEqual([state.paired, state.connected], [true, true]);

    const again = await openPhone(server, { token });
    assert.equal(again.answer.code, ERR.PAD_EXPIRED, 'a token works once');
    const bad = await openPhone(server, { token: 'A'.repeat(22) });
    assert.equal(bad.answer.code, ERR.PAD_EXPIRED, 'unknown token: same answer');
    for (const c of [laptop, phone, again, bad]) c.close();
  } finally {
    await server.close();
  }
});

test('the room state only tells how many phones are paired', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const phone = await pair(server, laptop);
    const paired = await laptop.waitFor((m) => m.t === 'room' && m.room.phones === 1);
    assert.ok(!paired.room.players.some((p) => 'pad' in p), 'not whose phone it is');
    phone.send('padLeave');
    await laptop.waitFor((m) => m.t === 'room' && m.room.phones === 0);
    laptop.close();
  } finally {
    await server.close();
  }
});

test('after a refresh the previous token works briefly; pairing closes the other one', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const first = await askToken(laptop);
    const second = await askToken(laptop);
    const third = await askToken(laptop);
    assert.equal((await openPhone(server, { token: first })).answer.code, ERR.PAD_EXPIRED, 'at most two open tokens');
    assert.equal((await openPhone(server, { token: second })).answer.t, 'padOk', 'the previous one still works');
    assert.equal((await openPhone(server, { token: third })).answer.code, ERR.PAD_EXPIRED, 'the other open one stopped');
  } finally {
    await server.close();
  }
});

test('PadRegistry: the previous token stops after the overlap', () => {
  const reg = new PadRegistry({ maxTokens: 10, ttlMs: 1000, overlapMs: 100 });
  const a = reg.issue('ABCD', 'p1', 0);
  const b = reg.issue('ABCD', 'p1', 500);
  assert.equal(reg.take(a, 601), null, 'overlap over');
  assert.deepEqual(reg.take(b, 601), { code: 'ABCD', playerId: 'p1' });
  const c = reg.issue('ABCD', 'p1', 0);
  const d = reg.issue('ABCD', 'p1', 50);
  assert.deepEqual(reg.take(c, 90), { code: 'ABCD', playerId: 'p1' }, 'within the overlap');
  reg.revokePlayer('ABCD', 'p1');
  assert.equal(reg.take(d, 90), null, 'revoke closes all open tokens');
  assert.equal(reg.size, 0);
  assert.equal(reg.byPlayer.size, 0);
});

test('PadRegistry: tokens expire, are capped and are stored as hashes only', () => {
  const reg = new PadRegistry({ maxTokens: 2, ttlMs: 1000 });
  const a = reg.issue('ABCD', 'p1', 0);
  assert.equal(reg.take(a, 1001), null, 'expired');
  assert.equal(reg.take(a, 0), null, 'and gone');
  const b = reg.issue('ABCD', 'p1', 0);
  reg.issue('ABCD', 'p2', 0);
  assert.equal(reg.issue('ABCD', 'p3', 0), null, 'cap reached');
  assert.ok(reg.issue('ABCD', 'p3', 2000), 'room again after the sweep');
  assert.equal(reg.take(b, 2000), null);
  const c = reg.issue('ABCD', 'p1', 3000);
  const stored = JSON.stringify([...reg.tokens.keys(), ...reg.tokens.values()]);
  assert.ok(!stored.includes(c), 'only the hash is kept');
  assert.deepEqual(reg.take(c, 3000), { code: 'ABCD', playerId: 'p1' });
});

test('wrong tokens count as wrong room codes, then a good token is refused too', async () => {
  const server = await startTestServer({ maxConnPerIp: 4 });
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const ip = '192.0.2.40';
    const phone = await new TestClient(server, { ip }).open();
    const answer = async (payload) => {
      phone.send('padPair', payload);
      const m = await phone.waitFor((x) => x.t === 'error' || x.t === 'padOk');
      return m.code ?? m.t;
    };
    for (let i = 0; i <= server.rooms.ipLimiter.missBurst; i++) {
      assert.equal(await answer({ token: `${'B'.repeat(20)}${String(i).padStart(2, '0')}` }), ERR.PAD_EXPIRED);
    }
    assert.equal(await answer({ token: 'C'.repeat(22) }), ERR.JOIN_LIMITED);
    phone.close();
    // A fresh connection from the same address (the lobby bucket of the first one is empty).
    const next = await new TestClient(server, { ip }).open();
    const token = await askToken(laptop);
    next.send('padPair', { token });
    assert.equal((await next.waitType('error')).code, ERR.JOIN_LIMITED, 'the same answer for a good token');
    next.close();
    const other = await openPhone(server, { token }, { ip: '198.51.100.7' });
    assert.equal(other.answer.t, 'padOk', 'the token was not burnt during the wait');
    other.close();
    laptop.close();
  } finally {
    await server.close();
  }
});

test('a valid resume works while the address waits after wrong codes', async () => {
  const server = await startTestServer({ maxConnPerIp: 4 });
  try {
    const ip = '192.0.2.41';
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const phone = await pair(server, laptop, { ip });
    const resume = phone.answer.resume;
    phone.close();
    await laptop.waitFor((m) => m.t === 'padState' && !m.connected);
    const limiter = server.rooms.ipLimiter;
    for (let i = 0; i <= limiter.missBurst; i++) limiter.joinMissed(ip);
    assert.ok(limiter.joinBlocked(ip), 'the address waits');

    const back = await openPhone(server, { resume }, { ip });
    assert.equal(back.answer.t, 'padOk', 'the resume is let through');
    const wrong = await openPhone(server, { resume: 'D'.repeat(24) }, { ip });
    assert.equal(wrong.answer.code, ERR.JOIN_LIMITED, 'a wrong resume waits too');
    for (const c of [back, wrong, laptop]) c.close();
  } finally {
    await server.close();
  }
});

test('a phone may not act as a player, a player may not send phone state', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const phone = await pair(server, laptop);
    const before = phone.messages.length;
    phone.send('name', { name: 'Anders' });
    phone.send('start');
    phone.send('join', { code: laptop.code, name: 'Anders' });
    phone.send('input', { data: { a: 1 } });
    phone.send('padToken');
    phone.ws.send(Buffer.from([BIN.INPUT, PROTOCOL_VERSION, 0, 0, 0, 0, 0, 0, 0, 0]));
    await sleep(80);
    const room = roomOf(server, laptop.code);
    assert.equal(room.players.length, 1);
    assert.equal(room.players[0].name, 'Speler');
    assert.equal(room.state, 'lobby');
    assert.equal(phone.messages.length, before, 'no answers, only strikes');
    const phoneConn = room.players[0].pad.conn;
    assert.ok(phoneConn.limiter.strikes > 5, 'six strikes (they cool down slowly)');

    laptop.ws.send(padBytes(1, BIN.PAD_IN));
    await sleep(50);
    assert.ok(room.players[0].conn.limiter.strikes >= 1, 'PAD_IN from a player is a strike');
    assert.equal(padOuts(laptop).length, 0);
    phone.close();
    laptop.close();
  } finally {
    await server.close();
  }
});

test('a player that sends a pairing request gets a strike, not a wrong-code count', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const ip = '192.0.2.43';
    const guest = await joinRoom(server, laptop.code, 'Gast', undefined, { ip });
    const token = await askToken(laptop);
    const before = guest.messages.length;
    guest.send('padPair', { token });
    guest.send('padPair', { token: 'E'.repeat(22) });
    await sleep(60);
    const conn = roomOf(server, laptop.code).findById(guest.id).conn;
    assert.ok(conn.limiter.strikes >= 2, 'strikes');
    assert.equal(guest.messages.length, before, 'no answer');
    const limiter = server.rooms.ipLimiter;
    assert.ok(limiter.ips.get(ip).missBucket.isFull(Date.now()), 'no wrong code counted');
    assert.ok(!roomOf(server, laptop.code).findById(guest.id).pad, 'not paired');
    assert.equal((await openPhone(server, { token })).answer.t, 'padOk', 'the token was not used');
    guest.close();
    laptop.close();
  } finally {
    await server.close();
  }
});

test('the server re-encodes phone state: second stick and deltas pass, odd values are clamped', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'paintball');
    const phone = await pair(server, laptop);
    phone.ws.send(padBytes(1, 1, 0, 0, BIN.PAD_IN, { mode: 2, rx: 40, ry: -300 }));
    phone.ws.send(padBytes(2, 0, 0, 0, BIN.PAD_IN, { mode: 1, rx: 0.5, ry: -1 }));
    // Hand-made: unknown mode 9 with rx/ry = -128 and ax = -128.
    phone.ws.send(Buffer.from([BIN.PAD_IN, PROTOCOL_VERSION, 3, 0, 0, 0x80, 0, 9, 0x80, 0x80]));
    phone.ws.send(Buffer.from([BIN.PAD_IN, PROTOCOL_VERSION, 4, 0, 0, 0, 0, 2, 0x80, 5])); // delta -128 → -127
    phone.ws.send(Buffer.from([BIN.PAD_IN, PROTOCOL_VERSION, 5, 0, 0, 0, 0, 0])); // the old 7+1 bytes: malformed
    await until(() => laptop.binary.filter((b) => b[0] === BIN.PAD_OUT && b.length === 10).length >= 4);
    await sleep(30);
    const outs = padOuts(laptop).filter((o) => o.seq);
    assert.deepEqual(outs.map((o) => [o.mode, o.rx, o.ry]), [[2, 40, -127], [1, 64 / 127, -1], [0, 0, 0], [2, -127, 5]]);
    assert.equal(outs[2].ax, -1);
    for (const b of laptop.binary) if (b[0] === BIN.PAD_OUT) assert.equal(b.length, 10);
    phone.close();
    laptop.close();
  } finally {
    await server.close();
  }
});

test('phone state reaches only the own laptop, in order', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const other = await joinRoom(server, laptop.code, 'Ander');
    const phone = await pair(server, laptop);
    phone.ws.send(padBytes(5, 1 | 4, 1, -0.5));
    phone.ws.send(padBytes(4, 2)); // older: ignored
    phone.ws.send(padBytes(5, 2)); // repeated: ignored
    phone.ws.send(padBytes(6, 0xffff)); // unknown bits are masked
    await until(() => laptop.binary.filter((b) => b[0] === BIN.PAD_OUT).length >= 2);
    await sleep(30);
    const outs = padOuts(laptop);
    assert.deepEqual(outs.map((o) => o.buttons), [5, 0x7f]);
    assert.equal(outs[0].ax, 1);
    assert.ok(Math.abs(outs[0].ay + 0.5) < 0.01);
    assert.equal(padOuts(other).length, 0, 'never to another player');
    assert.equal(phone.binary.length, 0);

    // A laptop that lags behind gets nothing until it has caught up, then the
    // missed state merged in (the tap on button 1 is not lost).
    const laptopConn = roomOf(server, laptop.code).findById(laptop.id).conn;
    Object.defineProperty(laptopConn, 'backlogged', { value: true, configurable: true });
    phone.ws.send(padBytes(7, 1));
    await sleep(50);
    assert.equal(padOuts(laptop).length, 0, 'skipped while backlogged');
    delete laptopConn.backlogged;
    phone.ws.send(padBytes(8, 2));
    await until(() => laptop.binary.some((b) => b[0] === BIN.PAD_OUT));
    assert.deepEqual(padOuts(laptop).map((o) => o.buttons), [1 | 2]);
    for (const c of [laptop, other, phone]) c.close();
  } finally {
    await server.close();
  }
});

test('a phone heartbeat does not keep an idle room alive, a press does', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler'); // party lobby: the phone is a remote
    const phone = await pair(server, laptop);
    const room = roomOf(server, laptop.code);
    room.lastActivity = 1;
    phone.ws.send(padBytes(1, 0)); // heartbeat: nothing held
    await until(() => laptop.binary.some((b) => b[0] === BIN.PAD_OUT));
    assert.equal(room.lastActivity, 1);
    phone.ws.send(padBytes(2, 0, 1, 0)); // the cross: right
    await until(() => room.lastActivity > 1);
    for (const c of [laptop, phone]) c.close();
  } finally {
    await server.close();
  }
});

test('phone drops: zero state, then resume within the grace period', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const phone = await pair(server, laptop);
    const resume = phone.answer.resume;
    phone.ws.send(padBytes(1, 1));
    await until(() => laptop.binary.length > 0);
    padOuts(laptop);
    phone.close();
    const lost = await laptop.waitFor((m) => m.t === 'padState' && !m.connected);
    assert.equal(lost.paired, true);
    await until(() => laptop.binary.length > 0);
    assert.deepEqual(padOuts(laptop).map((o) => o.buttons), [0], 'released buttons');

    const back = await openPhone(server, { resume });
    assert.equal(back.answer.t, 'padOk');
    assert.equal(back.answer.resume, undefined, 'the resume token is not sent again');
    await laptop.waitFor((m) => m.t === 'padState' && m.connected);
    back.ws.send(padBytes(0, 2)); // seq starts over on a new connection
    await until(() => laptop.binary.length > 0);
    assert.deepEqual(padOuts(laptop).map((o) => o.buttons), [2]);

    laptop.send('padUnpair');
    assert.equal((await back.waitType('padEnd')).reason, 'unpaired');
    assert.equal((await back.waitClose()).code, CLOSE.PAD_ENDED);
    const after = await openPhone(server, { resume });
    assert.equal(after.answer.code, ERR.PAD_EXPIRED, 'no resume after unpairing');
    laptop.close();
  } finally {
    await server.close();
  }
});

test('the pairing ends when the phone stays away past the grace period', async () => {
  const server = await startTestServer({ timing: { reconnectGraceMs: 150 } });
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const phone = await pair(server, laptop);
    phone.close();
    await laptop.waitFor((m) => m.t === 'padState' && m.paired === false, 3000);
    assert.equal((await openPhone(server, { resume: phone.answer.resume })).answer.code, ERR.PAD_EXPIRED);
    laptop.close();
  } finally {
    await server.close();
  }
});

test('a second phone replaces the first', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const first = await pair(server, laptop);
    const token = await askToken(laptop);
    const second = await openPhone(server, { token });
    assert.equal(second.answer.t, 'padOk');
    assert.equal((await first.waitType('padEnd')).reason, 'replaced');
    assert.equal((await first.waitClose()).code, CLOSE.PAD_ENDED);
    const state = await laptop.waitFor((m) => m.t === 'padState' && m.replaced);
    assert.equal(state.connected, true);
    assert.equal((await openPhone(server, { resume: first.answer.resume })).answer.code, ERR.PAD_EXPIRED);
    laptop.close();
    second.close();
  } finally {
    await server.close();
  }
});

test('the laptop reloads: the pairing stays', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const phone = await pair(server, laptop);
    laptop.close();
    await sleep(50);
    const again = await joinRoom(server, laptop.code, 'Speler', laptop.token);
    assert.equal(again.joinResult.t, 'joined');
    const state = await again.waitType('padState');
    assert.deepEqual([state.paired, state.connected], [true, true]);
    phone.ws.send(padBytes(9, 1));
    await until(() => again.binary.some((b) => b[0] === BIN.PAD_OUT));
    again.close();
    phone.close();
  } finally {
    await server.close();
  }
});

test('the phone is closed on leave, kick, bot takeover and a closed room', async () => {
  const server = await startTestServer();
  try {
    // Leave in the lobby.
    let laptop = await createRoom(server, 'Speler', 'kartrace');
    let phone = await pair(server, laptop);
    laptop.send('leave');
    assert.equal((await phone.waitType('padEnd')).reason, 'left');
    await phone.waitClose();

    // Kick.
    const host = await createRoom(server, 'Host', 'kartrace');
    const guest = await joinRoom(server, host.code, 'Gast');
    phone = await pair(server, guest);
    host.send('kick', { id: guest.id });
    await phone.waitType('padEnd');
    await phone.waitClose();

    // Bot takes over during a game.
    laptop = await createRoom(server, 'Speler', 'tag');
    laptop.send('fillBots', {});
    await sleep(30);
    laptop.send('start');
    await laptop.waitType('start');
    phone = await pair(server, laptop);
    laptop.send('leave');
    await phone.waitType('padEnd');
    assert.ok(roomOf(server, laptop.code)?.players.every((p) => !p.pad));

    // Room closes.
    laptop = await createRoom(server, 'Speler', 'kartrace');
    phone = await pair(server, laptop);
    server.rooms.closeRoom(roomOf(server, laptop.code), 'test');
    assert.equal((await phone.waitType('padEnd')).reason, 'closed');
    await phone.waitClose();
  } finally {
    await server.close();
  }
});

test('a spectator in a running game gets the phase "watching"', async () => {
  const server = await startTestServer();
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    laptop.send('start');
    await laptop.waitType('start');
    const viewer = await joinRoom(server, laptop.code, 'Kijker');
    const phone = await pair(server, viewer);
    assert.equal(phone.answer.phase, 'watching');
    for (const c of [laptop, viewer, phone]) c.close();
  } finally {
    await server.close();
  }
});

test('the phone never gets snapshots, events or room state', async () => {
  const server = await startTestServer();
  try {
    for (const game of ['kartrace', 'hide', 'battleship']) {
      const laptop = await createRoom(server, 'Speler', game);
      const phone = await pair(server, laptop);
      laptop.send('fillBots', {});
      await sleep(30);
      laptop.send('start');
      await laptop.waitType('start');
      const info = await phone.waitType('padInfo');
      assert.deepEqual([info.game, info.phase], [game, 'playing']);
      await sleep(400);
      assert.ok(laptop.binary.length > 0 || laptop.messages.some((m) => m.t === 'snap'), `${game} runs`);
      assert.equal(phone.binary.length, 0, `${game}: no binary`);
      const types = new Set(phone.messages.map((m) => m.t));
      for (const t of types) assert.ok(['padOk', 'padInfo', 'pong'].includes(t), `${game}: unexpected ${t}`);
      assert.ok(!JSON.stringify(phone.messages).includes(laptop.code), 'no room code');
      laptop.close();
      phone.close();
    }
  } finally {
    await server.close();
  }
});

test('tokens never end up in a log line', async () => {
  const lines = [];
  const log = {
    isDebug: true,
    error: (m, d) => lines.push(m + JSON.stringify(d ?? {})),
    warn: (m, d) => lines.push(m + JSON.stringify(d ?? {})),
    info: (m, d) => lines.push(m + JSON.stringify(d ?? {})),
    debug: (m, d) => lines.push(m + JSON.stringify(d ?? {})),
  };
  const server = await startTestServer({ log, timing: { reconnectGraceMs: 150 } });
  try {
    const laptop = await createRoom(server, 'Speler', 'kartrace');
    const secrets = [];
    const token = await askToken(laptop);
    secrets.push(token);
    const phone = await openPhone(server, { token });
    secrets.push(phone.answer.resume);
    const used = await openPhone(server, { token });
    phone.send('padPair', { token: `${token.slice(0, 21)}x` });
    phone.send('name', { name: 'x' });
    phone.close();
    await sleep(50);
    const resumed = await openPhone(server, { resume: phone.answer.resume });
    resumed.close();
    await sleep(300); // grace expires: 'pad ended'
    laptop.close();
    used.close();
    assert.ok(lines.some((l) => l.startsWith('pad paired')));
    assert.ok(lines.some((l) => l.startsWith('pad ended')));
    for (const s of secrets) for (const l of lines) assert.ok(!l.includes(s), `secret in: ${l}`);
  } finally {
    await server.close();
  }
});
