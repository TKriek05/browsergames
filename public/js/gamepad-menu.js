// In-game menu for a controller (Start): go on, controls list, sound, look
// speed, vibration, back to the lobby, leave. The game keeps running. Driven
// by gamepad-nav.js; mouse and keyboard work too.
import { h, clear, preserveFocus } from './core/ui.js';
import { gamepads, LOOK_SENS } from './core/gamepad.js';
import { padLabel } from '../../shared/gamepads.js';
import { SENS_LABELS } from './gamepad-nav.js';
import * as sfx from './core/audio.js';
import * as music from './core/music.js';

// actions: { controls?, toLobby?, leave, focusGame }; look: the game has a camera.
export function createGamepadMenu({ controls, toLobby, leave, focusGame, look = false, pads = gamepads }) {
  const list = h('div', { class: 'gp-menu__list' });
  const panel = h('section', { class: 'gp-menu papier', role: 'dialog', 'aria-labelledby': 'gp-menu-title', hidden: true },
    h('h2', { id: 'gp-menu-title', class: 'gp-menu__title' }, 'Menu'),
    h('p', { class: 'muted small gp-menu__note' }, 'Het spel loopt gewoon door.'),
    list);

  function render() {
    const item = (key, label, onclick, cls = '') => h('button', { class: `btn ${cls}`, type: 'button', 'data-key': `gpm-${key}`, onclick }, label);
    const toggle = (key, label, on, fn) => item(key, `${label}: ${on ? 'aan' : 'uit'}`, () => { fn(); render(); });
    preserveFocus(list, () => {
      clear(list);
      list.append(...[
        item('resume', 'Verder spelen', close, 'btn--primary'),
        controls ? item('controls', `Besturing (${padLabel('Select', pads.kind).text})`, () => { close(); controls(); }) : null,
        toggle('sound', 'Geluid', !sfx.isMuted(), () => sfx.setMuted(!sfx.isMuted())),
        toggle('music', 'Muziek', music.isMusicOn(), () => music.setMusicOn(!music.isMusicOn())),
        look ? item('sens', `Kijksnelheid: ${SENS_LABELS[pads.settings.sens].toLowerCase()}`, () => {
          const all = Object.keys(LOOK_SENS);
          pads.set('sens', all[(all.indexOf(pads.settings.sens) + 1) % all.length]);
          render();
        }) : null,
        toggle('rumble', 'Trillen', pads.settings.rumble, () => pads.set('rumble', !pads.settings.rumble)),
        toLobby ? item('lobby', 'Terug naar de lobby', () => { close(); toLobby(); }) : null,
        item('leave', 'Kamer verlaten', () => { close(); leave(); }),
      ].filter(Boolean));
    });
  }

  function open() {
    render();
    panel.hidden = false;
    list.querySelector('button')?.focus();
  }
  function close() {
    if (panel.hidden) return;
    panel.hidden = true;
    focusGame();
  }
  const onKey = (e) => {
    if (e.key === 'Escape' && !panel.hidden) close();
  };
  window.addEventListener('keydown', onKey);

  return {
    panel,
    open,
    close,
    get isOpen() { return !panel.hidden; },
    destroy() {
      window.removeEventListener('keydown', onKey);
      panel.remove();
    },
  };
}
