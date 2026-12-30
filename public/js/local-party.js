// Splitscreen: the players on this screen (docs/plan-splitscreen.md).
//
// The page's own Session is the main player. Every extra player ("guest") is
// a second Session with its own WebSocket, seat token and phone, joined with a
// one-time token the main player asked for (C2S.LOCAL_TOKEN). The server knows
// them as one group (player.group); everything else stays per player.
//
// - Seats of the guests survive a reload: sessionStorage 'localSeats'
//   [{ code, token, name, pad }] in the order of the panes. Tokens never go
//   into a URL or a QR. A guest only ever takes its seat back (JOIN seat: true).
// - Guests follow the main player's "ready": a host's guests are ready at
//   once, otherwise they are ready when the main player is.
// - Controllers: a guest gets one with "press a button" (assignPad); the main
//   player keeps the keyboard and every controller that is not assigned.
import { C2S, ERR } from '../../shared/messages.js';
import { MAX_LOCAL_PER_GROUP, MAX_PEOPLE_PER_ROOM } from '../../shared/constants.js';
import { Session } from './core/session.js';
import { session as sessionStore } from './core/storage.js';
import { gamepads, Gamepads } from './core/gamepad.js';
import { padLinkFor } from './pad-link.js';

const TOKEN_WAIT_MS = 5000;
const JOIN_WAIT_MS = 10000;
const PAD_WAIT_MS = 15000;
const PAD_POLL_MS = 50;

export class LocalParty {
  constructor(main) {
    this.main = main;
    this.guests = [];
    this.listeners = new Set();
    this.pads = new Map(); // player id → controller index
    this.waitingPad = null; // { session, timer, base, resolve }
    this.busy = false;
    this.onGuestError = null; // (guest, msg): the server refused something a guest asked
    this.restored = Promise.resolve(); // done when the guests of before a reload are back (or gone)
    main.on('joined', (room) => {
      if (!this.restoring) this.restored = this._restore(room);
      this._retryGuests();
    });
    main.on('room', () => this._followReady());
    main.on('left', () => this._dropAll());
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _changed() {
    for (const fn of [...this.listeners]) fn();
  }

  // Main player first, then the guests in the order they were added.
  get sessions() {
    return [this.main, ...this.guests.filter((g) => g.room)];
  }

  // Why no guest can be added now ('' = it can).
  blockReason(room = this.main.room) {
    const me = this.main.myPlayer;
    if (!room || !me) return 'Je zit niet in een kamer.';
    if (me.group) return 'Alleen de eerste speler op dit scherm kan spelers toevoegen.';
    if (room.state !== 'lobby') return 'Spelers toevoegen kan alleen in de lobby.';
    if (this.guests.length >= MAX_LOCAL_PER_GROUP - 1) return `Maximaal ${MAX_LOCAL_PER_GROUP} spelers op één scherm.`;
    if (room.players.length >= MAX_PEOPLE_PER_ROOM && !room.players.some((p) => p.bot)) return 'De kamer is vol.';
    return '';
  }

  // Adds a player on this screen. Resolves with its Session, or rejects with
  // an error whose code is an ERR value.
  async add() {
    if (this.busy) throw Object.assign(new Error('busy'), { code: 'BUSY' });
    const reason = this.blockReason();
    if (reason) throw Object.assign(new Error(reason), { code: ERR.LOCAL_FULL, reason });
    this.busy = true;
    this._changed();
    try {
      const token = await this._askToken();
      const name = this._nextName();
      const guest = new Session({ seatKey: null, name });
      await this._join(guest, this.main.room.code, name, { local: token });
      this._adopt(guest);
      return guest;
    } finally {
      this.busy = false;
      this._changed();
    }
  }

  // A guest takes its seat, or this rejects: refused, no answer, or the
  // connection went away before the answer (the one-time token is used by
  // then, so waiting for a reconnect makes no sense).
  async _join(guest, code, name, how) {
    let timer = 0;
    let off = null;
    const lost = new Promise((_, reject) => {
      let opened = false;
      timer = setTimeout(() => reject(new Error('timeout')), JOIN_WAIT_MS);
      off = guest.on('status', ({ status }) => {
        if (status === 'open') opened = true;
        else if (opened) reject(new Error('connection lost'));
      });
    });
    try {
      await Promise.race([guest.joinLocal(code, name, how), lost]);
    } catch (err) {
      guest.net?.close(); // no half-open connection counting against the address
      guest.net = null;
      throw err;
    } finally {
      clearTimeout(timer);
      off();
    }
  }

  _askToken() {
    return new Promise((resolve, reject) => {
      const done = (fn, v) => {
        clearTimeout(timer);
        offToken();
        offError();
        fn(v);
      };
      const timer = setTimeout(() => done(reject, Object.assign(new Error('timeout'), { code: ERR.LOCAL_EXPIRED })), TOKEN_WAIT_MS);
      const offToken = this.main.on('localToken', ({ token }) => done(resolve, token));
      const offError = this.main.on('error', (msg) => {
        if (msg.code === ERR.LOCAL_FULL || msg.code === ERR.SERVER_FULL) done(reject, Object.assign(new Error(msg.code), { code: msg.code }));
      });
      this.main.send(C2S.LOCAL_TOKEN);
    });
  }

  _nextName() {
    const taken = new Set((this.main.room?.players ?? []).map((p) => p.name.toLowerCase()));
    for (let n = 2; n < 10; n++) if (!taken.has(`speler ${n}`)) return `Speler ${n}`;
    return 'Speler';
  }

  _adopt(guest) {
    this.guests.push(guest);
    const link = padLinkFor(guest);
    const syncWho = () => {
      link.who = guest.myPlayer?.name ?? '';
    };
    syncWho();
    guest.on('room', () => {
      syncWho();
      this._changed();
    });
    guest.on('padState', () => this._changed());
    link.onChange(() => this._changed());
    guest.on('error', (msg) => this.onGuestError?.(guest, msg));
    guest.on('left', () => this._drop(guest));
    this.save();
    this._followReady();
    this._changed();
  }

  // The main player removes a guest (the server answers with room: null). No
  // answer comes to a guest without a connection: that one goes right away.
  remove(guest) {
    if (guest.me) this.main.send(C2S.LOCAL_REMOVE, { id: guest.me });
    if (!guest.me || !guest.net?.isOpen) this._drop(guest);
  }

  // The main player is back after "Opnieuw proberen": the guests whose
  // connection gave up as well try again. Their seat still exists, or the
  // server says SEAT_GONE and they leave the list.
  _retryGuests() {
    for (const g of this.guests) if (g.net?.status === 'failed') g.net.retry();
  }

  _drop(guest) {
    const i = this.guests.indexOf(guest);
    if (i < 0) return;
    this.guests.splice(i, 1);
    if (this.waitingPad?.session === guest) this.cancelPad();
    for (const [id] of this.pads) if (!this.sessions.some((s) => s.me === id)) this.pads.delete(id);
    if (guest.room) guest.leave();
    else {
      guest.net?.close();
      guest.net = null;
    }
    this.save();
    this._changed();
  }

  _dropAll() {
    for (const g of [...this.guests]) this._drop(g);
    sessionStore.remove('localSeats');
    this.pads.clear();
  }

  save() {
    if (this.restoring) return; // keep the full list until every guest is back
    const seats = this.guests.filter((g) => g.seat).map((g) => ({ code: g.seat.code, token: g.seat.token, name: g.fixedName, pad: this.padOf(g) }));
    if (seats.length) sessionStore.set('localSeats', seats);
    else sessionStore.remove('localSeats');
  }

  // After a reload: the main player is back, so are the guests (their own
  // seat tokens), one after the other so the panes keep their order, each with
  // the controller it had.
  async _restore(room) {
    if (this.guests.length || this.restoring) return;
    const saved = sessionStore.get('localSeats');
    if (!Array.isArray(saved)) return;
    const mine = saved.filter((s) => s && s.code === room.code && typeof s.token === 'string');
    this.restoring = true;
    try {
      for (const s of mine.slice(0, MAX_LOCAL_PER_GROUP - 1)) {
        const guest = new Session({ seatKey: null, name: typeof s.name === 'string' ? s.name : null });
        try {
          await this._join(guest, room.code, guest.fixedName ?? '', { token: s.token });
        } catch {
          continue; // the seat is gone (grace period over): no new player
        }
        if (this.main.room?.code !== room.code) { // the main player left meanwhile
          guest.leave();
          break;
        }
        if (Number.isInteger(s.pad) && s.pad >= 0) this.pads.set(guest.me, s.pad);
        this._adopt(guest);
      }
    } finally {
      this.restoring = false;
      this.save();
    }
  }

  // Guests are as ready as the main player (a host is always ready). Both come
  // from the main player's room state: a guest's own copy arrives on another
  // socket and may still be the old one (after a game: ready again too late).
  _followReady() {
    const room = this.main.room;
    const me = this.main.myPlayer;
    if (!room || !me || room.state !== 'lobby') return;
    const want = room.hostId === me.id || me.ready;
    for (const g of this.guests) {
      const p = room.players.find((x) => x.id === g.me);
      if (p && p.role === 'player' && p.ready !== want) g.send(C2S.READY, { ready: want });
    }
  }

  // The players of this screen that have a seat in the running game.
  seatedSessions() {
    return this.sessions.filter((s) => s.myPlayer?.role === 'player');
  }

  // --- Controllers ---------------------------------------------------------------------
  padOf(session) {
    return session.me ? this.pads.get(session.me) ?? -1 : -1;
  }

  // The controllers a player on this screen may read in a game: a guest only
  // its own, the main player every one no guest has (also when a guest comes
  // back later). Always an instance of its own: the shared `gamepads` drives
  // the menu of the whole screen.
  readerFor(session) {
    if (session !== this.main) return new Gamepads({ accept: (i) => i === this.padOf(session) });
    const reader = new Gamepads({ accept: (i) => !this._taken(i) });
    if (!this._taken(gamepads.chosen)) reader.chosen = gamepads.chosen;
    return reader;
  }

  // Player 1 has something to play with besides the keyboard: a phone, or a
  // controller that no guest has.
  mainHasPad() {
    return this.main.pad.paired || gamepads.list().some((p) => !this._taken(p.index));
  }

  // Does a guest (other than `except`) have this controller?
  _taken(index, except = null) {
    for (const [id, i] of this.pads) if (i === index && id !== except) return true;
    return false;
  }

  // Waits for a button on a controller that no one on this screen has yet.
  assignPad(session) {
    this.cancelPad();
    return new Promise((resolve) => {
      const base = new Map(gamepads.list().map((p) => [p.index, held(p)]));
      const poll = () => {
        for (const p of gamepads.list()) {
          const was = base.get(p.index) ?? 0;
          const now = held(p);
          base.set(p.index, now);
          if (now & ~was && !this._taken(p.index, session.me)) {
            this.pads.set(session.me, p.index);
            this.save(); // it survives a reload
            return this._padDone(p.index);
          }
        }
        return null;
      };
      const timer = setInterval(poll, PAD_POLL_MS);
      const stop = setTimeout(() => this._padDone(-1), PAD_WAIT_MS);
      this.waitingPad = { session, resolve, timer, stop };
      this._changed();
    });
  }

  _padDone(index) {
    const w = this.waitingPad;
    if (!w) return;
    clearInterval(w.timer);
    clearTimeout(w.stop);
    this.waitingPad = null;
    w.resolve(index);
    this._changed();
  }

  cancelPad() {
    this._padDone(-1);
  }

  releasePad(session) {
    if (session.me) this.pads.delete(session.me);
    this.save();
    this._changed();
  }
}

function held(pad) {
  let m = 0;
  for (let i = 0; i < Math.min(17, pad.buttons.length); i++) if (pad.buttons[i]?.pressed) m |= 1 << i;
  return m;
}
