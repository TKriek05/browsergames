// In-game HUD button (phone icon) + overlay with the phone pairing block (pad-link.js).
// The game keeps running underneath, like the controls overlay. The overlay
// closes by itself once a phone is paired; the button then shows the state.
import { h } from './core/ui.js';
import { icon } from './core/icons.js';

const used = new Set(); // splitscreen: one overlay per pane, each with its own id

export function createPadOverlay(link, { focusGame }) {
  let slot = 1;
  while (used.has(slot)) slot++;
  used.add(slot);
  const OVERLAY_ID = slot === 1 ? 'pad-overlay' : `pad-overlay-${slot}`;
  const keepFocus = (e) => e.preventDefault(); // a click must not steal the game's focus
  const button = h('button', {
    class: 'hud__btn pad-toggle', type: 'button', 'data-key': 'pad',
    'aria-expanded': 'false', 'aria-controls': OVERLAY_ID, 'aria-label': 'Telefoon als controller', title: 'Telefoon als controller',
    onmousedown: keepFocus,
    onclick: () => (isOpen() ? close() : open()),
  }, icon('telefoon'));
  const content = h('div', { class: 'pad-overlay__body' });
  const panel = h('section', { class: 'ctl-overlay pad-overlay papier', id: OVERLAY_ID, 'aria-label': 'Telefoon als controller', hidden: true },
    h('button', {
      class: 'ctl-overlay__close pad-overlay__close', type: 'button', 'aria-label': 'Sluiten', title: 'Sluiten (Esc)',
      onmousedown: keepFocus, onclick: () => close(),
    }, icon('sluit')),
    content);

  function isOpen() {
    return !panel.hidden;
  }
  function render() {
    const { paired, connected } = link.state;
    button.dataset.pad = paired ? (connected ? 'on' : 'lost') : 'off';
    button.setAttribute('aria-label', paired ? (connected ? 'Telefoon gekoppeld' : 'Telefoon even weg') : 'Telefoon als controller');
    if (isOpen()) content.replaceChildren(link.element({ onHide: () => close() }));
  }
  function open() {
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    if (!link.state.paired) link.open();
    render();
  }
  function close() {
    const active = document.activeElement;
    const hadFocus = !!active && (active === button || panel.contains(active));
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    link.close();
    if (hadFocus) focusGame();
  }

  let wasConnected = link.state.connected;
  const offChange = link.onChange(() => {
    // Just paired: the QR closes by itself, the HUD button shows the state from now on.
    const nowConnected = link.state.connected;
    if (isOpen() && nowConnected && !wasConnected) close();
    wasConnected = nowConnected;
    render();
  });
  const onKey = (e) => {
    if (e.key === 'Escape' && isOpen() && !document.pointerLockElement) close();
  };
  window.addEventListener('keydown', onKey);
  render();

  return {
    button,
    panel,
    destroy() {
      used.delete(slot);
      offChange();
      window.removeEventListener('keydown', onKey);
      link.close();
    },
  };
}
