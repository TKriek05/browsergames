// Rammelrand balance tool: plays one match headless (no network, as fast as
// the CPU goes, deterministic for a seed) and records what happened, plus
// every state that should never occur. Knows the game only through adapter.js.
import {
  createMatch, readFighter, instrument, world, isAttackAct, TICK_S, RESPAWN_TICKS, CREDIT_S, LONG_OK, HELPLESS, HELD,
} from './adapter.js';

const MARGIN_S = 15; // a match that runs this much past its limit is stuck
const STUCK_ACT_S = 20; // one action (other than LONG_OK) lasting longer than this
const HELPLESS_ON_GROUND_T = 30; // helpless fall while standing on a floor
const OUT_TICKS = 2; // alive and out of bounds for this many ticks in a row
const INSIDE_TICKS = 6; // inside a solid floor block for this many ticks in a row
const RESPAWN_SLACK = 30;
const MAX_ISSUES = 8; // per match

// Small deterministic hash: a match seed from a base seed and a few numbers.
export function mixSeed(...parts) {
  let h = 0x811c9dc5;
  for (const p of parts) {
    const n = typeof p === 'number' ? p : [...String(p)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    h = Math.imul(h ^ (n >>> 0), 0x01000193) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  }
  return h >>> 0;
}

// opts: see adapter.createMatch, plus maxSeconds (hard stop, default limit + margin).
// Returns a plain, JSON-safe record of the match.
export function runMatch(opts) {
  const n = opts.fighters.length;
  const rec = {
    stage: opts.stage, seed: opts.seed >>> 0, fighters: [...opts.fighters], levels: opts.levels ? [...opts.levels] : null,
    winner: -1, ranks: [], duration: 0, timeout: false, ticks: 0, issues: [],
    per: opts.fighters.map((f) => ({
      fighter: f, kos: 0, falls: 0, selfFalls: 0, selfBottom: 0, hazardFalls: 0, dealt: 0, taken: 0, hazardTaken: 0, bombTaken: 0,
    })),
    moves: opts.fighters.map(() => ({})), // per slot: act → [uses, hits, damage]
  };
  const issue = (kind, detail) => {
    if (rec.issues.length < MAX_ISSUES) rec.issues.push({ kind, detail, t: Math.round(rec.ticks * TICK_S * 10) / 10 });
  };
  const move = (slot, act) => (rec.moves[slot][act] ??= [0, 0, 0]);
  let m;
  try {
    m = createMatch(opts);
  } catch (err) {
    issue('crash', `aanmaken: ${err.message}`);
    return rec;
  }
  const lastHazard = new Float64Array(n).fill(-Infinity);
  let playStart = null;
  instrument(m.game, m.room, {
    damage(a, v, act, d) {
      const mv = move(a, act);
      mv[1]++;
      mv[2] += d;
      rec.per[a].dealt += d;
      rec.per[v].taken += d;
    },
    extra(a, v, d) {
      if (a >= 0) rec.per[a].dealt += d;
      rec.per[v].taken += d;
    },
    grab(a, v, act) {
      move(a, act)[1]++;
    },
    hazard(v, d) {
      rec.per[v].taken += d;
      rec.per[v].hazardTaken += d;
      lastHazard[v] = m.playTime();
    },
    bomb(v, d) {
      rec.per[v].taken += d;
      rec.per[v].bombTaken += d;
    },
    ko(v, by, side) {
      if (by >= 0) return;
      if (m.playTime() - lastHazard[v] < CREDIT_S) rec.per[v].hazardFalls++;
      else {
        rec.per[v].selfFalls++;
        if (side === 'bottom') rec.per[v].selfBottom++;
      }
    },
  });

  const W = world(m.game);
  const prevAct = new Int16Array(n).fill(-1);
  const prevT = new Int32Array(n);
  const actSince = new Int32Array(n);
  const outFor = new Int32Array(n);
  const insideFor = new Int32Array(n);
  const deadFor = new Int32Array(n);
  const helplessGround = new Int32Array(n);
  const flagged = new Set(); // one issue of each kind per fighter
  const flag = (slot, kind, detail) => {
    const key = `${slot}:${kind}`;
    if (flagged.has(key)) return;
    flagged.add(key);
    issue(kind, detail);
  };
  let hardStop = Infinity;

  while (!m.ended()) {
    try {
      m.stepTick();
    } catch (err) {
      issue('crash', `${err.message} @ ${String(err.stack).split('\n')[1]?.trim() ?? ''}`);
      return rec;
    }
    rec.ticks++;
    if (!m.playing() && !m.ended()) continue;
    if (playStart === null) {
      playStart = m.playTime() - TICK_S;
      hardStop = rec.ticks + Math.ceil((m.limit() + MARGIN_S) / TICK_S);
    }
    if (rec.ticks > hardStop) {
      issue('vastgelopen', `geen einde na ${m.limit() + MARGIN_S} s`);
      rec.timeout = true;
      break;
    }
    if (!m.playing()) break;
    for (let i = 0; i < n; i++) {
      const f = readFighter(m.ents[i]);
      const tag = `slot ${i} (vechter ${f.fighter})`;
      if (![f.x, f.y, f.vx, f.vy, f.pct].every(Number.isFinite)) {
        flag(i, 'NaN', `${tag}: x=${f.x} y=${f.y} vx=${f.vx} vy=${f.vy} pct=${f.pct}`);
        continue;
      }
      if (!f.alive) {
        prevAct[i] = -1;
        outFor[i] = insideFor[i] = helplessGround[i] = 0;
        if (f.lives > 0 && ++deadFor[i] > RESPAWN_TICKS + RESPAWN_SLACK) flag(i, 'geen respawn', `${tag} blijft dood met ${f.lives} levens`);
        continue;
      }
      deadFor[i] = 0;
      // A new attack: another attack action, or the same one started over.
      if (isAttackAct(f.act) && (f.act !== prevAct[i] || f.t < prevT[i])) move(i, f.act)[0]++;
      if (f.act !== prevAct[i]) actSince[i] = rec.ticks;
      else if (!LONG_OK.has(f.act) && rec.ticks - actSince[i] > STUCK_ACT_S / TICK_S) {
        flag(i, 'hangt vast', `${tag} al ${STUCK_ACT_S} s in actie ${f.act}`);
      }
      prevAct[i] = f.act;
      prevT[i] = f.t;
      if (W.outOfBounds(f.x, f.y)) {
        if (++outFor[i] >= OUT_TICKS) flag(i, 'buiten de wereld', `${tag} leeft op (${f.x.toFixed(1)}, ${f.y.toFixed(1)})`);
      } else outFor[i] = 0;
      let inside = false;
      for (const b of W.solids) if (f.x > b.x0 + 0.3 && f.x < b.x1 - 0.3 && f.y < b.y - 0.5 && f.y > b.b + 0.2) inside = true;
      if (inside) {
        // Held: the holder put them there (a separate kind, see docs/brawl-balans.md).
        const kind = f.act === HELD ? 'vastgehouden in een blok' : 'in de vloer';
        if (++insideFor[i] >= INSIDE_TICKS) flag(i, kind, `${tag} zit in een blok op (${f.x.toFixed(1)}, ${f.y.toFixed(1)})`);
      } else insideFor[i] = 0;
      if (f.act === HELPLESS && f.onGround) {
        if (++helplessGround[i] >= HELPLESS_ON_GROUND_T) flag(i, 'hulpeloos op de grond', `${tag}`);
      } else helplessGround[i] = 0;
    }
  }

  rec.duration = Math.round(((m.playTime() - (playStart ?? m.playTime())) * 10)) / 10;
  if (!rec.timeout && rec.duration >= m.limit() - 0.5) rec.timeout = true; // decided by the clock
  for (let i = 0; i < n; i++) {
    const e = m.ents[i];
    rec.per[i].kos = e.kos;
    rec.per[i].falls = e.falls;
  }
  try {
    rec.ranks = m.results().map((r) => r.slot);
    rec.winner = rec.ranks[0] ?? -1;
  } catch (err) {
    issue('crash', `uitslag: ${err.message}`);
  }
  for (const p of rec.per) {
    p.dealt = Math.round(p.dealt * 10) / 10;
    p.taken = Math.round(p.taken * 10) / 10;
  }
  return rec;
}
