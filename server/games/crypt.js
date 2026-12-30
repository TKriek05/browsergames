// Krochtkruipers (server side): a co-op dungeon run for two. Rooms come from a
// seed (shared/maps/crypt-rooms.js), monsters come in waves, and after every
// room each hero picks one of three upgrades. The last room holds the boss.
// Monsters: crypt-foes.js, attacks and skills: crypt-powers.js, bots: crypt-bots.js.
//
// Phases (ArcadeGame): COUNTDOWN (class pick before room 1) → PLAY → ROUND_END
// (upgrade pick) → COUNTDOWN … → END. Both down = lost.
import { ArcadeGame } from './arcade.js';
import { ARCADE_PHASE } from '../../shared/games/arcade.js';
import { CRYPT, LENGTHS, LEVELS, HERO_FLAG, FOE_FLAG, CLASSES, UPGRADES, packFoe, unpackAim } from '../../shared/games/crypt.js';
import { buildRoom, isBossRoom } from '../../shared/maps/crypt-rooms.js';
import { createRunner, stepRunner } from '../../shared/physics/crypt.js';
import { BTN } from '../../shared/messages.js';
import { LagHistory } from '../lagcomp.js';
import { createField, fillField } from './crypt-nav.js';
import { foeMethods } from './crypt-foes.js';
import { powerMethods } from './crypt-powers.js';
import { createCryptBot, stepCryptBot, botUpgrade } from './crypt-bots.js';

const HOLD_T = 8; // ticks without news: a held button still counts
const NEXT_WAVE_AT = 4; // this many left: the next wave comes
const WAVE_GAP_T = 36;
const REST_HEAL = 0.18; // after every room, of the full life
const DARK_S = { room: 150, boss: 240 }; // then the dark closes in, so no room lasts forever
const FIELD_EVERY = 6; // ticks

class CryptGame extends ArcadeGame {
  constructor(room, settings) {
    super(room, settings, { countdown: CRYPT.PICK_S, endHold: CRYPT.END_S });
    this.rooms = LENGTHS[settings.length] ?? LENGTHS.normaal;
    this.level = LEVELS[settings.level] ?? LEVELS.normaal;
    this.seed = Math.floor(this.rng() * 4294967296) >>> 0;
    this.team = Math.max(1, room.gamePlayers().length);
    this.depth = 0; // room number, from 0
    this.ticks = 0;
    this.won = false;
    this.shots = [];
    this.zones = [];
    this.helpers = [];
    this.shotId = this.zoneId = this.helperId = 0;
    this.history = new LagHistory({ frames: 16, capacity: CRYPT.MAX_FOES });
    this._aim = { angle: 0, view: 0 };
    this._now = 0;
    this.createFoes();
    this.enterRoom();
    this.addPlayers();
  }

  createEntity(player) {
    const taken = this.ents.map((e) => e.cls);
    let cls = Math.floor(this.rng() * CLASSES.length);
    while (taken.includes(cls)) cls = (cls + 1) % CLASSES.length;
    const e = {
      player, s: createRunner(), field: createField(), cls, picked: player.isBot || this.depth > 0 || this.phase !== ARCADE_PHASE.COUNTDOWN,
      hp: 1, max: 0, down: false, revive: 0, aim: 0, view: 0, fire: 0, idle: 0, swing: 0,
      cdA: 0, cd1: 0, cd2: 0, whirl: 0, fury: 0, ups: new Array(UPGRADES.length).fill(0), offer: [], chosen: false,
      dmg: 1, rate: 1, cool: 1, area: 1, dealt: 0, taken: 0, kills: 0, healed: 0, revives: 0,
      bot: createCryptBot(player.botLevel),
    };
    this.setClass(e, cls);
    this.place(e, this.ents.length);
    return e;
  }

  setClass(e, cls) {
    e.cls = cls;
    e.max = 0;
    this.recompute(e);
    e.hp = e.max;
  }

  place(e, i) {
    const p = this.map.start[i % 2];
    e.s.x = p.x;
    e.s.y = p.y;
    e.s.dx = 127;
    e.s.dy = e.s.dash = e.s.cd = 0;
    e.aim = 0;
    e.fire = e.whirl = 0;
    e.cdA = e.cd1 = e.cd2 = 0;
    if (e.fury) e.fury = 0;
    this.recompute(e);
  }

  // --- Players -----------------------------------------------------------------------
  onLeave(player) {
    const e = this.ent(player.id);
    super.onLeave(player);
    if (!e) return;
    this.shots = this.shots.filter((p) => p.owner !== e);
    this.zones = this.zones.filter((z) => z.owner !== e);
    this.helpers = this.helpers.filter((h) => h.owner !== e);
    for (const f of this.foes) {
      if (f.rotBy === e) f.rotBy = null;
      f.target = null;
    }
    if (!this.ents.length && this.phase !== ARCADE_PHASE.END) this.finish({ won: 0 });
    else this.hurry();
  }

  onBotTakeover(player) {
    const e = this.ent(player.id);
    if (!e) return;
    e.bot = createCryptBot(player.botLevel);
    e.picked = true;
    if (this.phase === ARCADE_PHASE.ROUND_END && !e.chosen) this.choose(e, botUpgrade(e, this.rng));
    this.hurry();
  }

  onBotLevel(player) {
    const e = this.ent(player.id);
    if (e) e.bot = createCryptBot(player.botLevel);
  }

  // { pick, ok? }: a class before room 1 (ok = final), or one of the three upgrades.
  onAction(player, data) {
    const e = this.ent(player.id);
    if (!e || !data || typeof data !== 'object' || !Number.isInteger(data.pick) || data.pick < 0) return;
    if (this.phase === ARCADE_PHASE.COUNTDOWN && this.depth === 0 && !e.picked) {
      if (data.pick >= CLASSES.length) return;
      if (data.pick !== e.cls) this.setClass(e, data.pick);
      if (data.ok === 1) e.picked = true;
      this.hurry();
    } else if (this.phase === ARCADE_PHASE.ROUND_END && !e.chosen && data.pick < e.offer.length) {
      this.choose(e, data.pick);
      this.hurry();
    }
  }

  choose(e, i) {
    e.chosen = true;
    e.ups[e.offer[i]]++;
    this.recompute(e);
  }

  // Everybody here chose: no need to wait for the clock.
  hurry() {
    const waiting = (key) => this.ents.some((e) => !e[key] && !e.player.isBot && e.player.connected);
    if (this.phase === ARCADE_PHASE.COUNTDOWN && this.depth === 0 && !waiting('picked')) this.phaseEnd = Math.min(this.phaseEnd, this.time + CRYPT.READY_S);
    if (this.phase === ARCADE_PHASE.ROUND_END && !waiting('chosen')) this.phaseEnd = Math.min(this.phaseEnd, this.time + CRYPT.LOOT_READY_S);
  }

  // --- Rooms ----------------------------------------------------------------------------
  enterRoom() {
    this.boss = isBossRoom(this.depth, this.rooms);
    this.map = buildRoom(this.seed, this.depth, this.boss);
    this.waves = this.boss ? 1 : this.depth < 1 ? 2 : this.depth < 5 ? 3 : 4;
    this.wave = 0;
    this.waveSize = 0;
    this.gap = 0;
    this.roomT = 0;
    this.dark = 0;
    this.shots.length = this.zones.length = this.helpers.length = 0;
    this.history.clear();
    for (const f of this.foes) this.dropFoe(f);
    this.ents.forEach((e, i) => {
      e.field.from = -1;
      e.bot.field.from = -1; // the bot's own field belongs to the old floor plan too
      this.place(e, i);
    });
  }

  onStart() {
    for (const e of this.ents) e.picked = true;
    this.spawnWave();
  }

  roomClear() {
    this.shots.length = 0;
    this.zones.length = 0;
    for (const e of this.ents) {
      if (e.down) {
        e.down = false;
        e.hp = e.max * CRYPT.REVIVE_HP;
      } else this.heal(e, e.max * REST_HEAL, null);
      this.recompute(e);
      e.offer = this.makeOffer(e);
      e.chosen = false;
    }
    if (this.boss) {
      this.won = true;
      this.finish({ won: 1 });
      return;
    }
    this.endRound(CRYPT.LOOT_S, { n: this.depth + 1 });
    for (const e of this.ents) if (e.player.isBot) this.choose(e, botUpgrade(e, this.rng));
    this.hurry();
  }

  // Three different upgrades this hero can still take.
  makeOffer(e) {
    const pool = UPGRADES.map((_, i) => i).filter((i) => e.ups[i] < UPGRADES[i].max && (UPGRADES[i].cls === undefined || UPGRADES[i].cls === e.cls));
    const out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    return out;
  }

  nextRound() {
    for (const e of this.ents) if (!e.chosen && e.offer.length) this.choose(e, Math.floor(this.rng() * e.offer.length));
    this.depth++;
    this.enterRoom();
    this.startCountdown(CRYPT.READY_S);
    this.room.emit('room', { n: this.depth });
  }

  // --- One tick -----------------------------------------------------------------------------
  tick(dt) {
    this._now = this.room.now();
    super.tick(dt);
  }

  step(dt) {
    this.ticks++;
    for (const e of this.ents) {
      if (e.player.isBot) stepCryptBot(e, this, this.rng);
      else this.stepHuman(e);
      if (this.ticks % FIELD_EVERY === 0 || e.field.from < 0) fillField(e.field, this.map.tiles, e.s.x, e.s.y);
    }
    for (const e of this.ents) this.stepHero(e);
    this.stepFoes();
    this.stepHelpers();
    this.stepShots();
    this.stepZones();
    this.stepRevive();
    this.stepDark(dt);
    this.history.begin(this._now);
    for (const f of this.foes) if (f.on) this.history.add(f.slot * 4 + f.gen + 1, f.x, f.y);
    this.checkRoom();
  }

  stepHuman(e) {
    let fire = 0;
    const n = this.eachInput(e, (inp) => {
      stepRunner(e.s, inp.ax, inp.ay, inp.buttons, this.map.tiles);
      fire |= inp.buttons; // a short tap in between still counts
      unpackAim(inp.aim, this._now, this._aim);
    });
    if (n) {
      e.idle = 0;
      e.aim = this._aim.angle;
      e.view = this.history.clampTime(this._aim.view, this._now);
      e.fire = (fire & BTN.A ? 1 : 0) | (fire & BTN.B ? 2 : 0) | (fire & BTN.X ? 4 : 0);
    } else if (++e.idle > HOLD_T) {
      e.fire = 0;
      e.s.dash = 0; // a dodge only counts down with inputs: no news = no longer untouchable
    }
  }

  stepRevive() {
    for (const e of this.ents) {
      if (!e.down) continue;
      const by = this.ents.find((o) => o !== e && !o.down && Math.hypot(o.s.x - e.s.x, o.s.y - e.s.y) < CRYPT.REVIVE_R);
      e.revive = by ? e.revive + 1 : Math.max(0, e.revive - 0.5);
      if (e.revive < CRYPT.REVIVE_T) continue;
      e.down = false;
      e.revive = 0;
      e.hp = e.max * CRYPT.REVIVE_HP;
      by.revives++;
      this.recompute(e);
      this.room.emit('up', { s: e.player.slot, by: by.player.slot });
    }
  }

  stepDark(dt) {
    this.roomT += dt;
    if (this.roomT < (this.boss ? DARK_S.boss : DARK_S.room)) return;
    if (!this.dark) this.room.emit('dark');
    this.dark += dt;
    if (this.ticks % 30 === 0) for (const e of this.ents) this.hurtHero(e, 2 + this.dark * 0.5, null, true);
  }

  checkRoom() {
    if (this.ents.every((e) => e.down)) {
      this.finish({ won: 0 });
      return;
    }
    if (this.wave >= this.waves) {
      if (this.boss ? !this.foes.some((f) => f.on && f.type === 5) : this.alive === 0) this.roomClear();
      return;
    }
    if (this.alive > NEXT_WAVE_AT) this.gap = 0;
    else if (++this.gap >= WAVE_GAP_T) {
      this.gap = 0;
      this.spawnWave();
    }
  }

  // Body: u8 phase, f32 left, u32 seed, u8 room, u8 rooms, u8 wave << 4 | waves, u8 dark (0/1),
  //   u8 n × hero (25 bytes, below)
  //   6 bytes bitmask of the 48 monster slots, per living one: u32 packFoe, u8 hp, u8 flags | gen << 6
  //   u8 n × shot [u8 id, u32 kind 4 | x 14 | y 14 (1/16)]
  //   u8 n × helper [u8 id, u8 kind | slot << 4, u16 x, u16 y (1/16), u8 hp]
  //   u8 n × zone [u8 id, u8 kind, u8 r, u8 progress, u16 x, u16 y (1/16)]
  //   in ROUND_END, per hero: 3 × u8 offer (255 = none), 8 bytes: how often each upgrade (4 bits each)
  snapshot(w) {
    this.writePhase(w);
    w.u32(this.seed).u8(this.depth).u8(this.rooms).u8((this.wave << 4) | this.waves).u8(this.dark > 0 ? 1 : 0);
    w.u8(this.ents.length);
    for (const e of this.ents) this.writeHero(w, e);
    const { foes } = this;
    for (let b = 0; b < CRYPT.MAX_FOES; b += 8) {
      let bits = 0;
      for (let i = 0; i < 8; i++) if (foes[b + i].on) bits |= 1 << i;
      w.u8(bits);
    }
    for (const f of foes) {
      if (!f.on) continue;
      w.u32(packFoe(f.type, f.froze > 0 ? 3 : f.state, f.x, f.y)).u8(Math.max(1, Math.round((f.hp / f.max) * 255)));
      w.u8((f.rot > 0 ? FOE_FLAG.ROT : 0) | (f.hp < f.max / 2 ? FOE_FLAG.ANGRY : 0) | (f.gen << 6));
    }
    w.u8(this.shots.length);
    for (const p of this.shots) w.u8(p.id).u32((p.kind | (Math.max(0, Math.round(p.x * 16)) << 4) | (Math.max(0, Math.round(p.y * 16)) << 18)) >>> 0);
    w.u8(this.helpers.length);
    for (const h of this.helpers) {
      w.u8(h.id).u8(h.kind | (h.owner.player.slot << 4)).u16(Math.round(h.x * 16)).u16(Math.round(h.y * 16));
      w.u8(Math.round(Math.max(0, h.hp / h.max) * 255));
    }
    w.u8(this.zones.length);
    for (const z of this.zones) {
      w.u8(z.id).u8(z.kind).u8(Math.min(255, Math.round(z.r))).u8(Math.round((1 - Math.max(0, z.t) / z.max) * 255));
      w.u16(Math.max(0, Math.round(z.x * 16))).u16(Math.max(0, Math.round(z.y * 16)));
    }
    if (this.phase !== ARCADE_PHASE.ROUND_END) return;
    for (const e of this.ents) {
      for (let i = 0; i < 3; i++) w.u8(e.offer[i] ?? 255);
      for (let i = 0; i < 16; i += 2) w.u8((e.ups[i] ?? 0) | ((e.ups[i + 1] ?? 0) << 4));
    }
  }

  writeHero(w, e) {
    const s = e.s;
    const S = CLASSES[e.cls].skills;
    const part = (cd, max) => Math.min(255, Math.ceil((255 * Math.max(0, cd)) / (max * e.cool)));
    const F = HERO_FLAG;
    w.u8(e.player.slot);
    w.u8(ArcadeGame.flags(e.player) | (e.picked ? F.PICKED : 0) | (e.down ? F.DOWN : 0) | (e.chosen ? F.CHOSEN : 0) | (e.whirl > 0 ? F.WHIRL : 0) | (e.fury > 0 ? F.FURY : 0));
    w.u16(e.queue?.ackSeq ?? 0).u8(e.cls).u16(Math.ceil(e.hp)).u16(e.max);
    w.u16(s.x * 64).u16(s.y * 64).i8(s.dx).i8(s.dy).u8(s.dash).u8(s.cd).u8(s.cdMax).u8(s.spd).u8(s.prev);
    w.u8(Math.round((e.aim / (Math.PI * 2)) * 256) & 255).u8(e.swing).u8(part(e.cd1, S[0].cd)).u8(part(e.cd2, S[1].cd));
    w.u8(Math.round((e.revive / CRYPT.REVIVE_T) * 255));
  }

  // Together: both the same rank. Damage and the rest only for bragging.
  results() {
    const sorted = [...this.ents].sort((a, b) => b.dealt - a.dealt);
    const rows = this.rows(sorted, (e) => [CLASSES[e.cls].name, Math.round(e.dealt), e.kills, Math.round(e.healed), e.revives]);
    for (const r of rows) r.rank = 1;
    return {
      title: this.won ? 'Krochtkruipers: de Kelderkoning is verslagen!' : `Krochtkruipers: gestrand in kamer ${this.depth + 1} van ${this.rooms}`,
      columns: ['Klasse', 'Schade', 'Verslagen', 'Genezen', 'Opgeraapt'],
      rows,
    };
  }
}

Object.assign(CryptGame.prototype, foeMethods, powerMethods);

export { CryptGame };

export default {
  id: 'crypt',
  realtime: true,
  create: (room, settings) => new CryptGame(room, settings),
};
