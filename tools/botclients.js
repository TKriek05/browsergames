#!/usr/bin/env node
// Stress/soak test: N fake clients join one room (or several rooms), start a
// game and send random input at 30 Hz. With --chaos they also drop and
// resume connections, leave as host, send junk and try to overfill the room.
//
//   node tools/botclients.js                       # 6 clients, 1 room, 20 s
//   node tools/botclients.js --rooms 5 --duration 60
//   node tools/botclients.js --chaos
//   node tools/botclients.js --party --clients 2 --duration 90   # random party: a new game every few seconds
//   node tools/botclients.js --vote --clients 3 --duration 90    # vote party: everyone votes, the votes switch games
//   node tools/botclients.js --game hide --clients 2 --bots 4   # host adds 4 server bots (--level easy|normal|hard); prints snapshot sizes
//   node tools/botclients.js --game dogfight --clients 2 --bots hard --fire   # fill every empty seat with hard bots, press fire/action buttons
//   node tools/botclients.js --game brawl --clients 6 --set mode=tijd,duration=120 --duration 70   # with game settings
//   node tools/botclients.js --pad --chaos         # every client pairs a fake phone controller (with --chaos: phones drop and resume too)
//   node tools/botclients.js --local 3 --pad --chaos   # splitscreen: every client is a screen with 3 players (2 screens by default)
//   node tools/botclients.js --url wss://games.kriekies.online/ws --origin https://games.kriekies.online
import WebSocket from 'ws';
import { PROTOCOL_VERSION } from '../shared/constants.js';
import { C2S, S2C, BIN, ERR } from '../shared/messages.js';
import { ByteWriter, encodeInput, encodePad } from '../shared/binary.js';
import { availableGameIds } from '../shared/party.js';

// --- CLI arguments -----------------------------------------------------------------
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, arg, i, all) => {
    if (arg.startsWith('--')) acc.push([arg.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
    return acc;
  }, []),
);
const URL_ = args.url ?? 'ws://localhost:3000/ws';
const ORIGIN = args.origin ?? URL_.replace(/^ws/, 'http').replace(/\/ws$/, '');
// --local N: every client is a screen with N players (the client + N-1 local guests, docs/plan-splitscreen.md).
const LOCAL = Math.max(1, Math.min(4, Number(args.local === true ? 2 : args.local ?? 1)));
const CLIENTS = Number(args.clients ?? (LOCAL > 1 ? Math.max(1, Math.floor(6 / LOCAL)) : 6));
const ROOMS = Number(args.rooms ?? 1);
const GAME = args.game ?? 'tag';
const DURATION_S = Number(args.duration ?? 20);
const CHAOS = !!args.chaos;
const VOTE = !!args.vote; // vote party lobby: every client votes for a random game in the lobby
const PARTY = !!args.party || VOTE; // random party lobby: the host stops each game after --switch seconds and draws another
const GAME_IDS = availableGameIds();
const SWITCH_S = Number(args.switch ?? 6);
// --bots N: the host adds N server bots (level from --level, default normal).
// --bots easy|normal|hard (or a bare --bots): fill every empty seat with bots of that level.
const BOT_LEVEL = typeof args.level === 'string' ? args.level : 'normal';
const BOT_COUNT = typeof args.bots === 'string' && /^\d+$/.test(args.bots) ? Number(args.bots) : 0;
const BOT_FILL = args.bots === true ? BOT_LEVEL : typeof args.bots === 'string' && !BOT_COUNT && args.bots !== '0' ? args.bots : null;
const FIRE = !!args.fire;
const PAD = !!args.pad; // phone as controller: one fake phone per client // random action buttons (fire, roll, …)
const JOIN_CODE = typeof args.room === 'string' ? args.room.toUpperCase() : null;
// --set key=value[,key=value]: game settings the host sends before the start (numbers and true/false are parsed).
const SETTINGS = typeof args.set === 'string'
  ? Object.fromEntries(args.set.split(',').map((kv) => kv.split('=')).map(([k, v]) => [k, v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? Number(v) : v]))
  : null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const stats = {
  snapshots: 0, jsonMsgs: 0, bytes: 0, reconnectsOk: 0, reconnectsFailed: 0, hostMigrations: 0,
  junkSent: 0, fullRejected: 0,
  pad: { paired: 0, failed: 0, out: 0, resumed: 0, resumeFailed: 0, ended: 0 },
  local: { added: 0, failed: 0, left: 0, refusedInGame: 0, groupLeft: 0, mainLeaves: 0 }, unexpectedCloses: 0, errors: {}, partyGames: {},
  snapBytes: { n: 0, total: 0, min: Infinity, max: 0, sizes: new Map() }, // binary snapshots (incl. 14-byte header)
};

// --- One fake client -----------------------------------------------------------------
class BotClient {
  constructor(name) {
    this.name = name;
    this.ws = null;
    this.room = null;
    this.me = null;
    this.token = null;
    this.code = null;
    this.playing = false;
    this.seq = 0;
    this.writer = new ByteWriter(16);
    this.input = { ax: 0, ay: 0, buttons: 0, aim: 0 };
    this.snapshots = 0;
    this.lastSnapAt = 0;
    this.maxGapMs = 0;
    this.rtt = 0;
    this.waiters = [];
    this.expectClose = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(URL_, { origin: ORIGIN });
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.on('open', () => {
        this.send(C2S.HELLO, { build: 'botclients' });
      });
      ws.on('message', (data, isBinary) => this.onMessage(data, isBinary, resolve));
      ws.on('close', (code) => {
        this.playing = false;
        if (!this.expectClose) {
          stats.unexpectedCloses++;
          log(`${this.name}: unexpected close ${code}`);
        }
      });
      ws.on('error', (err) => reject(err));
    });
  }

  onMessage(data, isBinary, onWelcome) {
    stats.bytes += data.byteLength ?? data.length;
    if (isBinary) {
      const view = new DataView(data);
      if (view.getUint8(0) === BIN.PAD_OUT) stats.pad.out++;
      if (view.getUint8(0) === BIN.SNAPSHOT) {
        const now = Date.now();
        if (this.lastSnapAt && this.playing) this.maxGapMs = Math.max(this.maxGapMs, now - this.lastSnapAt);
        this.lastSnapAt = now;
        this.snapshots++;
        stats.snapshots++;
        const sb = stats.snapBytes;
        const len = data.byteLength;
        sb.n++;
        sb.total += len;
        sb.min = Math.min(sb.min, len);
        sb.max = Math.max(sb.max, len);
        sb.sizes.set(len, (sb.sizes.get(len) ?? 0) + 1);
      }
      return;
    }
    const msg = JSON.parse(data.toString());
    stats.jsonMsgs++;
    switch (msg.t) {
      case S2C.WELCOME: onWelcome(); break;
      case S2C.JOINED:
        this.me = msg.you.id;
        this.token = msg.you.token;
        this.code = msg.room.code;
        this.room = msg.room;
        break;
      case S2C.ROOM:
        if (msg.room) this.room = msg.room;
        else if (this.main && this.me) {
          // A local guest: its main player left or removed it.
          this.me = null;
          this.playing = false;
          stats.local.groupLeft++;
        }
        break;
      case S2C.START:
        this.playing = true;
        this.lastSnapAt = 0;
        this.startedAt = Date.now();
        if (this.isHost) stats.partyGames[msg.game] = (stats.partyGames[msg.game] ?? 0) + 1;
        break;
      case S2C.END: this.playing = false; break;
      case S2C.PAD_END:
        this.expectClose = true; // the server hangs up on purpose
        this.padOk = false;
        stats.pad.ended++;
        break;
      case S2C.PONG: this.rtt = Date.now() - msg.c; break;
      case S2C.ERROR:
        stats.errors[msg.code] = (stats.errors[msg.code] ?? 0) + 1;
        break;
      default: break;
    }
    for (const w of [...this.waiters]) {
      if (w.test(msg)) {
        this.waiters.splice(this.waiters.indexOf(w), 1);
        w.resolve(msg);
      }
    }
  }

  waitFor(test, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const w = { test, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) {
          this.waiters.splice(i, 1);
          reject(new Error(`${this.name}: timeout waiting`));
        }
      }, timeoutMs);
    });
  }

  send(t, payload = {}) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t, v: PROTOCOL_VERSION, ...payload }));
  }

  get isHost() {
    return this.room?.hostId === this.me;
  }

  tickInput() {
    if (!this.playing || this.ws?.readyState !== WebSocket.OPEN) return;
    // Random walk that changes direction now and then.
    if (Math.random() < 0.08) {
      const a = Math.random() * Math.PI * 2;
      this.input.ax = Math.cos(a);
      this.input.ay = Math.sin(a);
      if (FIRE) this.input.buttons = Math.random() < 0.6 ? 1 : Math.random() < 0.3 ? 2 : 0;
    }
    this.seq = (this.seq + 1) & 0xffff;
    this.ws.send(encodeInput(this.writer, this.seq, this.input));
  }

  // Fake phone: random buttons and stick at 30 Hz (the real page sends on change + heartbeat).
  tickPad() {
    if (!this.padOk || this.ws?.readyState !== WebSocket.OPEN) return;
    if (Math.random() < 0.1) {
      const a = Math.random() * Math.PI * 2;
      this.input.ax = Math.cos(a);
      this.input.ay = Math.sin(a);
      this.input.buttons = Math.random() < 0.5 ? 1 + Math.floor(Math.random() * 3) : 0;
    }
    this.seq = (this.seq + 1) & 0xff;
    // Modes in turn: none, right stick, look/trackpad delta (also past the
    // limit, clamped by the server) and a cancel; any game may get any mode.
    const mode = this.seq % 4;
    const rx = mode === 2 ? Math.round((Math.random() - 0.5) * 300) : Math.random() * 2 - 1;
    this.ws.send(encodePad(this.writer, BIN.PAD_IN, this.seq, { ...this.input, mode, rx, ry: -rx }));
  }

  close() {
    this.expectClose = true;
    this.ws?.close();
  }

  // Abrupt drop (no close handshake), like a phone losing wifi.
  drop() {
    this.expectClose = true;
    this.ws?.terminate();
  }
}

// --- Scenario per room -------------------------------------------------------------------
async function runRoom(index) {
  const clients = Array.from({ length: CLIENTS }, (_, i) => new BotClient(`r${index}-bot${i + 1}`));
  for (const c of clients) await c.connect();

  const host = clients[0];
  if (JOIN_CODE) {
    for (const c of clients) c.send(C2S.JOIN, { code: JOIN_CODE, name: c.name });
  } else {
    host.send(C2S.CREATE, PARTY ? { name: host.name, mode: VOTE ? 'vote' : 'random' } : { game: GAME, name: host.name });
    await host.waitFor((m) => m.t === S2C.JOINED);
    for (const c of clients.slice(1)) {
      c.send(C2S.JOIN, { code: host.code, name: c.name });
      await c.waitFor((m) => m.t === S2C.JOINED || m.t === S2C.ERROR);
    }
  }
  const code = clients[0].code ?? JOIN_CODE;
  if (LOCAL > 1) for (const main of [...clients]) clients.push(...(await addGuests(main, LOCAL - 1)));
  log(`room ${code}: ${clients.filter((c) => c.me).length} clients joined`);

  if (SETTINGS && !JOIN_CODE) host.send(C2S.SETTINGS, { settings: SETTINGS });
  for (let i = 0; i < BOT_COUNT && !JOIN_CODE; i++) host.send(C2S.ADD_BOT, { level: BOT_LEVEL });
  for (const c of clients) c.send(C2S.READY, { ready: true });
  if (BOT_FILL && !JOIN_CODE) host.send(C2S.FILL_BOTS, { level: BOT_FILL });
  await sleep(300);
  if (!JOIN_CODE) {
    host.send(C2S.START);
    await host.waitFor((m) => m.t === S2C.START, 3000).catch(() => log(`room ${code}: start failed`, JSON.stringify(stats.errors)));
  }

  const phones = PAD ? await pairPhones(clients) : [];
  const inputTimer = setInterval(() => {
    clients.forEach((c) => c.tickInput());
    phones.forEach((p) => p.tickPad());
  }, 1000 / 30);
  const pingTimer = setInterval(() => clients.forEach((c) => c.send(C2S.PING, { c: Date.now() })), 2000);
  const chaosTimer = CHAOS ? setInterval(() => chaos(clients, code, phones).catch((e) => log('chaos error', e.message)), 2500) : null;
  const partyTimer = PARTY ? setInterval(() => partyStep(clients), 500) : null;

  await sleep(DURATION_S * 1000);
  clearInterval(inputTimer);
  clearInterval(pingTimer);
  if (chaosTimer) clearInterval(chaosTimer);
  if (partyTimer) clearInterval(partyTimer);
  return [...clients, ...phones];
}

// --- Splitscreen: local guests of a screen ----------------------------------------------
async function addGuest(main, guest) {
  main.send(C2S.LOCAL_TOKEN);
  const answer = await main.waitFor((m) => m.t === S2C.LOCAL_TOKEN || (m.t === S2C.ERROR && m.code === ERR.LOCAL_FULL));
  if (answer.t !== S2C.LOCAL_TOKEN) throw Object.assign(new Error(answer.code), { code: answer.code });
  guest.send(C2S.JOIN, { code: main.code, name: guest.name, local: answer.token });
  const msg = await guest.waitFor((m) => m.t === S2C.JOINED || m.t === S2C.ERROR);
  if (msg.t !== S2C.JOINED) throw Object.assign(new Error(msg.code), { code: msg.code });
  guest.send(C2S.READY, { ready: true });
}

async function addGuests(main, n) {
  const guests = [];
  for (let i = 0; i < n; i++) {
    const g = new BotClient(`${main.name}-gast${i + 2}`);
    g.main = main;
    await g.connect();
    try {
      await addGuest(main, g);
      stats.local.added++;
    } catch (err) {
      stats.local.failed++;
      log(`${g.name}: adding failed`, err.message);
    }
    guests.push(g);
  }
  main.guests = guests;
  return guests;
}

// A guest leaves and comes back (only possible in the lobby), or a main
// player that is not the host leaves mid-game and comes back with its guests.
async function localChaos(clients, code) {
  const mains = clients.filter((c) => c.guests && c.me && c.ws?.readyState === WebSocket.OPEN);
  const main = mains[Math.floor(Math.random() * mains.length)];
  if (!main) return;
  const guest = main.guests.find((g) => g.me && g.ws?.readyState === WebSocket.OPEN);
  if (Math.random() < 0.6 && guest) {
    guest.send(C2S.LEAVE);
    guest.me = null;
    guest.playing = false;
    stats.local.left++;
    await sleep(300);
  } else if (!main.isHost) {
    main.send(C2S.LEAVE);
    main.me = null;
    main.playing = false;
    stats.local.mainLeaves++;
    await sleep(300);
    main.send(C2S.JOIN, { code, name: main.name });
    await main.waitFor((m) => m.t === S2C.JOINED || m.t === S2C.ERROR).catch(() => null);
  }
  // Guests without a seat come back: refused during a game, fine in the lobby.
  for (const g of main.guests) {
    if (g.me || !main.me || g.ws?.readyState !== WebSocket.OPEN) continue;
    try {
      await addGuest(main, g);
      stats.local.added++;
    } catch (err) {
      if (err.code === ERR.LOCAL_FULL) stats.local.refusedInGame++;
      else {
        stats.local.failed++;
        log(`${g.name}: coming back failed`, err.message);
      }
    }
  }
}

// --- Phone as controller: one fake phone per client ---------------------------------------
async function pairPhone(laptop, phone) {
  laptop.send(C2S.PAD_TOKEN);
  const { token } = await laptop.waitFor((m) => m.t === S2C.PAD_TOKEN);
  phone.send(C2S.PAD_PAIR, { token });
  const msg = await phone.waitFor((m) => m.t === S2C.PAD_OK || m.t === S2C.ERROR);
  if (msg.t !== S2C.PAD_OK) throw new Error(msg.code);
  phone.padOk = true;
  phone.resume = msg.resume;
}

async function pairPhones(clients) {
  const phones = [];
  for (const laptop of clients.filter((c) => c.me)) {
    const phone = new BotClient(`${laptop.name}-telefoon`);
    phone.laptop = laptop;
    await phone.connect();
    try {
      await pairPhone(laptop, phone);
      stats.pad.paired++;
    } catch (err) {
      stats.pad.failed++;
      log(`${phone.name}: pairing failed`, err.message);
    }
    phones.push(phone);
  }
  return phones;
}

// --- Party: keep switching games ---------------------------------------------------------
function partyStep(clients) {
  const host = clients.find((c) => c.me && c.isHost && c.ws?.readyState === WebSocket.OPEN);
  const room = host?.room;
  if (!room) return;
  if (room.state === 'lobby') {
    for (const c of clients) {
      const p = room.players.find((x) => x.id === c.me);
      if (p && p.role === 'player' && !p.ready && c !== host) c.send(C2S.READY, { ready: true });
    }
    if (VOTE) {
      // Change a few votes (sometimes take one back), then start now and then.
      for (const c of clients) {
        if (Math.random() < 0.4) c.send(C2S.VOTE, Math.random() < 0.15 ? {} : { game: GAME_IDS[Math.floor(Math.random() * GAME_IDS.length)] });
      }
      if (Math.random() < 0.3) host.send(C2S.START);
    } else if (Math.random() < 0.5) host.send(C2S.DRAW);
    else host.send(C2S.START);
  } else if (room.state === 'playing' && host.startedAt && Date.now() - host.startedAt > SWITCH_S * 1000) {
    host.startedAt = 0;
    host.send(C2S.TO_LOBBY);
  }
}

// --- Chaos actions -------------------------------------------------------------------------
async function chaos(clients, code, phones = []) {
  const actions = ['drop', 'drop', 'hostLeave', 'junk', 'overfill'];
  if (phones.length) actions.push('padDrop', 'padJunk');
  if (LOCAL > 1) actions.push('local', 'local');
  const action = actions[Math.floor(Math.random() * actions.length)];
  if (action === 'local') return localChaos(clients, code);
  if (action === 'padDrop' || action === 'padJunk') return padChaos(action, phones);
  const live = clients.filter((c) => c.ws?.readyState === WebSocket.OPEN && c.me);
  if (!live.length) return;

  if (action === 'drop') {
    const c = live[Math.floor(Math.random() * live.length)];
    const { me, token } = c;
    c.drop();
    await sleep(500 + Math.random() * 1500);
    c.expectClose = false;
    await c.connect();
    c.send(C2S.JOIN, { code, name: c.name, token });
    const msg = await c.waitFor((m) => m.t === S2C.JOINED || m.t === S2C.ERROR).catch(() => null);
    if (msg?.t === S2C.JOINED && msg.you.id === me) stats.reconnectsOk++;
    else {
      stats.reconnectsFailed++;
      log(`${c.name}: reconnect failed`, msg?.code ?? 'timeout');
    }
  } else if (action === 'hostLeave') {
    const host = live.find((c) => c.isHost);
    if (!host) return;
    const oldHost = host.me;
    host.send(C2S.LEAVE);
    host.me = null;
    host.playing = false;
    await sleep(300);
    const other = live.find((c) => c !== host);
    if (other && other.room.hostId && other.room.hostId !== oldHost) stats.hostMigrations++;
    else log('host migration not observed');
    // Come back as a fresh player (spectator while the game runs).
    host.send(C2S.JOIN, { code, name: host.name });
    await host.waitFor((m) => m.t === S2C.JOINED || m.t === S2C.ERROR).catch(() => null);
  } else if (action === 'junk') {
    const c = live[Math.floor(Math.random() * live.length)];
    const junk = ['{not json', JSON.stringify({ t: 'hack', v: PROTOCOL_VERSION }), JSON.stringify({ t: 'ready', v: PROTOCOL_VERSION, ready: 'yes' }), JSON.stringify([1, 2, 3])];
    for (const j of junk) c.ws.send(j);
    c.ws.send(new Uint8Array([BIN.INPUT, PROTOCOL_VERSION, 1])); // truncated input
    stats.junkSent += junk.length + 1;
  } else if (action === 'overfill') {
    const extra = new BotClient('intruder');
    await extra.connect();
    extra.send(C2S.JOIN, { code, name: 'Intruder' });
    const msg = await extra.waitFor((m) => m.t === S2C.JOINED || m.t === S2C.ERROR).catch(() => null);
    if (msg?.t === S2C.ERROR && msg.code === ERR.ROOM_FULL) stats.fullRejected++;
    // Got in: leave properly, so no seat is kept for a reconnect that never comes.
    if (msg?.t === S2C.JOINED) extra.send(C2S.LEAVE);
    await sleep(50);
    extra.close();
  }
}

// A phone drops and resumes, or a phone tries what only a player may do.
async function padChaos(action, phones) {
  const live = phones.filter((p) => p.padOk && p.ws?.readyState === WebSocket.OPEN);
  const p = live[Math.floor(Math.random() * live.length)];
  if (!p) {
    // Nothing paired (host left, unpaired): pair a phone again when its laptop is back in the room.
    const idle = phones.find((x) => !x.padOk && x.laptop.me && x.laptop.ws?.readyState === WebSocket.OPEN);
    if (!idle) return;
    idle.drop();
    idle.expectClose = false;
    await idle.connect();
    await pairPhone(idle.laptop, idle).then(() => stats.pad.paired++, () => stats.pad.failed++);
    return;
  }
  if (action === 'padJunk') {
    p.send(C2S.START);
    p.send(C2S.NAME, { name: 'Telefoon' });
    p.ws.send(new Uint8Array([BIN.INPUT, PROTOCOL_VERSION, 0, 0, 0, 0, 0, 0, 0, 0]));
    p.ws.send(new Uint8Array([BIN.PAD_IN, PROTOCOL_VERSION, 1])); // truncated
    stats.junkSent += 4;
    return;
  }
  const { resume } = p;
  p.drop();
  p.padOk = false;
  await sleep(300 + Math.random() * 1200);
  p.expectClose = false;
  await p.connect();
  p.send(C2S.PAD_PAIR, { resume });
  const msg = await p.waitFor((m) => m.t === S2C.PAD_OK || m.t === S2C.ERROR).catch(() => null);
  if (msg?.t === S2C.PAD_OK) {
    p.padOk = true;
    stats.pad.resumed++;
  } else {
    // Allowed when the laptop's player left meanwhile (host leave): the pairing is gone.
    stats.pad.resumeFailed++;
    log(`${p.name}: resume failed`, msg?.code ?? 'timeout');
  }
}

// --- Main ------------------------------------------------------------------------------------
log(`botclients → ${URL_} | ${ROOMS} room(s) × ${CLIENTS} clients | game=${PARTY ? 'party' : GAME} | ${DURATION_S}s${CHAOS ? ' | CHAOS' : ''}`);
const statsTimer = setInterval(() => {
  log(`snapshots=${stats.snapshots} json=${stats.jsonMsgs} kB=${Math.round(stats.bytes / 1024)} reconnects=${stats.reconnectsOk}/${stats.reconnectsOk + stats.reconnectsFailed}`);
}, 5000);

const all = (await Promise.all(Array.from({ length: ROOMS }, (_, i) => runRoom(i)))).flat();
clearInterval(statsTimer);

const withSnaps = all.filter((c) => c.snapshots > 0);
const rtts = all.map((c) => c.rtt).filter(Boolean);
const summary = {
  clients: all.length,
  clientsWithSnapshots: withSnaps.length,
  snapshotsPerClientPerSec: +(stats.snapshots / all.length / DURATION_S).toFixed(1),
  maxSnapshotGapMs: Math.max(0, ...all.map((c) => c.maxGapMs)),
  avgRttMs: rtts.length ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null,
  kBPerClientPerSec: +(stats.bytes / 1024 / all.length / DURATION_S).toFixed(2),
  ...(CHAOS && {
    reconnectsOk: stats.reconnectsOk,
    reconnectsFailed: stats.reconnectsFailed,
    hostMigrations: stats.hostMigrations,
    junkMessagesSent: stats.junkSent,
    overfillRejected: stats.fullRejected,
  }),
  ...(PARTY && { partyGames: stats.partyGames }),
  ...(PAD && { pad: stats.pad }),
  ...(LOCAL > 1 && { local: stats.local }),
  snapshotBytes: stats.snapBytes.n ? {
    avg: +(stats.snapBytes.total / stats.snapBytes.n).toFixed(1), min: stats.snapBytes.min, max: stats.snapBytes.max,
    common: [...stats.snapBytes.sizes].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([len, n]) => `${len}B×${n}`),
  } : null,
  unexpectedCloses: stats.unexpectedCloses,
  serverErrors: stats.errors,
};
console.log('\nResultaat:', JSON.stringify(summary, null, 2));
for (const c of all) c.close();

const padOk = !PAD || (stats.pad.paired > 0 && stats.pad.out > 0 && stats.pad.failed === 0);
const localOk = LOCAL === 1 || (stats.local.added > 0 && stats.local.failed === 0);
const ok = !JOIN_CODE ? withSnaps.length > 0 && stats.reconnectsFailed === 0 && stats.unexpectedCloses === 0 && padOk && localOk : true;
setTimeout(() => process.exit(ok ? 0 : 1), 300);
