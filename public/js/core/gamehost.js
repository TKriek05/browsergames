// Mounts a client game module into the game view: canvas, input, touch
// controls, HUD (ping, mute, fullscreen, leave) and the render loop.
//
// ─── Game module interface (client) ────────────────────────────────────────
// public/games/<id>/client.js exports:
//   meta = { width, height, pixelated, step, touchButtons: [{ label, bit }], keys?,
//            layout?: 'board' (adds a side panel), input?: false, touchControls?: false,
//            gl?: true (3D: view.glCanvas for WebGL + view.canvas/ctx as a 2D HUD on top) }
//   createGame() → {
//     mount(view, net, ctx)   view = { canvas, ctx, width, height, toLogical }
//                             ctx  = { session, input, gamepad, keyboard, rumble, sfx, start, side, reducedMotion }
//                             gamepad: PadReader for games with input: false (shared/gamepads.js)
//                             keyboard: false = no key handlers of your own (splitscreen: the keys are player 1's)
//                             rumble('bump' | 'hit' | 'boom'): only when you are hit or bump
//     onSnapshot(snap)        binary: { tick, time, reader }  JSON: { tick, time, state }
//     onEvent?(msg)           { e: 'name', ...data }
//     onRoom?(room)           lobby/room state changed (names, colours)
//     onReconnect?()          socket came back: reset prediction
//     onPad?(state)           phone buttons, for PADS mode 'buttons' (Quizkoorts)
//     onGamepad?(went, step)  controller on a board (kit.js): buttons that went down, one cursor step
//     padPanel?()             a word when the side panel needs an answer ('' = the board), see kit.js
//     update?(dt)             fixed timestep logic (input sampling, prediction)
//     render(alpha)           draw; alpha = interpolation between fixed steps
//     unmount()
//   }
// ─────────────────────────────────────────────────────────────────────────────
import { S2C, BIN, BTN } from '../../../shared/messages.js';
import { getGame } from '../../../shared/catalog.js';
import { createGameCanvas } from './canvas.js';
import { createLoop } from './loop.js';
import { Input, isTouchDevice } from './input.js';
import { createTouchControls } from './touch.js';
import { createControlsOverlay } from '../controls-panel.js';
import { padLinkFor } from '../pad-link.js';
import { createPadOverlay } from '../pad-overlay.js';
import { createVirtualPointer } from '../pad-pointer.js';
import { phonePad } from '../../../shared/pads.js';
import { gamepadSpec, PAD_BUTTONS } from '../../../shared/gamepads.js';
import { PAD_MODE } from '../../../shared/binary.js';
import { gamepads as allPads, PadReader } from './gamepad.js';
import { createGamepadMenu } from '../gamepad-menu.js';
import * as sfx from './audio.js';
import * as music from './music.js';
import { icon } from './icons.js';
import { h, clear, prefersReducedMotion, confirmDialog } from './ui.js';

const modules = new Map();
const ARROW_SPEED = 620; // px/s of the pointer with the right stick (before the pointer's own gain)
const btn = (name) => 1 << PAD_BUTTONS[name];
const RELEASED = Object.freeze({ seq: 0, buttons: 0, ax: 0, ay: 0, mode: 0, rx: 0, ry: 0 });

export function loadGameModule(id) {
  if (!getGame(id)) return Promise.reject(new Error(`unknown game ${id}`));
  if (!modules.has(id)) {
    const p = import(`../../games/${id}/client.js`);
    p.catch(() => modules.delete(id));
    modules.set(id, p);
  }
  return modules.get(id);
}

export class GameHost {
  // pane (splitscreen, split-host.js): { keyboard, focusGame, pads, ticker, header }
  // keyboard: this player gets the keyboard (only the first on a screen);
  // focusGame: gives the focus back to that player (for the panes of the others);
  // pads: the controllers it may read (Gamepads);
  // ticker: shared animation frame; header: element for the 📱 button.
  // Without pane the host builds its own HUD bar and plays the music (one player on the screen).
  constructor(root, session, { onLeave, pane = null }) {
    this.root = root;
    this.session = session;
    this.onLeave = onLeave;
    this.pane = pane;
    this.pads = pane?.pads ?? allPads;
    this.game = null;
    this.cleanups = [];
    this.pendingSnap = null;
    this.mounted = false;
    this.mountSeq = 0; // increases forever
    this.currentMount = 0; // 0 = nothing mounted
  }

  get active() {
    return this.currentMount > 0;
  }

  async mount(start) {
    this.unmount();
    const token = ++this.mountSeq;
    this.currentMount = token;
    const net = this.session.net;

    // Subscribe right away and buffer: the first snapshot can arrive while
    // the module is still loading.
    // Only of this game: a guest's socket (splitscreen) may still be behind.
    const deliver = (snap) => {
      if (!this.session.inGame(start)) return;
      if (this.game && this.mounted) this.game.onSnapshot(snap);
      else this.pendingSnap = snap;
    };
    this.cleanups.push(
      net.on('binary', (m) => m.type === BIN.SNAPSHOT && deliver(m)),
      net.on(S2C.SNAP, () => deliver(this.session.lastSnap)), // the session heard it first and made it complete
      net.on(S2C.EVENT, (m) => this.mounted && this.session.inGame(start) && this.game?.onEvent?.(m)),
      net.on('status', ({ status, reconnected }) => {
        if (status === 'open' && reconnected) this.game?.onReconnect?.();
      }),
      this.session.on('room', ({ room }) => this.mounted && this.game?.onRoom?.(room)),
      // Phone as controller: merged into Input like a gamepad, or a virtual
      // pointer, or straight to the game (see shared/pads.js).
      this.session.on('pad', (p) => this._onPad(p)),
      this.session.on('padState', () => this._padMark()),
    );

    this.padSpec = phonePad(start.game);
    this.gpSpec = gamepadSpec(start.game);
    this.pendingSnap = this.session.inGame(start) ? this.session.lastSnap : null; // a board game's state that came before this mount
    if (this.pane) this._buildPane();
    else this._buildDom(start);
    let mod;
    try {
      mod = await loadGameModule(start.game);
    } catch (err) {
      console.warn('Game module failed to load', err);
      this.stage.append(h('p', { class: 'game__error' }, 'Dit spel kon niet geladen worden. Ververs de pagina.'));
      return;
    }
    if (token !== this.currentMount) return; // unmounted meanwhile

    const meta = mod.meta;
    // Board games: canvas + side panel (turns, buttons). Realtime games: canvas only.
    let side = null;
    let canvasArea = this.stage;
    if (meta.layout === 'board') {
      canvasArea = h('div', { class: 'board-layout__canvas' });
      this.side = side = h('aside', { class: 'board-layout__side', 'aria-label': 'Spelinformatie' });
      this.stage.append(h('div', { class: 'board-layout' }, canvasArea, side));
    }
    this.view = createGameCanvas(canvasArea, meta);
    // Clicking the field takes the focus off a HUD button (🔊, ⛶ …): otherwise
    // Space would press that button again instead of reaching the game.
    canvasArea.addEventListener('pointerdown', () => {
      const el = document.activeElement;
      if (el && el !== document.body && this.root.contains(el) && el.closest('button, a')) el.blur();
    });
    const keyboard = this.pane ? !!this.pane.keyboard : true;
    if (meta.input !== false) this.input = new Input(meta.keys, this.gpSpec, { keyboard, pads: this.pads }); // meta.keys: game-specific key map (optional)
    else if (this.gpSpec?.mode !== 'board') this.gamepad = new PadReader(this.gpSpec, this.pads);
    if (!this.padOverlay) this._addPadButton(); // every game can be played with the phone
    if (this.padSpec?.mode === 'pointer') {
      this.pointer = createVirtualPointer(this.stage, { root: this.root, color: this.session.myPlayer?.color ?? 0 });
    }
    if (this.input && !this.pane && meta.touchControls !== false && isTouchDevice()) {
      this.touch = createTouchControls(this.root, this.input, { buttons: meta.touchButtons ?? [], arc: this.padSpec?.touch === 'arc' });
    }

    this.game = mod.createGame();
    this.game.mount(this.view, net, {
      session: this.session,
      input: this.input,
      gamepad: this.gamepad,
      keyboard,
      rumble: (kind) => this.pads.rumble(kind),
      sfx,
      start,
      side,
      reducedMotion: prefersReducedMotion(),
    });
    this.mounted = true;
    if (this.pendingSnap) {
      this.game.onSnapshot(this.pendingSnap);
      this.pendingSnap = null;
    }
    this.loop = createLoop({
      step: meta.step ?? 1 / 60,
      update: (dt) => this.game.update?.(dt),
      render: (alpha) => this.game.render(alpha),
      ticker: this.pane?.ticker ?? null,
    });
    this.loop.start();
    if (!this.pane) music.playMusic(start.game);
    if (keyboard) this.view.canvas.focus?.();
  }

  // A state from the paired phone.
  _onPad(p) {
    const mode = this.padSpec?.mode;
    if (mode === 'pointer') this.pointer?.feed(p);
    else if (mode === 'buttons') {
      if (this.mounted) this.game?.onPad?.(p);
    } else this.input?.setRemote(p.ax, p.ay, p.buttons, p.mode, p.rx, p.ry);
  }

  // 📱 in the HUD: pair a phone (its role per game in shared/pads.js).
  _addPadButton() {
    this.padOverlay = createPadOverlay(padLinkFor(this.session), { focusGame: () => this._focusGame() });
    if (this.pingEl) this.hud.insertBefore(this.padOverlay.button, this.pingEl.nextSibling);
    else this.hud.append(this.padOverlay.button);
    this.root.append(this.padOverlay.panel);
    this._padMark();
  }

  // A touch laptop with a paired phone: hide its own touch buttons (CSS).
  _padMark() {
    if (this.root.dataset) this.root.dataset.pad = this.session.pad.paired ? 'on' : '';
    if (!this.session.pad.connected) this._padReleased();
  }

  // Phone gone: nothing may stay held.
  _padReleased() {
    this.input?.setRemote(0, 0, 0);
    this.pointer?.reset();
    if (this.mounted) this.game?.onPad?.(RELEASED);
  }

  // --- Real controller (gamepad-nav.js calls these) -------------------------------------
  // What the controller drives instead of the game: the menu or the side panel.
  padScope() {
    if (this.menu?.isOpen) return { key: 'menu', roots: [this.menu.panel], scroller: this.menu.panel, back: () => this.menu.close() };
    this._padPanelCheck();
    if (this.inPanel) return { key: 'paneel', roots: [this.side], scroller: this.side, back: () => this._leavePanel() };
    return null;
  }

  // Start = menu, Select = controls list; bumpers leave the side panel. True when used.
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
    if (this.inPanel && !this.menu?.isOpen && went & (btn('LB') | btn('RB'))) {
      this._leavePanel();
      return true;
    }
    return false;
  }

  // Board games: cursor, or the pointer with the right stick. Other games read
  // the controller themselves (Input or ctx.gamepad).
  onGamepad(went, step, dt) {
    if (!this.mounted || this.gpSpec?.mode !== 'board') return;
    if (went & (btn('LB') | btn('RB'))) {
      this.inPanel = !!this.side;
      return;
    }
    const { rx, ry, raw } = this.pads;
    if (rx || ry || went & btn('RT')) this.arrow = true;
    if (step.dx || step.dy) {
      if (this.arrow) this.pointer?.reset();
      this.arrow = false;
    }
    if (this.arrow && this.pointer) {
      const k = Math.hypot(rx, ry) * ARROW_SPEED * dt;
      const held = raw | went;
      this.pointer.feed({
        mode: PAD_MODE.DELTA, rx: rx * k, ry: ry * k,
        buttons: (held & (btn('A') | btn('RT')) ? BTN.A : 0) | (went & btn('X') ? BTN.B : 0),
      });
      return;
    }
    if (went || step.dx || step.dy) this.game.onGamepad?.(went, step);
  }

  // The panel asks something (rematch, promotion, undo): go there, and back
  // when it is answered. Only for someone who plays with the controller.
  _padPanelCheck() {
    if (!this.side || this.gpSpec?.mode !== 'board' || !this.mounted) return;
    const ask = this.game.padPanel?.() ?? '';
    if (ask === this.panelAsk) return;
    this.panelAsk = ask;
    if (ask) this.inPanel = this.pads.usedWithin(60000);
    else if (this.inPanel) this._leavePanel();
  }

  _leavePanel() {
    this.inPanel = false;
    this._focusGame();
  }

  // Keyboard back to the game after the controls overlay closes: the canvas
  // when it takes focus (board games), otherwise away from the HUD button.
  _focusGame() {
    if (this.pane?.focusGame) return this.pane.focusGame();
    const canvas = this.view?.canvas;
    if (canvas && canvas.tabIndex >= 0) canvas.focus({ preventScroll: true });
    else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }

  // Splitscreen pane: only the field; the HUD bar belongs to split-host.js,
  // the pane header (name, colour) too. The 📱 button goes into that header.
  _buildPane() {
    clear(this.root);
    this.pingEl = null;
    this.hud = this.pane.header;
    this.stage = h('div', { class: 'game__stage' });
    this.root.append(this.stage);
  }

  _buildDom(start) {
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

    const t = this.session.room?.party?.tournament;
    const hud = h('div', { class: 'hud' },
      h('span', { class: 'hud__title' }, game?.title ?? ''),
      t && !t.done ? h('span', { class: 'hud__code hud__code--tour', title: 'Toernooi' }, icon('beker', 'icon--16'), `${t.played + 1} van ${t.length}`) : null,
      h('span', { class: 'hud__code', 'aria-label': `Kamercode ${this.session.room?.code ?? ''}` }, this.session.room?.code ?? ''),
      h('span', { class: 'hud__spacer' }),
      this.pingEl,
      musicBtn,
      muteBtn,
    );
    // Controls overlay (only for games with a list in shared/controls.js).
    const controls = createControlsOverlay(start.game, { focusGame: () => this._focusGame() });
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
      if (await confirmDialog('Terug naar de lobby?', 'Het spel stopt voor iedereen.', 'Stop spel')) this.session.send('toLobby');
    };
    const leave = async () => {
      if (await confirmDialog('Kamer verlaten?', 'Je plek wordt overgenomen door een bot of vrijgegeven.', 'Verlaat', { pad: false })) this.onLeave();
    };
    if (this.session.isHost) hud.append(h('button', { class: 'hud__btn hud__btn--text', type: 'button', onclick: toLobby }, 'Stop'));
    hud.append(h('button', { class: 'hud__btn hud__btn--text', type: 'button', onclick: leave }, 'Verlaat'));
    // Start on a controller.
    this.menu = createGamepadMenu({
      controls: controls ? () => controls.open() : null,
      toLobby: this.session.isHost ? toLobby : null,
      leave,
      look: gamepadSpec(start.game)?.look === true,
      focusGame: () => this._focusGame(),
    });

    this.hud = hud;
    this.stage = h('div', { class: 'game__stage' });
    this.root.append(hud, this.stage);
    if (controls) this.root.append(controls.panel);
    this.root.append(this.menu.panel);
    if (game?.kind === 'realtime') {
      this.root.append(h('p', { class: 'game__rotate-hint', 'aria-hidden': 'true' }, 'Tip: draai je telefoon voor een groter beeld'));
    }

    const tickPing = () => {
      const rtt = this.session.net?.rtt ?? 0;
      this.pingEl.textContent = rtt ? `${Math.round(rtt)} ms` : '… ms';
      this.pingEl.dataset.quality = rtt < 80 ? 'good' : rtt < 180 ? 'ok' : 'bad';
    };
    const pingTimer = setInterval(tickPing, 1000);
    this.cleanups.push(() => clearInterval(pingTimer));
  }

  unmount() {
    this.currentMount = 0;
    this.mounted = false;
    this.loop?.stop();
    this.loop = null;
    if (!this.pane) music.stopMusic();
    try {
      this.game?.unmount();
    } catch (err) {
      console.warn('unmount failed', err);
    }
    this.game = null;
    this.touch?.destroy();
    this.touch = null;
    this.pointer?.destroy();
    this.pointer = null;
    this.padSpec = null;
    this.padOverlay?.destroy();
    this.padOverlay = null;
    delete this.root.dataset.pad;
    this.input?.destroy();
    this.input = null;
    this.gamepad?.destroy();
    this.gamepad = null;
    this.gpSpec = null;
    this.menu?.destroy();
    this.menu = null;
    this.controls = null;
    this.side = null;
    this.inPanel = false;
    this.panelAsk = '';
    this.arrow = false;
    this.view?.destroy();
    this.view = null;
    for (const fn of this.cleanups) fn();
    this.cleanups = [];
    this.pendingSnap = null;
    if (!this.pane && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    clear(this.root);
  }
}
