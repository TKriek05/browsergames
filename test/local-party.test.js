// Splitscreen on the client: the players of one screen (public/js/local-party.js),
// with stand-ins for their Sessions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { LocalParty } from '../public/js/local-party.js';
import { Session } from '../public/js/core/session.js';

class FakeSession {
  constructor(me) {
    this.me = me;
    this.room = null;
    this.seat = { code: 'ABCD', token: `token-${me}` };
    this.fixedName = me;
    this.pad = { paired: false, connected: false };
    this.sent = [];
    this.handlers = new Map();
  }
  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type).delete(fn);
  }
  emit(type, data) {
    for (const fn of [...(this.handlers.get(type) ?? [])]) fn(data);
  }
  get myPlayer() {
    return this.room?.players.find((p) => p.id === this.me) ?? null;
  }
  send(type, payload) {
    this.sent.push([type, payload]);
    return true;
  }
  leave() {
    this.room = null;
  }
  setRoom(room) {
    this.room = room;
    this.emit('room', { room });
  }
}

const roomOf = (ready, extra = {}) => ({
  code: 'ABCD', state: 'lobby', hostId: 'p1',
  players: Object.entries(ready).map(([id, r]) => ({ id, name: id, role: 'player', ready: r, ...(id === 'p1' ? {} : { group: 'p1' }) })),
  ...extra,
});

function setup(guests = ['p2']) {
  const dom = installFakeDom();
  dom.win.sessionStorage = dom.win.localStorage;
  const main = new FakeSession('p1');
  const party = new LocalParty(main);
  const all = guests.map((id) => new FakeSession(id));
  const room = roomOf(Object.fromEntries(['p1', ...guests].map((id) => [id, false])));
  main.room = room;
  for (const g of all) {
    g.room = room;
    party._adopt(g);
  }
  const saved = () => JSON.parse(dom.store.get('arcade:localSeats') ?? '[]');
  return { dom, main, party, guests: all, saved, done: () => dom.restore() };
}

test('guests of the host are ready again after every game, whichever socket is first', () => {
  const t = setup();
  const [guest] = t.guests;
  t.main.setRoom(roomOf({ p1: false, p2: true }));
  guest.setRoom(t.main.room);
  for (let round = 1; round <= 2; round++) {
    guest.sent.length = 0;
    // The game ended: nobody is ready. The main player hears it first, the
    // guest still has the old room state (ready: true).
    t.main.setRoom(roomOf({ p1: false, p2: false }));
    assert.deepEqual(guest.sent, [['ready', { ready: true }]], `after game ${round}`);
    guest.setRoom(t.main.room);
    t.main.setRoom(roomOf({ p1: false, p2: true }));
    guest.setRoom(t.main.room);
    assert.equal(guest.sent.length, 1, 'once is enough');
  }
  t.done();
});

test('guests of someone who is not the host follow the ready button', () => {
  const t = setup();
  const [guest] = t.guests;
  const room = (ready) => roomOf(ready, { hostId: 'p9' });
  guest.sent.length = 0;
  t.main.setRoom(room({ p1: true, p2: false }));
  assert.deepEqual(guest.sent.pop(), ['ready', { ready: true }]);
  t.main.setRoom(room({ p1: false, p2: true }));
  assert.deepEqual(guest.sent.pop(), ['ready', { ready: false }]);
  t.main.setRoom(room({ p1: false, p2: false }));
  assert.equal(guest.sent.length, 0);
  t.done();
});

test('after a reload: restored resolves once every guest is back, and not when we left meanwhile', async () => {
  const t = setup();
  const { party, main, saved } = t;
  assert.equal(saved().length, 1, 'the seat of the guest is stored');
  const old = Session.prototype.joinLocal;
  const waiting = [];
  Session.prototype.joinLocal = function (code) {
    return new Promise((resolve) => waiting.push(() => {
      this.me = 'p2';
      this.seat = { code, token: 'token-p2' };
      this.room = { ...roomOf({ p1: false, p2: false }, { state: 'playing' }), code };
      resolve(this.room);
    }));
  };
  try {
    const page = new LocalParty(main); // the same page after a reload
    main.emit('joined', main.room);
    assert.equal(page.restoring, true, 'known right away: START follows JOINED at once');
    let back = false;
    const done = page.restored.then(() => { back = true; });
    await Promise.resolve();
    assert.equal(back, false);
    waiting.shift()();
    await done;
    assert.equal(page.restoring, false);
    assert.deepEqual(page.seatedSessions().map((s) => s.me), ['p1', 'p2']);

    const gone = new LocalParty(main);
    main.emit('joined', main.room);
    main.room = null;
    waiting.shift()();
    await gone.restored;
    assert.equal(gone.guests.length, 0, 'a guest never stays without its main player');
  } finally {
    Session.prototype.joinLocal = old;
    party.guests.length = 0;
    t.done();
  }
});

test('the connection goes while a player is added: the button comes back', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setTimeout'] });
  const t = setup([]);
  const { party, main } = t;
  main.send = () => main.emit('localToken', { token: 'x' });
  const old = Session.prototype.joinLocal;
  let guest = null;
  let closed = 0;
  Session.prototype.joinLocal = function () {
    guest = this;
    this.net = { close: () => closed++ };
    return new Promise(() => {}); // JOINED never comes
  };
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  try {
    const lost = party.add();
    await flush();
    assert.equal(party.busy, true);
    guest.emit('status', { status: 'reconnecting' }); // still connecting: Net tries again
    guest.emit('status', { status: 'open' });
    await flush();
    assert.equal(party.busy, true);
    guest.emit('status', { status: 'reconnecting' });
    await assert.rejects(lost, /connection lost/);
    assert.equal(party.busy, false);

    const silent = party.add(); // connected, but no answer at all
    await flush();
    ctx.mock.timers.tick(10000);
    await assert.rejects(silent, /timeout/);
    assert.equal(party.busy, false);
    assert.equal(closed, 2, 'no connection stays behind');
    assert.equal(party.guests.length, 0);
  } finally {
    Session.prototype.joinLocal = old;
    t.done();
  }
});

test('after "Opnieuw proberen" the guests that gave up try again too', () => {
  const t = setup(['p2', 'p3', 'p4']);
  const retried = [];
  const status = { p2: 'failed', p3: 'open', p4: 'reconnecting' };
  for (const g of t.guests) g.net = { status: status[g.me], retry: () => retried.push(g.me), close() {} };
  t.main.emit('joined', t.main.room);
  assert.deepEqual(retried, ['p2'], 'only the one that gave up');
  // The server: that seat is gone. Session forgets the room and says 'left'.
  t.guests[0].room = null;
  t.guests[0].emit('left');
  assert.deepEqual(t.party.guests.map((g) => g.me), ['p3', 'p4']);
  assert.equal(t.saved().length, 2);
  t.done();
});

test('✕ removes a guest without a connection right away, others when the server says so', () => {
  const t = setup(['p2', 'p3']);
  const [lost, there] = t.guests;
  lost.net = { isOpen: false, close() {} };
  there.net = { isOpen: true, close() {} };
  t.main.sent.length = 0;
  t.party.remove(there);
  assert.equal(t.party.guests.length, 2, 'waits for the answer');
  t.party.remove(lost);
  assert.deepEqual(t.party.guests, [there]);
  assert.deepEqual(t.main.sent, [['localRemove', { id: 'p3' }], ['localRemove', { id: 'p2' }]], 'the server hears it too, for a seat that still exists');
  t.done();
});

const pad = (index, a = false) => ({ index, id: `pad ${index}`, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: [{ pressed: a, value: a ? 1 : 0 }] });

test('a controller for a guest: stored at once, read by that guest alone, given back on release', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const t = setup();
  const { party, main, saved } = t;
  const [guest] = t.guests;
  let list = [pad(0), pad(1)];
  t.dom.win.isSecureContext = true;
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => list } });
  try {
    const mine = party.readerFor(main);
    const theirs = party.readerFor(guest);
    assert.equal(theirs.poll().connected, false);
    const got = party.assignPad(guest);
    list = [pad(0), pad(1, true)];
    ctx.mock.timers.tick(60);
    assert.equal(await got, 1);
    assert.equal(saved()[0].pad, 1, 'it survives a reload');
    list = [pad(0), pad(1)];
    assert.equal(theirs.poll().index, 1);
    mine.poll();
    list = [pad(0), pad(1, true)];
    mine.poll();
    assert.equal(mine.index, 0, 'the main player does not read it any more');
    party.releasePad(guest);
    assert.equal(saved()[0].pad, -1);
    assert.equal(theirs.poll().connected, false);
  } finally {
    if (old) Object.defineProperty(globalThis, 'navigator', old);
    t.done();
  }
});
