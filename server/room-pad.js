// Phone as controller, the room side (mixin on Room.prototype).
//
// The phone is an extra input source of the laptop, not a second player: its
// state goes straight on to the laptop of the same player (BIN.PAD_OUT), which
// merges it into its own input. The phone never gets room state, snapshots or
// events; only game id, phase and its own name and colour (padInfo).
//
// player.pad = { conn, resumeHash, lostAt, lastSeq, held, info } | null  (held: state a lagging laptop missed)
// conn.pad   = { room, player } on the phone's connection (never conn.room/player)
import { S2C, BIN, CLOSE, ERR } from '../shared/messages.js';
import { ByteWriter, decodePad, encodePad, seq8Newer, PAD_MODE, PAD_DELTA_MAX } from '../shared/binary.js';
import { logIp } from './ip.js';

const writer = new ByteWriter(16);
const scratch = { seq: 0, buttons: 0, ax: 0, ay: 0, mode: 0, rx: 0, ry: 0 };
// Phone gone: everything released, as a cancel (a pointer press must not click).
const RELEASED = Object.freeze({ buttons: 0, ax: 0, ay: 0, mode: PAD_MODE.CANCEL, rx: 0, ry: 0 });

// Fold a newer state (s) into one the laptop has not had yet (held).
export function mergePad(held, s) {
  const cancel = held.mode === PAD_MODE.CANCEL || s.mode === PAD_MODE.CANCEL;
  held.buttons |= s.buttons;
  held.ax = s.ax;
  held.ay = s.ay;
  if (s.mode === PAD_MODE.DELTA && held.mode === PAD_MODE.DELTA) {
    held.rx = Math.max(-PAD_DELTA_MAX, Math.min(PAD_DELTA_MAX, held.rx + s.rx));
    held.ry = Math.max(-PAD_DELTA_MAX, Math.min(PAD_DELTA_MAX, held.ry + s.ry));
  } else if (s.mode !== PAD_MODE.CANCEL) {
    held.rx = s.rx;
    held.ry = s.ry;
    held.mode = s.mode;
  }
  if (cancel) held.mode = PAD_MODE.CANCEL;
  return held;
}

export const padMethods = {
  // Laptop asks for a QR token. Humans only; spectators too.
  padToken(player) {
    if (player.isBot || !this.pads) return;
    const token = this.pads.issue(this.code, player.id);
    if (!token) return player.conn?.error(ERR.SERVER_FULL);
    player.conn?.send(S2C.PAD_TOKEN, { token, ttl: Math.round(this.pads.ttlMs / 1000) });
  },

  padInfo(player) {
    return {
      game: this.gameId,
      phase: this.state !== 'playing' ? 'lobby' : player.role === 'player' ? 'playing' : 'watching',
      name: player.name,
      color: player.color,
    };
  },

  // A checked pairing (RoomManager.padPair): bind the phone to this player.
  attachPad(player, conn, viaResume) {
    const old = player.pad;
    let replaced = false;
    if (old?.conn && old.conn !== conn) {
      this._closePad(old.conn, viaResume ? 'reconnected' : 'replaced');
      replaced = !viaResume;
    }
    let resume;
    let resumeHash = old?.resumeHash ?? null;
    if (!viaResume) {
      // A new pairing: the old phone's resume stops working.
      this.pads.dropResume(resumeHash);
      ({ token: resume, hash: resumeHash } = this.pads.addResume(this.code, player.id));
    }
    const info = this.padInfo(player);
    player.pad = { conn, resumeHash, lostAt: 0, lastSeq: -1, held: null, info: JSON.stringify(info) };
    conn.pad = { room: this, player };
    conn.send(S2C.PAD_OK, { ...info, resume });
    this._padState(player, replaced);
    this.markDirty(); // the number of phones in publicState()
    this.touch();
    this.log.info('pad paired', { room: this.code, player: player.id, resume: !!viaResume, ip: logIp(conn.ip) });
  },

  // Phone → laptop of the same player, at once (not in the tick). Returns
  // false only for a malformed packet.
  padInput(conn, reader) {
    if (!decodePad(reader, scratch)) return false;
    const player = conn.pad.player;
    const pad = player.pad;
    if (!pad || pad.conn !== conn) return true;
    if (pad.lastSeq >= 0 && !seq8Newer(scratch.seq, pad.lastSeq)) return true; // old or repeated
    pad.lastSeq = scratch.seq;
    // Only a press or a move keeps the room alive: a phone lying on the table
    // sends its heartbeat forever (also in the lobby, as a remote).
    if (scratch.buttons || scratch.ax || scratch.ay || scratch.rx || scratch.ry) this.lastActivity = Date.now();
    if (!player.connected || !player.conn) return true;
    // A laptop that lags behind gets nothing now; what it missed is kept,
    // merged, for the next packet: movement added up, every pressed button
    // (a tap) and a cancel stay, so nothing clicks or vanishes.
    const out = pad.held ? mergePad(pad.held, scratch) : scratch;
    if (player.conn.backlogged) {
      pad.held = out === scratch ? { ...scratch } : out;
      return true;
    }
    pad.held = null;
    // Re-encoded from the decoded (clamped) values, never the raw bytes.
    player.conn.sendRaw(encodePad(writer, BIN.PAD_OUT, scratch.seq, out));
    return true;
  },

  // Phone socket dropped: keep the pairing for the grace period, release all buttons.
  padLost(conn) {
    const player = conn.pad?.player;
    conn.pad = null;
    if (!player?.pad || player.pad.conn !== conn) return;
    player.pad.conn = null;
    player.pad.lostAt = Date.now();
    this._padState(player);
  },

  // Unpair for good: laptop button, phone "Stoppen", player gone, room closed.
  padRelease(player, reason) {
    this.pads?.revokePlayer(this.code, player.id);
    const pad = player.pad;
    if (!pad) return;
    player.pad = null;
    this.pads.dropResume(pad.resumeHash);
    if (pad.conn) this._closePad(pad.conn, reason);
    this._padState(player);
    this.markDirty();
    this.log.info('pad ended', { room: this.code, player: player.id, reason });
  },

  // Every second (Room.update): a phone that stayed away too long is released.
  padUpdate(now) {
    for (const p of this.players) {
      if (p.pad && !p.pad.conn && now - p.pad.lostAt > this.timing.reconnectGraceMs) this.padRelease(p, 'timeout');
    }
  },

  // After a room update: the phones whose game, phase, name or colour changed.
  padInfoAll() {
    for (const p of this.players) {
      if (!p.pad?.conn) continue;
      const info = this.padInfo(p);
      const json = JSON.stringify(info);
      if (json === p.pad.info) continue;
      p.pad.info = json;
      p.pad.conn.send(S2C.PAD_INFO, info);
    }
  },

  // Laptop came back (reload, reconnect): tell it about its phone again.
  padResync(player) {
    if (player.pad) this._padState(player);
  },

  _padState(player, replaced = false) {
    const conn = player.conn;
    if (!conn) return;
    // Never leave a button hanging on the laptop.
    if (!player.pad?.conn) conn.sendRaw(encodePad(writer, BIN.PAD_OUT, 0, RELEASED));
    conn.send(S2C.PAD_STATE, { paired: !!player.pad, connected: !!player.pad?.conn, replaced: replaced || undefined });
  },

  _closePad(conn, reason) {
    conn.pad = null;
    conn.send(S2C.PAD_END, { reason });
    conn.close(CLOSE.PAD_ENDED, 'pad ended');
  },
};
