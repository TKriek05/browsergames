// Phone controller page (/pad): pairs with a one-time token from the QR code
// on the laptop and then only sends buttons. It never sees the game itself:
// the server sends just game id, phase, own name and colour.
// See docs/plan-telefooncontroller.md.
import { C2S, S2C, ERR, ERROR_TEXT } from '../../shared/messages.js';
import { getGame } from '../../shared/catalog.js';
import { getControls, keycaps } from '../../shared/controls.js';
import { phonePad } from '../../shared/pads.js';
import { Net } from './core/net.js';
import { h, clear, confirmDialog, prefersReducedMotion } from './core/ui.js';
import { session as store } from './core/storage.js';
import { createTouchControls } from './core/touch.js';
import { createPadSender } from './pad-sender.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
const RESUME_KEY = 'padResume';
const END_TEXT = {
  unpaired: 'Je scherm heeft de telefoon ontkoppeld.',
  replaced: 'Er is een andere telefoon gekoppeld aan deze speler.',
  stopped: 'Je bent gestopt met de telefoon als controller.',
  left: 'Je speler zit niet meer in de kamer.',
  closed: 'De kamer is gesloten.',
  timeout: 'De telefoon was te lang weg.',
};

const root = document.getElementById('pad');
const reducedMotion = prefersReducedMotion();

// The token only lives in the fragment (never sent to the server by the
// browser); take it out of the address bar right away.
let token = TOKEN_RE.test(location.hash.slice(1)) ? location.hash.slice(1) : null;
if (location.hash) history.replaceState(null, '', location.pathname);

const net = new Net();
const sender = createPadSender(net);
let info = null; // { game, phase: 'lobby' | 'playing' | 'watching', name, color }
let controls = null;
let ended = false;
let lost = false;

function pairRequest() {
  const resume = store.get(RESUME_KEY, null);
  if (token) {
    net.send(C2S.PAD_PAIR, { token });
    token = null; // used up, whatever the answer
  } else if (typeof resume === 'string') {
    net.send(C2S.PAD_PAIR, { resume });
  } else {
    stop('Geen koppelcode', 'Open de controller door de QR-code op je scherm te scannen (knop 📱 Telefoon als controller).');
  }
}

net.on('welcome', () => pairRequest());
net.on(S2C.PAD_OK, (msg) => {
  if (msg.resume) store.set(RESUME_KEY, msg.resume);
  lost = false;
  setInfo(msg);
});
net.on(S2C.PAD_INFO, (msg) => setInfo(msg));
net.on(S2C.PAD_END, ({ reason }) => stop('Gestopt', END_TEXT[reason] ?? 'De koppeling is beëindigd.'));
net.on(S2C.ERROR, ({ code }) => {
  if (code === ERR.PAD_EXPIRED || code === ERR.JOIN_LIMITED || code === ERR.VERSION_MISMATCH) {
    // A wait (wrong codes from this address) is no reason to forget the pairing.
    const keepResume = code === ERR.JOIN_LIMITED;
    stop('Koppelen lukt niet', `${ERROR_TEXT[code]} ${code === ERR.PAD_EXPIRED ? '' : 'Scan daarna de QR-code opnieuw.'}`.trim(), keepResume);
  }
});
net.on('status', ({ status }) => {
  if (ended) return;
  if (status === 'reconnecting') {
    lost = true;
    sender.stop();
    render();
  } else if (status === 'failed') {
    stop('Geen verbinding', 'De verbinding met de arcade is weg. Scan de QR-code op je scherm opnieuw.');
  }
});
net.on('rtt', (rtt) => {
  const dot = root.querySelector('.pad__rtt');
  if (dot) dot.dataset.quality = rtt < 80 ? 'good' : rtt < 180 ? 'ok' : 'bad';
});

function setInfo(msg) {
  const next = { game: msg.game, phase: msg.phase, name: msg.name, color: msg.color };
  const same = info && info.game === next.game && info.phase === next.phase;
  info = next;
  if (same && controls) return renderHead(); // keep the stick and buttons as they are
  render();
}

function stop(title, text, keepResume = false) {
  if (ended) return;
  ended = true;
  sender.stop();
  if (!keepResume) store.remove(RESUME_KEY);
  net.close();
  releaseWakeLock();
  destroyControls();
  clear(root);
  root.dataset.screen = 'stopped';
  root.append(h('section', { class: 'pad__stopped' },
    h('h1', { class: 'pad__title' }, title),
    h('p', {}, text),
    h('p', { class: 'muted small' }, 'Je kunt dit tabblad sluiten.')));
}

function destroyControls() {
  controls?.destroy();
  controls = null;
}

function renderHead() {
  const head = root.querySelector('.pad__head');
  if (head) head.replaceWith(buildHead());
}

function buildHead() {
  return h('header', { class: 'pad__head' },
    h('span', { class: 'pad__chip', 'data-color': String(info?.color ?? 0), 'aria-hidden': 'true' }),
    h('span', { class: 'pad__name' }, info?.name ?? ''),
    h('span', { class: 'pad__rtt', title: 'Verbinding', 'aria-hidden': 'true' }),
    h('span', { class: 'pad__spacer' }),
    document.fullscreenEnabled ? h('button', { class: 'btn btn--small', type: 'button', 'aria-label': 'Volledig scherm', title: 'Volledig scherm', onclick: fullscreen }, '⛶') : null,
    h('button', { class: 'btn btn--small', type: 'button', onclick: askStop }, 'Stoppen'));
}

function render() {
  if (ended) return;
  destroyControls();
  clear(root);
  const game = info ? getGame(info.game) : null;
  const pad = info ? phonePad(info.game) : null;
  root.append(buildHead());
  let screen;
  if (!info) {
    screen = 'pairing';
    root.append(h('p', { class: 'pad__message' }, 'Koppelen…'));
  } else if (lost) {
    screen = 'waiting';
    root.append(h('p', { class: 'pad__message' }, 'Verbinding kwijt. Opnieuw verbinden…'));
  } else if (info.phase === 'watching') {
    screen = 'watching';
    root.append(h('div', { class: 'pad__message' },
      h('p', { class: 'pad__big' }, 'Je kijkt mee: kijk naar het scherm'),
      h('p', { class: 'muted' }, game?.title ?? ''),
      h('p', { class: 'muted small' }, 'Doe je het volgende potje mee, dan verschijnen hier je knoppen.')));
  } else if (info.phase !== 'playing') {
    screen = 'lobby';
    root.append(h('div', { class: 'pad__message' },
      h('p', { class: 'pad__big' }, 'In de lobby: kijk naar het scherm'),
      h('p', { class: 'muted' }, game ? `Volgende game: ${game.title}.` : ''),
      h('p', { class: 'muted small' }, 'Zodra het spel begint, verschijnen hier je knoppen.')));
  } else if (!pad) {
    screen = 'screen-only';
    root.append(h('div', { class: 'pad__message' },
      h('p', { class: 'pad__big' }, 'Dit spel speel je op het scherm'),
      h('p', { class: 'muted' }, game?.title ?? '')));
  } else {
    screen = 'pad';
    const area = h('div', { class: 'pad__area', 'data-color': String(info.color) });
    root.append(area, h('p', { class: 'pad__rotate' }, 'Draai je telefoon voor twee duimen'), explain(info.game));
    controls = createTouchControls(area, sender, { buttons: pad.buttons, stickRadius: 64, onPress: buzz });
    sender.start();
  }
  if (screen !== 'pad') sender.stop();
  root.dataset.screen = screen;
}

// The touch rows of the game's controls list, under "Uitleg".
function explain(gameId) {
  const groups = (getControls(gameId)?.groups ?? []).filter((g) => g.device === 'touch');
  const rows = groups.flatMap((g) => g.rows);
  if (!rows.length) return null;
  return h('details', { class: 'pad__explain' },
    h('summary', {}, 'Uitleg'),
    h('ul', {}, ...rows.map((r) => h('li', {},
      h('strong', {}, r.keys.map((k) => keycaps(k).join(' ')).join(' of ')), ` ${r.text}`))));
}

function buzz() {
  if (!reducedMotion) navigator.vibrate?.(10); // iOS Safari has no vibrate: skipped
}

async function askStop() {
  if (await confirmDialog('Stoppen met de telefoon?', 'Je speelt daarna weer met het toetsenbord op het scherm.', 'Stoppen')) {
    net.send(C2S.PAD_LEAVE);
    stop('Gestopt', END_TEXT.stopped);
  }
}

function fullscreen() {
  const el = document.documentElement;
  const p = document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.({ navigationUI: 'hide' });
  Promise.resolve(p)
    .then(() => document.fullscreenElement && screen.orientation?.lock?.('landscape'))
    .catch(() => {}); // not allowed here (iOS): fine
}

// --- Keep the screen on (https only; quietly skipped elsewhere) --------------
let wakeLock = null;
let wantWake = false;
async function requestWakeLock() {
  if (!wantWake || wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch {
    wakeLock = null;
  }
}
function releaseWakeLock() {
  wantWake = false;
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}
window.addEventListener('pointerdown', () => {
  if (ended || wantWake) return;
  wantWake = true;
  requestWakeLock();
}, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    requestWakeLock();
    if (root.dataset.screen === 'pad') sender.start();
  } else {
    sender.stop(); // never leave a button held while the phone is away
  }
});

net.connect();
