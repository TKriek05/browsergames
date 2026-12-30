// Which game is on the screen (public/js/game-stage.js), with stand-ins for the hosts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameStage } from '../public/js/game-stage.js';

class FakeHost {
  constructor() {
    this.starts = [];
    this.active = false;
  }
  mount(start) {
    this.unmount();
    this.starts.push(start);
    this.active = true;
  }
  unmount() {
    this.active = false;
  }
}

function setup() {
  const gameHost = new FakeHost();
  const splitHost = Object.assign(new FakeHost(), { split: false, wants() { return this.split; } });
  const listeners = [];
  const party = {
    restoring: false, restored: Promise.resolve(), seated: [],
    onChange: (fn) => listeners.push(fn),
    changed: () => listeners.forEach((fn) => fn()),
    seatedSessions() { return this.seated; },
  };
  const session = { lastStart: null };
  let open = false;
  const stage = new GameStage({ session, party, gameHost, splitHost, view: { isOpen: () => open, open: () => { open = true; }, wait() {} } });
  const start = (msg) => {
    session.lastStart = msg;
    stage.start(msg);
  };
  return { stage, start, gameHost, splitHost, party, session };
}

test('a START of the game on the screen (reconnect) leaves it alone', () => {
  const t = setup();
  t.start({ game: 'tag', n: 1 });
  t.start({ game: 'tag', n: 1 });
  assert.deepEqual(t.gameHost.starts.map((s) => s.n), [1]);
});

test('END and the next START missed: the new game is mounted, also the same kind', () => {
  const t = setup();
  t.start({ game: 'tag', n: 1 });
  t.start({ game: 'tag', n: 2 });
  assert.deepEqual(t.gameHost.starts.map((s) => s.n), [1, 2]);
  assert.equal(t.gameHost.active, true);
  // On a shared screen as well, and from one kind of screen to the other.
  t.splitHost.split = true;
  t.start({ game: 'kartrace', n: 3 });
  assert.equal(t.gameHost.active, false);
  assert.equal(t.stage.host, t.splitHost);
  t.start({ game: 'kartrace', n: 5 });
  assert.deepEqual(t.splitHost.starts.map((s) => s.n), [3, 5]);
});

test('a guest that comes back late splits the screen of the same game', () => {
  const t = setup();
  t.start({ game: 'tag', n: 4 });
  t.splitHost.split = true;
  t.party.seated = [{ room: { state: 'playing' } }, { room: { state: 'playing' } }];
  t.party.changed();
  assert.equal(t.gameHost.active, false);
  assert.deepEqual(t.splitHost.starts.map((s) => s.n), [4]);
  t.start({ game: 'tag', n: 4 }); // and its own reconnect changes nothing
  assert.equal(t.splitHost.starts.length, 1);
});

test('the main player watches and the last guest stops: on with the ordinary screen', () => {
  const t = setup();
  t.splitHost.split = true;
  t.start({ game: 'tag', n: 1 });
  t.splitHost.split = false; // nobody of this screen plays any more
  t.splitHost.onEmpty();
  assert.equal(t.splitHost.active, false);
  assert.deepEqual(t.gameHost.starts.map((s) => s.n), [1]);
  assert.equal(t.stage.host, t.gameHost);
  // Everyone left the room: nothing to show.
  t.splitHost.mount({ game: 'tag', n: 1 });
  t.gameHost.unmount();
  t.session.lastStart = null;
  t.splitHost.onEmpty();
  assert.equal(t.stage.active, false);
});
