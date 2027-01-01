// "Besturing": the controls of a game (shared/controls.js) as a structured
// list with keycaps. One component for two places: a block in the lobby
// (controlsBlock) and a non-modal overlay during the game (createControlsOverlay,
// mounted by gamehost.js: games do nothing themselves). The overlay opens with
// its HUD button or H, closes with Esc, never pauses the game, and flashes
// open once the first time you play a game (remembered in localStorage).
import { h } from './core/ui.js';
import { icon } from './core/icons.js';
import { local } from './core/storage.js';
import { isTouchDevice } from './core/input.js';
import { getControls, keycaps } from '../../shared/controls.js';
import { padLabel } from '../../shared/gamepads.js';
import { gamepads } from './core/gamepad.js';
import { gamepadBlock, INSECURE_TEXT } from './gamepad-nav.js';

const SEEN_KEY = 'controlsSeen'; // { [gameId]: 1 }
const FLASH_MS = 6000; // first time: how long the overlay stays open by itself
const OVERLAY_ID = 'controls-overlay';
const UNLOCK_GRACE_MS = 250; // an Esc this soon after the mouse lock ended was the one that ended it

// Spoken names for keycaps that are only a symbol.
const SPOKEN = { '←': 'pijl links', '→': 'pijl rechts', '↑': 'pijl omhoog', '↓': 'pijl omlaag' };

// kind: for a button of a controller, which make it is ('A' → '✕').
function keycap(label, kind = null) {
  const name = kind ? padLabel(label, kind) : null;
  const spoken = name ? (name.spoken !== name.text ? name.spoken : null) : SPOKEN[label];
  if (name) label = name.text;
  if (!spoken) return h('kbd', { class: 'ctl__key' }, label);
  return h('kbd', { class: 'ctl__key' }, h('span', { 'aria-hidden': 'true' }, label), h('span', { class: 'visually-hidden' }, spoken));
}

function keysOf(row, kind) {
  const out = h('span', { class: 'ctl__keys' });
  row.keys.forEach((alt, i) => {
    if (i > 0) out.append(h('span', { class: 'ctl__or' }, 'of'));
    const caps = keycaps(alt);
    out.append(caps.length === 1 ? keycap(caps[0], kind) : h('span', { class: 'ctl__combo' }, ...caps.map((c) => keycap(c, kind))));
  });
  return out;
}

// On a touch screen the touch group comes first; without one it is left out
// (it only names on-screen buttons that are not there). With a controller
// connected its group comes first; a touch screen without one leaves it out.
function ordered(groups, touch) {
  const pad = gamepads.connected && !gamepads.remote; // the phone as remote is no controller
  const shown = groups.filter((g) => (g.device === 'touch' ? touch : g.device === 'pad' ? pad || !touch : true));
  const first = pad ? 'pad' : touch ? 'touch' : null;
  return first ? [...shown.filter((g) => g.device === first), ...shown.filter((g) => g.device !== first)] : shown;
}

// The list itself (groups + tips), or null for a game without controls.
// level: heading level of the group titles (3 → <h3>).
// touch: show the touch group (default: when this is a touch device).
export function controlsList(gameId, { level = 4, idPrefix = 'ctl', touch = isTouchDevice() } = {}) {
  const c = getControls(gameId);
  if (!c) return null;
  const tag = `h${Math.min(6, Math.max(2, level))}`;
  const root = h('div', { class: 'ctl' });
  const groups = h('div', { class: 'ctl__groups' });
  ordered(c.groups, touch).forEach((g, i) => {
    const id = `${idPrefix}-${gameId}-${i}`;
    groups.append(h('section', { class: 'ctl__group', 'aria-labelledby': id, dataset: { device: g.device ?? 'keys' } },
      h(tag, { id, class: 'ctl__title' }, g.title),
      h('ul', { class: 'ctl__rows' }, ...g.rows.map((r) => h('li', { class: 'ctl__row' }, keysOf(r, g.device === 'pad' ? gamepads.kind : null), h('span', { class: 'ctl__text' }, r.text)))),
      g.device === 'pad' && !gamepads.supported ? h('p', { class: 'ctl__note' }, INSECURE_TEXT) : null));
  });
  root.append(groups);
  if (c.tips?.length) root.append(h('ul', { class: 'ctl__tips' }, ...c.tips.map((t) => h('li', {}, t))));
  return root;
}

// Lobby block: heading "Besturing" + the list, and the settings of a connected controller. Null when the game has none.
export function controlsBlock(gameId) {
  const list = controlsList(gameId, { level: 4, idPrefix: 'lobby-ctl' });
  if (!list) return null;
  return h('section', { class: 'ctl-block', 'aria-labelledby': 'lobby-ctl-title', 'data-game': gameId },
    h('h3', { id: 'lobby-ctl-title', class: 'ctl-block__title' }, 'Besturing'),
    list,
    gamepadBlock());
}

function isTyping(el) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

// Is this key press the overlay shortcut? Only a plain H: '?' needs Shift, and
// Shift is an action in many games (in Verstoppertje a hider would wobble).
// H itself is in no game's key map (test/controls-list.test.js checks that).
export function isToggleKey(e) {
  return e.code === 'KeyH' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
}

// Give the keyboard back to the game: focus the canvas when it can take focus
// (board games), otherwise just leave the button, so Space and Enter reach
// the game again instead of clicking the button (Input ignores those on a button).
function defaultFocusGame() {
  const el = document.activeElement;
  if (el && el !== document.body) el.blur?.();
}

// In-game overlay. Returns { button, panel, open, close, isOpen, destroy } or
// null. The caller puts `button` in the HUD and `panel` in the game view.
// focusGame: called after closing, when the focus was on the button or in the
// overlay (gamehost passes one that focuses the game canvas).
export function createControlsOverlay(gameId, { focusGame = defaultFocusGame } = {}) {
  let list = controlsList(gameId, { level: 3, idPrefix: 'game-ctl' });
  if (!list) return null;
  let flashTimer = 0;
  let unlockedAt = -Infinity; // when the mouse left pointer lock

  // A mouse click on these buttons must not take the focus away from the game.
  const keepFocus = (e) => e.preventDefault();
  const button = h('button', {
    class: 'hud__btn hud__btn--text ctl-toggle', type: 'button', 'data-key': 'controls',
    'aria-expanded': 'false', 'aria-controls': OVERLAY_ID, 'aria-keyshortcuts': 'H', title: 'Besturing (H)',
    onmousedown: keepFocus,
    onclick: () => (isOpen() ? close() : open()),
  }, 'Besturing', h('kbd', { class: 'ctl-toggle__key', 'aria-hidden': 'true' }, 'H'));
  const closeBtn = h('button', {
    class: 'ctl-overlay__close', type: 'button', 'aria-label': 'Besturing sluiten', title: 'Sluiten (Esc)',
    onmousedown: keepFocus,
    onclick: () => close(),
  }, icon('sluit'));
  const panel = h('section', { class: 'ctl-overlay papier', id: OVERLAY_ID, 'aria-labelledby': `${OVERLAY_ID}-title`, hidden: true },
    h('div', { class: 'ctl-overlay__head' },
      h('h2', { id: `${OVERLAY_ID}-title`, class: 'ctl-overlay__title' }, 'Besturing'),
      h('span', { class: 'ctl-overlay__hint muted small' }, 'H of Esc sluit'),
      closeBtn),
    list);

  function isOpen() {
    return !panel.hidden;
  }
  function stopFlash() {
    clearTimeout(flashTimer);
    flashTimer = 0;
    panel.classList.remove('is-flash');
  }
  // flash: the first-time preview. It lets every click and tap through to the
  // game below (CSS: pointer-events none) and closes by itself.
  function open({ flash = false } = {}) {
    stopFlash();
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    if (flash) {
      panel.classList.add('is-flash');
      flashTimer = setTimeout(() => close(), FLASH_MS);
    }
  }
  function close() {
    stopFlash();
    const active = document.activeElement;
    const hadFocus = !!active && (active === button || panel.contains(active));
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (hadFocus) focusGame();
  }

  const onKey = (e) => {
    if (isTyping(e.target) || e.target?.closest?.('dialog')) return;
    if (e.key === 'Escape' && isOpen() && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // With the mouse captured (Spetterveld, Verstoppertje) the first Esc only
      // releases it; the next one closes the overlay.
      if (document.pointerLockElement || performance.now() - unlockedAt < UNLOCK_GRACE_MS) return;
      close();
      return;
    }
    if (!isToggleKey(e)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (isOpen()) close();
    else open();
  };
  const onLock = () => {
    if (!document.pointerLockElement) unlockedAt = performance.now();
  };
  window.addEventListener('keydown', onKey);
  document.addEventListener('pointerlockchange', onLock);
  // A controller came or went: its group first, with the names on its buttons.
  const offPad = gamepads.onChange(() => {
    const next = controlsList(gameId, { level: 3, idPrefix: 'game-ctl' });
    list.remove();
    panel.append(next);
    list = next;
  });

  // First time this game: show it for a moment (not over a board where you just click).
  if (!getControls(gameId).simple && markSeen(gameId)) open({ flash: true });

  return {
    button,
    panel,
    open,
    close,
    isOpen,
    destroy() {
      clearTimeout(flashTimer);
      offPad();
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerlockchange', onLock);
    },
  };
}

// Remember that the controls of this game were shown. True the first time.
export function markSeen(gameId) {
  const seen = local.get(SEEN_KEY, {});
  const map = seen && typeof seen === 'object' && !Array.isArray(seen) ? seen : {};
  if (map[gameId]) return false;
  local.set(SEEN_KEY, { ...map, [gameId]: 1 });
  return true;
}
