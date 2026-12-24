// Rammelrand roster: every fighter file is valid, complete and playable, on the
// shared side and in the client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { ACT, SPECIALS } from '../shared/games/brawl-moves.js';
import { ROSTER, FIGHTERS, MAX_FIGHTERS } from '../shared/games/brawl-fighters.js';
import { buildFighter } from '../shared/games/brawl-build.js';
import { BRAWL_STAGES } from '../shared/maps/brawl-stages.js';
import { createFighter, placeFighter, stepFighter } from '../shared/physics/brawl.js';
import { INPUT, planFor, reaches } from '../server/games/brawl-bot-moves.js';
import { CLIENT_ROSTER } from '../public/games/brawl/roster/index.js';
import { checkFighterFile } from './brawl-roster-check.js';
import { PROEF, PROEF2, withProef } from './brawl-proef.js';

const files = (dir) => readdirSync(new URL(dir, import.meta.url)).filter((n) => n.endsWith('.js') && n !== 'index.js').map((n) => n.slice(0, -3));

test('every fighter file is in the roster, once, under its own name; at most 16 (4 bits)', () => {
  const ids = ROSTER.map((d) => d.id);
  assert.deepEqual([...files('../shared/games/brawl-roster/')].sort(), [...ids].sort());
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ROSTER.length <= MAX_FIGHTERS && MAX_FIGHTERS === 16);
  FIGHTERS.forEach((F, i) => assert.equal(F.index, i));
});

test('every fighter file follows the format (frame data, effects, stats, bot data)', () => {
  for (const def of ROSTER) assert.deepEqual(checkFighterFile(def), [], def.id);
  // The test fighters use every effect, and are valid too.
  assert.deepEqual(checkFighterFile(PROEF), []);
  assert.deepEqual(checkFighterFile(PROEF2), []);
});

test('the checker catches broken files', () => {
  const base = PROEF;
  const { [ACT.NSPEC]: _gone, ...three } = base.moves;
  const broken = [
    [{ ...base, moves: three }, 'exactly its 4 specials'],
    [{ ...base, stats: { ...base.stats, airJumps: 5 } }, 'stats.airJumps'],
    [{ ...base, stats: { ...base.stats, zweef: 3 } }, 'stats: unknown zweef'],
    [{ ...base, moves: { ...base.moves, [ACT.FTILT]: { total: 12, hits: [{ f0: 4, f1: 15, x: 1, y: 1, r: 0.5, dmg: 3, kb: 4, kg: 0, ang: 30 }] } } }, 'hit window'],
    [{ ...base, moves: { ...base.moves, [ACT.FTILT]: { total: 70, hits: [] } } }, 'total'],
    [{ ...base, moves: { ...base.moves, [ACT.DSPEC]: { total: 20, hits: [], kaboom: 1 } } }, 'unknown key kaboom'],
    [{ ...base, moves: { ...base.moves, [ACT.NSPEC]: { total: 20, hits: [], shot: { at: 25, kind: 'line', dmg: 2 } } } }, 'shot.at'],
    [{ ...base, moves: { ...base.moves, [ACT.NSPEC]: { total: 20, hits: [], shot: { at: 5, kind: 'laser', dmg: 2 } } } }, 'shot.kind'],
    [{ ...base, moves: { ...base.moves, [ACT.NSPEC]: { total: 20, hits: [], shot: { at: 5, kind: 'line', dmg: 2, max: 5 } } } }, 'shot.max'],
    [{ ...base, moves: { ...base.moves, [ACT.DSPEC]: { total: 20, hits: [], buff: { at: 3, kind: 'vliegen', t: 30, mul: 2 } } } }, 'buff.kind'],
    [{ ...base, moves: { ...base.moves, [ACT.USPEC]: { total: 20, hits: [], intang: [2, 5] } } }, 'up special must recover'],
    [{ ...base, bot: { prefer: { 999: 1 } } }, 'bot.prefer'],
    [{ ...base, moves: { ...base.moves, 3: { total: 10, hits: [] } } }, 'not an attack id'],
  ];
  for (const [def, want] of broken) {
    const bad = checkFighterFile(def);
    assert.ok(bad.some((b) => b.includes(want)), `${want}: ${bad.join(' | ') || 'no complaint'}`);
  }
});

test('every move comes out of the buttons, also for fighters with effects', () => {
  const S = BRAWL_STAGES[0];
  for (const F of withProef()) {
    for (const [key, [btn, fx, fy]] of Object.entries(INPUT)) {
      const act = Number(key);
      if (act >= ACT.FTHROW) continue;
      const aerial = act >= ACT.NAIR && act <= ACT.DAIR;
      const s = createFighter();
      placeFighter(s, F, 0, aerial ? 6 : 0, 1, 0);
      if (!aerial) s.plat = 0;
      stepFighter(s, S, F, fx * s.face, fy, btn);
      assert.equal(s.act, act, `${F.id} ${act}`);
      for (let i = 0; i < 70; i++) stepFighter(s, S, F, 0, 0, 0);
      assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), `${F.id} ${act} stays finite`);
    }
    for (const a of SPECIALS) assert.ok(F.moves[a], `${F.id} special ${a}`);
    // The jab chain leads somewhere that exists.
    for (const m of F.moves) if (m?.chain) assert.ok(F.moves[m.chain[0]], `${F.id} chain`);
    // The bots' plan only holds moves that reach something.
    for (const { m } of [...planFor(F).ground, ...planFor(F).air]) assert.ok(reaches(m, (m.reach.x0 + m.reach.x1) / 2, (m.reach.y0 + m.reach.y1) / 2 - 1, F));
  }
});

test('building a fighter fills in the defaults and the derived bits', () => {
  const F = buildFighter({ id: 'leeg', name: 'Leeg', line: '', moves: Object.fromEntries(SPECIALS.map((a) => [a, { total: 10, hits: [{ f0: 1, f1: 3, x: 1, y: 1, r: 0.5, dmg: 2, kb: 3, kg: 0, ang: 45 }] }])) }, 9);
  assert.equal(F.index, 9);
  assert.equal(F.fall, 21);
  assert.equal(F.friction, 0.78);
  assert.equal(F.airDash, 0);
  assert.deepEqual([...F.buffMul], [1, 1, 1, 1]);
  assert.ok(F.moves[ACT.FSMASH] && F.moves[ACT.JAB1].reach.x1 > 0);
  const P = buildFighter(PROEF, 6);
  assert.equal(P.moves[ACT.NSPEC].shot.k, 0);
  assert.ok(P.moves[ACT.NSPEC].reach.x1 > 10, 'a shot reaches far');
  assert.equal(P.buffMul[1], 1.4);
  assert.equal(buildFighter(PROEF2, 7).moves[ACT.USPEC].peg.k, 5);
});

test('every fighter has a client file: model, what it hits with, icon', () => {
  assert.deepEqual(Object.keys(CLIENT_ROSTER).sort(), ROSTER.map((d) => d.id).sort());
  assert.deepEqual(files('../public/games/brawl/roster/').sort(), ROSTER.map((d) => d.id).sort());
  for (const [id, f] of Object.entries(CLIENT_ROSTER)) {
    assert.equal(f.id, id);
    for (const k of ['body', 'striker', 'icon']) assert.equal(typeof f[k], 'function', `${id}.${k}`);
    if (f.pose !== undefined) assert.equal(typeof f.pose, 'function');
    if (f.colors !== undefined) for (const c of Object.values(f.colors)) assert.match(c, /^#[0-9a-f]{6}$/i);
  }
});
