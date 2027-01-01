// Phone controller page (/pad): pairs with a one-time token from the QR code
// on the laptop and then only sends buttons. It never sees the game itself:
// the server sends just game id, phase, own name and colour.
// See docs/plan-telefooncontroller.md.
import { C2S, S2C, ERR, ERROR_TEXT, BTN } from '../../shared/messages.js';
import { getGame } from '../../shared/catalog.js';
import { getControls, keycaps } from '../../shared/controls.js';
import { phonePad } from '../../shared/pads.js';
import { Net } from './core/net.js';
import { h, clear, confirmDialog, prefersReducedMotion } from './core/ui.js';
import { session as store, local } from './core/storage.js';
import { createPadControls, PAD_SPEEDS } from './pad-controls.js';
import { createPadSender } from './pad-sender.js';
import { createPadRemote } from './pad-remote.js';
import { PAD_SIZES } from './pad-layout.js';
import { icon } from './core/icons.js';
import { dotText } from './core/dots.js';
import { initial } from './lobby-bits.js';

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

// What the phone does, per kind of game (shown under "Uitleg").
const MODE_TEXT = {
  stick: 'Duim links: lopen of sturen. Knoppen rechts: de grootste is de hoofdactie.',
  twin: 'Duim links: lopen. Rechts slepen: kijken of richten (ook vanaf de vuurknop).',
  pointer: 'Je telefoon is een touchpad: sleep om het pijltje op het scherm te bewegen, tik om te klikken. Houd de knop rechts vast en sleep om iets te verslepen.',
  buttons: 'Kies je antwoord met de grote knoppen. De vraag staat op het scherm.',
};
const SETTINGS_KEY = 'padSettings';

const root = document.getElementById('pad');
const settings = loadSettings();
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
    stop('Geen koppelcode', 'Open de controller door de QR-code op je scherm te scannen (knop ‘Telefoon als controller’ in de lobby).');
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
  const remote = root.querySelector('.remote') !== null;
  // The remote screen names the player and wears its colour: draw it again.
  const look = !remote || (info.name === next.name && info.color === next.color);
  // Another game picked in the lobby: only the "next game" line changes, the
  // remote (and a finger on it, and the settings) stay.
  if (remote && look && info.phase === 'lobby' && next.phase === 'lobby' && info.game !== next.game) {
    info = next;
    const line = root.querySelector('.pad__next');
    if (line) line.textContent = nextText(getGame(next.game));
    return;
  }
  const same = info && info.game === next.game && info.phase === next.phase && look;
  info = next;
  if (same && controls) return renderHead(); // keep the stick and buttons as they are
  closeSettings(); // another game or phase: the help would be about the wrong thing
  render();
}

function stop(title, text, keepResume = false) {
  if (ended) return;
  ended = true;
  closeSettings();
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

const nextText = (game) => (game ? ` · Volgend spel: ${game.title}` : '');

// Lobby: the phone is a remote control for the screen (pad-remote.js).
function remoteScreen(game) {
  const ticket = h('p', { class: 'pad__regel' },
    h('strong', {}, `Gekoppeld met ${info?.name ?? ''}`),
    h('span', { class: 'pad__next' }, nextText(game)));
  const help = h('p', { class: 'small pad__uitleg pad__regel' }, 'Kijk naar het scherm. Met het kruis kies je, OK drukt op de knop. Zodra het spel begint, verschijnen hier je spelknoppen.');
  const area = h('div', { class: 'pad__area pad__area--remote', 'data-color': String(info.color) });
  root.append(ticket, area, help);
  sender.start();
  controls = createPadRemote(area, sender, { hand: settings.hand, onPress: buzz });
}

function renderHead() {
  const head = root.querySelector('.pad__head');
  if (head) head.replaceWith(buildHead());
}

function buildHead() {
  const game = info ? getGame(info.game) : null;
  return h('header', { class: 'pad__head' },
    info ? h('span', { class: 'pad__chip', 'data-color': String(info.color ?? 0), 'aria-hidden': 'true' }, initial(info.name)) : null,
    h('span', { class: 'pad__who' },
      h('span', { class: 'pad__name' }, info?.name ?? ''),
      game && info?.phase === 'playing' ? h('span', { class: 'pad__game' }, game.title) : null),
    h('span', { class: 'pad__rtt', title: 'Verbinding', 'aria-hidden': 'true' }),
    h('span', { class: 'pad__spacer' }),
    info && info.phase !== 'watching' ? h('button', { class: 'btn btn--small', type: 'button', 'aria-label': 'Instellingen en uitleg', title: 'Instellingen en uitleg', onclick: openSettings }, icon('instellingen')) : null,
    document.fullscreenEnabled ? h('button', { class: 'btn btn--small', type: 'button', 'aria-label': 'Volledig scherm', title: 'Volledig scherm', onclick: fullscreen }, icon('volscherm')) : null,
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
    root.append(pairedTicket(game, 'Je kijkt mee: kijk naar het scherm', 'Doe je het volgende potje mee, dan verschijnen hier je knoppen.'));
  } else if (info.phase !== 'playing') {
    screen = 'lobby';
    remoteScreen(game);
  } else if (!pad) {
    screen = 'screen-only';
    root.append(pairedTicket(game, 'Dit spel speel je op het scherm', ''));
  } else {
    screen = 'pad';
    const area = h('div', { class: 'pad__area', 'data-color': String(info.color) });
    root.append(h('p', { class: 'pad__rotate' }, pad.mode === 'buttons' ? '' : 'Draai je telefoon: liggend heb je twee duimen'), area);
    sender.start();
    controls = createPadControls(area, pad, sender, { hand: settings.hand, size: settings.size, speed: settings.speed, onPress: buzz });
  }
  if (screen !== 'pad' && screen !== 'lobby') sender.stop();
  root.dataset.screen = screen;
}

// The pairing ticket between games: who this phone belongs to, what is next
// and what the phone does. Never game content.
function pairedTicket(game, big, text) {
  return h('section', { class: 'pad__message pad__kaartje kaartje papier', 'aria-label': 'Koppeling' },
    h('div', { class: 'kaartje__strook' }, dotText('Pad', { vertical: true })),
    h('div', { class: 'kaartje__lijf' },
      h('p', { class: 'pad__gekoppeld' }, `Gekoppeld met ${info?.name ?? ''}`),
      h('p', { class: 'pad__big' }, big),
      game ? h('p', { class: 'pad__volgend' }, info?.phase === 'playing' ? game.title : `Volgend spel: ${game.title}`) : null,
      text ? h('p', { class: 'small pad__uitleg' }, text) : null));
}

// Settings (left-handed, button size) and help, in a small dialog.
function loadSettings() {
  const v = local.get(SETTINGS_KEY, null);
  return {
    hand: v?.hand === 'left' ? 'left' : 'right',
    size: Object.hasOwn(PAD_SIZES, v?.size) ? v.size : 'M',
    speed: Object.hasOwn(PAD_SPEEDS, v?.speed) ? v.speed : 'M',
  };
}

function saveSettings() {
  local.set(SETTINGS_KEY, { hand: settings.hand, size: settings.size, speed: settings.speed });
}

function choice(name, value, options, onPick) {
  return h('fieldset', { class: 'pad__choice' },
    h('legend', {}, name),
    ...options.map(([v, label]) => h('button', {
      type: 'button', class: 'btn btn--small', 'aria-pressed': String(v === value),
      onclick: (e) => {
        for (const b of e.currentTarget.parentElement.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
        onPick(v);
      },
    }, label)));
}

const REMOTE_TEXT = 'In de lobby is je telefoon een afstandsbediening: het kruis verplaatst de keuze op het scherm, OK drukt op de knop, Terug gaat terug en Menu springt naar de hoofdknop. Spelers weghalen, de kamer verlaten en koppelen kan alleen op het scherm zelf.';

function openSettings() {
  const pad = info?.phase === 'playing' ? phonePad(info.game) : null;
  closeSettings();
  const dialog = h('dialog', { class: 'pad__settings papier', 'aria-label': 'Instellingen en uitleg' },
    h('h2', {}, 'Instellingen'),
    choice('Hand', settings.hand, [['right', 'Rechtshandig'], ['left', 'Linkshandig']], (v) => { settings.hand = v; }),
    choice('Knoppen', settings.size, [['S', 'Klein'], ['M', 'Normaal'], ['L', 'Groot']], (v) => { settings.size = v; }),
    choice('Pijltje en kijken', settings.speed, [['S', 'Rustig'], ['M', 'Normaal'], ['L', 'Snel']], (v) => { settings.speed = v; }),
    pad ? h('p', { class: 'muted small' }, MODE_TEXT[pad.mode]) : h('p', { class: 'muted small' }, REMOTE_TEXT),
    pad ? explain(info?.game, pad) : null, // in the lobby the phone is a remote, not the next game's controls
    h('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Klaar'));
  dialog.addEventListener('close', () => {
    saveSettings();
    dialog.remove();
    if (settingsDialog === dialog) settingsDialog = null;
    if (ended) return;
    if (root.dataset.screen === 'pad' || root.dataset.screen === 'lobby') render(); // re-place the buttons
  });
  document.body.append(dialog);
  settingsDialog = dialog;
  dialog.showModal();
}

// The settings dialog hangs on <body>, outside the page root: close it
// whenever the page changes underneath (stopped, other game or phase).
let settingsDialog = null;
function closeSettings() {
  if (settingsDialog?.open) settingsDialog.close();
  settingsDialog?.remove();
  settingsDialog = null;
}

// What each button does. Stick games: the touch rows of the game's controls
// list (the same buttons, shared/pads.js). Trackpad and answer games: from
// the PADS entry itself (the game's own touch help is about its screen).
function explain(gameId, pad) {
  let rows = [];
  if (pad?.mode === 'pointer') {
    rows = pad.buttons.map((b) => (b.bit === BTN.A
      ? [b.label, 'klikken; vasthouden en op het touchpad slepen = slepen of richten']
      : [b.label, 'rechtermuisknop (of lang drukken op het touchpad)']));
  } else if (pad?.mode === 'buttons') {
    rows = [[pad.buttons.map((b) => b.label).join(' '), 'kies dat antwoord']];
  } else {
    const groups = (getControls(gameId)?.groups ?? []).filter((g) => g.device === 'touch');
    rows = groups.flatMap((g) => g.rows).map((r) => [r.keys.map((k) => keycaps(k).join(' ')).join(' of '), r.text]);
  }
  if (!rows.length) return null;
  return h('details', { class: 'pad__explain' },
    h('summary', {}, 'Wat doet welke knop?'),
    h('ul', {}, ...rows.map(([keys, text]) => h('li', {}, h('strong', {}, keys), ` ${text}`))));
}

// Haptics where the phone can (Android; iOS Safari has no vibrate).
function buzz(kind) {
  if (reducedMotion) return;
  navigator.vibrate?.(kind === 'long' ? 25 : kind === 'main' ? 14 : 10);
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
    if (root.dataset.screen === 'pad' || root.dataset.screen === 'lobby') sender.start();
  } else {
    sender.stop(); // never leave a button held while the phone is away
  }
});

net.connect();

// No pinch zoom or double-tap zoom on iOS (the viewport meta is not enough there).
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
