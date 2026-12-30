// App entry: the hub (game cards, nickname, join by code) and the switching
// between hub, lobby, game and message views. One page, one WebSocket.
import { ROOM_CODE_PATTERN, ROOM_CODE_ALPHABET, NAME_MAX_LENGTH } from '../../shared/constants.js';
import { ERR, ERROR_TEXT, CLOSE } from '../../shared/messages.js';
import { CATALOG, getGame } from '../../shared/catalog.js';
import { sanitizeName } from '../../shared/names.js';
import { Session } from './core/session.js';
import { GameHost, loadGameModule } from './core/gamehost.js';
import { h, $, clear, toast, dialog } from './core/ui.js';
import { local } from './core/storage.js';
import * as sfx from './core/audio.js';
import { dotText } from './core/dots.js';
import { icon } from './core/icons.js';
import { drawThumb } from './thumbs.js';
import { Lobby } from './lobby.js';
import { isTouchDevice } from './core/input.js';
import * as stats from './core/stats.js';
import { gamepads } from './core/gamepad.js';
import { createGamepadNav } from './gamepad-nav.js';
import { LocalParty } from './local-party.js';
import { SplitHost } from './split-host.js';
import { GameStage } from './game-stage.js';

// The newest games, shown wide at the top of the rack (roadmap 10 and 11).
const NEW_GAMES = ['crypt', 'duel'];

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
// What the statistics call a close code (another tab took over: no error).
const CLOSE_ERRORS = { [CLOSE.VERSION]: ERR.VERSION_MISMATCH, [CLOSE.KICKED]: ERR.KICKED, [CLOSE.REPLACED]: 'ANDER_TABBLAD' };

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------
function show(name, { focus = true } = {}) {
  for (const [key, el] of Object.entries(views)) el.hidden = key !== name;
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
  if (game?.available) actions.push({ label: 'Maak nieuwe kamer', primary: true, run: () => createRoom(game.id) });
  else actions.push({ label: 'Maak nieuwe kamer', primary: true, run: () => goHub('games') });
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
  if (current !== 'game') {
    show('lobby');
    lobby.render();
  }
});

session.on('start', (msg) => {
  stats.gameStarted(session, msg);
  stage.start(msg);
});

session.on('room', ({ room, prev }) => {
  stats.roomChanged(session, prev);
  if (room.state === 'lobby') loadGameModule(room.game).catch(() => {}); // the host may have picked another game
  if (room.state === 'lobby' && current === 'game') {
    show('lobby');
    lobby.render();
  }
});

session.on('end', (msg) => {
  stats.gameEnded(session, msg);
  const winner = msg.results?.rows?.[0];
  if (winner) sfx.play(winner.id === session.me ? 'win' : 'lose');
  if (msg.reason === 'aborted') toast('De host heeft het spel gestopt.');
  show('lobby');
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
  modeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const mode = new FormData(modeForm).get('party-mode') ?? 'free';
    local.set('partyMode', mode);
    if (mode === 'free') lobby.party.openOnJoin = 'pick'; // the host starts by choosing a game
    else if (mode === 'vote') lobby.party.openOnJoin = 'vote';
    createRoom(null, false, mode);
  });

  $('#join-stamp').append(dotText('Kamer', { vertical: true }));

  const available = Object.values(CATALOG).filter((g) => g.available);
  $('#hub-lead').textContent = `${available.length} eigen spellen voor 2 tot 6 spelers, van Dammen tot Turbo Kart GP. Maak een kamer en stuur de link of de code naar wie er meedoet. Lege plekken vullen bots, en een telefoon kan controller zijn.`;
  $('#games-count').textContent = `${available.length} spellen`;

  const games = Object.values(CATALOG).sort((a, b) => Number(b.available) - Number(a.available) || a.phase - b.phase);
  const playable = $('#games-playable');
  const fresh = $('#games-new');
  const soon = $('#games-soon');
  for (const game of games) {
    if (!game.available) soon.append(gameCard(game));
    else if (NEW_GAMES.includes(game.id)) fresh.append(gameCard(game, { wide: true }));
    else playable.append(gameCard(game));
  }
  // Nothing left to announce: hide the empty "Binnenkort" section.
  const nothingSoon = !soon.children.length;
  soon.hidden = nothingSoon;
  $('#soon-title').hidden = nothingSoon;
  renderFilters(available);

  const mute = $('#mute');
  const syncMute = (m) => {
    mute.replaceChildren(icon(m ? 'geluid-uit' : 'geluid'));
    mute.setAttribute('aria-pressed', String(m));
  };
  syncMute(sfx.isMuted());
  mute.addEventListener('click', () => sfx.setMuted(!sfx.isMuted()));
  sfx.onMuteChange(syncMute);
}

// Filters above the game rack, with real counts.
const FILTERS = [
  ['all', 'Alles', () => true],
  ['realtime', 'Actie', (g) => g.kind === 'realtime'],
  ['board', 'Bord en kaart', (g) => g.kind === 'board'],
  ['quiz', 'Quiz', (g) => g.kind === 'quiz'],
  ['two', 'Met z’n tweeën', (g) => g.max === 2],
];

function renderFilters(available) {
  const bar = $('#games-filter');
  const apply = (key) => {
    const test = FILTERS.find((f) => f[0] === key)[2];
    let shown = 0;
    for (const li of document.querySelectorAll('#games-new > li, #games-playable > li')) {
      const on = test(getGame(li.dataset.game));
      li.hidden = !on;
      if (on) shown++;
    }
    $('#games-new').hidden = ![...$('#games-new').children].some((li) => !li.hidden);
    $('#games-empty').hidden = shown > 0;
    for (const b of bar.children) b.setAttribute('aria-pressed', String(b.dataset.filter === key));
  };
  for (const [key, label, test] of FILTERS) {
    const n = available.filter(test).length;
    if (!n) continue;
    bar.append(h('button', { type: 'button', 'data-filter': key, 'aria-pressed': String(key === 'all'), onclick: () => apply(key) },
      label, h('span', { class: 'knoppenrij__tal' }, String(n))));
  }
}

function gameCard(game, { wide = false } = {}) {
  const thumb = h('canvas', { class: 'card__thumb', 'aria-hidden': 'true' });
  drawThumb(thumb, game.id);
  const players = game.min === game.max ? `${game.max} spelers` : `${Math.max(1, game.min)}–${game.max} spelers`;
  if (!game.available) {
    return h('li', { class: 'card card--soon', 'data-game': game.id },
      h('div', { class: 'card__open' }, thumb,
        h('span', { class: 'card__title' }, game.title),
        h('span', { class: 'card__info' }, 'Binnenkort speelbaar')));
  }
  const open = h('button', {
    class: 'card__open', type: 'button', 'data-key': `card-${game.id}`, 'aria-label': `Maak kamer: ${game.title}, ${players}`,
    onclick: () => createRoom(game.id),
  },
  thumb,
  h('span', { class: 'card__text' },
    wide ? h('span', { class: 'card__new' }, 'Nieuw') : null,
    h('span', { class: 'card__title' }, game.title),
    wide ? h('span', { class: 'card__tagline' }, game.tagline) : null,
    h('span', { class: 'card__info' }, players)));
  const solo = game.bots ? h('button', {
    class: 'btn btn--small btn--ghost card__solo', type: 'button', 'data-key': `solo-${game.id}`,
    'aria-label': `${game.title} solo tegen bots`, onclick: () => createRoom(game.id, true),
  }, icon('bot', 'icon--16'), 'Solo') : null;
  return h('li', { class: `card${wide ? ' card--breed' : ''}`, 'data-game': game.id }, open, solo);
}

// Opened an invite link without a saved nickname: ask for it inline.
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
}
