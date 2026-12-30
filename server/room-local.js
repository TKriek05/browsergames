// Splitscreen, the room side (mixin on Room.prototype): local groups.
//
// A device can hold up to MAX_LOCAL_PER_GROUP players. Each of them is an
// ordinary player with its own connection, seat token, input queue, phone and
// rate limits; the room only remembers who belongs together:
//   guest.group = id of the main player (the one that asked for the token).
// The main player has no group field of its own. A group gives no extra
// rights: guests are never host, the main player may remove its own guests,
// and when the main player goes, its guests go too.
import { MAX_PEOPLE_PER_ROOM, MAX_LOCAL_PER_GROUP } from '../shared/constants.js';
import { S2C, ERR } from '../shared/messages.js';

export const localMethods = {
  guestsOf(head) {
    return this.players.filter((p) => p.group === head.id && !p.isBot);
  },

  // Is there a place for one more person (a bot in the lobby gives way)?
  _hasPlace() {
    return this.players.length < MAX_PEOPLE_PER_ROOM || this.players.some((p) => p.isBot);
  },

  // The main player asks for a one-time token (lobby only, MVP).
  localToken(player) {
    if (player.isBot || player.group || !this.locals) return player.conn?.error(ERR.LOCAL_FULL);
    if (this.state !== 'lobby' || !this._hasPlace() || this.guestsOf(player).length >= MAX_LOCAL_PER_GROUP - 1) {
      return player.conn?.error(ERR.LOCAL_FULL);
    }
    const token = this.locals.issue(this.code, player.id);
    if (!token) return player.conn?.error(ERR.SERVER_FULL);
    player.conn?.send(S2C.LOCAL_TOKEN, { token, ttl: Math.round(this.locals.ttlMs / 1000) });
  },

  // Checked by RoomManager.joinLocal: may this main player take one more guest?
  canAddLocal(head) {
    return !!head && !head.isBot && !head.group && head.connected && this.state === 'lobby' &&
      this.guestsOf(head).length < MAX_LOCAL_PER_GROUP - 1;
  },

  // Returns the new player, or null when the room is full.
  addLocal(conn, name, head) {
    const player = this.addHuman(conn, name);
    if (player) {
      player.group = head.id;
      this.log.debug('local join', { room: this.code, player: player.id, group: head.id });
    }
    return player;
  },

  // The main player removes one of its own guests.
  localRemove(player, id) {
    const target = this.findById(id);
    if (!target || target.isBot || target.group !== player.id) return;
    this._dropGuest(target, 'removed');
  },

  _dropGuest(guest, reason) {
    const conn = guest.conn;
    this.vacate(guest, reason);
    conn?.send(S2C.ROOM, { room: null });
  },

  // The main player left (or timed out, or was kicked): its guests leave too.
  // Returns their connections, so a kick can close them.
  _leaveGroup(head) {
    this.locals?.revokePlayer(this.code, head.id);
    const conns = [];
    for (const g of this.guestsOf(head)) {
      if (g.conn) conns.push(g.conn);
      this._dropGuest(g, 'group left');
    }
    return conns;
  },
};
