// Rammelrand balance tool: turns match records (sim.js) into a summary and
// prints it as plain text tables. The summary is JSON-safe (--json).
import { fighters as rosterOf, stages as stagesOf, moveName } from './adapter.js';

const r1 = (v) => Math.round(v * 10) / 10;
const pctOf = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

// records: [{ kind: 'duel'|'ffa', ...runMatch() }]
export function summarize(records, opts = {}) {
  const roster = rosterOf();
  const stageList = stagesOf();
  const F = roster.map((f) => ({
    id: f.id, name: f.name,
    duel: { games: 0, wins: 0 }, ffa: { games: 0, wins: 0, placeSum: 0 },
    games: 0, kos: 0, falls: 0, selfFalls: 0, selfBottom: 0, hazardFalls: 0, dealt: 0, taken: 0, hazardTaken: 0,
    perStage: Object.fromEntries(stageList.map((s) => [s.id, { games: 0, wins: 0 }])),
    moves: Object.fromEntries(f.moves.map((a) => [a, { uses: 0, hits: 0, dmg: 0 }])),
  }));
  const pairs = roster.map(() => roster.map(() => ({ games: 0, wins: 0 })));
  const stages = Object.fromEntries(stageList.map((s) => [s.id, { games: 0, seconds: 0, timeouts: 0, selfFalls: 0, selfBottom: 0, hazardFalls: 0, falls: 0 }]));
  const issues = [];
  let seconds = 0;
  let timeouts = 0;
  let counted = 0;

  for (const rec of records) {
    if (rec.issues.length) issues.push(...rec.issues.map((x) => ({ ...x, stage: rec.stage, seed: rec.seed, fighters: rec.fighters.map((i) => roster[i]?.id) })));
    if (rec.winner < 0) continue; // crashed: only its issues count
    counted++;
    seconds += rec.duration;
    if (rec.timeout) timeouts++;
    const st = stages[rec.stage];
    if (st) {
      st.games++;
      st.seconds += rec.duration;
      if (rec.timeout) st.timeouts++;
    }
    const n = rec.fighters.length;
    rec.per.forEach((p, slot) => {
      const f = F[p.fighter];
      const won = rec.winner === slot;
      f.games++;
      f.kos += p.kos;
      f.falls += p.falls;
      f.selfFalls += p.selfFalls;
      f.selfBottom += p.selfBottom ?? 0;
      f.hazardFalls += p.hazardFalls;
      f.dealt += p.dealt;
      f.taken += p.taken;
      f.hazardTaken += p.hazardTaken;
      if (st) {
        st.falls += p.falls;
        st.selfFalls += p.selfFalls;
        st.selfBottom += p.selfBottom ?? 0;
        st.hazardFalls += p.hazardFalls;
      }
      if (rec.kind === 'ffa') {
        f.ffa.games++;
        if (won) f.ffa.wins++;
        f.ffa.placeSum += rec.ranks.indexOf(slot) + 1;
      } else {
        f.duel.games++;
        if (won) f.duel.wins++;
        const ps = f.perStage[rec.stage];
        if (ps) {
          ps.games++;
          if (won) ps.wins++;
        }
        if (n === 2) {
          const o = rec.per[1 - slot].fighter;
          pairs[p.fighter][o].games++;
          if (won) pairs[p.fighter][o].wins++;
        }
      }
      for (const [act, [uses, hits, dmg]] of Object.entries(rec.moves[slot])) {
        const mv = (f.moves[act] ??= { uses: 0, hits: 0, dmg: 0 });
        mv.uses += uses;
        mv.hits += hits;
        mv.dmg += dmg;
      }
    });
  }

  const fighters = F.map((f) => {
    const g = f.games || 1;
    const moves = Object.entries(f.moves).map(([act, m]) => ({
      act: Number(act), name: moveName(Number(act)),
      usesPerGame: r1(m.uses / g), hitsPerUse: m.uses ? Math.round((m.hits / m.uses) * 100) / 100 : null,
      dmgPerHit: m.hits ? r1(m.dmg / m.hits) : null, dmgPerGame: r1(m.dmg / g), uses: m.uses, hits: m.hits,
    })).sort((a, b) => a.act - b.act);
    return {
      id: f.id, name: f.name, games: f.games,
      duelWin: pctOf(f.duel.wins, f.duel.games), duelGames: f.duel.games,
      ffaWin: pctOf(f.ffa.wins, f.ffa.games), ffaGames: f.ffa.games, ffaPlace: f.ffa.games ? Math.round((f.ffa.placeSum / f.ffa.games) * 100) / 100 : null,
      kosPerGame: r1(f.kos / g), fallsPerGame: r1(f.falls / g), selfPerGame: Math.round((f.selfFalls / g) * 100) / 100,
      hazardFallsPerGame: Math.round((f.hazardFalls / g) * 100) / 100,
      dealtPerGame: r1(f.dealt / g), takenPerGame: r1(f.taken / g), hazardTakenPerGame: r1(f.hazardTaken / g),
      perStage: Object.fromEntries(Object.entries(f.perStage).map(([id, s]) => [id, pctOf(s.wins, s.games)])),
      unused: f.games ? moves.filter((m) => m.uses === 0).map((m) => m.name) : [],
      neverHit: f.games ? moves.filter((m) => m.uses > 0 && m.hits === 0).map((m) => m.name) : [],
      moves,
    };
  });
  return {
    options: opts,
    matches: records.length, counted, crashed: records.length - counted,
    avgSeconds: counted ? r1(seconds / counted) : null, timeouts,
    stages: Object.fromEntries(Object.entries(stages).map(([id, s]) => [id, {
      games: s.games, avgSeconds: s.games ? r1(s.seconds / s.games) : null, timeouts: s.timeouts,
      selfFallShare: pctOf(s.selfFalls, s.falls), selfBottomShare: pctOf(s.selfBottom, s.selfFalls), hazardFallShare: pctOf(s.hazardFalls, s.falls),
    }])),
    fighters,
    pairs: roster.map((a, i) => Object.fromEntries(roster.map((b, j) => [b.id, pctOf(pairs[i][j].wins, pairs[i][j].games)]))),
    issues,
  };
}

// --- Text output ---------------------------------------------------------------------
function table(head, rows) {
  const cells = [head, ...rows].map((r) => r.map((c) => (c === null || c === undefined ? '–' : String(c))));
  const w = head.map((_, i) => Math.max(...cells.map((r) => r[i].length)));
  const line = (r) => r.map((c, i) => (i === 0 ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  ');
  return [line(cells[0]), w.map((x) => '-'.repeat(x)).join('  '), ...cells.slice(1).map(line)].join('\n');
}

export function formatSummary(sum, { moves = true } = {}) {
  const out = [];
  const o = sum.options ?? {};
  out.push(`Rammelrand-balans: ${sum.matches} potjes (${sum.crashed} gecrasht), bots ${o.level ?? '?'}, ${o.lives ?? 3} levens, items ${o.items ? 'aan' : 'uit'}, seed ${o.seed ?? '?'}`);
  out.push(`Gemiddelde duur ${sum.avgSeconds ?? '–'} s, ${sum.timeouts} op tijd beslist\n`);
  const fs = sum.fighters.filter((f) => f.games);
  out.push('Per vechter (1v1-winst, vrij-voor-allen-winst en gem. plek, per potje: KO\'s, gevallen, zelf eraf, door gevaar, schade gedaan/gekregen)');
  out.push(table(
    ['vechter', '1v1 %', 'n', 'ffa %', 'plek', 'KO', 'val', 'zelf', 'gevaar', 'schade+', 'schade-'],
    fs.map((f) => [f.name, f.duelWin, f.duelGames, f.ffaWin, f.ffaPlace, f.kosPerGame, f.fallsPerGame, f.selfPerGame, f.hazardFallsPerGame, f.dealtPerGame, f.takenPerGame]),
  ));
  const ids = fs.map((f) => f.id);
  const idx = new Map(sum.fighters.map((f, i) => [f.id, i]));
  if (fs.some((f) => f.duelGames)) {
    out.push('\n1v1-matrix: winst % van de rij tegen de kolom');
    out.push(table(['', ...ids], fs.map((f) => [f.id, ...ids.map((b) => (b === f.id && sum.pairs[idx.get(f.id)][b] === null ? '·' : sum.pairs[idx.get(f.id)][b]))])));
    const st = Object.keys(sum.stages);
    out.push('\n1v1-winst % per podium');
    out.push(table(['vechter', ...st], fs.map((f) => [f.name, ...st.map((s) => f.perStage[s])])));
  }
  out.push('\nPer podium');
  out.push('(zelf eraf % = deel van alle keren gevallen zonder KO-punt voor een ander; waarvan onderin % = door de bodem)');
  out.push(table(['podium', 'potjes', 'duur s', 'op tijd', 'zelf eraf %', 'waarvan onderin %', 'door gevaar %'],
    Object.entries(sum.stages).map(([id, s]) => [id, s.games, s.avgSeconds, s.timeouts, s.selfFallShare, s.selfBottomShare, s.hazardFallShare])));
  if (moves) {
    for (const f of fs) {
      out.push(`\nAanvallen ${f.name} (per potje gebruikt, treffers per gebruik, schade per treffer, schade per potje)`);
      out.push(table(['aanval', 'gebruik', 'tr/geb', 'sch/tr', 'sch/potje'], f.moves.map((m) => [m.name, m.usesPerGame, m.hitsPerUse, m.dmgPerHit, m.dmgPerGame])));
    }
  }
  out.push('\nNooit gebruikt / nooit raak');
  for (const f of fs) out.push(`  ${f.name}: nooit gebruikt: ${f.unused.join(', ') || '–'}; nooit raak: ${f.neverHit.join(', ') || '–'}`);
  out.push(`\nOngeldige toestanden: ${sum.issues.length}`);
  for (const x of sum.issues.slice(0, 40)) out.push(`  [${x.kind}] ${x.stage} seed ${x.seed} ${x.fighters.join('/')} t=${x.t}s: ${x.detail}`);
  if (sum.issues.length > 40) out.push(`  … en nog ${sum.issues.length - 40}`);
  return out.join('\n');
}
