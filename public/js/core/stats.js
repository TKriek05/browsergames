// Anonymous statistics via the self-hosted, cookieless Umami (only loaded when
// the server is configured for it, see server/http.js umamiTag). Every call is
// a no-op without window.umami and never throws.
//
// Privacy: only the fields listed in EVENTS leave the page, and only as values
// from a fixed list (catalog ids, error codes), small whole numbers or yes/no.
// Never names, room codes, session tokens, chat or game content. Everything
// about a room comes from the host only, so it counts once; reconnect, fout
// and apparaat are about this one page. What it means: docs/statistieken.md.
//
// Page views are virtual and sent from here only (the script tag has
// data-auto-track="false"): '/' once per page load, '/lobby' and '/spel/<id>'
// by the host. The real URL (?room=<code>) is never sent, and nothing else
// counts a page view, so nothing counts twice.
import { CATALOG, getGame } from '../../../shared/catalog.js';
import { ERR } from '../../../shared/messages.js';
import { PARTY_MODES, TOURNAMENT_ORDERS, TOURNAMENT_LENGTHS, votesPick, drawsPick } from '../../../shared/party.js';
import { settingVisible } from '../../../shared/settings.js';

// Settings worth counting: the track, map or arena, and the variant of a game.
const MAP_KEYS = ['track', 'map', 'arena', 'stage', 'course', 'landscape', 'islands'];
const VARIANT_KEYS = ['mode'];
const optionValues = (keys) => new Set(Object.values(CATALOG)
  .flatMap((g) => g.settings.filter((s) => keys.includes(s.key)))
  .flatMap((s) => s.options.map((o) => o.value)));

const MAX_COUNT = 16;
const MAX_SECONDS = 6 * 60 * 60;
const oneOf = (values) => {
  const set = new Set(values);
  return (v) => (set.has(v) ? v : undefined);
};
const upTo = (max) => (v) => (Number.isInteger(v) && v >= 0 && v <= max ? v : undefined);
const count = upTo(MAX_COUNT);
const yesno = (v) => (typeof v === 'boolean' ? (v ? 'ja' : 'nee') : undefined);
const seconds = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(MAX_SECONDS, Math.round(v)) : undefined);
const game = oneOf(Object.keys(CATALOG));
const naam = oneOf(Object.values(CATALOG).map((g) => g.title));
const mode = oneOf(PARTY_MODES);

// Event → field → check (returns the value to send, or undefined to drop it).
const EVENTS = {
  lobby: { players: count, bots: count, kijkers: count },
  party_mode: { mode, order: oneOf(TOURNAMENT_ORDERS), lengte: oneOf(TOURNAMENT_LENGTHS), pool: upTo(Object.keys(CATALOG).length) },
  game_gekozen: { game, via: oneOf(['host', 'stemmen', 'willekeurig']) },
  game_start: {
    game, naam, players: count, bots: count, mode,
    kaart: oneOf(optionValues(MAP_KEYS)), variant: oneOf(optionValues(VARIANT_KEYS)),
    telefoon: yesno, telefoons: count, lokaal: count,
  },
  game_end: { game, naam, players: count, mode, duur: seconds, afgemaakt: yesno },
  pad_koppelen: { telefoons: count },
  pad_ontkoppelen: { telefoons: count },
  reconnect: { fase: oneOf(['lobby', 'spel']), game },
  fout: { code: oneOf([...Object.values(ERR), 'GEEN_VERBINDING', 'SPEL_GESTOPT']) },
  apparaat: { touch: yesno, scherm: oneOf(['klein', 'middel', 'groot']) },
};

// Only the allowed fields of a known event, checked. null = unknown event.
export function payload(name, data) {
  const fields = Object.hasOwn(EVENTS, name) ? EVENTS[name] : null;
  if (!fields) return null;
  const out = {};
  for (const [key, check] of Object.entries(fields)) {
    const value = check(data?.[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// Hand something to Umami. The tracker is a deferred script and may come
// after this module: until it has loaded, a few sends wait for it (only when
// its script tag is on the page, i.e. the server is configured for Umami).
const MAX_WAITING = 20;
let waiting = null; // [fn] until the tracker script loads
let blocked = false; // the script failed to load (adblocker, offline)
function send(fn) {
  const umami = globalThis.umami;
  if (typeof umami?.track === 'function') {
    fn(umami);
    return true;
  }
  const script = globalThis.document?.querySelector?.('script[data-website-id]');
  if (!script || blocked || umami !== undefined) return false;
  if (!waiting) {
    const list = [];
    waiting = list;
    script.addEventListener('load', () => {
      if (waiting === list) waiting = null;
      for (const f of list.splice(0)) {
        try {
          if (typeof globalThis.umami?.track === 'function') f(globalThis.umami);
        } catch {
          // statistics never break the page
        }
      }
    }, { once: true });
    script.addEventListener('error', () => {
      blocked = true;
      if (waiting === list) waiting = null;
      list.length = 0;
    }, { once: true });
  }
  if (waiting.length >= MAX_WAITING) return false;
  waiting.push(fn);
  return true;
}

// Send one event. Returns true when it was handed to Umami (or waits for it).
export function track(name, data) {
  try {
    const body = payload(name, data);
    if (!body) return false;
    return send((umami) => umami.track(name, body));
  } catch {
    return false;
  }
}

// --- Virtual page views ---------------------------------------------------------
// 'start' (the arcade itself), 'lobby' or a catalog id. Fixed paths and titles
// only: never the real URL, a room code or a name.
export const SITE_TITLE = "Timon's Arcade";
export function page(id) {
  if (id === 'start') return { url: '/', title: SITE_TITLE };
  if (id === 'lobby') return { url: '/lobby', title: `Lobby - ${SITE_TITLE}` };
  const g = typeof id === 'string' && Object.hasOwn(CATALOG, id) ? CATALOG[id] : null;
  return g ? { url: `/spel/${g.id}`, title: g.title } : null;
}

// Only the referring site (origin), and only another one: never its path or query.
function referrer(id) {
  try {
    if (id !== 'start' || !globalThis.document?.referrer) return '';
    const ref = new URL(globalThis.document.referrer);
    return ref.origin === globalThis.location?.origin || !/^https?:$/.test(ref.protocol) ? '' : ref.origin;
  } catch {
    return '';
  }
}

// Send one page view. Of the tracker's own fields only the anonymous basics
// are kept; url, title and referrer are ours.
export function pageview(id) {
  try {
    const p = page(id);
    if (!p) return false;
    const ref = referrer(id);
    return send((umami) => umami.track((props) => ({
      website: props?.website,
      hostname: props?.hostname,
      screen: props?.screen,
      language: props?.language,
      url: p.url,
      title: p.title,
      referrer: ref,
    })));
  } catch {
    return false;
  }
}

// Once per page load (hub.js at boot).
let startSent = false;
export function pageLoaded() {
  if (!startSent) startSent = pageview('start');
}

// --- The room, told by the host (hooks for hub.js) --------------------------------
// The lobby, party mode and chosen game are sent once they stay the same for a
// moment (or the game starts), so filling a lobby or clicking around counts once.
export const SETTLE_MS = 5000;

let code = null; // only to notice another room; never sent
let running = null; // { game, players, at } of the game this page saw start
let phones = 0;
let draws = 0;
let picked = null; // { game, via } of the last game choice
let lobbySeen = false; // the /lobby page view of this room (sent or, for a guest, skipped)
let sent = {}; // event → JSON of what was last sent (or seen, when not the host)
let timer = 0;

function seats(room) {
  const n = { players: 0, bots: 0, kijkers: 0 };
  for (const p of room?.players ?? []) {
    if (p.bot) n.bots++;
    else if (p.role === 'player') n.players++;
    else n.kijkers++;
  }
  return n;
}

function partyInfo(party) {
  const tournament = party?.mode === 'tournament';
  return {
    mode: party?.mode,
    order: tournament ? party.order : undefined,
    lengte: tournament ? party.length : undefined,
    pool: drawsPick(party) ? party.pool?.length : undefined,
  };
}

// Send what changed in the lobby; only remember it when someone else is host.
function flush(session) {
  clearTimeout(timer);
  timer = 0;
  const room = session?.room;
  if (!room || room.code !== code) return;
  if (!lobbySeen) {
    lobbySeen = true;
    if (session.isHost) pageview('lobby');
  }
  const now = { lobby: seats(room), party_mode: partyInfo(room.party), game_gekozen: picked };
  for (const [name, data] of Object.entries(now)) {
    if (!data) continue;
    const json = JSON.stringify(data);
    if (json === sent[name]) continue;
    sent[name] = json;
    if (session.isHost) track(name, data);
  }
}

function newRoom(room) {
  clearTimeout(timer);
  timer = 0;
  code = room?.code ?? null;
  running = null;
  phones = room?.phones ?? 0;
  draws = room?.party?.draws ?? 0;
  picked = null;
  lobbySeen = false;
  sent = {};
}

// Every room update. A reload starts from nothing: the lobby and party mode
// are then sent again.
export function roomChanged(session, prev) {
  try {
    const room = session?.room;
    if (!room) return;
    const fresh = room.code !== code;
    if (fresh) newRoom(room);
    // Back in the lobby without S2C.END (missed while reconnecting): forget the
    // game, or it would block the next game_start and give a wrong game_end.
    if (room.state !== 'playing') running = null;

    const n = room.phones ?? 0;
    if (n !== phones && session.isHost) track(n > phones ? 'pad_koppelen' : 'pad_ontkoppelen', { telefoons: n });
    phones = n;

    const drawn = (room.party?.draws ?? 0) > draws;
    draws = room.party?.draws ?? 0;
    if (!fresh && prev && prev.game !== room.game) {
      picked = { game: room.game, via: drawn ? 'willekeurig' : votesPick(room.party) ? 'stemmen' : 'host' };
    }

    if (!session.isHost) return flush(session);
    clearTimeout(timer);
    timer = room.state === 'lobby' ? setTimeout(() => {
      try {
        flush(session);
      } catch {
        // statistics never break the page
      }
    }, SETTLE_MS) : 0;
  } catch {
    // statistics never break the page
  }
}

// The track or map and the variant, as far as they matter in this game.
function gameSettings(id, settings) {
  const pick = (keys) => {
    const s = getGame(id)?.settings.find((x) => keys.includes(x.key) && settingVisible(x, settings));
    return s?.options.some((o) => o.value === settings?.[s.key]) ? settings[s.key] : undefined;
  };
  return { kaart: pick(MAP_KEYS), variant: pick(VARIANT_KEYS) };
}

// A game started (S2C.START). Not after a (re)join into a running game: then
// JOINED already said 'playing', while a fresh start arrives before the room
// update that says so.
export function gameStarted(session, start) {
  try {
    const room = session?.room;
    if (!session?.isHost || running || room?.state === 'playing') return;
    flush(session); // first the lobby, then the start: the order of the funnel
    const { players, bots } = seats(room);
    const id = start?.game;
    running = { game: id, players, mode: room?.party?.mode, at: performance.now() };
    pageview(id);
    track('game_start', {
      game: id, naam: getGame(id)?.title, players, bots, mode: room?.party?.mode,
      ...gameSettings(start?.game, start?.settings),
      telefoon: phones > 0, telefoons: phones,
      lokaal: 1 + (room?.players ?? []).filter((p) => p.group === session.me).length,
    });
  } catch {
    running = null;
  }
}

// A game ended (S2C.END). afgemaakt = played to the end, not stopped by the host.
export function gameEnded(session, end) {
  try {
    const was = running;
    running = null;
    if (!was || !session?.isHost) return;
    track('game_end', {
      game: was.game,
      naam: getGame(was.game)?.title,
      players: was.players,
      mode: was.mode,
      duur: (performance.now() - was.at) / 1000,
      afgemaakt: end?.reason === 'finished',
    });
    if (end?.reason === 'error') track('fout', { code: 'SPEL_GESTOPT' });
  } catch {
    running = null;
  }
}

// --- This page only (every player tells it about itself) -----------------------------
const MAX_ERRORS = 20; // per page load: a loop of errors must not flood Umami
let errors = 0;

// Codes that are not on the list are not sent at all.
export function failed(errorCode) {
  if (errors < MAX_ERRORS && payload('fout', { code: errorCode }).code && track('fout', { code: errorCode })) errors++;
}

export function reconnected(session) {
  const room = session?.room;
  if (room) track('reconnect', { fase: room.state === 'playing' ? 'spel' : 'lobby', game: room.game });
}

// Once per page load, when joining the first room. longSide = the longest
// side of the screen in CSS px; only the rough class is sent.
let deviceSent = false;
export function device(touch, longSide) {
  if (deviceSent || !(longSide > 0)) return;
  deviceSent = track('apparaat', { touch: !!touch, scherm: longSide < 1000 ? 'klein' : longSide < 1600 ? 'middel' : 'groot' });
}
