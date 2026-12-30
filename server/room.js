// A single room: its people (humans, bots, spectators), lobby actions, the
// reconnect grace period, host migration and the game lifecycle
// (the tick loop itself lives in gameloop.js).
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { MAX_PEOPLE_PER_ROOM, PLAYER_COLORS, SNAPSHOT_RATE } from '../shared/constants.js';
import { S2C, ERR, CLOSE, C2S } from '../shared/messages.js';
import { normalizeSettings } from '../shared/settings.js';
import { checkCanStart } from '../shared/lobbyrules.js';
import { DEFAULT_PARTY, availableGameIds, tournamentView } from '../shared/party.js';
import { sanitizeName, defaultName, BOT_NAMES } from '../shared/names.js';
import { decodeInput } from '../shared/binary.js';
import { encode } from './protocol.js';
import { serverNow } from './clock.js';
import { GameLoop } from './gameloop.js';
import { partyMethods } from './room-party.js';
import { padMethods } from './room-pad.js';
import { localMethods } from './room-local.js';

const KICK_BAR_MS = 5 * 60_000; // a kicked player cannot rejoin this room for this long

const newToken = () => randomBytes(18).toString('base64url'); // 24 chars

export class Room {
  constructor({ code, gameId, registry, creatorIp, timing, log, onEmptyTick, pads = null, locals = null }) {
    this.code = code;
    this.pads = pads; // PadRegistry (phone as controller, room-pad.js)
    this.locals = locals; // LocalTokens (splitscreen, room-local.js)
    this.registry = registry;
    this.gameId = null;
    this.meta = null;
    this.module = null;
    this.settingsByGame = new Map(); // host choices are kept when switching back and forth
    this.creatorIp = creatorIp;
    this.timing = timing;
    this.log = log;
    this.onEmptyTick = onEmptyTick;

    this.state = 'lobby'; // 'lobby' | 'playing' | 'closed'
    this.players = []; // join order; includes bots and spectators
    this.hostId = null;
    this.hostLostAt = 0;
    this.settings = {};
    this.lastResults = null;
    this.nextPlayerNum = 1;
    this.barred = new Map(); // address key → until when it cannot join (after a kick)
    // Party lobby: the host picks games (free), everyone votes (vote), the
    // server draws them (random) or a series of games is played for the most
    // wins (tournament). Methods in room-party.js.
    this.party = { ...DEFAULT_PARTY, pool: availableGameIds(), draws: 0, tournament: null, recent: [] };
    this.voteSeq = 0;
    this.benched = []; // bots moved off the field for a smaller game: { name, botLevel }
    this._useGame(gameId);

    const now = Date.now();
    this.createdAt = now;
    this.lastActivity = now;
    this.emptySince = now;

    this.game = null;
    this.games = 0; // games started in this room; the number goes along in START
    this.loop = new GameLoop(this);
    this.inputScratch = { seq: 0, buttons: 0, ax: 0, ay: 0, aim: 0 };
    this.roomUpdateQueued = false;
  }

  // ---------------------------------------------------------------------------
  // Queries
  // ---------------------------------------------------------------------------
  now() {
    return serverNow();
  }

  get seated() {
    return this.players.filter((p) => p.role === 'player').sort((a, b) => a.slot - b.slot);
  }

  // Players taking part in the game (humans + bots), ordered by slot.
  gamePlayers() {
    return this.seated;
  }

  connectedHumans() {
    return this.players.filter((p) => !p.isBot && p.connected);
  }

  findById(id) {
    return this.players.find((p) => p.id === id) ?? null;
  }

  findByToken(token) {
    const probe = Buffer.from(token);
    return (
      this.players.find((p) => p.token && p.token.length === token.length && timingSafeEqual(Buffer.from(p.token), probe)) ?? null
    );
  }

  _freeSlot() {
    for (let s = 0; s < MAX_PEOPLE_PER_ROOM; s++) if (!this.players.some((p) => p.slot === s)) return s;
    return -1;
  }

  _freeColor(preferred) {
    const used = new Set(this.players.map((p) => p.color));
    if (!used.has(preferred)) return preferred;
    for (let c = 0; c < PLAYER_COLORS.length; c++) if (!used.has(c)) return c;
    return preferred;
  }

  _uniqueName(name, except = null) {
    const taken = (n) => this.players.some((p) => p !== except && p.name.toLowerCase() === n.toLowerCase());
    if (!taken(name)) return name;
    for (let i = 2; i < 10; i++) {
      const candidate = `${Array.from(name).slice(0, 14).join('')} ${i}`;
      if (!taken(candidate)) return candidate;
    }
    return name;
  }

  _newPlayer({ name, isBot = false, botLevel = null, role = 'player' }) {
    const slot = this._freeSlot();
    return {
      id: `p${this.nextPlayerNum++}`,
      token: isBot ? null : newToken(),
      name,
      slot,
      color: this._freeColor(slot),
      role,
      wantsToPlay: role === 'player',
      ready: isBot,
      isBot,
      botLevel,
      conn: null,
      connected: false,
      disconnectedAt: 0,
      joinedAt: Date.now(),
      vote: null, // game this person wants to play next
      votedAt: 0,
      group: null, // splitscreen: id of the main player on the same screen (room-local.js)
    };
  }

  // ---------------------------------------------------------------------------
  // Membership
  // ---------------------------------------------------------------------------

  // Adds a human. Returns the player, or null when the room is full.
  addHuman(conn, rawName) {
    const inLobby = this.state === 'lobby';
    const seatFree = this.seated.length < this.meta.max;

    // In the lobby, bots are placeholders: a human takes over a bot's place.
    if ((this.players.length >= MAX_PEOPLE_PER_ROOM || !seatFree) && inLobby) {
      const bot = [...this.players].reverse().find((p) => p.isBot);
      if (bot) this._remove(bot);
    }
    if (this.players.length >= MAX_PEOPLE_PER_ROOM) return null;

    const role = inLobby && this.seated.length < this.meta.max ? 'player' : 'spectator';
    const player = this._newPlayer({ name: '', role });
    player.name = this._uniqueName(sanitizeName(rawName) || defaultName(player.slot));
    player.wantsToPlay = true;
    this.players.push(player);
    this.benched.pop(); // a new human takes the place of a bot on the bench
    this._attach(player, conn);
    if (!this.hostId) this.hostId = player.id;
    if (player.role === 'player') this._gameHook('onJoin', player);
    this.log.debug('join', { room: this.code, player: player.id, role });
    this.markDirty();
    return player;
  }

  _attach(player, conn) {
    player.conn = conn;
    player.ip = conn.ip; // never part of publicState()
    player.connected = true;
    player.disconnectedAt = 0;
    conn.room = this;
    conn.player = player;
    this.emptySince = 0;
    if (player.id === this.hostId) this.hostLostAt = 0;
  }

  _unbind(player) {
    const conn = player.conn;
    if (conn) {
      conn.room = null;
      conn.player = null;
    }
    player.conn = null;
    player.connected = false;
  }

  // Same seat, new socket (reconnect or page reload with the session token).
  reattach(player, conn) {
    const old = player.conn;
    if (old && old !== conn) {
      this._unbind(player);
      old.close(CLOSE.REPLACED, 'replaced'); // the client shows "opened in another tab"
    }
    this._attach(player, conn);
    this.touch();
    this._gameHook('onReconnect', player);
    this.log.debug('reattach', { room: this.code, player: player.id });
    this.markDirty();
  }

  // After JOINED: a (re)joining client needs the running game + a snapshot.
  resync(player) {
    if (!this.game || !player.conn) return;
    player.conn.send(S2C.START, this.startPayload());
    try {
      this.loop.sendSnapshotTo(player.conn, player);
    } catch (err) {
      this.fail('snapshot', err);
    }
  }

  // Socket dropped: keep the seat for the grace period.
  detach(player) {
    this._unbind(player);
    player.disconnectedAt = Date.now();
    if (player.id === this.hostId) this.hostLostAt = Date.now();
    if (this.connectedHumans().length === 0) this.emptySince = Date.now();
    this.markDirty();
  }

  // Explicit leave or grace expired. During a game a bot may take over.
  // A main player takes its local guests along; returns their connections.
  vacate(player, reason) {
    const head = !player.isBot && !player.group;
    if (this.game && player.role === 'player' && this.meta.bots) {
      this._botTakeover(player);
    } else {
      this._remove(player);
    }
    this.log.debug('vacate', { room: this.code, player: player.id, reason });
    return head ? this._leaveGroup(player) : [];
  }

  _botTakeover(player) {
    this._unbind(player);
    this.padRelease(player, 'left');
    player.isBot = true;
    player.botLevel = 'normal';
    player.token = null;
    player.group = null;
    player.ready = true;
    this._gameHook('onBotTakeover', player);
    if (player.id === this.hostId) this._migrateHost();
    this.markDirty();
  }

  _remove(player) {
    this._unbind(player);
    this.padRelease(player, 'left');
    this.players = this.players.filter((p) => p !== player);
    if (player.role === 'player') this._gameHook('onLeave', player);
    if (player.id === this.hostId) this._migrateHost();
    if (this.connectedHumans().length === 0 && !this.emptySince) this.emptySince = Date.now();
    if (player.vote) this._applyVotes();
    this.markDirty();
  }

  // Next connected human (join order) becomes host; local guests never do.
  _migrateHost() {
    const humans = this.players.filter((p) => !p.isBot && !p.group).sort((a, b) => a.joinedAt - b.joinedAt);
    const next = humans.find((p) => p.connected) ?? humans[0] ?? null;
    const prev = this.hostId;
    this.hostId = next ? next.id : null;
    this.hostLostAt = next && !next.connected ? Date.now() : 0;
    if (prev !== this.hostId && next) this.notice(`${next.name} is nu de host.`);
    this.markDirty();
  }

  // Called every second by the manager. Returns true when the room should close.
  update(now) {
    const { reconnectGraceMs, hostMigrateDelayMs, emptyRoomTtlMs, idleRoomTtlMs } = this.timing;
    for (const p of [...this.players]) {
      if (!this.players.includes(p)) continue; // already gone with its main player
      if (!p.isBot && !p.connected && p.disconnectedAt && now - p.disconnectedAt > reconnectGraceMs) {
        this.vacate(p, 'timeout');
      }
    }
    const host = this.findById(this.hostId);
    if (host && !host.connected && this.hostLostAt && now - this.hostLostAt > hostMigrateDelayMs) {
      if (this.connectedHumans().length > 0) this._migrateHost();
    }
    this.padUpdate(now);
    if (this.emptySince && now - this.emptySince > emptyRoomTtlMs) return true;
    if (now - this.lastActivity > idleRoomTtlMs) return true;
    return false;
  }

  touch() {
    this.lastActivity = Date.now();
  }

  // ---------------------------------------------------------------------------
  // Messages from members (lobby actions + game input)
  // ---------------------------------------------------------------------------
  handle(player, msg) {
    this.touch();
    const isHost = player.id === this.hostId;
    const hostOnly = () => {
      if (!isHost) player.conn?.error(ERR.NOT_HOST);
      return isHost;
    };

    switch (msg.t) {
      case C2S.READY:
        if (this.state === 'lobby' && player.role === 'player') player.ready = msg.ready;
        break;
      case C2S.NAME: {
        const name = sanitizeName(msg.name);
        if (name) player.name = this._uniqueName(name, player);
        break;
      }
      case C2S.COLOR:
        this._cycleColor(player);
        break;
      case C2S.ROLE:
        this._setRole(player, msg.role);
        break;
      case C2S.SETTINGS:
        if (hostOnly() && this.state === 'lobby') this.settings = normalizeSettings(this.gameId, msg.settings, this.settings);
        break;
      case C2S.ADD_BOT:
        if (hostOnly()) this.addBot(msg.level ?? 'normal', player);
        break;
      case C2S.FILL_BOTS:
        if (hostOnly()) this.fillBots(msg.level ?? 'normal', player);
        break;
      case C2S.REMOVE_BOT: {
        const bot = this.findById(msg.id);
        if (hostOnly() && bot?.isBot && this.state === 'lobby') {
          this._remove(bot);
          this.benched = []; // the host manages the bots now: nobody comes back from the bench
        }
        break;
      }
      case C2S.BOT_LEVEL: {
        const bot = this.findById(msg.id);
        if (hostOnly() && bot?.isBot) {
          bot.botLevel = msg.level;
          this._gameHook('onBotLevel', bot);
        }
        break;
      }
      case C2S.KICK: {
        const target = this.findById(msg.id);
        // During a game bots stay (same rule as REMOVE_BOT): games count on their seats.
        if (hostOnly() && target && target !== player && !(target.isBot && this.state !== 'lobby')) this.kick(target);
        break;
      }
      case C2S.GAME:
        if (hostOnly() && !this._votePicks()) this.selectGame(msg.game);
        break;
      case C2S.VOTE:
        this.vote(player, msg.game);
        break;
      case C2S.LOCAL_REMOVE:
        this.localRemove(player, msg.id);
        break;
      case C2S.PARTY:
        if (hostOnly()) this.setParty(msg);
        break;
      case C2S.DRAW:
        if (hostOnly() && !this._votePicks()) this.drawNext();
        break;
      case C2S.START:
        if (hostOnly()) this.start(player);
        break;
      case C2S.TO_LOBBY:
        if (hostOnly() && this.state === 'playing') {
          // Board games keep a score across rematches; show it in the lobby.
          let results;
          try {
            results = this.game.finalResults?.() ?? null;
          } catch (err) {
            return this.fail('results', err);
          }
          this.endGame(results, results ? 'finished' : 'aborted');
        }
        break;
      case C2S.REACT:
        this.broadcast(S2C.REACT, { id: player.id, r: msg.r });
        return; // no room update needed
      case C2S.INPUT:
        // Board games: a move. Realtime games: a one-off action (e.g. a shot
        // with its view time); continuous input arrives as binary instead.
        if (this.game && player.role === 'player' && !player.isBot) {
          try {
            if (this.module.realtime) this.game.onAction?.(player, msg.data);
            else this.game.onInput?.(player, msg.data);
          } catch (err) {
            this.fail('input', err);
          }
        }
        return;
      default:
        return;
    }
    this.markDirty();
  }

  // Returns false only when the packet is malformed.
  handleBinaryInput(player, reader) {
    if (!decodeInput(reader, this.inputScratch)) return false;
    if (!this.game || player.role !== 'player' || player.isBot) return true;
    this.lastActivity = Date.now();
    try {
      this.game.onInput?.(player, this.inputScratch);
    } catch (err) {
      this.fail('input', err);
    }
    return true;
  }

  _cycleColor(player) {
    const used = new Set(this.players.filter((p) => p !== player).map((p) => p.color));
    for (let i = 1; i <= PLAYER_COLORS.length; i++) {
      const c = (player.color + i) % PLAYER_COLORS.length;
      if (!used.has(c)) {
        player.color = c;
        return;
      }
    }
  }

  _setRole(player, role) {
    if (this.state !== 'lobby' || player.role === role) return;
    if (role === 'player') {
      if (this.seated.length >= this.meta.max) {
        const bot = [...this.seated].reverse().find((p) => p.isBot);
        if (!bot) return player.conn?.error(ERR.NO_SEAT);
        this._remove(bot);
      }
      player.role = 'player';
      player.wantsToPlay = true;
    } else {
      player.role = 'spectator';
      player.wantsToPlay = false;
      player.ready = false;
    }
  }

  addBot(level, by = null) {
    if (this.state !== 'lobby' || !this.meta.bots) return false;
    if (this.seated.length >= this.meta.max || this.players.length >= MAX_PEOPLE_PER_ROOM) {
      by?.conn?.error(ERR.NO_SEAT);
      return false;
    }
    const used = new Set([...this.players, ...this.benched].map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${this.nextPlayerNum}`;
    this._addBotPlayer(name, level);
    return true;
  }

  _addBotPlayer(name, level) {
    const bot = this._newPlayer({ name: '', isBot: true, botLevel: level });
    bot.name = this._uniqueName(name);
    this.players.push(bot);
    this.markDirty();
    return bot;
  }

  fillBots(level, by = null) {
    let added = 0;
    while (this.seated.length < this.meta.max && this.players.length < MAX_PEOPLE_PER_ROOM) {
      if (!this.addBot(level)) break;
      added++;
    }
    if (!added) by?.conn?.error(ERR.NO_SEAT);
  }

  // Kicking a main player removes everyone on that screen and bars the
  // address; a kicked local guest goes alone, and its address is only barred
  // when nobody from there plays on (a token passed on to someone elsewhere).
  kick(target) {
    if (target.isBot) return this._remove(target);
    const conns = [target.conn];
    if (!target.group) for (const g of this.guestsOf(target)) conns.push(g.conn);
    try {
      this.vacate(target, 'kicked'); // during a game a bot takes over the seat
    } finally {
      // Whatever happens above: the kicked player (and its screen) is out.
      this._bar(target.ip);
      for (const conn of conns) {
        if (!conn) continue;
        conn.error(ERR.KICKED);
        conn.close(CLOSE.KICKED, 'kicked');
      }
    }
  }

  // Players on one home connection share an address: as long as someone else
  // from there is in the room, a kick does not shut the others out.
  _bar(ip) {
    const now = Date.now();
    for (const [key, until] of this.barred) if (until <= now) this.barred.delete(key);
    if (!ip || this.connectedHumans().some((p) => p.ip === ip)) return;
    this.barred.set(ip, now + KICK_BAR_MS);
  }

  isBarred(ip, now = Date.now()) {
    return (this.barred.get(ip) ?? 0) > now;
  }

  // ---------------------------------------------------------------------------
  // Game lifecycle
  // ---------------------------------------------------------------------------
  start(by) {
    const check = checkCanStart(this.publicState());
    if (!check.ok) return by?.conn?.error(ERR.CANNOT_START, { reason: check.reason });

    this.state = 'playing';
    this.games++;
    this.lastResults = null;
    this._clearVotes(); // a fresh vote for the game after this one
    try {
      this.game = this.module.create(this, { ...this.settings });
    } catch (err) {
      return this.fail('create', err);
    }
    this.loop.start();
    this.broadcast(S2C.START, this.startPayload());
    this.loop.sendSnapshot();
    this.log.info('game start', { room: this.code, game: this.gameId, players: this.seated.length, party: this.party.mode });
    this.markDirty();
  }

  startPayload() {
    return {
      game: this.gameId,
      n: this.games, // which game of this room: the panes of one screen compare it (session.inGame)
      settings: this.settings,
      tickRate: this.loop.tickRate,
      snapshotRate: this.module.realtime ? SNAPSHOT_RATE : 0,
      time: this.now(),
    };
  }

  // Called by the game module (results) or by the host (abort).
  endGame(results, reason = 'finished') {
    if (this.state !== 'playing') return;
    this.loop.stop();
    this._disposeGame();
    this.state = 'lobby';
    this.lastResults = results ? { ...results, game: this.gameId } : null;
    for (const p of this.players) {
      if (!p.isBot) p.ready = false;
    }
    // Spectators who want to play get a free seat for the next round.
    for (const p of this.players) {
      if (p.role === 'spectator' && p.wantsToPlay && this.seated.length < this.meta.max) p.role = 'player';
    }
    this.broadcast(S2C.END, { results: this.lastResults, reason });
    this.log.info('game end', { room: this.code, game: this.gameId, reason });
    if (reason === 'finished' && results) this._afterPartyGame(results);
    this.markDirty();
  }

  // Tell the game that something changed for a player (onLeave, onReconnect, …).
  _gameHook(name, player) {
    try {
      this.game?.[name]?.(player);
    } catch (err) {
      this.fail(name, err);
    }
  }

  _disposeGame() {
    const game = this.game;
    this.game = null;
    try {
      game?.dispose?.();
    } catch (err) {
      this.log.error('game dispose failed', { room: this.code, game: this.gameId, err: err?.stack ?? String(err) });
    }
  }

  // Safety net: an error in a game ends the game in this room only. The room
  // goes back to the lobby; every other room keeps playing.
  fail(where, err) {
    this.log.error('game failed', { room: this.code, game: this.gameId, where, err: err?.stack ?? String(err) });
    if (this.state !== 'playing') return;
    this.endGame(null, 'error');
    this.notice('Er ging iets mis in het spel. Jullie zijn terug in de lobby.');
  }

  takeTickStats() {
    return this.loop.takeStats();
  }

  // ---------------------------------------------------------------------------
  // Output
  // ---------------------------------------------------------------------------
  broadcast(type, payload) {
    const data = encode(type, payload);
    for (const p of this.players) p.conn?.sendRaw(data);
  }

  sendTo(player, type, payload) {
    player.conn?.send(type, payload);
  }

  // Game events (sounds, effects): { e: 'name', ...data }
  // Event data may not use the keys `t`, `v` or `e` (the envelope wins).
  emit(e, data = {}) {
    this.broadcast(S2C.EVENT, { ...data, e });
  }

  notice(text) {
    this.broadcast(S2C.NOTICE, { text });
  }

  // Coalesce many changes in one turn of the event loop into one room update.
  markDirty() {
    if (this.roomUpdateQueued || this.state === 'closed') return;
    this.roomUpdateQueued = true;
    setImmediate(() => {
      this.roomUpdateQueued = false;
      if (this.state === 'closed') return;
      this.broadcast(S2C.ROOM, { room: this.publicState() });
      this.padInfoAll(); // the phones only get their own small summary
    });
  }

  publicState() {
    return {
      code: this.code,
      game: this.gameId,
      state: this.state,
      hostId: this.hostId,
      settings: this.settings,
      results: this.lastResults,
      phones: this.players.filter((p) => p.pad).length, // paired phones, only the number
      party: {
        mode: this.party.mode,
        order: this.party.order,
        length: this.party.length,
        pool: this.party.pool,
        draws: this.party.draws,
        tournament: tournamentView(this.party.tournament),
      },
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        slot: p.slot,
        color: p.color,
        role: p.role,
        ready: p.ready,
        wants: p.wantsToPlay, // a spectator with wants=true is waiting for a seat
        bot: p.isBot ? p.botLevel : null,
        connected: p.isBot || p.connected,
        vote: p.vote,
        group: p.group ?? undefined, // splitscreen: id of the main player on the same screen
      })),
    };
  }

  close(reason) {
    if (this.state === 'closed') return;
    this.loop.stop();
    this._disposeGame();
    this.state = 'closed';
    for (const p of this.players) this.padRelease(p, 'closed');
    for (const p of this.players) {
      const conn = p.conn;
      this._unbind(p);
      conn?.error(ERR.ROOM_CLOSED, { reason });
    }
    this.players = [];
  }
}

Object.defineProperties(Room.prototype, Object.getOwnPropertyDescriptors(partyMethods));
Object.defineProperties(Room.prototype, Object.getOwnPropertyDescriptors(padMethods));
Object.defineProperties(Room.prototype, Object.getOwnPropertyDescriptors(localMethods));
