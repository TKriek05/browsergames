// Splitscreen: one game instance per player on this screen, in a grid
// (docs/plan-splitscreen.md §5). Each pane is an ordinary GameHost in pane
// mode with its own Session, canvas, input, phone and prediction; this host
// adds what exists once per screen: the HUD bar (title, code, ping, sound,
// controls, full screen, stop, leave), the controller menu, the music, one
// requestAnimationFrame for all panes and the grid layout.
//
// Input per pane: the first player keeps keyboard + mouse (+ its phone and
// every controller nobody else has); the others only their own phone or the
// controller they were given in the lobby. The keyboard never goes to a guest.
import { icon } from './core/icons.js';
import { initial } from './lobby-bits.js';
import { getGame, SPLIT_TESTED } from '../../shared/catalog.js';
import { PLAYER_COLORS } from '../../shared/constants.js';
import { GameHost, loadGameModule } from './core/gamehost.js';
import { createTicker } from './core/loop.js';
import { setSplitBudget } from './core/canvas.js';
import { createControlsOverlay } from './controls-panel.js';
import { createGamepadMenu } from './gamepad-menu.js';
import { createGamepadNav } from './gamepad-nav.js';
import { gamepadSpec, PAD_BUTTONS } from '../../shared/gamepads.js';
import { splitLayout } from './split-layout.js';
import * as sfx from './core/audio.js';
import * as music from './core/music.js';
import { h, clear, confirmDialog } from './core/ui.js';

const btn = (name) => 1 << PAD_BUTTONS[name];
const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('split-debug');

export class SplitHost {
  constructor(root, party, { onLeave, overlay }) {
    this.root = root;
    this.overlay = overlay; // "connection lost": no controller goes to a game under it
    this.party = party;
    this.onLeave = onLeave;
    this.panes = []; // { session, host, el, head, timing }
    this.cleanups = [];
    this.start = null;
    this.onEmpty = null; // the last pane went, the game goes on (game-stage.js)
  }

  get active() {
    return this.panes.length > 0;
  }

  get mounted() {
    return this.panes.some((p) => p.host.mounted);
  }

  // Splitscreen when a guest of this screen plays (or two of us do).
  wants() {
    const seated = this.party.seatedSessions();
    return seated.length >= 2 || seated.some((s) => s !== this.party.main);
  }

  mount(start) {
    this.unmount();
    this.start = start;
    sfx.setShared(true);
    setSplitBudget(true); // per pane: 3D resolution max. 1.5 × and a 1024² shadow map
    this.ticker = createTicker();
    this._buildHud(start);
    this.grid = h('div', { class: 'split' });
    this.root.append(this.grid);
    const tested = SPLIT_TESTED.includes(start.game);
    if (!tested) this.root.append(h('p', { class: 'split__note' }, 'Dit spel is nog niet getest in splitscreen.'));
    music.playMusic(start.game); // of the screen, not of a pane: it plays on when a player stops
    this.party.seatedSessions().forEach((s) => this._addPane(s, start));
    this._count();
    this.aspect = 16 / 9;
    this._layout();
    loadGameModule(start.game).then((mod) => {
      if (this.start !== start) return;
      this.aspect = mod.meta.width / mod.meta.height;
      this._layout();
    }, () => {});
    const ro = new ResizeObserver(() => this._layout());
    ro.observe(this.grid);
    this.cleanups.push(() => ro.disconnect());
    // A guest left (✕, its main player removed it, kicked): its pane goes. One
    // that came back late after a reload gets its pane.
    this.cleanups.push(this.party.onChange(() => this._sync()));
    this.cleanups.push(this.party.main.on('room', () => this._labels()));
    if (DEBUG) {
      const t = setInterval(() => this._showTiming(), 500);
      this.cleanups.push(() => clearInterval(t));
    }
  }

  _addPane(session, start) {
    const p = session.myPlayer;
    const head = h('div', { class: 'split__head' });
    const body = h('div', { class: 'split__body' });
    const el = h('section', { class: 'split__pane', role: 'region' }, head, body);
    const pane = { session, el, head, timing: { ms: 0, n: 0 } };
    const ticker = DEBUG ? this._timedTicker(pane.timing) : this.ticker;
    const main = session === this.party.main;
    const pads = this.party.readerFor(session);
    pane.host = new GameHost(body, session, {
      onLeave: () => {},
      pane: {
        keyboard: main,
        focusGame: main ? null : () => this._focusGame(), // the keyboard is the main player's
        pads,
        ticker,
        header: head,
      },
    });
    this.panes.push(pane);
    this.grid.append(el);
    this._label(pane, p);
    // The main player's START for everyone: the guest's own one may arrive a
    // moment later, and what it has now can be of the previous game.
    pane.host.mount(start);
    // Each player's own controller drives its own board and side panel.
    pane.nav = createGamepadNav({ host: pane.host, overlay: this.overlay, pads, sfx, pane: { blocked: () => !!this.menu?.isOpen } });
  }

  // Name, colour (also as a word) and the ✕ of a guest in the pane header.
  _label(pane, player = pane.session.myPlayer) {
    if (!player) return;
    const n = this.panes.indexOf(pane) + 1;
    const colorName = PLAYER_COLORS[player.color]?.name ?? '';
    pane.el.dataset.color = String(player.color);
    pane.el.setAttribute('aria-label', `Speler ${n}, ${player.name}, ${colorName}`);
    let name = pane.head.querySelector('.split__name');
    if (!name) {
      name = h('span', { class: 'split__name' });
      pane.head.prepend(h('span', { class: 'player__chip player__chip--small', 'aria-hidden': 'true' }, initial(player.name)), name);
      if (pane.session !== this.party.main) {
        pane.head.append(h('button', {
          class: 'hud__btn split__leave', type: 'button', 'data-pad': 'no', 'aria-label': `${player.name} stopt`, title: 'Deze speler stopt',
          onclick: async () => {
            const who = pane.session.myPlayer?.name ?? 'Deze speler';
            if (await confirmDialog(`${who} stopt?`, 'Een bot neemt de plek over.', 'Stop')) this.party.remove(pane.session);
          },
        }, icon('sluit')));
      }
      if (DEBUG) pane.head.append(h('span', { class: 'split__debug', 'aria-hidden': 'true' }, ''));
    }
    const chip = pane.head.querySelector('.player__chip');
    chip.dataset.color = String(player.color);
    chip.textContent = initial(player.name);
    name.textContent = `${player.name}, ${colorName}`;
  }

  _labels() {
    for (const pane of this.panes) this._label(pane);
    this._count();
  }

  // "n op dit scherm" in the HUD: the panes that are there now (a player stopped or came back).
  _count() {
    const text = `${this.panes.length} op dit scherm`;
    if (this.countEl && this.countEl.textContent !== text) this.countEl.textContent = text;
  }

  _sync() {
    const keep = new Set(this.party.seatedSessions());
    let changed = false;
    for (const pane of [...this.panes]) {
      if (keep.has(pane.session) && pane.session.room) continue;
      pane.nav.destroy();
      pane.host.unmount();
      pane.el.remove();
      this.panes.splice(this.panes.indexOf(pane), 1);
      changed = true;
    }
    for (const s of keep) {
      if (s.room?.state !== 'playing' || this.panes.some((p) => p.session === s)) continue;
      this._addPane(s, this.start);
      changed = true;
    }
    if (changed && !this.panes.length) return this.onEmpty?.();
    if (changed) this._layout();
    this._labels();
  }

  _layout() {
    if (!this.grid || !this.start) return;
    const { cols, rows } = splitLayout(this.panes.length, this.grid.clientWidth || 1280, this.grid.clientHeight || 720, this.aspect);
    this.grid.dataset.cols = String(cols);
    this.grid.dataset.rows = String(rows);
    this.grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    this.grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  }

  // ?split-debug: the time each pane takes per frame (update + render).
  _timedTicker(timing) {
    const map = new Map();
    return {
      add: (fn) => {
        const timed = (ts) => {
          const t0 = performance.now();
          fn(ts);
          timing.ms += performance.now() - t0;
          timing.n++;
        };
        map.set(fn, timed);
        this.ticker.add(timed);
      },
      remove: (fn) => {
        this.ticker.remove(map.get(fn));
        map.delete(fn);
      },
    };
  }

  _showTiming() {
    for (const pane of this.panes) {
      const el = pane.head.querySelector('.split__debug');
      if (el && pane.timing.n) el.textContent = `${(pane.timing.ms / pane.timing.n).toFixed(1)} ms`;
      pane.timing.ms = pane.timing.n = 0;
    }
  }

  _buildHud(start) {
    const main = this.party.main;
    const game = getGame(start.game);
    clear(this.root);
    this.pingEl = h('span', { class: 'hud__ping', title: 'Vertraging naar de server' }, '… ms');
    const muteBtn = h('button', { class: 'hud__btn hud__btn--mute', type: 'button', 'aria-pressed': String(sfx.isMuted()), onclick: () => sfx.setMuted(!sfx.isMuted()) }, icon(sfx.isMuted() ? 'geluid-uit' : 'geluid'));
    muteBtn.setAttribute('aria-label', 'Geluid uit');
    this.cleanups.push(sfx.onMuteChange((m) => {
      muteBtn.replaceChildren(icon(m ? 'geluid-uit' : 'geluid'));
      muteBtn.setAttribute('aria-pressed', String(m));
    }));
    const musicBtn = h('button', {
      class: 'hud__btn hud__btn--music', type: 'button', 'aria-label': 'Muziek', title: 'Muziek aan/uit',
      'aria-pressed': String(music.isMusicOn()), onclick: () => music.setMusicOn(!music.isMusicOn()),
    }, icon('muziek'));
    this.cleanups.push(music.onMusicChange((on) => musicBtn.setAttribute('aria-pressed', String(on))));
    const hud = h('div', { class: 'hud' },
      h('span', { class: 'hud__title' }, game?.title ?? ''),
      h('span', { class: 'hud__code hud__code--tour', title: 'Spelers op dit scherm' }, icon('spelers', 'icon--16'),
        (this.countEl = h('span', { class: 'hud__count' }, ''))),
      h('span', { class: 'hud__code', 'aria-label': `Kamercode ${main.room?.code ?? ''}` }, main.room?.code ?? ''),
      h('span', { class: 'hud__spacer' }),
      this.pingEl, musicBtn, muteBtn);
    const focusGame = () => this._focusGame();
    const controls = createControlsOverlay(start.game, { focusGame });
    this.controls = controls;
    if (controls) {
      hud.append(controls.button);
      this.cleanups.push(() => controls.destroy());
    }
    if (document.fullscreenEnabled) {
      hud.append(h('button', {
        class: 'hud__btn', type: 'button', 'aria-label': 'Volledig scherm',
        onclick: () => (document.fullscreenElement ? document.exitFullscreen() : this.root.requestFullscreen()).catch(() => {}),
      }, icon('volscherm')));
    }
    const toLobby = async () => {
      if (await confirmDialog('Terug naar de lobby?', 'Het spel stopt voor iedereen.', 'Stop spel')) main.send('toLobby');
    };
    const leave = async () => {
      const many = this.party.guests.length > 0;
      if (await confirmDialog('Kamer verlaten?', many ? 'Iedereen op dit scherm verlaat de kamer. Bots nemen jullie plekken over.' : 'Je plek wordt overgenomen door een bot of vrijgegeven.', 'Verlaat', { pad: false })) this.onLeave();
    };
    if (main.isHost) hud.append(h('button', { class: 'hud__btn hud__btn--text', type: 'button', onclick: toLobby }, 'Stop'));
    hud.append(h('button', { class: 'hud__btn hud__btn--text', type: 'button', onclick: leave }, 'Verlaat'));
    this.menu = createGamepadMenu({
      controls: controls ? () => controls.open() : null,
      toLobby: main.isHost ? toLobby : null,
      leave,
      look: gamepadSpec(start.game)?.look === true,
      focusGame,
    });
    this.root.append(hud);
    if (controls) this.root.append(controls.panel);
    this.root.append(this.menu.panel);
    const tickPing = () => {
      const rtt = main.net?.rtt ?? 0;
      this.pingEl.textContent = rtt ? `${Math.round(rtt)} ms` : '… ms';
      this.pingEl.dataset.quality = rtt < 80 ? 'good' : rtt < 180 ? 'ok' : 'bad';
    };
    const t = setInterval(tickPing, 1000);
    this.cleanups.push(() => clearInterval(t));
  }

  _focusGame() {
    const main = this.panes.find((p) => p.session === this.party.main);
    if (main) main.host._focusGame();
    else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }

  // --- Controller (gamepad-nav.js): the menu once for the screen, from any
  // controller. The games get theirs from the nav of each pane (_addPane).
  padScope() {
    if (this.menu?.isOpen) return { key: 'menu', roots: [this.menu.panel], scroller: this.menu.panel, back: () => this.menu.close() };
    return null;
  }

  padSystem(went) {
    if (went & btn('Start') && this.menu) {
      if (this.menu.isOpen) this.menu.close();
      else this.menu.open();
      return true;
    }
    if (went & btn('Select') && this.controls && !this.menu?.isOpen) {
      if (this.controls.isOpen()) this.controls.close();
      else this.controls.open();
      return true;
    }
    return false;
  }

  onGamepad() {}

  unmount() {
    for (const pane of this.panes) {
      pane.nav.destroy();
      pane.host.unmount();
    }
    this.panes = [];
    music.stopMusic();
    sfx.setShared(false);
    setSplitBudget(false);
    this.menu?.destroy();
    this.menu = null;
    this.controls = null;
    for (const fn of this.cleanups) fn();
    this.cleanups = [];
    this.grid = null;
    this.start = null;
    this.ticker = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    clear(this.root);
  }
}
