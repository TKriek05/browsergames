// Rammelrand "Parcours" on the server: three stages in a row in one match
// (rules in shared/games/brawl-course.js). Mixed into BrawlGame: a round ends
// in ROUND_END (one phase: standings and a look at the next stage), then
// nextRound() changes the stage, clears the shots, mines and pegs, puts everyone
// back at the start and runs a short countdown. Fighters stay the same for the whole course.
import { LagHistory } from '../lagcomp.js';
import { BotEyes, createBrawlBot } from './brawl-bots.js';
import { BRAWL, ITEM } from '../../shared/games/brawl.js';
import { BRAWL_STAGES } from '../../shared/maps/brawl-stages.js';
import { ARCADE_PHASE } from '../../shared/games/arcade.js';
import { COURSE, courseOf, coursePlan, courseRanking, roundFormat, roundPoints, writeCourse } from '../../shared/games/brawl-course.js';

// The course of a new match (settings.mode === 'parcours'), or null.
export function createCourse(settings, rng) {
  if (settings.mode !== 'parcours') return null;
  const c = courseOf(settings.course);
  const f = roundFormat(settings.round);
  return {
    id: c.id, name: c.name, plan: coursePlan(c.id, rng), round: 0,
    time: !!f.time, mode: f.time ? BRAWL.MODE.TIME : BRAWL.MODE.LIVES,
    lives: f.lives ?? 3, limit: f.time ?? COURSE.LIVES_LIMIT_S,
  };
}

export const courseMethods = {
  // Course totals of an entity: { full: rounds played from start to end, pts, kos, falls,
  // rounds: [points per round], part: came in halfway this round }.
  courseJoin(e) {
    e.cp = { full: 0, pts: 0, kos: 0, falls: 0, rounds: [], part: this.phase === ARCADE_PHASE.PLAY };
  },

  // With the slow section between rounds and at the end: what the card needs to show the
  // same order as the results. An event, once a second, so a rejoiner or spectator has it too.
  courseStand() {
    if (this.phase !== ARCADE_PHASE.ROUND_END && this.phase !== ARCADE_PHASE.END) return;
    const r = this.course.round;
    this.room.emit('stand', {
      rows: this.ents.map(({ player, cp }) => ({ s: player.slot, p: cp.rounds[r] ?? null, full: cp.full, pts: cp.pts, kos: cp.kos, falls: cp.falls })),
    });
  },

  // A round is decided (or its time is up): points by place in this round.
  courseRoundOver() {
    const c = this.course;
    const sorted = [...this.ents].sort(this._order);
    let place = 0;
    const rows = sorted.map((e, i) => {
      if (i > 0 && this._order(sorted[i - 1], e) !== 0) place = i; // exactly equal: the same place
      const p = roundPoints(place);
      e.cp.pts += p;
      e.cp.kos += e.kos;
      e.cp.falls += e.falls;
      e.cp.rounds[c.round] = p;
      if (!e.cp.part) e.cp.full++;
      e.cp.part = false;
      return { s: e.player.slot, p, kos: e.kos };
    });
    this.slowDirty = true;
    if (c.round + 1 >= c.plan.length || this.ents.length < 2) return this.finish({ r: c.round, rows });
    this.endRound(COURSE.GAP_S, { r: c.round, rows, next: c.plan[c.round + 1] });
    return undefined;
  },

  // After ROUND_END: the next stage, everyone back at the start.
  nextRound() {
    const c = this.course;
    if (!c || this.ents.length < 2) return this.finish();
    c.round++;
    this.stageNo = c.plan[c.round];
    this.stage = BRAWL_STAGES[this.stageNo];
    this.outs = 0;
    this.item = this.lastItem = ITEM.NONE;
    this.itemLit = false;
    this.history = new LagHistory({ frames: 16, capacity: 8 });
    this.eyes = new BotEyes();
    this.hitCount = 0;
    this.ents.forEach((e, i) => {
      this._letGo(e);
      this._dropShots(e); // nothing flies on or lies waiting on the next stage
      e.lives = c.lives;
      e.kos = e.falls = e.out = 0;
      e.bot = createBrawlBot(e.player.botLevel, false);
      this._place(e, i, true);
    });
    this.slowDirty = true;
    this.startCountdown(COURSE.READY_S);
    return undefined;
  },

  // n: how many fighters are in this snapshot.
  writeCourseSlow(w, n) {
    const c = this.course;
    writeCourse(w, c.round, c.time, c.plan, this.ents.slice(0, n).map((e) => e.cp.pts));
  },

  courseResults() {
    const c = this.course;
    const ranking = courseRanking(this.ents, (e) => e.cp);
    const rows = this.rows(ranking.map((r) => r.item), (e) => [
      this.roster[e.fighter].name, e.cp.pts, ...c.plan.map((_, i) => e.cp.rounds[i] ?? '–'), e.cp.kos, e.cp.falls,
    ]);
    rows.forEach((r, i) => { r.rank = ranking[i].rank; });
    return {
      title: `Uitslag Rammelrand · ${c.name}`,
      columns: ['Vechter', 'Punten', ...c.plan.map((s) => BRAWL_STAGES[s].name), 'Eraf geslagen', 'Gevallen'],
      rows,
    };
  },
};
