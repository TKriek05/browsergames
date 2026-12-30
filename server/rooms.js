// Room manager: room codes, create/join/leave, reconnect by token, cleanup.
import { randomInt } from 'node:crypto';
import {
  ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, RECONNECT_GRACE_MS, HOST_MIGRATE_DELAY_MS,
  EMPTY_ROOM_TTL_MS, IDLE_ROOM_TTL_MS, ROOM_SWEEP_INTERVAL_MS, MAX_PEOPLE_PER_ROOM,
} from '../shared/constants.js';
import { C2S, S2C, ERR, BIN } from '../shared/messages.js';
import { getGame } from '../shared/catalog.js';
import { availableGameIds, drawGame } from '../shared/party.js';
import { Room } from './room.js';
import { logIp } from './ip.js';
import { PadRegistry } from './pads.js';
import { LocalTokens } from './local.js';

// Codes we never hand out (the alphabet has no I/L/O, so the list stays short).
const BLOCKED_CODES = new Set(['FUCK', 'SHIT', 'CUNT', 'DICK', 'KUTT', 'HOER', 'PENS', 'NAZI', 'SEKS', 'ANUS', 'TYFS', 'TERG']);

export class RoomManager {
  constructor({ config, log, ipLimiter, registry, refusals }) {
    this.config = config;
    this.log = log;
    this.ipLimiter = ipLimiter;
    this.registry = registry;
    this.refusals = refusals;
    this.rooms = new Map();
    this.pads = new PadRegistry({ maxTokens: config.maxRooms * MAX_PEOPLE_PER_ROOM * 2 });
    this.locals = new LocalTokens({ maxTokens: config.maxRooms * MAX_PEOPLE_PER_ROOM });
    this.timing = {
      reconnectGraceMs: RECONNECT_GRACE_MS,
      hostMigrateDelayMs: HOST_MIGRATE_DELAY_MS,
      emptyRoomTtlMs: EMPTY_ROOM_TTL_MS,
      idleRoomTtlMs: IDLE_ROOM_TTL_MS,
      sweepIntervalMs: ROOM_SWEEP_INTERVAL_MS,
      ...config.timing,
    };
    this.sweepTimer = setInterval(() => this.sweep(), this.timing.sweepIntervalMs);
    this.sweepTimer.unref();
    this.statsTimer = setInterval(() => this.logTickStats(), 60_000);
    this.statsTimer.unref();
    this.lastTickStats = { rooms: 0, avgMs: 0, maxMs: 0 };
  }

  newCode() {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      if (!BLOCKED_CODES.has(code) && !this.rooms.has(code)) return code;
    }
    return null;
  }

  // Entry point for every validated JSON message except hello/ping.
  handle(conn, msg) {
    // A phone controller may only pair again or stop; never a lobby action.
    if (conn.pad) {
      if (msg.t === C2S.PAD_PAIR) return this.padPair(conn, msg);
      if (msg.t === C2S.PAD_LEAVE) return conn.pad.room.padRelease(conn.pad.player, 'stopped');
      return conn.strike('pad');
    }
    switch (msg.t) {
      case C2S.PAD_PAIR:
        if (conn.room) return conn.strike('pad pair from a player');
        return this.padPair(conn, msg);
      case C2S.PAD_LEAVE:
        return; // already unpaired
      case C2S.PAD_TOKEN:
        if (!conn.room || !conn.player) return conn.error(ERR.NOT_IN_ROOM);
        return conn.room.padToken(conn.player);
      case C2S.PAD_UNPAIR:
        if (!conn.room || !conn.player) return conn.error(ERR.NOT_IN_ROOM);
        return conn.room.padRelease(conn.player, 'unpaired');
      case C2S.LOCAL_TOKEN:
        if (!conn.room || !conn.player) return conn.error(ERR.NOT_IN_ROOM);
        return conn.room.localToken(conn.player);
      case C2S.CREATE:
        return this.create(conn, msg);
      case C2S.JOIN:
        return this.join(conn, msg);
      case C2S.LEAVE:
        return this.leave(conn);
      default:
        if (!conn.room || !conn.player) return conn.error(ERR.NOT_IN_ROOM);
        return conn.room.handle(conn.player, msg);
    }
  }

  // Returns false only for malformed packets. Inputs that arrive just after
  // leaving or after a game ended are normal and silently ignored.
  // A phone may only send PAD_IN, a player only INPUT.
  handleBinary(conn, type, reader) {
    if (conn.pad) return type === BIN.PAD_IN && conn.pad.room.padInput(conn, reader);
    if (type !== BIN.INPUT) return false;
    if (!conn.room || !conn.player) return true;
    return conn.room.handleBinaryInput(conn.player, reader);
  }

  // Phone pairing with a one-time token (QR) or the resume token of an
  // existing pairing. A valid resume always works, like a seat token on JOIN
  // (144 bit, nothing to guess). Everything else goes through the wait of the
  // address first, and every failure gets the same answer and counts as a
  // wrong room code, so this is no second way to guess.
  padPair(conn, { token, resume }) {
    if (resume) {
      const target = this._padTarget(this.pads.findResume(resume));
      if (target && target.player.pad && this.pads.isResume(resume, target.player.pad.resumeHash)) {
        return this._attachPad(conn, target, true);
      }
    }
    // Check the wait first: a good token is not burnt during a wait.
    if (this.ipLimiter.joinBlocked(conn.ip)) return conn.error(ERR.JOIN_LIMITED);
    const target = token ? this._padTarget(this.pads.take(token)) : null;
    if (!target) {
      this.ipLimiter.joinMissed(conn.ip);
      return conn.error(ERR.PAD_EXPIRED);
    }
    this._attachPad(conn, target, false);
  }

  _padTarget(entry) {
    const room = entry ? this.rooms.get(entry.code) : null;
    const player = room && room.state !== 'closed' ? room.findById(entry.playerId) : null;
    return player && !player.isBot ? { room, player } : null;
  }

  _attachPad(conn, { room, player }, viaResume) {
    this.pads.revokePlayer(room.code, player.id); // the other open token (overlap) stops too
    if (conn.pad && conn.pad.player !== player) conn.pad.room.padLost(conn);
    room.attachPad(player, conn, viaResume);
  }

  // Without a game this is a party lobby: the server draws the first game
  // and the host can change it (or the mode) in the lobby.
  create(conn, { game, name, solo, mode }) {
    const gameId = game ?? drawGame(availableGameIds(), { humans: 1, bots: solo ? MAX_PEOPLE_PER_ROOM - 1 : 0 });
    const meta = getGame(gameId);
    if (!meta || !meta.available || !this.registry.get(gameId)) return conn.error(ERR.GAME_UNAVAILABLE);
    if (this.rooms.size >= this.config.maxRooms) return conn.error(ERR.SERVER_FULL);
    const limited = this.ipLimiter.checkCreateRoom(conn.ip);
    if (limited) {
      this.refusals.add(limited);
      return conn.error(ERR.TOO_MANY_ROOMS);
    }
    const code = this.newCode();
    if (!code) return conn.error(ERR.SERVER_FULL);

    if (conn.room) this.leave(conn, true);
    const room = new Room({
      code,
      gameId,
      registry: this.registry,
      pads: this.pads,
      locals: this.locals,
      creatorIp: conn.ip,
      timing: this.timing,
      log: this.log,
    });
    this.rooms.set(code, room);
    this.ipLimiter.addRoom(conn.ip);

    const player = room.addHuman(conn, name);
    if (solo) room.fillBots('normal');
    if (mode && mode !== 'free') room.setParty({ mode });
    this.log.info('room created', { room: code, game: room.gameId, party: room.party.mode, ip: logIp(conn.ip) });
    conn.send(S2C.JOINED, { room: room.publicState(), you: { id: player.id, token: player.token } });
  }

  // seat: only take an existing seat back (local guests): never a new player.
  join(conn, { code, name, token, local, seat }) {
    const room = this.rooms.get(code);
    const existing = token && room ? room.findByToken(token) : null;
    // A seat token (reconnect) wins over a local token.
    if (local && !existing) return this.joinLocal(conn, room, code, name, local);
    const inside = !!room && conn.room === room && !!conn.player;
    if (!existing && !inside) {
      // The same answer for right and wrong codes while this address has to wait.
      if (this.ipLimiter.joinBlocked(conn.ip)) return conn.error(ERR.JOIN_LIMITED, { room: code });
      if (!room) {
        this.ipLimiter.joinMissed(conn.ip);
        return conn.error(ERR.ROOM_NOT_FOUND, { room: code });
      }
    }
    if (room.state === 'closed') return conn.error(ERR.ROOM_CLOSED, { room: code });
    if (seat && !existing) return conn.error(ERR.SEAT_GONE, { room: code });

    // Reconnect: same seat, same token.
    if (existing) {
      if (conn.room && conn.room !== room) this.leave(conn, true);
      room.reattach(existing, conn);
      conn.send(S2C.JOINED, { room: room.publicState(), you: { id: existing.id, token: existing.token } });
      room.resync(existing);
      return room.padResync(existing);
    }
    if (inside) {
      return conn.send(S2C.JOINED, { room: room.publicState(), you: { id: conn.player.id, token: conn.player.token } });
    }
    if (room.isBarred(conn.ip)) return conn.error(ERR.KICKED, { room: code });
    if (conn.room) this.leave(conn, true);

    const player = room.addHuman(conn, name);
    if (!player) return conn.error(ERR.ROOM_FULL, { room: code });
    room.touch();
    conn.send(S2C.JOINED, { room: room.publicState(), you: { id: player.id, token: player.token } });
    room.resync(player); // spectators joining a running game
  }

  // Splitscreen: a second connection of the same device joins with a token
  // its main player asked for. Only someone in the room can get such a token,
  // so a failure is a strike, not a wrong room code, and the answer is the
  // same whether the code exists or not.
  joinLocal(conn, room, code, name, local) {
    const entry = this.locals.take(local);
    const head = entry && room && entry.code === code && room.state !== 'closed' ? room.findById(entry.playerId) : null;
    if (conn.room || !head || head.isBot || head.group) {
      conn.strike('local token');
      return conn.error(ERR.LOCAL_EXPIRED, { room: code });
    }
    if (room.isBarred(conn.ip)) return conn.error(ERR.KICKED, { room: code });
    if (!room.canAddLocal(head)) return conn.error(ERR.LOCAL_FULL, { room: code });
    const player = room.addLocal(conn, name, head);
    if (!player) return conn.error(ERR.ROOM_FULL, { room: code });
    room.touch();
    conn.send(S2C.JOINED, { room: room.publicState(), you: { id: player.id, token: player.token } });
  }

  leave(conn, silent = false) {
    const room = conn.room;
    const player = conn.player;
    if (!room || !player) return;
    room.vacate(player, 'left');
    // vacate() unbinds the connection; make sure it is detached in every case.
    conn.room = null;
    conn.player = null;
    if (!silent) conn.send(S2C.ROOM, { room: null });
  }

  onDisconnect(conn) {
    if (conn.pad) conn.pad.room.padLost(conn);
    if (conn.room && conn.player) conn.room.detach(conn.player);
  }

  sweep() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      try {
        if (room.update(now)) this.closeRoom(room, 'inactive');
      } catch (err) {
        // One broken room must not stop the cleanup of the others.
        if (room.state === 'playing') room.fail('sweep', err);
        else {
          this.log.error('room update failed', { room: room.code, err: err?.stack ?? String(err) });
          this.closeRoom(room, 'error');
        }
      }
    }
    this.ipLimiter.sweep(now);
    this.pads.sweep(now);
    this.locals.sweep(now);
  }

  closeRoom(room, reason) {
    room.close(reason);
    this.locals.revokeCode(room.code); // a new room may get the same code (and player ids)
    this.rooms.delete(room.code);
    this.ipLimiter.removeRoom(room.creatorIp);
    this.log.info('room closed', { room: room.code, reason });
  }

  // Aggregated tick-duration stats, logged once a minute.
  logTickStats() {
    let count = 0, total = 0, max = 0, playing = 0;
    for (const room of this.rooms.values()) {
      const s = room.takeTickStats();
      if (room.state === 'playing') playing++;
      count += s.count;
      total += s.totalMs;
      if (s.maxMs > max) max = s.maxMs;
    }
    this.lastTickStats = { rooms: playing, avgMs: count ? +(total / count).toFixed(3) : 0, maxMs: +max.toFixed(3) };
    if (playing > 0) {
      const lvl = max > 10 ? 'warn' : 'info';
      this.log[lvl]('tick stats', { ...this.lastTickStats, rooms: this.rooms.size });
    }
  }

  stats() {
    let people = 0;
    for (const room of this.rooms.values()) people += room.connectedHumans().length;
    return { rooms: this.rooms.size, people, tick: this.lastTickStats };
  }

  shutdown(reason = 'shutdown') {
    clearInterval(this.sweepTimer);
    clearInterval(this.statsTimer);
    for (const room of [...this.rooms.values()]) this.closeRoom(room, reason);
  }
}
