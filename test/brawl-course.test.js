// Rammelrand "Parcours": three stages in a row, points per round, tiebreaks,
// players leaving, bots, the snapshot part, and that the other modes stay as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import brawl from '../server/games/brawl.js';
import { BRAWL, readSnapshot, viewToAim } from '../shared/games/brawl.js';
import { COURSE, COURSES, coursePlan, courseOrder, readCourse, writeCourse } from '../shared/games/brawl-course.js';
import { BRAWL_STAGES, stageIndex } from '../shared/maps/brawl-stages.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { ByteWriter, ByteReader } from '../shared/binary.js';
import { ACT } from '../shared/games/brawl-moves.js';
import { PROTOCOL_VERSION } from '../shared/constants.js';
import { createRng } from '../shared/rng.js';
import { getGame } from '../shared/catalog.js';
import { normalizeSettings, settingVisible } from '../shared/settings.js';
import { standings } from '../public/games/brawl/course-hud.js';
import { createShotStore } from '../public/games/brawl/shots.js';
import { withProef } from './brawl-proef.js';

const DT = 1 / 30;
const bot = (slot) => ({ id: `b${slot}`, slot, name: `Bot${slot}`, color: slot, isBot: true, botLevel: 'normal' });
const human = (slot) => ({ id: `h${slot}`, slot, name: `Mens${slot}`, color: slot, isBot: false, connected: true });

function start(players, settings = {}) {
  const room = {
    clock: 1_000_000, events: [], results: null,
    gamePlayers: () => players, now: () => room.clock,
    emit: (e, d) => room.events.push({ e, ...d }), endGame: (r) => { room.results = r; },
  };
  const game = brawl.create(room, { mode: 'parcours', course: 'huiskamer', round: 'levens1', seed: 7, items: false, ...settings });
  return { room, game };
}
function tick(room, game, n = 1) {
  for (let i = 0; i < n && !room.results; i++) {
    room.clock += DT * 1000;
    for (const e of game.ents) {
      if (e.player.isBot) continue;
      e.seq = ((e.seq ?? 0) + 1) & 0xffff;
      e.queue.push({ seq: e.seq, buttons: 0, ax: 0, ay: 0, aim: viewToAim(room.clock) });
    }
    game.tick(DT);
  }
}
const until = (room, game, phase) => {
  for (let i = 0; i < 3000 && game.phase !== phase && !room.results; i++) tick(room, game);
};
// v flies off the stage; by (if any) gets the credit.
function knock(room, game, v, by = null) {
  if (by) {
    v.lastBy = by;
    v.lastAt = game.time;
  }
  v.s.x = 40;
  tick(room, game);
}
const finishAll = (room, game) => { for (let i = 0; i < 20000 && !room.results; i++) tick(room, game); };

test('courses: fixed ones in order, the random one picks 3 different stages from the seed', () => {
  assert.deepEqual(coursePlan('huiskamer', Math.random), ['vensterbank', 'zolder', 'speelkist'].map(stageIndex));
  for (const c of COURSES) {
    if (!c.stages) continue;
    assert.equal(c.stages.length, COURSE.ROUNDS);
    for (const id of c.stages) assert.ok(stageIndex(id) >= 0, id);
  }
  for (let seed = 1; seed < 40; seed++) {
    const plan = coursePlan('willekeurig', createRng(seed));
    assert.equal(new Set(plan).size, 3);
    assert.ok(plan.every((s) => s >= 0 && s < BRAWL_STAGES.length));
    assert.deepEqual(coursePlan('willekeurig', createRng(seed)), plan);
  }
  // Every course id in the catalog exists.
  const opts = getGame('brawl').settings.find((s) => s.key === 'course').options;
  assert.deepEqual(opts.map((o) => o.value), COURSES.map((c) => c.id));
});

test('a whole course: three rounds, stage changes in ROUND_END → COUNTDOWN, points, tiebreak on knock-offs', () => {
  const { room, game } = start([human(0), human(1), human(2)]);
  const [A, B, C] = game.ents;
  const plan = ['vensterbank', 'zolder', 'speelkist'].map(stageIndex);
  until(room, game, ARCADE_PHASE.PLAY);
  assert.equal(game.stageNo, plan[0]);
  assert.equal(game.mode, BRAWL.MODE.LIVES);
  assert.equal(A.lives, 1);
  // Round 1: A wins (knocks off C, then B).
  knock(room, game, C, A);
  assert.equal(game.phase, ARCADE_PHASE.PLAY);
  knock(room, game, B, A);
  assert.equal(game.phase, ARCADE_PHASE.ROUND_END);
  const ev = room.events.find((e) => e.e === 'roundEnd');
  assert.deepEqual(ev.rows.map((r) => [r.s, r.p]), [[0, 3], [1, 2], [2, 1]]);
  assert.equal(ev.next, plan[1]);
  assert.deepEqual([A.cp.pts, B.cp.pts, C.cp.pts], [3, 2, 1]);
  // A fighter cannot change between rounds.
  until(room, game, ARCADE_PHASE.COUNTDOWN);
  assert.equal(game.stageNo, plan[1]);
  assert.equal(game.course.round, 1);
  const f = A.fighter;
  game.onAction(A.player, { pick: (f + 1) % 6, ok: 1 });
  assert.equal(A.fighter, f);
  assert.ok(game.ents.every((e) => e.alive && e.lives === 1 && e.kos === 0 && e.falls === 0));
  until(room, game, ARCADE_PHASE.PLAY);
  // Round 2: B wins (C knocks off A, B knocks off C).
  knock(room, game, A, C);
  knock(room, game, C, B);
  assert.equal(game.phase, ARCADE_PHASE.ROUND_END);
  until(room, game, ARCADE_PHASE.PLAY);
  assert.equal(game.stageNo, plan[2]);
  // Round 3: C wins (knocks off B and A).
  knock(room, game, B, C);
  knock(room, game, A, C);
  assert.equal(game.phase, ARCADE_PHASE.END);
  finishAll(room, game);
  const res = room.results;
  // All on 6 points: C (3 knock-offs), A (2), B (1).
  assert.deepEqual(res.rows.map((r) => r.id), ['h2', 'h0', 'h1']);
  assert.deepEqual(res.rows.map((r) => r.rank), [1, 2, 3]);
  assert.deepEqual(res.columns, ['Vechter', 'Punten', 'Vensterbank', 'Zolderplank', 'Speelgoedkist', 'Eraf geslagen', 'Gevallen']);
  assert.deepEqual(res.rows[0].values.slice(1), ['6', '1', '2', '3', '3', '2']);
  assert.deepEqual(res.rows[2].values.slice(1), ['6', '2', '3', '1', '1', '2']);
  assert.ok(!res.practice, 'a course counts in a tournament');
  assert.match(res.title, /Huiskamer-trein/);
});

test('overall order: points, then knock-offs, then the fewest falls; exactly equal shares a place (round and total)', () => {
  const sorted = [{ pts: 5, kos: 1, falls: 3 }, { pts: 6, kos: 0, falls: 9 }, { pts: 5, kos: 1, falls: 1 }, { pts: 5, kos: 2, falls: 9 }].map((x) => ({ full: 3, ...x })).sort(courseOrder);
  assert.deepEqual(sorted.map((x) => `${x.pts}/${x.kos}/${x.falls}`), ['6/0/9', '5/2/9', '5/1/1', '5/1/3']);
  // Two fighters that never fall on time rounds: the same everything.
  const { room, game } = start([human(0), human(1)], { round: 'tijd60' });
  for (let r = 0; r < 3; r++) {
    until(room, game, ARCADE_PHASE.PLAY);
    game.endsAt = game.time; // time is up before anything happened (the train would knock someone off)
    tick(room, game);
  }
  finishAll(room, game);
  assert.deepEqual(room.results.rows.map((r) => r.rank), [1, 1]);
  // Nothing happened: both share first place in every round.
  assert.deepEqual(room.results.rows.map((r) => r.values[1]), ['9', '9']);
});

test('someone leaves: the course goes on; only one left: it ends with the rounds played', () => {
  const { room, game } = start([human(0), human(1), human(2)]);
  const [A, B, C] = game.ents;
  until(room, game, ARCADE_PHASE.PLAY);
  knock(room, game, C, A);
  knock(room, game, B, A);
  // The host (slot 0) leaves between rounds; the room hands the host role on, the course goes on.
  game.onLeave(A.player);
  until(room, game, ARCADE_PHASE.PLAY);
  assert.equal(game.course.round, 1);
  assert.equal(game.ents.length, 2);
  knock(room, game, C, B);
  assert.equal(game.phase, ARCADE_PHASE.ROUND_END);
  game.onLeave(C.player);
  finishAll(room, game);
  assert.equal(game.course.round, 1, 'no third round for one fighter');
  assert.deepEqual(room.results.rows.map((r) => [r.id, r.values[1], r.values[4]]), [['h1', '5', '–']]);
});

test('a late joiner starts the course with 0 points and no more lives than the others', () => {
  const players = [human(0), human(1), human(2)];
  const { room, game } = start(players.slice(0, 2), { round: 'levens2' });
  until(room, game, ARCADE_PHASE.PLAY);
  knock(room, game, game.ents[1], game.ents[0]);
  game.onJoin(players[2]);
  const late = game.ents[2];
  assert.equal(late.lives, 1);
  assert.equal(late.cp.pts, 0);
});

test('bots play a whole course on time rounds, every round hands out 3 + 2 + 1 + 0', () => {
  const { room, game } = start([bot(0), bot(1), bot(2), bot(3)], { course: 'willekeurig', round: 'tijd60', seed: 3 });
  const stages = new Set();
  for (let i = 0; i < 20000 && !room.results; i++) {
    tick(room, game);
    stages.add(game.stageNo);
  }
  assert.ok(room.results);
  assert.equal(stages.size, 3);
  const total = room.results.rows.reduce((n, r) => n + Number(r.values[1]), 0);
  assert.equal(total, 18);
  for (const r of room.results.rows) assert.equal(Number(r.values[1]), Number(r.values[2]) + Number(r.values[3]) + Number(r.values[4]));
});

test('snapshot: the course part rides only in the slow section (2 + n bytes)', () => {
  const size = (settings) => {
    const { room, game } = start([human(0), bot(1), bot(2)], settings);
    until(room, game, ARCADE_PHASE.PLAY);
    tick(room, game, 3);
    const out = {};
    for (const slow of [true, false]) {
      game.slowNow = slow;
      const w = new ByteWriter(256);
      game.snapshot(w, null);
      out[slow ? "slow" : "fast"] = w.pos;
      const L = readSnapshot(new ByteReader(w.toBytes()), game.tickNo, 0);
      if (slow) out.L = L;
    }
    return out;
  };
  const course = size({ course: 'klusdag', round: 'tijd90' });
  const lives = size({ mode: 'levens', stage: 'werkbank' });
  assert.equal(course.fast, lives.fast);
  assert.equal(course.slow, lives.slow + 2 + 3);
  assert.equal(course.L.slow.mode, BRAWL.MODE.COURSE);
  assert.deepEqual(course.L.slow.course, { round: 0, time: true, plan: ['werkbank', 'zolder', 'dakgoot'].map(stageIndex), points: [0, 0, 0] });
  assert.equal(lives.L.slow.course, undefined);
  const w = new ByteWriter(16);
  writeCourse(w, 2, false, [4, 0, 3], [9, 0]);
  assert.deepEqual(readCourse(new ByteReader(w.toBytes()), 2), { round: 2, time: false, plan: [4, 0, 3], points: [9, 0] });
});

test('the other modes are untouched: no course, same stage from the seed, same rules', () => {
  for (const mode of ['levens', 'tijd', 'training']) {
    const { game } = start([human(0), human(1)], { mode, stage: 'wissel', seed: 11, lives: 3, duration: 120 });
    assert.equal(game.course, null);
    // The random stage is the first draw of the seed, as before.
    assert.equal(game.stageNo, Math.floor(createRng(11)() * BRAWL_STAGES.length));
    assert.equal(game.mode, { levens: 0, tijd: 1, training: 2 }[mode]);
  }
  const { game } = start([human(0), human(1)], { mode: 'levens', teams: true });
  assert.equal(game.teams, true);
  assert.equal(start([human(0), human(1)], { teams: true }).game.teams, false, 'no teams on a course');
});

test('settings: course settings only with Parcours, lives only on lives', () => {
  const S = getGame('brawl').settings;
  const vis = (mode) => S.filter((s) => settingVisible(s, { mode })).map((s) => s.key);
  assert.deepEqual(vis('parcours'), ['mode', 'course', 'round', 'items']);
  assert.deepEqual(vis('levens'), ['stage', 'mode', 'lives', 'teams', 'items']);
  assert.deepEqual(vis('tijd'), ['stage', 'mode', 'duration', 'teams', 'items']);
  const n = normalizeSettings('brawl', { mode: 'parcours', course: 'maan', round: 'tijd90' });
  assert.deepEqual([n.mode, n.course, n.round], ['parcours', 'huiskamer', 'tijd90']);
  // The standings on the card: by points.
  const rows = standings([{ slot: 0, name: 'a', cpts: 2 }, { slot: 1, name: 'b', cpts: 5 }], new Map([[1, 3]]));
  assert.deepEqual(rows.map((r) => [r.slot, r.got]), [[1, 3], [0, null]]);
  // Without the totals (not in yet), equal points share a rank instead of guessing.
  assert.deepEqual(standings([{ slot: 0, cpts: 2 }, { slot: 1, cpts: 2 }, { slot: 2, cpts: 1 }], null).map((r) => r.rank), [1, 1, 3]);
});

// The card as a client shows it now, from the last 'stand' event and the slow section's points.
function card(room, game) {
  game.slowDirty = true;
  game.beginSnapshot();
  const ev = room.events.filter((e) => e.e === 'stand').at(-1);
  const cards = game.ents.map((e) => ({ slot: e.player.slot, name: e.player.name, cpts: e.cp.pts }));
  return standings(cards, new Map(ev.rows.map((r) => [r.s, r.p])), new Map(ev.rows.map((r) => [r.s, r])));
}

test('the card shows the ranks of the results, also when points are equal', () => {
  const { room, game } = start([human(0), human(1), human(2)]);
  const [A, B, C] = game.ents;
  until(room, game, ARCADE_PHASE.PLAY);
  game.beginSnapshot();
  assert.ok(!room.events.some((e) => e.e === 'stand'), 'not while playing');
  knock(room, game, C, A);
  knock(room, game, B, A);
  assert.deepEqual(card(room, game).map((r) => [r.slot, r.rank, r.got]), [[0, 1, 3], [1, 2, 2], [2, 3, 1]]);
  until(room, game, ARCADE_PHASE.PLAY);
  knock(room, game, A, C);
  knock(room, game, C, B);
  until(room, game, ARCADE_PHASE.PLAY);
  knock(room, game, B, C);
  knock(room, game, A, C);
  assert.equal(game.phase, ARCADE_PHASE.END);
  const rows = card(room, game);
  finishAll(room, game);
  assert.deepEqual(rows.map((r) => r.pts), [6, 6, 6]);
  assert.deepEqual(rows.map((r) => [`h${r.slot}`, r.rank]), room.results.rows.map((r) => [r.id, r.rank]));
  assert.deepEqual(rows.map((r) => r.slot), [2, 0, 1]);
});

test('a late joiner never ends above someone who played every round', () => {
  // On time, so nobody is out; the joiner comes in halfway round 1, or before round 2.
  for (const early of [true, false]) {
    const players = [human(0), human(1), human(2), human(3), human(4)];
    const { room, game } = start(players.slice(0, 4), { round: 'tijd60' });
    const D = game.ents[3];
    for (let r = 0; r < 3; r++) {
      until(room, game, ARCADE_PHASE.PLAY);
      if (r === 0 && early) game.onJoin(players[4]);
      game.ents.forEach((e, i) => { e.kos = [3, 2, 1, 0, 9][i]; });
      D.falls = 2;
      game.endsAt = game.time;
      tick(room, game);
      if (r === 0 && !early) game.onJoin(players[4]);
    }
    const late = game.ents[4];
    assert.equal(late.cp.full, 2);
    assert.equal(D.cp.full, 3);
    assert.ok(late.cp.pts > D.cp.pts);
    const rows = card(room, game);
    finishAll(room, game);
    assert.deepEqual(room.results.rows.slice(-2).map((r) => r.id), ['h3', 'h4']);
    assert.deepEqual(rows.map((r) => [`h${r.slot}`, r.rank]), room.results.rows.map((r) => [r.id, r.rank]));
  }
});

test('the motor on a course: shots, mines, a peg and burning do not come along to the next stage', () => {
  const { room, game } = start([human(0), human(1)]);
  game.roster = withProef();
  const [A, B] = game.ents;
  A.fighter = 7;
  B.fighter = 6;
  until(room, game, ARCADE_PHASE.PLAY);
  // What a client would have: everything of the last stage in its store.
  const store = createShotStore();
  const send = () => {
    game.beginSnapshot();
    const w = new ByteWriter(1024);
    game.snapshot(w, null);
    const L = readSnapshot(new ByteReader(w.toBytes()), game.tickNo, 0);
    store.apply(L, game.roster);
    return L;
  };
  const drawn = () => {
    let n = 0;
    store.each(game.tickNo, game.stage, game.roster, () => n++);
    return n;
  };
  A.s.hk = 1; // a peg in the air
  A.s.hx = -3;
  A.s.hy = 6;
  game._spawnShot(A, game.roster[7].moves[ACT.NSPEC]); // a mine
  game._shotsOf(A, game.roster[7]);
  assert.equal(game.shots.filter((s) => s.on).length, 2);
  game._burn(A, B, [50, 6, 1]);
  B.s.st = 9; // a stored charge
  assert.equal(send().shots.length, 2);
  assert.equal(drawn(), 2);

  knock(room, game, B, A);
  assert.equal(game.phase, ARCADE_PHASE.ROUND_END);
  until(room, game, ARCADE_PHASE.COUNTDOWN);
  assert.equal(game.course.round, 1);
  assert.equal(game.shots.filter((s) => s.on).length, 0);
  assert.equal(A.peg, null);
  assert.deepEqual([A.s.hk, B.s.st, B.burnN, B.burnBy, B.pct], [0, 0, 0, null, 0]);
  assert.deepEqual([A.fighter, B.fighter], [7, 6]);
  const L = send();
  assert.equal(L.slow.stage, game.stageNo, 'the new stage and the ends in one snapshot');
  assert.equal(L.ended.length, 2);
  assert.equal(drawn(), 0);
  until(room, game, ARCADE_PHASE.PLAY);
  tick(room, game, 5);
  assert.deepEqual([A.alive, B.alive, B.pct], [true, true, 0]);
});

test('PROTOCOL_VERSION: motor and Parcours share one wire format', () => {
  // 15 = Parcours; 16 = the bigger phone packet (PAD_IN); 17 = Tuimelrace course index in the phase byte
  // (6 courses); 18 = `phones` (a number) in the room state; 19 = Tuimelrace counts up to 16 courses;
  // 20 = splitscreen (JOIN { local }, LOCAL_TOKEN/LOCAL_REMOVE, `group` in the room state).
  // The brawl format is unchanged since 15.
  assert.equal(PROTOCOL_VERSION, 20);
});
