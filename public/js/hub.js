// App entry: the hub (game cards, nickname, join by code) and the switching
// between hub, lobby, game and message views. One page, one WebSocket.
import { ROOM_CODE_PATTERN, ROOM_CODE_ALPHABET, NAME_MAX_LENGTH } from '../../shared/constants.js';
import { ERR, ERROR_TEXT, CLOSE } from '../../shared/messages.js';
import { getGame } from '../../shared/catalog.js';
import { PAD_MODE } from '../../shared/binary.js';
import { sanitizeName } from '../../shared/names.js';
import { Session } from './core/session.js';
import { GameHost, loadGameModule } from './core/gamehost.js';
import { h, $, clear, toast, dialog } from './core/ui.js';
import { local } from './core/storage.js';
import * as sfx from './core/audio.js';
import { dotText } from './core/dots.js';
import { icon } from './core/icons.js';
import { renderRack } from './hub-rack.js';
import { Lobby } from './lobby.js';
import { isTouchDevice } from './core/input.js';
import * as stats from './core/stats.js';
import { gamepads } from './core/gamepad.js';
import { createGamepadNav } from './gamepad-nav.js';
import { LocalParty } from './local-party.js';
import { SplitHost } from './split-host.js';
import { GameStage } from './game-stage.js';
import { padLinkFor } from './pad-link.js';
import { newRoomChoice, NEW_ROOM_LABEL } from './error-actions.js';
import { initTv, isTv, setTv, setTvRoom, isTvRoom, markFocus, hideChip } from './tv-mode.js';

const TV_NAME = 'Tv'; // the player of "Speel op dit scherm" (renamed later from the phone)
const REMOTE_SETTLE_MS = 800; // after a game: the phone may still send game input this long
const REMOTE_QUIET_MS = 600; // ... and counts as remote only after this long without a press
const START_GATE_MS = 5000; // no remote while a started game loads

const session = new Session();
const party = new LocalParty(session); // splitscreen: the other players on this screen
// 'Speel mee' for a guest while every seat is taken by people.
party.onGuestError = (guest, msg) => {
  if (msg.code === ERR.NO_SEAT) toast(`${guest.myPlayer?.name ?? 'Speler'}: ${ERROR_TEXT[msg.code]}`, { type: 'error' });
};
const views = {
  hub: $('#view-hub'),
  lobby: $('#view-lobby'),
  game: $('#view-game'),
  message: $('#view-message'),
};
const lobby = new Lobby(views.lobby, session, { onLeave: leaveRoom, party });
const gameHost = new GameHost(views.game, session, { onLeave: leaveRoom });
const splitHost = new SplitHost(views.game, party, { onLeave: leaveRoom, overlay: $('#conn-overlay') });
const stage = new GameStage({
  session, party, gameHost, splitHost,
  view: {
    isOpen: () => current === 'game',
    open: () => show('game', { focus: false }),
    wait: () => views.game.replaceChildren(h('p', { class: 'game__wait', role: 'status' }, 'De spelers op dit scherm komen terug…')),
  },
});
const overlay = $('#conn-overlay');
let current = 'hub';
let lastGameId = null;
let remoteFrom = 0; // phone input counts as remote control from this time on
let tvCreating = false; // "Speel op dit scherm" is making its room
// What the statistics call a close code (another tab took over: no error).
const CLOSE_ERRORS = { [CLOSE.VERSION]: ERR.VERSION_MISMATCH, [CLOSE.KICKED]: ERR.KICKED, [CLOSE.REPLACED]: 'ANDER_TABBLAD' };

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------
function show(name, { focus = true } = {}) {
  for (const [key, el] of Object.entries(views)) el.hidden = key !== name;
  if (name === 'game' || (current === 'game' && name !== 'game')) {
    gamepads.clearRemote(); // in a game the phone is a controller, not a remote
    remoteFrom = performance.now() + REMOTE_SETTLE_MS;
  }
  if (name !== 'lobby') hideChip();
  current = name;
  document.body.dataset.view = name;
  if (name !== 'game') stage.unmount();
  if (focus) {
    const target = views[name].querySelector('h1, h2, [data-autofocus]');
    if (target) {
      if (!target.hasAttribute('tabindex') && !target.matches('input, button, select')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: false });
    }
  }
}

function setUrl(code) {
  const url = code ? `/?room=${code}` : '/';
  if (location.pathname + location.search !== url) history.replaceState(null, '', url);
}

function showMessage({ title, text, actions = [] }) {
  const box = views.message;
  clear(box);
  box.append(
    h('div', { class: 'message panel' },
      h('h2', { class: 'message__title' }, title),
      text ? h('p', { class: 'message__text' }, text) : null,
      h('div', { class: 'message__actions' },
        ...actions.map((a) => h('button', { class: `btn ${a.primary ? 'btn--primary' : ''}`, type: 'button', 'data-back': a.primary ? null : 'focus', onclick: a.run }, a.label)),
      ),
    ),
  );
  show('message');
}

function errorMessage(code, { gameId = lastGameId } = {}) {
  const game = getGame(gameId);
  const actions = [];
  // A tv (still in tv mode here: goHub ends it) gets a new tv room with its
  // pairing code; a plain room could not be paired without a keyboard.
  const choice = newRoomChoice({ tv: isTv(), gameAvailable: !!game?.available });
  const runs = { tv: () => playOnScreen(), game: () => createRoom(game.id), hub: () => goHub('games') };
  actions.push({ label: NEW_ROOM_LABEL[choice], primary: true, run: runs[choice] });
  actions.push({ label: 'Naar de arcade', run: () => goHub() });
  const titles = {
    [ERR.ROOM_NOT_FOUND]: 'Kamer niet gevonden',
    [ERR.ROOM_FULL]: 'Kamer zit vol',
    [ERR.ROOM_CLOSED]: 'Kamer gesloten',
    [ERR.KICKED]: 'Uit de kamer verwijderd',
    [ERR.BAD_CODE]: 'Ongeldige kamercode',
    [ERR.JOIN_LIMITED]: 'Even wachten',
  };
  sfx.play('error');
  showMessage({ title: titles[code] ?? 'Dat ging mis', text: ERROR_TEXT[code] ?? 'Er ging iets mis. Probeer het opnieuw.', actions });
}

function goHub(focusSection) {
  setTv(false); // tv mode belongs to a room on this screen (left, closed, kicked)
  setTvRoom(null);
  setUrl(null);
  hideOverlay();
  show('hub');
  if (focusSection === 'games') $('#games-title')?.focus();
}

// ---------------------------------------------------------------------------
// Nickname
// ---------------------------------------------------------------------------
function savedName() {
  return sanitizeName(local.get('name', '') ?? '');
}

// With a controller you cannot type: suggest a name to accept.
function suggestedName() {
  return savedName() || (gamepads.usedWithin(15000) ? `Speler ${10 + Math.floor(Math.random() * 90)}` : '');
}

async function askName(title = 'Hoe heet je?') {
  const input = h('input', {
    class: 'input', value: suggestedName(), maxlength: String(NAME_MAX_LENGTH), autocomplete: 'nickname',
    'aria-label': 'Bijnaam', placeholder: 'Bijvoorbeeld Timon',
  });
  const ok = await dialog({
    title,
    body: h('div', {}, h('p', { class: 'muted' }, 'Kies een bijnaam. Die onthouden we op dit apparaat.'), input),
    actions: [{ label: 'Annuleer', value: false }, { label: 'Doe mee', value: true, primary: true }],
  });
  const name = sanitizeName(input.value);
  if (!ok || !name) return null;
  local.set('name', name);
  const field = $('#nickname');
  if (field) field.value = name;
  return name;
}

async function ensureName() {
  return savedName() || (await askName());
}

// ---------------------------------------------------------------------------
// Room flow
// ---------------------------------------------------------------------------
// gameId null = party lobby (the host picks games, or random / tournament).
async function createRoom(gameId, solo = false, mode = undefined) {
  const name = await ensureName();
  if (!name) return;
  lastGameId = gameId;
  sfx.play('click');
  try {
    await session.create(gameId, name, solo, mode);
  } catch (err) {
    handleRequestError(err, gameId);
  }
}

async function joinRoom(code) {
  code = code.toUpperCase();
  if (!ROOM_CODE_PATTERN.test(code)) return errorMessage(ERR.BAD_CODE);
  const name = await ensureName();
  if (!name) return goHub();
  try {
    await session.join(code, name);
  } catch (err) {
    handleRequestError(err);
  }
}

function handleRequestError(err, gameId) {
  stats.failed(err.code ?? 'GEEN_VERBINDING');
  if (err.code) {
    if ([ERR.ROOM_NOT_FOUND, ERR.ROOM_FULL, ERR.ROOM_CLOSED, ERR.KICKED, ERR.JOIN_LIMITED].includes(err.code)) return errorMessage(err.code, { gameId });
    sfx.play('error');
    return toast(ERROR_TEXT[err.code] ?? 'Er ging iets mis.', { type: 'error' });
  }
  showMessage({
    title: 'Geen verbinding',
    text: 'Kan de server niet bereiken. Controleer je internetverbinding en probeer het opnieuw.',
    actions: [{ label: 'Naar de arcade', primary: true, run: () => goHub() }],
  });
}

// "Speel op dit scherm": a party room for a tv without keyboard. The phone
// that scans its pairing code becomes the remote control (and the host).
async function playOnScreen() {
  if (tvCreating) return; // a second OK while the first is connecting
  lastGameId = null;
  sfx.play('click');
  tvCreating = true; // 'joined' marks the room (tv mode only once it exists)
  try {
    await session.create(null, TV_NAME, false, 'free');
  } catch (err) {
    handleRequestError(err, null);
  } finally {
    tvCreating = false;
  }
}

// In the room of "Speel op dit scherm" the phone is the way in (the tv has no
// keyboard): without a paired phone its pairing code is open.
function tvPairing() {
  if (isTvRoom(session.room?.code) && !session.pad.paired) padLinkFor(session).open();
}

function leaveRoom() {
  session.leave(); // local guests leave with us (server and LocalParty)
  stage.unmount();
  goHub();
}

session.on('joined', (room) => {
  stats.device(isTouchDevice(), Math.max(screen.width, screen.height));
  lastGameId = room.game;
  setUrl(room.code);
  loadGameModule(room.game).catch(() => {}); // prefetch while in the lobby
  if (tvCreating) {
    setTvRoom(room.code);
    setTv(true);
  }
  tvPairing();
  if (current !== 'game') {
    show('lobby');
    lobby.render();
  }
});

// The paired phone outside a game: a remote control for this screen (cross,
// OK, Terug, Menu). Only the phone of the player of this page: a splitscreen
// guest's phone has its own session and never clicks on this screen.
session.on('pad', (p) => {
  if (current === 'game' || session.room?.state !== 'lobby') return; // a game runs (or is loading)
  const busy = p.buttons || p.ax || p.ay;
  const now = performance.now();
  if (now < remoteFrom) {
    // Still tapping the fire button as the game ends (OK sits in the same
    // corner): the remote waits until the phone has been quiet for a while.
    if (busy) remoteFrom = Math.max(remoteFrom, now + REMOTE_QUIET_MS);
    return;
  }
  if (p.mode === PAD_MODE.CANCEL && !gamepads.remote) return; // a release (phone gone, laptop reloaded) makes no remote
  if (!isTv() && (p.ax || p.ay) && current === 'lobby') setTv(true); // steering from the sofa
  gamepads.setRemote(p.buttons, p.ax, p.ay);
});
session.on('padState', ({ paired, connected, prev }) => {
  if (!connected) gamepads.clearRemote();
  // The tv has no keyboard: once its phone is unpaired (Stoppen, away too
  // long), show the pairing code again.
  if (!paired && prev?.paired && current === 'lobby') tvPairing();
});

session.on('start', (msg) => {
  // The phone shows game buttons from now on, while the game module may still
  // be loading: those presses must not click in the lobby. show('game') sets
  // the gate again; the cap only matters when the game never mounts.
  gamepads.clearRemote();
  remoteFrom = performance.now() + START_GATE_MS;
  stats.gameStarted(session, msg);
  stage.start(msg);
});

session.on('room', ({ room, prev }) => {
  stats.roomChanged(session, prev);
  if (room.state === 'lobby') loadGameModule(room.game).catch(() => {}); // the host may have picked another game
  if (room.state === 'lobby' && current === 'game') {
    show('lobby');
    tvPairing(); // the phone may have gone during the game
    lobby.render();
  }
});

session.on('end', (msg) => {
  stats.gameEnded(session, msg);
  const winner = msg.results?.rows?.[0];
  if (winner) sfx.play(winner.id === session.me ? 'win' : 'lose');
  if (msg.reason === 'aborted') toast('De host heeft het spel gestopt.');
  show('lobby');
  tvPairing(); // the phone may have gone during the game
  lobby.render();
});

session.on('error', (msg) => {
  stats.failed(msg.code);
  if ([ERR.ROOM_CLOSED, ERR.KICKED, ERR.ROOM_NOT_FOUND, ERR.JOIN_LIMITED].includes(msg.code) && current !== 'hub') {
    stage.unmount();
    hideOverlay();
    setUrl(null);
    return errorMessage(msg.code);
  }
  sfx.play('error');
  toast(msg.reason || ERROR_TEXT[msg.code] || 'Er ging iets mis.', { type: 'error' });
});

session.on('notice', (msg) => toast(msg.text));
// A new version is live. Outside a game we reload right away (the session
// token brings you back into your room); during a game we ask, so nobody
// loses a match, and never load new game code into the old page.
session.on('outdated', () => {
  if (!gameHost.mounted && !splitHost.mounted) {
    setTimeout(() => location.reload(), 300);
    return;
  }
  toast('Er is een nieuwe versie van de arcade.', { timeout: 0, action: { label: 'Ververs', run: () => location.reload() } });
});

// ---------------------------------------------------------------------------
// Connection overlay
// ---------------------------------------------------------------------------
function showOverlay(title, text, actions = []) {
  clear(overlay);
  overlay.append(h('div', { class: 'overlay__box papier', role: 'alertdialog', 'aria-live': 'assertive', 'aria-labelledby': 'ov-title' },
    h('div', { class: 'spinner', 'aria-hidden': 'true', hidden: actions.length > 0 }),
    h('h2', { id: 'ov-title' }, title),
    h('p', {}, text),
    actions.length ? h('div', { class: 'message__actions' },
      ...actions.map((a) => h('button', { class: `btn ${a.primary ? 'btn--primary' : ''}`, type: 'button', onclick: a.run }, a.label))) : null,
  ));
  overlay.hidden = false;
  overlay.querySelector('button')?.focus();
}

function hideOverlay() {
  overlay.hidden = true;
  clear(overlay);
}

session.on('status', ({ status, code, reconnected }) => {
  const inRoom = current === 'lobby' || current === 'game';
  if (status === 'reconnecting' && inRoom) {
    showOverlay('Verbinding verbroken', code === CLOSE.SERVER_RESTART ? 'De server wordt herstart. Even geduld…' : 'Opnieuw verbinden…');
  } else if (status === 'open') {
    if (!overlay.hidden) hideOverlay();
    if (reconnected && inRoom) {
      stats.reconnected(session);
      toast('Weer verbonden!', { type: 'ok' });
    }
  } else if (status === 'failed' && inRoom) {
    stats.failed(CLOSE_ERRORS[code] ?? 'GEEN_VERBINDING');
    if (code === CLOSE.VERSION) {
      showOverlay('Nieuwe versie', ERROR_TEXT.VERSION_MISMATCH, [{ label: 'Ververs de pagina', primary: true, run: () => location.reload() }]);
    } else if (code === CLOSE.KICKED) {
      hideOverlay();
      setUrl(null);
      errorMessage(ERR.KICKED);
    } else if (code === CLOSE.REPLACED) {
      showOverlay('Geopend in een ander tabblad', 'Je speelt nu verder in een ander tabblad of venster.', [
        { label: 'Hier verder spelen', primary: true, run: () => location.reload() },
        { label: 'Naar de arcade', run: () => leaveRoom() },
      ]);
    } else {
      showOverlay('Geen verbinding', 'Het lukt niet om opnieuw te verbinden.', [
        { label: 'Opnieuw proberen', primary: true, run: () => session.net?.retry() },
        { label: 'Naar de arcade', run: () => leaveRoom() },
      ]);
    }
  }
});

// ---------------------------------------------------------------------------
// Hub rendering
// ---------------------------------------------------------------------------
function drawLogo() {
  $('#logo')?.replaceChildren(dotText("Timon's Arcade", { cls: 'dots--vet' }));
}

function renderHub() {
  const nickname = $('#nickname');
  nickname.value = savedName();
  nickname.maxLength = NAME_MAX_LENGTH;
  nickname.addEventListener('change', () => {
    const name = sanitizeName(nickname.value);
    nickname.value = name;
    if (name) local.set('name', name);
  });

  const codeInput = $('#join-code');
  const allowed = new RegExp(`[^${ROOM_CODE_ALPHABET}]`, 'g');
  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(allowed, '').slice(0, 4);
  });
  $('#join-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    if (!ROOM_CODE_PATTERN.test(code)) {
      sfx.play('error');
      toast(ERROR_TEXT.BAD_CODE, { type: 'error' });
      codeInput.focus();
      return;
    }
    const name = sanitizeName(nickname.value);
    if (name) local.set('name', name);
    joinRoom(code);
  });

  // New room: the four ways of choosing games (radio), one action.
  const modeForm = $('#new-form');
  const lastMode = local.get('partyMode', 'free');
  const radio = modeForm.querySelector(`input[value="${CSS.escape(String(lastMode))}"]`);
  if (radio) radio.checked = true;
  // Enter in the name field must not create a room by surprise.
  $('#nickname').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  modeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const mode = new FormData(modeForm).get('party-mode') ?? 'free';
    local.set('partyMode', mode);
    if (mode === 'free') lobby.party.openOnJoin = 'pick'; // the host starts by choosing a game
    else if (mode === 'vote') lobby.party.openOnJoin = 'vote';
    createRoom(null, false, mode);
  });

  $('#join-stamp').append(dotText('Kamer', { vertical: true }));

  // "Speel op dit scherm": only for a screen without touch (a tv, a laptop).
  if (!isTouchDevice()) {
    $('#tv-start').prepend(icon('tv'));
    $('#tv-start').addEventListener('click', () => playOnScreen());
    $('#hub-tv').hidden = false;
  }

  renderRack({ createRoom });

  const mute = $('#mute');
  const syncMute = (m) => {
    mute.replaceChildren(icon(m ? 'geluid-uit' : 'geluid'));
    mute.setAttribute('aria-pressed', String(m));
  };
  syncMute(sfx.isMuted());
  mute.addEventListener('click', () => sfx.setMuted(!sfx.isMuted()));
  sfx.onMuteChange(syncMute);
}

function showInvite(code) {
  const input = h('input', {
    id: 'invite-name', class: 'input input--big', maxlength: String(NAME_MAX_LENGTH), autocomplete: 'nickname',
    placeholder: 'Jouw bijnaam', required: true, 'data-autofocus': true, value: suggestedName(),
  });
  const form = h('form', {
    class: 'invite',
    onsubmit: (e) => {
      e.preventDefault();
      const name = sanitizeName(input.value);
      if (!name) return input.focus();
      local.set('name', name);
      $('#nickname').value = name;
      joinRoom(code);
    },
  },
  h('label', { for: 'invite-name' }, 'Bijnaam'),
  h('div', { class: 'invite__row' }, input, h('button', { class: 'btn btn--primary', type: 'submit' }, 'Doe mee')));
  clear(views.message);
  views.message.append(h('div', { class: 'message invite-kaart kaartje papier' },
    h('div', { class: 'kaartje__strook' }, dotText('Kamer', { vertical: true })),
    h('div', { class: 'kaartje__lijf' },
      h('h2', { class: 'message__title' }, 'Je bent uitgenodigd'),
      dotText(code, { label: `Kamer ${code.split('').join(' ')}`, cls: 'invite-kaart__code' }),
      h('p', { class: 'message__text' }, 'Vul een bijnaam in en je zit meteen in de lobby.'),
      form,
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => goHub() }, 'Naar de arcade'))));
  show('message', { focus: false });
  input.focus();
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
drawLogo();
initTv(new URLSearchParams(location.search));
renderHub();
stats.pageLoaded();
createGamepadNav({
  host: {
    padScope: () => stage.host.padScope(),
    padSystem: (went) => stage.host.padSystem(went),
    onGamepad: (went, step, dt) => stage.host.onGamepad(went, step, dt),
  },
  overlay,
  sfx,
  busy: () => !!party.waitingPad,
  onFocus: (el, remote) => (remote && current === 'lobby' ? markFocus(el, session.myPlayer) : hideChip()),
});

const params = new URLSearchParams(location.search);
const roomParam = params.get('room');
if (roomParam) {
  const code = roomParam.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(code)) {
    errorMessage(ERR.BAD_CODE);
  } else if (savedName()) {
    showMessage({ title: `Kamer ${code}`, text: 'Verbinden…' });
    joinRoom(code);
  } else {
    showInvite(code);
  }
} else {
  show('hub', { focus: false });
  // Only on a tv (?tv): one OK starts. On a desktop Space would make a room.
  if (isTv() && !$('#hub-tv').hidden) $('#tv-start').focus({ preventScroll: true });
}
