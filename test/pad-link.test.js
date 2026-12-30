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

test('several players on one screen: every pairing block has its own focus keys and title id', (t) => {
  setup(t);
  const seen = new Set();
  const collect = (link) => {
    const el = link.element();
    const keys = [el.getAttribute('aria-labelledby'), ...el.findAll('button').map((b) => b.getAttribute('data-key') ?? b.dataset.key)];
    assert.ok(keys.length > 1 && keys.every(Boolean));
    for (const k of keys.slice(1)) assert.ok(!seen.has(k), k);
    for (const k of keys.slice(1)) seen.add(k);
    return keys[0];
  };
  const titles = [1, 2].map(() => {
    const session = new FakeSession();
    const link = padLinkFor(session);
    const title = collect(link); // open
    link.open();
    collect(link); // hide
    link.close();
    session.pad = { paired: true, connected: false };
    collect(link); // unpair
    return title;
  });
  assert.equal(seen.size, 6);
  assert.notEqual(titles[0], titles[1]);
});
