// Kermisknokkers: roster, shared physics, the server's hits and specials,
// rounds, picking, and the snapshot as the client reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import duel from '../server/games/duel.js';
import { DUEL, ACT, FIGHTERS, ROSTER, SPECIAL_KINDS, blocks, LVL, viewTimeToAim, aimToViewTime } from '../shared/games/duel.js';
import { createFighter, stepFighter, placeFighter, copyFighter, STATE_KEYS } from '../shared/physics/duel.js';
import { BTN } from '../shared/messages.js';
import { ByteWriter, ByteReader } from '../shared/binary.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { playMatch } from '../tools/duel/sim.js';
import { decode } from '../public/games/duel/client.js';
import { Predictor } from '../public/js/core/predict.js';
import { LOOKS } from '../public/games/duel/looks.js';
import { cameraTarget } from '../public/games/duel/stage.js';
import { PADS } from '../shared/pads.js';
import { middleText } from '../public/games/duel/hud.js';
import { isGameTap } from '../public/js/core/touch-area.js';
import { installFakeDom } from './fake-dom.js';

const idx = (id) => FIGHTERS.findIndex((f) => f.id === id);
const DT = 1 / 30;

// --- A game with two humans whose inputs the test sends -------------------------------
function makeGame(a, b, { gap = 1.2 } = {}) {
  const players = [0, 1].map((slot) => ({ id: `p${slot}`, name: `P${slot}`, slot, color: slot, isBot: false, connected: true, role: 'player' }));
  let now = 1000;
  const events = [];
  const room = {
    settings: {}, gamePlayers: () => players, now: () => now, sendTo() {},
    emit: (e, d) => events.push({ e, ...d }), endGame: () => {},
  };
  const game = duel.create(room, { seed: 7 });
  game.ents[0].fighter = idx(a);
  game.ents[1].fighter = idx(b);
  game._placeAll();
  game.phase = ARCADE_PHASE.PLAY;
  game.onStart();
  placeFighter(game.ents[0].s, -gap / 2, 1);
  placeFighter(game.ents[1].s, gap / 2, -1);
  const seq = [0, 0];
  // inputs: [[ax, ay, buttons], [ax, ay, buttons]] for one tick.
  const tick = (inputs = [[0, 0, 0], [0, 0, 0]]) => {
    now += DT * 1000;
    for (const i of [0, 1]) {
      // An input may carry how far back (ms) its sender saw the other one.
      const [ax, ay, buttons, back = 0] = inputs[i] ?? [0, 0, 0];
      seq[i] = (seq[i] + 1) & 0xffff;
      game.onInput(players[i], { seq: seq[i], ax, ay, buttons, aim: viewTimeToAim(now - back) });
    }
    game.tick(DT);
  };
  const run = (n, inputs) => { for (let i = 0; i < n; i++) tick(typeof inputs === 'function' ? inputs(i) : inputs); };
  return { game, A: game.ents[0], B: game.ents[1], tick, run, events };
}
const press = (b) => (i) => [i === 0 ? [0, 0, b] : [0, 0, 0], [0, 0, 0]];

test('roster: ten characters with own names and one special each', () => {
  assert.equal(FIGHTERS.length, 10);
  assert.equal(new Set(FIGHTERS.map((f) => f.id)).size, 10);
  assert.equal(new Set(FIGHTERS.map((f) => f.name)).size, 10);
  const signature = new Set();
  for (const F of FIGHTERS) {
    assert.ok(SPECIAL_KINDS.includes(F.special.kind), `${F.id}: unknown special ${F.special.kind}`);
    assert.ok(F.move && F.line.length <= 34, `${F.id}: move name and a short line`);
    assert.ok(F.hp >= 90 && F.hp <= 110, `${F.id}: hp`);
    const sh = F.special.shot;
    signature.add(`${F.special.kind}:${sh ? `${sh.slow > 0}${sh.area > 0}${sh.grav > 0}` : ''}`);
  }
  assert.equal(signature.size, 10, 'every special has its own property');
  assert.deepEqual(LOOKS.map((l) => l.id), ROSTER.map((r) => r.id), 'looks.js in roster order');
});

test('shared physics uses no randomness or trigonometry', () => {
  for (const f of ['shared/physics/duel.js', 'shared/games/duel.js', 'shared/games/duel-roster.js']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!/Math\.(random|sin|cos|tan|atan|atan2|pow|exp|log|hypot)\b/.test(src), f);
  }
});

test('physics: deterministic, exact on 1/256, inside the fences', () => {
  let r = 12345;
  const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const inputs = Array.from({ length: 900 }, () => [Math.round(rnd() * 2 - 1), Math.round(rnd() * 2 - 1), rnd() < 0.3 ? 1 << Math.floor(rnd() * 5) : 0]);
  const bits = [BTN.A, BTN.B, BTN.X, BTN.Y, BTN.L];
  for (const F of FIGHTERS) {
    const runOnce = () => {
      const s = createFighter();
      placeFighter(s, -2, 1);
      for (const [ax, ay, b] of inputs) {
        stepFighter(s, F, ax, ay, b ? bits[Math.log2(b)] : 0, 2);
        for (const k of ['x', 'y', 'vx', 'vy']) assert.ok(Number.isInteger(s[k] * 256), `${F.id}: ${k} on 1/256`);
        assert.ok(Math.abs(s.x) <= DUEL.WALL - DUEL.HW && s.y >= 0, `${F.id}: inside`);
      }
      return s;
    };
    assert.deepEqual(runOnce(), runOnce(), F.id);
  }
  const a = createFighter();
  const b = createFighter();
  a.x = 1.5;
  a.act = ACT.HP;
  copyFighter(b, a);
  assert.deepEqual(b, a);
  assert.deepEqual(STATE_KEYS, Object.keys(a));
});

test('view time survives the aim field', () => {
  const now = 123_456_789;
  for (const back of [0, 100, 349]) assert.equal(aimToViewTime(viewTimeToAim(now - back), now), now - back);
});

test('a light punch hits, a block stops it, a sweep goes under a standing block', () => {
  let g = makeGame('ringo', 'ringo');
  g.run(12, press(BTN.A));
  assert.equal(g.B.hp, FIGHTERS[idx('ringo')].hp - 5);
  assert.ok(g.events.some((e) => e.e === 'hit'));

  g = makeGame('ringo', 'ringo');
  g.run(14, (i) => [[0, 0, i === 0 ? BTN.A : 0], [0, 0, BTN.Y]]);
  assert.equal(g.B.hp, FIGHTERS[idx('ringo')].hp, 'blocked');

  g = makeGame('ringo', 'ringo');
  g.run(16, (i) => [[0, 1, i === 0 ? BTN.B : 0], [0, 0, BTN.Y]]);
  assert.ok(g.B.hp < 100, 'a low sweep beats a standing block');
  assert.ok([ACT.AIRHURT, ACT.DOWN].includes(g.B.s.act), 'and knocks down');

  g = makeGame('ringo', 'ringo');
  g.run(16, (i) => [[0, 1, i === 0 ? BTN.B : 0], [0, 1, BTN.Y]]);
  assert.equal(g.B.hp, 100 - 1, 'a crouching block stops it (chip only)');
  assert.ok(blocks(ACT.BLOCK, LVL.HIGH) && !blocks(ACT.CBLOCK, LVL.HIGH) && blocks(ACT.CBLOCK, LVL.LOW));
});

test('a combo: light into heavy, the second hit does less', () => {
  const g = makeGame('ringo', 'ringo', { gap: 1.1 });
  g.run(24, (i) => [[0, 0, i === 0 ? BTN.A : i === 7 ? BTN.B : 0], [0, 0, 0]]);
  const hits = g.events.filter((e) => e.e === 'hit');
  assert.equal(hits.length, 2);
  assert.equal(hits[1].c, 2);
  assert.ok(hits[1].d < FIGHTERS[0].moves[ACT.HP].dmg);
});

test('Gerrit grabs through a block, but not who jumps', () => {
  let g = makeGame('gerrit', 'ringo', { gap: 1.8 });
  g.run(16, (i) => [[0, 0, i === 0 ? BTN.L : 0], [0, 0, BTN.Y]]);
  assert.ok(g.B.hp < FIGHTERS[idx('ringo')].hp, 'through the block');
  g = makeGame('gerrit', 'ringo', { gap: 1.8 });
  g.run(16, (i) => [[0, 0, i === 0 ? BTN.L : 0], [0, 0, i === 3 ? BTN.X : 0]]);
  assert.equal(g.B.hp, FIGHTERS[idx('ringo')].hp, 'missed in the air');
});

test('Mirella counters a blow, Kees runs through one', () => {
  let g = makeGame('ringo', 'mirella');
  g.run(14, (i) => [[0, 0, i === 2 ? BTN.A : 0], [0, 0, i === 0 ? BTN.L : 0]]);
  assert.equal(g.B.hp, FIGHTERS[idx('mirella')].hp, 'no damage');
  assert.equal(g.A.hp, FIGHTERS[idx('ringo')].hp - FIGHTERS[idx('mirella')].special.dmg, 'the attacker gets it back');
  assert.ok(g.events.some((e) => e.e === 'counter'));

  // Ringo throws a ring, Kees runs into it and keeps going.
  g = makeGame('kees', 'ringo', { gap: 4 });
  let armored = false;
  g.run(34, (i) => {
    if (g.A.s.act === ACT.SPEC && g.A.hp < FIGHTERS[idx('kees')].hp) armored = true;
    return [[0, 0, i === 8 ? BTN.L : 0], [0, 0, i === 0 ? BTN.L : 0]];
  });
  assert.ok(armored, 'hit during the run and still running');
  assert.ok(g.B.hp < FIGHTERS[idx('ringo')].hp, 'and the run hits');
});

test('Mirella cannot counter who is untouchable: the ball only stops the blow', () => {
  const zwier = FIGHTERS[idx('zwier')];
  for (const slot of [0, 1]) { // Zwier in either slot
    const g = slot === 0 ? makeGame('zwier', 'mirella', { gap: 1 }) : makeGame('mirella', 'zwier', { gap: 1 });
    const Z = g.game.ents[slot];
    const M = g.game.ents[1 - slot];
    let touched = -1;
    g.run(20, (i) => {
      if (touched < 0 && g.events.some((e) => e.e === 'block')) touched = Z.s.t;
      return [0, 1].map((k) => [0, 0, i === (k === slot ? 4 : 0) ? BTN.L : 0]);
    });
    assert.ok(touched >= 0 && touched <= zwier.special.inv[1], `slot ${slot}: stopped while untouchable (t ${touched})`);
    assert.equal(Z.hp, zwier.hp, `slot ${slot}: Zwier is not hit`);
    assert.equal(Z.s.act, ACT.SPEC, `slot ${slot}: and keeps going up`);
    assert.equal(M.hp, FIGHTERS[idx('mirella')].hp, `slot ${slot}: his blow is spent`);
    assert.ok(!g.events.some((e) => e.e === 'counter' || e.e === 'hit'));
  }
});

test('Oma heals, Goos appears behind, Henk at full charge goes through a block', () => {
  let g = makeGame('oma', 'ringo', { gap: 5 });
  g.A.hp = 50;
  g.run(40, press(BTN.L));
  assert.equal(g.A.hp, 50 + FIGHTERS[idx('oma')].special.heal);

  g = makeGame('goos', 'ringo', { gap: 3 });
  g.run(14, press(BTN.L));
  assert.ok(g.A.s.x > g.B.s.x, 'now on the other side');
  assert.equal(g.A.s.face, -1);

  g = makeGame('henk', 'ringo', { gap: 1.2 });
  const max = FIGHTERS[idx('henk')].special.max;
  g.run(max + 14, (i) => [[0, 0, i <= max ? BTN.L : 0], [0, 0, BTN.Y]]);
  assert.equal(g.B.hp, FIGHTERS[idx('ringo')].hp - FIGHTERS[idx('henk')].special.dmgFull, 'full blow, unblockable');
});

test('Goos against the fence: he only turns round when he really is behind the other one', () => {
  const lim = DUEL.WALL - DUEL.HW;
  for (const goos of [0, 1]) {
    for (const side of [-1, 1]) {
      for (const room of [0, 0.25]) {
        for (const face of [-1, 1]) { // whichever way the other one looks
          const g = goos === 0 ? makeGame('goos', 'ringo') : makeGame('ringo', 'goos');
          const G = g.game.ents[goos].s;
          const O = g.game.ents[1 - goos].s;
          placeFighter(O, side * (lim - room), face);
          placeFighter(G, side * (lim - 3), side);
          O.act = ACT.HURT; // stands still, keeps looking the same way
          O.stun = 60;
          const at = FIGHTERS[idx('goos')].special.s + 2;
          g.run(at, (i) => [0, 1].map((k) => [0, 0, k === goos && i === 0 ? BTN.L : 0]));
          const where = `goos ${goos}, side ${side}, room ${room}, face ${face}`;
          assert.equal(G.act, ACT.SPEC, where);
          assert.ok((O.x - G.x) * G.face > 0, `${where}: looks at the other one`);
          assert.equal((G.x - O.x) * side > 0, room > 0, `${where}: behind only with room`);
        }
      }
    }
  }
});

test('shots: Ringo hits from afar, Suus slows, Vonk bursts', () => {
  let g = makeGame('ringo', 'kees', { gap: 5 });
  g.run(40, press(BTN.L));
  assert.equal(g.B.hp, FIGHTERS[idx('kees')].hp - 9);

  g = makeGame('suus', 'kees', { gap: 3.5 });
  g.run(45, press(BTN.L));
  assert.ok(g.B.s.sl > 0, 'slowed');
  const x0 = g.B.s.x;
  g.run(10, [[0, 0, 0], [1, 0, 0]]);
  assert.ok(g.B.s.x - x0 < FIGHTERS[idx('kees')].walk * 10 * 0.7, 'walks slower');

  g = makeGame('vonk', 'kees', { gap: 4.5 });
  g.run(60, press(BTN.L));
  assert.ok(g.events.some((e) => e.e === 'boom'));
  assert.ok(g.B.hp < FIGHTERS[idx('kees')].hp);
});

test('Vonk: a rocket coming down on someone can be blocked at every distance', () => {
  // Around 4.8 the rocket only touches past the middle of the body: the blow still comes from Vonk's side.
  for (const gap of [4.5, 4.8, 5, 5.1]) {
    for (const vonk of [0, 1]) {
      const g = vonk === 0 ? makeGame('vonk', 'kees', { gap }) : makeGame('kees', 'vonk', { gap });
      g.run(60, (i) => [0, 1].map((k) => [0, 0, k !== vonk ? BTN.Y : i === 0 ? BTN.L : 0]));
      const other = g.game.ents[1 - vonk];
      const { shot } = FIGHTERS[idx('vonk')].special;
      assert.ok(g.events.some((e) => e.e === 'block'), `gap ${gap}, slot ${vonk}: blocked`);
      assert.equal(other.hp, FIGHTERS[idx('kees')].hp - shot.chip, `gap ${gap}, slot ${vonk}: chip only`);
    }
  }
});

test('one shot at a time: the special waits (without a cooldown) while the own shot still flies', () => {
  for (const id of ['suus', 'ringo', 'vonk']) {
    const { special } = FIGHTERS[idx(id)];
    const g = makeGame(id, 'kees', { gap: 16 }); // far away: the shot flies its whole life
    let started = 0;
    let last = ACT.IDLE;
    g.run(400, (i) => {
      const { act, t } = g.A.s;
      if (act === ACT.SPEC && (last !== ACT.SPEC || t === 0)) {
        started++;
        assert.equal(g.game.shots.length, 0, `${id}: starts only without a shot in the air`);
      }
      last = act;
      return [[0, 0, i % 2 ? BTN.L : 0], [0, 0, 0]]; // mashing the button
    });
    const shots = g.events.filter((e) => e.e === 'shot').length;
    assert.ok(started >= 3, `${id}: ${started} specials`);
    assert.ok(started - shots <= 1, `${id}: every special shoots (${started} specials, ${shots} shots)`);
    assert.ok(special.cd > 0);
  }
});

test('bodies do not overlap on the ground', () => {
  const g = makeGame('ringo', 'kees', { gap: 2 });
  g.run(40, [[1, 0, 0], [-1, 0, 0]]);
  assert.ok(g.B.s.x - g.A.s.x >= DUEL.HW * 2 - 1e-6);
});

test('a match: best of three with bots, results and the end', () => {
  const r = playMatch(idx('ringo'), idx('henk'), { seed: 3 });
  assert.ok(r.done);
  assert.ok(Math.max(...r.wins) === 2 || r.winner === -1);
  assert.ok(r.rounds >= 2 && r.rounds <= 5);
});

test('picking: only before round 1, everyone ready shortens the countdown', () => {
  const players = [0, 1].map((slot) => ({ id: `p${slot}`, name: 'x', slot, color: slot, isBot: slot === 1, botLevel: 'easy', connected: true }));
  const room = { settings: {}, gamePlayers: () => players, now: () => 0, sendTo() {}, emit() {}, endGame() {} };
  const game = duel.create(room, { seed: 1 });
  game.onAction(players[0], { pick: 99 });
  game.onAction(players[0], { pick: 'x' });
  game.onAction(players[0], { pick: idx('oma') });
  assert.equal(game.ents[0].fighter, idx('oma'));
  assert.equal(game.ents[0].hp, FIGHTERS[idx('oma')].hp);
  game.onAction(players[0], { pick: idx('oma'), ok: 1 });
  assert.ok(game.phaseEnd <= game.time + DUEL.READY_S);
  game.onAction(players[0], { pick: idx('henk') });
  game.onAction(players[0], { pick: idx('henk'), ok: 1 });
  assert.equal(game.ents[0].fighter, idx('oma'), 'ready is final');
  game.ents[0].picked = false;
  game.round = 2;
  game.onAction(players[0], { pick: idx('henk') });
  assert.equal(game.ents[0].fighter, idx('oma'), 'no change after round 1');
});

test('a bot takes over while picking: the countdown shortens once everyone left is ready', () => {
  const setup = () => {
    const players = [0, 1].map((slot) => ({ id: `p${slot}`, name: 'x', slot, color: slot, isBot: false, connected: true }));
    const room = { settings: {}, gamePlayers: () => players, now: () => 0, sendTo() {}, emit() {}, endGame() {} };
    const game = duel.create(room, { seed: 1 });
    const takeover = (p) => {
      p.isBot = true;
      p.botLevel = 'normal';
      game.onBotTakeover(p);
    };
    return { game, players, takeover };
  };
  let g = setup();
  g.game.onAction(g.players[0], { pick: idx('oma'), ok: 1 });
  assert.equal(g.game.phaseEnd, DUEL.PICK_S, 'the other one is still choosing');
  g.takeover(g.players[1]);
  assert.ok(g.game.phaseEnd <= g.game.time + DUEL.READY_S);

  g = setup();
  g.takeover(g.players[1]);
  assert.equal(g.game.phaseEnd, DUEL.PICK_S, 'the one who stayed keeps the full time to choose');

  g = makeGame('ringo', 'kees');
  g.game.endRound(DUEL.ROUND_END_S);
  const end = g.game.phaseEnd;
  g.B.player.isBot = true;
  g.game.onBotTakeover(g.B.player);
  assert.equal(g.game.phaseEnd, end, 'other phases keep their time');
});

test('picker on touch: only taps on the canvas or the touch layer count, not on panels over it', () => {
  const { restore } = installFakeDom();
  try {
    const el = (tag, cls, parent) => {
      const n = document.createElement(tag);
      n.setAttribute('class', cls);
      parent?.append(n);
      return n;
    };
    const root = el('section', 'view--game');
    const canvas = el('canvas', 'game-canvas', root);
    const zone = el('div', 'touch__zone', el('div', 'touch', root));
    assert.ok(isGameTap(canvas, canvas));
    assert.ok(isGameTap(zone, canvas));
    const controls = el('section', 'ctl-overlay', root);
    const pad = el('section', 'ctl-overlay pad-overlay', root);
    const over = [controls, el('li', 'ctl__row', controls), el('button', 'ctl-overlay__close', controls), pad, el('div', 'pad-overlay__body', pad),
      el('button', 'hud__btn', root), el('dialog', 'dialog', root), root, null];
    for (const n of over) assert.ok(!isGameTap(n, canvas), n?.className);
  } finally {
    restore();
  }
});

test('the round banner shows before the countdown digits', () => {
  const banner = { text: 'RONDE 2', sub: '', color: '#ffffff', until: 1.6 };
  assert.equal(middleText(banner, 0.5, true, 2, 2).text, 'RONDE 2');
  assert.equal(middleText(banner, 1.7, true, 0.8, 2).text, '1');
  assert.equal(middleText(null, 0, true, 2.5, 1).sub, 'Maak je klaar …');
  assert.equal(middleText(banner, 1.7, false, 0, 2), null, 'nothing during the fight');
});

test('touch buttons: one main action, first in the corner; the camera keeps the right fighter clear of them', () => {
  const buttons = PADS.duel.buttons;
  assert.deepEqual(buttons.filter((b) => b.main).map((b) => b.label), ['LICHT']);
  assert.ok(buttons[0].main, 'the first button lies in the thumb corner');
  const css = readFileSync(new URL('../public/css/game.css', import.meta.url), 'utf8');
  const px = (re) => Number(css.match(re)?.[1]);
  assert.ok(px(/^\.touch__btn \{\s*width: (\d+)px/m) >= 72, 'main action');
  assert.ok(px(/nth-child\(5\):last-child\) \.touch__btn:not\(\.touch__btn--main\) \{ width: (\d+)px/) >= 56, 'the others');

  const range = 4.1;
  assert.equal(cameraTarget(-2, 2, range), 0, 'no buttons: just the middle');
  assert.equal(cameraTarget(7, 8.58, range), range, 'no buttons: stops at the fence');
  const room = 2.5;
  assert.ok(8.58 - cameraTarget(7, 8.58, range, room) <= 2.6, 'at the fence: clear of the buttons');
  assert.equal(cameraTarget(-1, 1, range, room), 0, 'nothing in the way: the middle');
  for (let lo = -8.58; lo < 8; lo += 0.5) {
    for (let hi = lo + 0.84; hi <= 8.58; hi += 0.5) {
      const cam = cameraTarget(lo, hi, range, room);
      if (hi - lo < 9) assert.ok(lo - cam > -5.5 && hi - cam < 5.5, `both in the picture: ${lo} ${hi}`);
    }
  }
});

test('the client reads the snapshot exactly', () => {
  const g = makeGame('vonk', 'suus', { gap: 4 });
  g.run(20, press(BTN.L));
  const w = new ByteWriter(64);
  g.game.snapshot(w);
  const bytes = w.toBytes();
  assert.ok(bytes.length < 120, `small: ${bytes.length} bytes`);
  const s = decode(new ByteReader(bytes), 0);
  assert.equal(s.ents.length, 2);
  for (const [i, e] of s.ents.entries()) {
    const src = g.game.ents[i];
    for (const k of STATE_KEYS) assert.equal(e[k], src.s[k], `${k}`);
    assert.equal(e.hp, src.hp);
    assert.equal(e.fighter, src.fighter);
  }
  assert.equal(s.shots.length, g.game.shots.length);
});

test('someone leaves: the other one wins', () => {
  const g = makeGame('ringo', 'kees');
  g.game.onLeave(g.B.player);
  assert.equal(g.game.phase, ARCADE_PHASE.END);
  assert.ok(g.events.some((e) => e.e === 'end' && e.s === 0));
});

test('sliding stops: a knocked-down fighter comes to rest', () => {
  const s = createFighter();
  placeFighter(s, 0, 1);
  s.act = ACT.DOWN;
  s.vx = 2 / 256;
  for (let i = 0; i < 3; i++) stepFighter(s, FIGHTERS[0], 0, 0, 0, 3);
  assert.equal(s.vx, 0);
  const x = s.x;
  for (let i = 0; i < 20; i++) stepFighter(s, FIGHTERS[0], 0, 0, 0, 3);
  assert.equal(s.x, x);
});

test('no endless combo in the corner: mashing light punches lets the defender go', () => {
  for (const id of ['ringo', 'zwier', 'gerrit', 'henk']) {
    for (const guard of [0, BTN.Y]) {
      const g = makeGame(id, 'ringo');
      const lim = DUEL.WALL - DUEL.HW;
      placeFighter(g.A.s, lim - 0.9, 1);
      placeFighter(g.B.s, lim, -1);
      let stunned = false;
      let free = 0;
      g.run(240, (i) => {
        const st = g.B.s.act;
        if (st === ACT.HURT || st === ACT.BSTUN) stunned = true;
        else if (stunned && (st === ACT.IDLE || st === ACT.BLOCK)) free++;
        return [[0, 0, i % 2 === 0 ? BTN.A : 0], [0, 0, guard]];
      });
      assert.ok(stunned && free > 100, `${id}: the defender is free again after the combo (${free})`);
      assert.ok(g.B.hp > 70, `${id}: no knock-out from mashing (${g.B.hp})`);
    }
  }
});

test('fair trades: two blows on the same tick both land, whichever slot', () => {
  const g = makeGame('ringo', 'ringo');
  g.run(12, (i) => [[0, 0, i === 0 ? BTN.A : 0], [0, 0, i === 0 ? BTN.A : 0]]);
  assert.equal(g.A.hp, 95);
  assert.equal(g.B.hp, 95);
});

test('fair blocks: a block that starts on the tick the blow lands counts for both slots', () => {
  const active = FIGHTERS[idx('ringo')].moves[ACT.LP].s;
  for (const attacker of [0, 1]) {
    const g = makeGame('ringo', 'ringo');
    g.run(14, (i) => {
      const atk = [0, 0, i === 0 ? BTN.A : 0];
      const def = [0, 0, i >= active - 1 ? BTN.Y : 0];
      return attacker === 0 ? [atk, def] : [def, atk];
    });
    const defender = attacker === 0 ? g.B : g.A;
    assert.equal(defender.hp, 100, `slot ${attacker} attacking: blocked`);
  }
});

test('catching up: never more than two inputs of one fighter per tick', () => {
  const g = makeGame('ringo', 'ringo');
  const p = g.A.player;
  for (let i = 0; i < 4; i++) g.game.tick(DT); // credits pile up, no inputs
  let seq = 100;
  for (let i = 0; i < 6; i++) g.game.onInput(p, { seq: ++seq, ax: 0, ay: 0, buttons: i === 0 ? BTN.A : 0, aim: 0 });
  g.game.tick(DT);
  assert.equal(g.A.s.act, ACT.LP);
  assert.ok(g.A.s.t <= 1, `at most two steps: the punch is at t = ${g.A.s.t}`);
});

test('lag compensation: a punch is judged where the attacker saw the other one', () => {
  // B steps back out of reach; A punches as B looked ~330 ms earlier (still in reach).
  for (const [back, hit] of [[330, true], [0, false]]) {
    const g = makeGame('ringo', 'ringo');
    g.run(6, [[0, 0, 0], [1, 0, 0]]);
    assert.ok(g.B.s.x - g.A.s.x > FIGHTERS[0].moves[ACT.LP].x1 + DUEL.HW, 'out of reach now');
    g.run(12, (i) => [[0, 0, i === 0 ? BTN.A : 0, back], [0, 0, 0]]);
    assert.equal(g.B.hp < 100, hit, `seen ${back} ms back: ${hit ? 'hit' : 'miss'}`);
  }
});

test('prediction: the client predicts exactly what the server does', () => {
  // A script of everything a fighter does alone: walk, jump, crouch, all attacks, block, special.
  const script = [];
  const add = (n, ax, ay, b = 0, hold = false) => { for (let i = 0; i < n; i++) script.push([ax, ay, hold || i === 0 ? b : 0]); };
  add(15, -1, 0); add(15, 1, 0); add(30, 0, 0, BTN.X); add(30, 1, 0, BTN.X); add(10, 0, 1);
  add(20, 0, 0, BTN.A); add(30, 0, 0, BTN.B); add(20, 0, 1, BTN.A); add(35, 0, 1, BTN.B);
  add(4, 0, 0, BTN.X); add(26, 0, 0, BTN.A); add(4, 0, 0, BTN.X); add(26, 0, 0, BTN.B);
  add(15, 0, 0, BTN.Y, true); add(15, 0, 1, BTN.Y, true); add(50, 0, 0, BTN.L, true); add(40, 0, 0);
  for (let i = 0; i < 12; i++) add(7, 0, 0, BTN.L); // mashing the special, also while an own shot flies
  for (const F of FIGHTERS) {
    const g = makeGame(F.id, 'ringo');
    placeFighter(g.A.s, -5, 1);
    placeFighter(g.B.s, 5, -1);
    const pred = new Predictor({ create: createFighter, copy: copyFighter, step: (st, inp) => stepFighter(st, F, inp.ax, inp.ay, inp.buttons, g.B.s.x) });
    const snaps = [];
    const scratch = {};
    // Like the client: start from the server's state before sending anything.
    for (const k of STATE_KEYS) scratch[k] = g.A.s[k];
    pred.reconcile(scratch, 0);
    for (const [t, [ax, ay, buttons]] of script.entries()) {
      pred.apply({ ax, ay, buttons, aim: 0 });
      g.tick([[ax, ay, buttons], [0, 0, 0]]);
      if (t % 3 === 0) {
        const w = new ByteWriter(64);
        g.game.snapshot(w);
        snaps.push(w.toBytes());
      }
      // Snapshots arrive two later (network delay): pending inputs are replayed on top.
      if (snaps.length > 2) {
        const e = decode(new ByteReader(snaps.shift()), 0).ents[0];
        for (const k of STATE_KEYS) scratch[k] = e[k];
        pred.reconcile(scratch, e.ack);
      }
    }
    assert.equal(g.events.filter((e) => e.e === 'hit' && e.s === 0).length, 0, `${F.id}: nobody touches A`);
    assert.equal(pred.corrections, 0, `${F.id}: no corrections`);
    for (const k of STATE_KEYS) assert.equal(pred.state[k], g.A.s[k], `${F.id}: ${k}`);
  }
});

test('bots: they act on what they saw a reaction time ago, and forget it at a reset', async () => {
  const { createDuelBot, stepDuelBot } = await import('../server/games/duel-bots.js');
  const me = { s: createFighter(), fighter: 0, hp: 100, bot: createDuelBot('hard') };
  const other = { s: createFighter(), fighter: 0 };
  placeFighter(me.s, 0, 1);
  const game = { shots: [], other: () => other };
  const zero = () => 0; // always takes the first choice (block when threatened)
  const far = () => { placeFighter(other.s, 8, -1); };
  const punching = () => { placeFighter(other.s, 1.1, -1); other.s.act = ACT.LP; other.s.t = 3; };
  // Long far away, then suddenly a punch next to it: within the reaction time it does not block yet.
  far();
  for (let i = 0; i < 12; i++) { me.bot.hold = 0; stepDuelBot(me, game, zero); }
  punching();
  me.bot.hold = 0;
  me.bot.threat = 0;
  assert.equal(stepDuelBot(me, game, zero).buttons & BTN.Y, 0, 'too soon to react');
  // A new round: the old picture is gone, it sees the new one at once.
  me.bot.reset();
  assert.equal(stepDuelBot(me, game, zero).buttons & BTN.Y, BTN.Y, 'after a reset it sees what is there');
});

test('round clock: the countdown of round 2 already shows the full round time', () => {
  const g = makeGame('ringo', 'ringo');
  g.game.roundLeft = 0;
  g.game.nextRound();
  assert.equal(g.game.round, 2);
  assert.equal(g.game.phase, ARCADE_PHASE.COUNTDOWN);
  assert.equal(g.game.roundLeft, g.game.roundS);
});

test('Henk: a gap in his inputs does not let go of a charge that is still held', () => {
  const g = makeGame('henk', 'ringo', { gap: 4 });
  const max = FIGHTERS[idx('henk')].special.max;
  g.run(3, [[0, 0, BTN.L], [0, 0, 0]]);
  assert.equal(g.A.s.act, ACT.SPEC);
  const ch = g.A.s.ch;
  g.A.lag = DUEL.MAX_BEHIND; // a laggy start: the very next gap steps him empty
  const [, pB] = g.game.ents.map((e) => e.player);
  let seq = 5000;
  for (let i = 0; i < 3; i++) { // only Ringo's inputs arrive
    g.game.onInput(pB, { seq: seq++, ax: 0, ay: 0, buttons: 0, aim: 0 });
    g.game.tick(DT);
  }
  assert.equal(g.A.s.act, ACT.SPEC);
  assert.equal(g.A.s.t, 0, 'still loading, the blow has not started');
  assert.ok(g.A.s.ch > ch && g.A.s.ch <= max);
});

test('Oma: winning after healing back to full is not "without a hit"', () => {
  const g = makeGame('oma', 'ringo', { gap: 1.2 });
  const full = FIGHTERS[idx('oma')].hp;
  g.run(12, (i) => [[0, 0, 0], [0, 0, i === 0 ? BTN.A : 0]]);
  assert.ok(g.A.hp < full, 'Oma got hit');
  g.A.hp = full; // as if the oliebol filled her up again
  g.B.hp = 0;
  g.tick();
  const end = g.events.find((e) => e.e === 'roundEnd');
  assert.ok(end, 'round ended');
  assert.equal(end.s, g.A.player.slot);
  assert.equal(end.p, 0);
  // A clean round still counts as perfect.
  const h = makeGame('oma', 'ringo', { gap: 5 });
  h.B.hp = 0;
  h.tick();
  assert.equal(h.events.find((e) => e.e === 'roundEnd').p, 1);
});
