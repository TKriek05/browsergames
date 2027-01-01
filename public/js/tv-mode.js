// Tv mode (body.tv): the arcade on a tv, seen from the sofa and driven by a
// phone (remote control) or a controller. A focus you see from 3 metres, a
// larger base size outside the game, and a chip of the player whose phone
// moved the focus. Turned on by ?tv in the address, by "Speel op dit scherm"
// on the hub, or by a phone that steers in the lobby; kept per tab.
import { session as store } from './core/storage.js';
import { h } from './core/ui.js';
import { initial } from './lobby-bits.js';

const KEY = 'tv';
let chip = null;
let chipFor = null;

export function isTv() {
  return document.body.classList.contains('tv');
}

export function setTv(on = true) {
  document.body.classList.toggle('tv', on);
  if (on) store.set(KEY, true);
  else store.remove(KEY);
  if (!on) hideChip();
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
  chip.textContent = initial(player.name);
  chip.dataset.color = String(player.color ?? 0);
  place(el);
  chip.hidden = false;
  if (chipFor !== el) {
    chipFor?.removeEventListener('blur', hideChip);
    chipFor = el;
    el.addEventListener('blur', hideChip, { once: true });
  }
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
