// Tv mode (body.tv): the arcade on a tv, seen from the sofa and driven by a
// phone (remote control) or a controller. A focus you see from 3 metres, a
// larger base size outside the game, and a chip of the player whose phone
// moved the focus. Turned on by ?tv in the address, by "Speel op dit scherm"
// on the hub, or by a phone that steers in the lobby; kept per tab.
import { session as store } from './core/storage.js';
import { h } from './core/ui.js';
import { initial } from './lobby-bits.js';

const KEY = 'tv';
const ROOM_KEY = 'tvRoom';
let chip = null;
let chipFor = null;
let chipPlayer = null;

export function isTv() {
  return document.body.classList.contains('tv');
}

export function setTv(on = true) {
  document.body.classList.toggle('tv', on);
  if (on) store.set(KEY, true);
  else store.remove(KEY);
  if (!on) hideChip();
}

// The room made by "Speel op dit scherm" in this tab: only there the pairing
// block opens by itself (never as a guest in someone else's room).
export function setTvRoom(code) {
  if (code) store.set(ROOM_KEY, code);
  else store.remove(ROOM_KEY);
}
export function isTvRoom(code) {
  return !!code && store.get(ROOM_KEY, null) === code;
}

// At boot: ?tv in the address (then out of it again), or still on in this tab.
export function initTv(params = new URLSearchParams(location.search)) {
  if (params.has('tv') || store.get(KEY, false) === true) setTv(true);
}

// The chip (initial and colour) of the player whose phone has the focus, next
// to the focused element. player = { name, color } or null (hide).
export function markFocus(el, player) {
  if (!isTv() || !player || !el?.getBoundingClientRect) return hideChip();
  if (!chip) {
    chip = h('span', { class: 'tv-chip', 'aria-hidden': 'true' });
    document.body.append(chip);
    window.addEventListener('scroll', follow, { passive: true, capture: true });
    window.addEventListener('resize', follow, { passive: true });
  }
  // A modal dialog lies in the top layer, above everything in body: go inside.
  const host = el.closest('dialog[open]') ?? document.body;
  if (chip.parentNode !== host) host.append(chip);
  chip.textContent = initial(player.name);
  chip.dataset.color = String(player.color ?? 0);
  place(el);
  chip.hidden = false;
  chipPlayer = player;
  if (chipFor !== el) {
    chipFor?.removeEventListener('blur', onBlur);
    chipFor = el;
    el.addEventListener('blur', onBlur, { once: true });
  }
}

// The focus left the element. A re-render of the lobby puts it back on the new
// copy (same data-key, see preserveFocus): the chip goes along; else it hides.
function onBlur(e) {
  const key = e.target.getAttribute?.('data-key');
  const player = chipPlayer;
  setTimeout(() => {
    const now = document.activeElement;
    if (key && player && now?.getAttribute?.('data-key') === key) markFocus(now, player);
    else if (chipFor === e.target) hideChip();
  }, 0);
}

function place(el) {
  const r = el.getBoundingClientRect();
  chip.style.left = `${Math.max(4, r.left - 14)}px`;
  chip.style.top = `${Math.max(4, r.top - 14)}px`;
}

// The page scrolled (the nav scrolls the focus into view): move along.
function follow() {
  if (chip && !chip.hidden && chipFor?.isConnected) place(chipFor);
}

export function hideChip() {
  if (chip) chip.hidden = true;
  chipFor = null;
}
