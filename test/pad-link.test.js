// The laptop's pairing block (public/js/pad-link.js): it closes, and stops
// asking for tokens, when the room is left or a game starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fake-dom.js';
import { padLinkFor } from '../public/js/pad-link.js';

class FakeSession {
  constructor() {
    this.handlers = new Map();
    this.sent = [];
    this.pad = { paired: false, connected: false };
  }
  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
  }
  emit(type, data) {
    for (const fn of this.handlers.get(type) ?? []) fn(data);
  }
  send(type) {
    this.sent.push(type);
  }
}

function setup(t) {
  const dom = installFakeDom();
  const old = globalThis.location;
  globalThis.location = { hostname: 'arcade.test', origin: 'https://arcade.test' };
  t.after(() => {
    dom.restore();
    globalThis.location = old;
  });
  const session = new FakeSession();
  return { session, link: padLinkFor(session) };
}

for (const event of ['left', 'start']) {
  test(`the pairing QR closes on '${event}'`, (t) => {
    const { session, link } = setup(t);
    link.open();
    assert.equal(link.isOpen, true);
    assert.deepEqual(session.sent, ['padToken']);
    session.emit('padToken', { token: 'T'.repeat(22) });
    assert.ok(link.url.endsWith('/pad#' + 'T'.repeat(22)));
    let changed = 0;
    link.onChange(() => changed++);
    session.emit(event);
    assert.equal(link.isOpen, false);
    assert.equal(link.token, null);
    assert.equal(link.refreshTimer, 0, 'no more token refreshes');
    assert.equal(changed, 1, 'the lobby re-renders');
    session.emit('padToken', { token: 'U'.repeat(22) });
    assert.equal(link.url, '', 'a late token is ignored');
  });
}

test('the pairing QR can be opened again in the game after a start', (t) => {
  const { session, link } = setup(t);
  session.emit('start');
  link.open();
  assert.equal(link.isOpen, true);
  link.close();
});
