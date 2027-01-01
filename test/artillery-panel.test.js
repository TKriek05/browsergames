// Knalkanon side panel: the sliders must stay the same elements while you
// drag them, otherwise the drag stops after the first message to the server.
//
// Part of the game night harness (docs/plan-telefoon-beter.md, phase T0). The
// fix is phase T2: until then this test is a `todo` (it runs and reports, but
// does not fail `npm test`). T2 removes the todo mark.
import test from 'node:test';
import assert from 'node:assert/strict';

class FakeNode {
  constructor(tag) {
    Object.assign(this, { tag, children: [], attrs: {}, dataset: {}, style: {}, handlers: {}, text: '', className: '' });
  }

  get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this.text = String(v); }
  append(...list) { this.children.push(...list); }
  replaceChildren() { this.children = []; this.text = ''; }
  contains() { return false; }
  addEventListener(type, fn) { this.handlers[type] = fn; }
  removeEventListener() {}
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'value') this.value = v; }
  find(key) {
    if (this.attrs['data-key'] === key) return this;
    for (const c of this.children) { const hit = c.find(key); if (hit) return hit; }
    return null;
  }
}

const T2 = 'fase T2 (docs/plan-telefoon-beter.md)';

test('artillery: a slider survives aiming, and follows weapon and turn changes', { todo: T2 }, async (t) => {
  const old = Object.fromEntries(['document', 'window', 'Node'].map((k) => [k, globalThis[k]]));
  t.after(() => Object.assign(globalThis, old));
  globalThis.Node = FakeNode;
  globalThis.window = new FakeNode('window');
  globalThis.document = {
    activeElement: null,
    createElement: (tag) => new FakeNode(tag),
    createTextNode: (text) => Object.assign(new FakeNode('#text'), { text }),
  };
  const { createGame } = await import('../public/games/artillery/client.js');
  const side = new FakeNode('aside');
  const sent = [];
  const game = createGame();
  const cannon = { id: 'a', x: 100, y: 50, hp: 100, alive: true, angle: 55, power: 60, weapon: 0, ammo: [-1, 1, 2], fuel: 60, wins: 0 };
  const snap = (over = {}, c = {}) => game.onSnapshot({ state: { phase: 'aim', left: 20, round: 1, rounds: 1, theme: 'gras', wind: 0, turn: 'a', cannons: [{ ...cannon, ...c }], ...over } });
  game.mount({ canvas: new FakeNode('canvas'), ctx: {}, width: 720, height: 405 }, { send: (_, m) => sent.push(m.data) },
    { session: { me: 'a', room: { players: [{ id: 'a', name: 'An', color: 0 }] } }, sfx: { play() {} }, side, reducedMotion: true });
  snap();
  const slider = side.find('art-angle');
  for (const v of [60, 70, 80]) {
    slider.value = String(v);
    slider.handlers.input({ target: slider });
    await new Promise((r) => setTimeout(r, 130)); // past AIM_SEND_MS
    game.update(1 / 60);
    snap({}, { angle: v }); // the answer of the server
    assert.equal(side.find('art-angle'), slider);
  }
  assert.deepEqual(sent.map((d) => d.angle), [60, 70, 80]);
  assert.match(side.textContent, /Hoek: 80/);

  snap({}, { fuel: 50 });
  assert.match(side.textContent, /brandstof 50/, 'driving updates the panel');
  snap({ turn: 'b' });
  assert.equal(side.find('fire'), null, 'no controls outside your turn');
  snap();
  assert.ok(side.find('fire'));
});
