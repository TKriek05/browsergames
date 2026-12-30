// Room session on top of Net: create/join/leave, the current room state, and
// automatic re-join with the session token after a reconnect.
//
// Splitscreen: a page has one Session per player on the screen. The first
// keeps its seat in sessionStorage ('seat'); extra ones (LocalParty) pass
// seatKey: null and keep it in memory, LocalParty stores them as 'localSeats'.
import { C2S, S2C, ERR, CLOSE } from '../../../shared/messages.js';
import { session as sessionStore, local } from './storage.js';
import { Net } from './net.js';

// A state with a revision number (`rev`, Knalkanon) leaves out what did not
// change since the previous snapshot: the terrain comes once. Fill it in, so
// the last snapshot alone is enough for a game that is mounted later.
export function fullSnap(prev, msg) {
  const rev = msg.state?.rev;
  if (rev === undefined || prev?.state?.rev !== rev) return msg;
  return { ...msg, state: { ...prev.state, ...msg.state } };
}

export class Session {
  constructor({ seatKey = 'seat', name = null } = {}) {
    this.seatKey = seatKey;
    this.fixedName = name; // a local guest: its own name, not the saved nickname
    this.seat = null; // { code, token } of the seat we hold
    this.lastSnap = null; // latest JSON snapshot since START, complete (a pane mounted a moment later still gets it)
    this.net = null;
    this.room = null; // public room state from the server
    this.me = null; // my player id
    this.pending = null; // { resolve, reject } for create/join
    this.handlers = new Map();
    this.lastStart = null;
    this.pad = { paired: false, connected: false }; // phone controller of this player
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type)?.delete(fn);
  }

  emit(type, data) {
    const set = this.handlers.get(type);
    if (set) for (const fn of [...set]) fn(data);
  }

  get myPlayer() {
    return this.room?.players.find((p) => p.id === this.me) ?? null;
  }

  // Is this connection in the game of that START? On a shared screen the main
  // player's START mounts every pane; a guest's own socket may still be at the
  // end of the previous game, and its snapshots are of another game then.
  inGame(start) {
    return !!this.lastStart && this.lastStart.n === start.n;
  }

  get isHost() {
    return !!this.room && this.room.hostId === this.me;
  }

  // Lazily connect; resolves once the hello handshake is done.
  _ensureNet() {
    if (this.net && this.net.status === 'open') return Promise.resolve();
    if (!this.net) {
      this.net = new Net();
      this._wire(this.net);
    }
    return new Promise((resolve, reject) => {
      const offOk = this.net.on('welcome', () => { offOk(); offStatus(); resolve(); });
      const offStatus = this.net.on('status', ({ status }) => {
        if (status === 'failed') { offOk(); offStatus(); reject(new Error('connect failed')); }
      });
      this.net.connect();
    });
  }

  _wire(net) {
    net.on('status', (s) => this.emit('status', s));
    net.on('welcome', (w) => {
      // After a reconnect: take our seat back with the stored token.
      const saved = this._savedSeat();
      if (this.room && saved && saved.code === this.room.code) {
        // A local guest only takes its seat back, never a new one (seat: true).
        net.send(C2S.JOIN, { code: saved.code, name: this.fixedName ?? local.get('name', ''), token: saved.token, seat: this.seatKey ? undefined : true });
      }
      const build = document.documentElement.dataset.build;
      if (w.build && build && build !== '__BUILD__' && w.build !== build) this.emit('outdated', w);
    });
    net.on(S2C.JOINED, (msg) => {
      this.me = msg.you.id;
      this.seat = { code: msg.room.code, token: msg.you.token };
      if (this.seatKey) sessionStore.set(this.seatKey, this.seat);
      this._setRoom(msg.room);
      this.pending?.resolve(msg.room);
      this.pending = null;
      this.emit('joined', msg.room);
    });
    net.on(S2C.ROOM, (msg) => {
      if (!msg.room) {
        // We left, or (splitscreen) our main player removed us or left.
        if (this.room) {
          this._forget();
          this.emit('removed');
        }
        return;
      }
      this._setRoom(msg.room);
    });
    net.on(S2C.ERROR, (msg) => {
      if (this.pending) {
        this.pending.reject(Object.assign(new Error(msg.code), { code: msg.code }));
        this.pending = null;
        return;
      }
      if (msg.code === ERR.ROOM_CLOSED || msg.code === ERR.KICKED || msg.code === ERR.ROOM_NOT_FOUND || msg.code === ERR.JOIN_LIMITED || msg.code === ERR.SEAT_GONE) {
        this._forget();
      }
      this.emit('error', msg);
    });
    net.on(S2C.SNAP, (msg) => {
      this.lastSnap = fullSnap(this.lastSnap, msg);
    });
    net.on(S2C.START, (msg) => {
      this.lastStart = msg;
      this.lastSnap = null;
      this.emit('start', msg);
    });
    net.on(S2C.END, (msg) => {
      this.lastStart = null; // nothing of this game may reach the next one
      this.lastSnap = null;
      this.emit('end', msg);
    });
    net.on(S2C.REACT, (msg) => this.emit('react', msg));
    net.on(S2C.NOTICE, (msg) => this.emit('notice', msg));
    // Phone as controller: pairing state, QR tokens and the phone's input.
    net.on(S2C.PAD_STATE, (msg) => {
      const prev = this.pad;
      this.pad = { paired: !!msg.paired, connected: !!msg.connected };
      this.emit('padState', { ...this.pad, prev, replaced: !!msg.replaced });
    });
    net.on(S2C.PAD_TOKEN, (msg) => this.emit('padToken', msg));
    net.on(S2C.LOCAL_TOKEN, (msg) => this.emit('localToken', msg));
    net.on('pad', (state) => this.emit('pad', state));
    net.on('status', ({ status, code }) => {
      if (status === 'failed' && code === CLOSE.KICKED) this._forget();
    });
  }

  _setRoom(room) {
    const prev = this.room;
    this.room = room;
    this.emit('room', { room, prev });
  }

  _request(type, payload) {
    return this._ensureNet().then(
      () =>
        new Promise((resolve, reject) => {
          this.pending?.reject(new Error('superseded'));
          this.pending = { resolve, reject };
          this.net.send(type, payload);
        }),
    );
  }

  // Without a game: a party lobby in the given mode ('free' | 'random' | 'tournament').
  create(game, name, solo = false, mode = undefined) {
    return this._request(C2S.CREATE, { game: game ?? undefined, name, solo, mode });
  }

  join(code, name) {
    const saved = this._savedSeat();
    const token = saved && saved.code === code ? saved.token : undefined;
    return this._request(C2S.JOIN, { code, name, token });
  }

  // Splitscreen: join as an extra player on this screen (one-time token of
  // the main player), or take that seat back after a reload ({ token }).
  joinLocal(code, name, { local: localToken, token } = {}) {
    if (token) this.seat = { code, token };
    return this._request(C2S.JOIN, token ? { code, name, token, seat: true } : { code, name, local: localToken });
  }

  _savedSeat() {
    return this.seatKey ? sessionStore.get(this.seatKey) : this.seat;
  }

  leave() {
    if (this.net?.isOpen) this.net.send(C2S.LEAVE);
    this._forget();
    // Close the socket when idle in the hub; it is reopened on demand.
    this.net?.close();
    this.net = null;
  }

  _forget() {
    if (this.seatKey) sessionStore.remove(this.seatKey);
    this.seat = null;
    this.lastSnap = null;
    this.room = null;
    this.me = null;
    this.lastStart = null;
    if (this.pad.paired) {
      this.pad = { paired: false, connected: false };
      this.emit('padState', { ...this.pad, prev: { paired: true }, replaced: false });
    }
    this.emit('left');
  }

  send(type, payload) {
    return this.net?.send(type, payload) ?? false;
  }
}
