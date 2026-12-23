// "Besturing": the controls of a game (shared/controls.js) as a structured
// list with keycaps. One component for two places: a block in the lobby
// (controlsBlock) and a non-modal overlay during the game (createControlsOverlay,
// mounted by gamehost.js: games do nothing themselves). The overlay opens with
// its HUD button or H / ?, closes with Esc, never pauses the game, and flashes
// open once the first time you play a game (remembered in localStorage).
import { h } from './core/ui.js';
import { local } from './core/storage.js';
import { isTouchDevice } from './core/input.js';
import { getControls, keycaps } from '../../shared/controls.js';

const SEEN_KEY = 'controlsSeen'; // { [gameId]: 1 }
const FLASH_MS = 6000; // first time: how long the overlay stays open by itself
const OVERLAY_ID = 'controls-overlay';

// Spoken names for keycaps that are only a symbol.
const SPOKEN = { '←': 'pijl links', '→': 'pijl rechts', '↑': 'pijl omhoog', '↓': 'pijl omlaag' };

function keycap(label) {
  const spoken = SPOKEN[label];
  if (!spoken) return h('kbd', { class: 'ctl__key' }, label);
  return h('kbd', { class: 'ctl__key' }, h('span', { 'aria-hidden': 'true' }, label), h('span', { class: 'visually-hidden' }, spoken));
}

function keysOf(row) {
  const out = h('span', { class: 'ctl__keys' });
  row.keys.forEach((alt, i) => {
    if (i > 0) out.append(h('span', { class: 'ctl__or' }, 'of'));
    const caps = keycaps(alt);
    out.append(caps.length === 1 ? keycap(caps[0]) : h('span', { class: 'ctl__combo' }, ...caps.map(keycap)));
  });
  return out;
}

// On a touch screen the touch group comes first; without one it is left out
// (it only names on-screen buttons that are not there).
function ordered(groups, touch) {
  const shown = touch ? groups : groups.filter((g) => g.device !== 'touch');
  if (!touch) return shown;
  return [...shown.filter((g) => g.device === 'touch'), ...shown.filter((g) => g.device !== 'touch')];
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
      h('ul', { class: 'ctl__rows' }, ...g.rows.map((r) => h('li', { class: 'ctl__row' }, keysOf(r), h('span', { class: 'ctl__text' }, r.text))))));
  });
  root.append(groups);
  if (c.tips?.length) root.append(h('ul', { class: 'ctl__tips' }, ...c.tips.map((t) => h('li', {}, t))));
  return root;
}

// Lobby block: heading "Besturing" + the list. Null when the game has none.
export function controlsBlock(gameId) {
  const list = controlsList(gameId, { level: 5, idPrefix: 'lobby-ctl' });
  if (!list) return null;
  return h('section', { class: 'ctl-block', 'aria-labelledby': 'lobby-ctl-title', 'data-game': gameId },
    h('h4', { id: 'lobby-ctl-title', class: 'ctl-block__title' }, 'Besturing'),
    list);
}

function isTyping(el) {
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

// In-game overlay. Returns { button, panel, open, close, destroy } or null.
// The caller puts `button` in the HUD and `panel` in the game view.
export function createControlsOverlay(gameId) {
  const list = controlsList(gameId, { level: 3, idPrefix: 'game-ctl' });
  if (!list) return null;
  let flashTimer = 0;

  const button = h('button', {
    class: 'hud__btn hud__btn--text ctl-toggle', type: 'button', 'data-key': 'controls',
    'aria-expanded': 'false', 'aria-controls': OVERLAY_ID, 'aria-keyshortcuts': 'H', title: 'Besturing (H)',
    onclick: () => (isOpen() ? close() : open()),
  }, 'Besturing', h('kbd', { class: 'ctl-toggle__key', 'aria-hidden': 'true' }, 'H'));
  const closeBtn = h('button', {
    class: 'ctl-overlay__close', type: 'button', 'aria-label': 'Besturing sluiten', title: 'Sluiten (Esc)',
    onclick: () => close(true),
  }, '×');
  const panel = h('section', { class: 'ctl-overlay', id: OVERLAY_ID, 'aria-labelledby': `${OVERLAY_ID}-title`, hidden: true },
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
  function open({ flash = false } = {}) {
    stopFlash();
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    if (flash) {
      panel.classList.add('is-flash');
      flashTimer = setTimeout(() => close(), FLASH_MS);
    }
  }
  function close(restoreFocus = false) {
    stopFlash();
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus || hadFocus) button.focus();
  }

  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    if (e.target?.closest?.('dialog')) return;
    if (e.key === 'Escape' && isOpen()) {
      close();
      return;
    }
    if (e.repeat) return;
    if (e.key === 'h' || e.key === 'H' || e.key === '?') {
      e.preventDefault();
      if (isOpen()) close();
      else open();
    }
  };
  // Touching the flashing panel keeps it open.
  const keep = () => { if (flashTimer) stopFlash(); };
  window.addEventListener('keydown', onKey);
  panel.addEventListener('pointerdown', keep);

  // First time this game: show it for a moment.
  const seen = local.get(SEEN_KEY, {});
  if (!seen || typeof seen !== 'object' || !seen[gameId]) {
    local.set(SEEN_KEY, { ...(seen && typeof seen === 'object' ? seen : {}), [gameId]: 1 });
    open({ flash: true });
  }

  return {
    button,
    panel,
    open,
    close,
    destroy() {
      clearTimeout(flashTimer);
      window.removeEventListener('keydown', onKey);
      panel.removeEventListener('pointerdown', keep);
    },
  };
}
