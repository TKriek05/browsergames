// The arcade with a controller: moves the keyboard focus through the hub,
// the lobby, dialogs, the in-game menu and the side panel of board games.
// D-pad or left stick = move, A = press, B = back, Start = the main button
// (in a game: the menu), right stick = scroll. In a game without an open menu
// everything goes to the game (GameHost.onGamepad).
//
// It only moves the real focus and clicks real buttons, so everything the
// keyboard can do works, with the same focus ring. A text field you are
// typing in is never left by a stick (only by a press on the d-pad), and a
// <select> is changed with A, up/down, A (B = never mind).
//
// The paired phone can be the controller too, as a remote in the lobby
// (gamepads.remote). It presses buttons of this screen, so it never reaches
// an element inside [data-pad="no"]: kick, leave, pairing, names (the same
// list the virtual pointer of the phone skips).
import { gamepads } from './core/gamepad.js';
import { PAD_BUTTONS, padLabel } from '../../shared/gamepads.js';
import { h, toast } from './core/ui.js';

const FIRST_MS = 360; // held direction: first repeat after this long
const NEXT_MS = 120; // then every
const PUSH = 0.55; // stick this far out = a direction
const RELEASE = 0.35; // and back below this = let go
const SCROLL = 1100; // px/s with the right stick
const FOCUSABLE = 'button, a[href], input, select, textarea, summary, [tabindex="0"]';
const TEXT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number']);
const B = (name) => 1 << PAD_BUTTONS[name];

// The best target in a direction: rects are { x, y, w, h }. Close by along the
// direction, and preferably in the same row or column. -1 = nothing there.
export function nextTarget(from, rects, dx, dy) {
  let best = -1;
  let bestScore = Infinity;
  const horizontal = dx !== 0;
  const sign = horizontal ? dx : dy;
  const lo = (r) => (horizontal ? r.x : r.y);
  const size = (r) => (horizontal ? r.w : r.h);
  const lo2 = (r) => (horizontal ? r.y : r.x);
  const size2 = (r) => (horizontal ? r.h : r.w);
  const mid = (r) => lo(r) + size(r) / 2;
  const mid2 = (r) => lo2(r) + size2(r) / 2;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r === from) continue;
    const ahead = (mid(r) - mid(from)) * sign;
    if (ahead <= 1) continue;
    const gap = sign > 0 ? lo(r) - (lo(from) + size(from)) : lo(from) - (lo(r) + size(r));
    // Overlapping along the direction: next to it, not beyond it.
    if (gap < -Math.min(size(r), size(from)) * 0.5) continue;
    const side = Math.max(0, lo2(r) - (lo2(from) + size2(from)), lo2(from) - (lo2(r) + size2(r)));
    const score = Math.max(0, gap) + side * (horizontal ? 4 : 2) + Math.abs(mid2(r) - mid2(from)) * 0.15;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

// Stick + d-pad → one step at a time, repeating while held.
export function createRepeater() {
  let hx = 0;
  let hy = 0;
  let next = 0;
  const out = { dx: 0, dy: 0, stick: false };
  return {
    // raw: held buttons, tapped: presses since the last call.
    step(now, x, y, raw, tapped = 0) {
      out.dx = out.dy = 0;
      const all = raw | tapped;
      let nx = (all & B('Right') ? 1 : 0) - (all & B('Left') ? 1 : 0);
      let ny = (all & B('Down') ? 1 : 0) - (all & B('Up') ? 1 : 0);
      out.stick = !nx && !ny;
      if (out.stick) {
        const limit = hx || hy ? RELEASE : PUSH;
        if (Math.hypot(x, y) > limit) {
          if (Math.abs(x) > Math.abs(y)) nx = Math.sign(x);
          else ny = Math.sign(y);
        }
      } else if (nx && ny) ny = 0;
      // A fresh press on the d-pad always steps, also right after the stick.
      const fresh = !out.stick && (tapped & (B('Up') | B('Down') | B('Left') | B('Right'))) !== 0;
      if (fresh || nx !== hx || ny !== hy) {
        hx = nx;
        hy = ny;
        next = now + FIRST_MS;
        out.dx = nx;
        out.dy = ny;
      } else if ((nx || ny) && now >= next) {
        next = now + NEXT_MS;
        out.dx = nx;
        out.dy = ny;
      }
      return out;
    },
    reset() {
      hx = hy = 0;
    },
  };
}

const WAIT = Object.freeze({ key: 'wacht', roots: [], scroller: null }); // a pane while a menu is open
let remoteToldOnce = false; // the phone remote is explained once per page load

const isText = (el) => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && TEXT_TYPES.has(el.type)));
const isValue = (el) => el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type === 'range');

// Out of reach of the phone (kick, leave, pairing, names).
export const offLimits = (el) => !!el.closest?.('[data-pad="no"]');

function rectOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

// phone: the phone remote drives, so skip [data-pad="no"].
export function focusables(roots, phone = false) {
  const out = [];
  for (const root of roots) {
    if (!root) continue;
    for (const el of root.querySelectorAll(FOCUSABLE)) {
      if (el.disabled || el.type === 'hidden' || el.classList.contains('skip-link')) continue;
      if (el.closest('[hidden], [inert]') || !el.getClientRects().length) continue;
      if (phone && offLimits(el)) continue;
      out.push(el);
    }
  }
  return out;
}

// host: the GameHost. overlay: the "connection lost" overlay.
// busy(): someone waits for a button on a controller (splitscreen, "press a
// button"): that press, until it is let go, is not for the page.
// pane: { blocked() } for one player of a splitscreen (split-host.js), with
// the controllers of that player as pads. It only drives that pane: the board
// and its side panel. Dialogs and the menu belong to the nav of the page;
// while one is open (or blocked()) this player's controller does nothing.
// onFocus(el, remote): the nav moved the focus (remote: by the phone).
export function createGamepadNav({ host, overlay, pads = gamepads, sfx = null, busy = null, pane = null, onFocus = null }) {
  const sink = pads.sink();
  const repeater = createRepeater();
  let raf = 0;
  let last = 0;
  let lastRect = null; // where the focus was (the element may be gone after a render)
  let padFocus = null; // element we focused: a stick may leave it, also when it is a text field
  let edit = null; // { el, key, was } a <select> or slider being changed
  let scopeKey = '';
  let seen = pads.connected;
  let held = false; // busy() was true and its button is not let go yet

  // What the controller drives now: { key, roots, scroller, back? } or null (the game).
  function scope() {
    const dialogs = document.querySelectorAll('dialog[open]');
    if (pane) {
      if (dialogs.length || !overlay.hidden || document.body.dataset.view !== 'game' || pane.blocked()) return WAIT;
      return host.padScope();
    }
    if (dialogs.length) {
      const d = dialogs[dialogs.length - 1];
      return { key: 'dialog', roots: [d], scroller: d, back: () => d.close() };
    }
    if (!overlay.hidden) return { key: 'overlay', roots: [overlay], scroller: overlay };
    const view = document.body.dataset.view;
    if (view === 'game') return host.padScope();
    const el = document.getElementById(`view-${view}`);
    return { key: view, roots: [document.querySelector('.topbar'), el, document.querySelector('.toasts')], view: el, scroller: null };
  }

  function focus(el) {
    if (!el) return;
    document.body.dataset.input = 'gamepad'; // a clear focus ring (CSS)
    padFocus = el;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    lastRect = rectOf(el);
    onFocus?.(el, pads.remote);
  }

  // The main button, else the first button of the view itself (not the top bar).
  function defaultTarget(list) {
    const view = scope()?.view;
    return list.find((el) => el.matches('[data-key="start"], [data-key="ready"], [data-key="rematch"]'))
      ?? list.find((el) => el.matches('.btn--primary')) ?? (view && list.find((el) => view.contains(el))) ?? list[0] ?? null;
  }

  function move(s, dx, dy, stick) {
    const active = document.activeElement;
    if (isText(active) && active !== padFocus && stick) return; // typing: a drifting stick changes nothing
    const list = focusables(s.roots, pads.remote);
    if (!list.length) return;
    const inside = active && active !== document.body && s.roots.some((r) => r?.contains(active));
    const from = inside ? rectOf(active) : lastRect;
    if (!from) return focus(defaultTarget(list));
    const others = list.filter((el) => el !== active);
    const i = nextTarget(from, others.map(rectOf), dx, dy);
    if (i >= 0) {
      focus(others[i]);
      sfx?.play('hover');
    } else if (!inside) focus(defaultTarget(list));
  }

  // --- <select> and sliders -----------------------------------------------------
  function startEdit(el) {
    edit = { el, key: el.dataset.key ?? null, was: el.value };
    el.classList.add('is-gp-edit');
  }
  function endEdit(keep) {
    const { el, was } = edit;
    edit = null;
    el.classList.remove('is-gp-edit');
    if (!keep) el.value = was;
    else if (el.value !== was) el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function stepEdit(d) {
    const { el } = edit;
    if (el.tagName === 'SELECT') {
      const open = [...el.options].filter((o) => !o.disabled);
      const i = open.indexOf(el.selectedOptions[0]) + d;
      if (i >= 0 && i < open.length) el.value = open[i].value;
    } else {
      el.value = String(Number(el.value) - d * Number(el.step || 1) * 5);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  // The lobby re-renders on every room update: go on with the new element.
  function keepEdit() {
    if (edit.el.isConnected) return true;
    const again = edit.key && document.querySelector(`[data-key="${CSS.escape(edit.key)}"]`);
    if (!again || again.disabled) {
      edit = null;
      return false;
    }
    const value = edit.el.value;
    edit.el = again;
    again.value = value;
    again.classList.add('is-gp-edit');
    focus(again);
    return true;
  }

  function confirm(s) {
    const active = document.activeElement;
    const list = focusables(s.roots, pads.remote);
    if (!list.includes(active)) return focus(defaultTarget(list));
    if (isValue(active)) return startEdit(active);
    if (isText(active)) {
      const next = active.form?.querySelector('.btn--primary');
      if (next && active.value.trim()) focus(next);
      else toast('Typ dit met het toetsenbord.');
      return;
    }
    lastRect = rectOf(active);
    active.click();
  }

  function back(s) {
    if (s.back) return s.back();
    const root = s.view ?? s.roots[0];
    const click = root?.querySelector('[data-back="click"]');
    if (click && !(pads.remote && offLimits(click))) {
      click.click();
      return focus(document.querySelector(`[data-key="${CSS.escape(click.dataset.key ?? '')}"]`));
    }
    const spot = root?.querySelector('[data-back="focus"]');
    focus(spot && !(pads.remote && offLimits(spot)) ? spot : focusables([root], pads.remote)[0]);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    pads.poll();
    if (!pads.connected) {
      stop();
      return;
    }
    const s = scope();
    pads.capture(!!s);
    const went = sink.tapped;
    sink.tapped = 0;
    if (busy?.() || held) {
      held = !!busy?.() || pads.raw !== 0;
      repeater.reset();
      return;
    }
    if (edit && !keepEdit()) return;
    const d = repeater.step(now, pads.lx, pads.ly, pads.raw, went);
    const key = s?.key ?? 'spel';
    if (key !== scopeKey) {
      scopeKey = key;
      lastRect = null;
      if (edit) endEdit(false);
      // Another screen while you play with the controller: start at its main button.
      if (s && pads.usedWithin(4000) && !isText(document.activeElement)) focus(defaultTarget(focusables(s.roots, pads.remote)));
    }
    if (s === WAIT) return;
    if (document.body.dataset.view === 'game' && !s?.key.match(/^(dialog|overlay)$/) && host.padSystem(went)) return;
    if (!s) {
      host.onGamepad(went, d, dt);
      return;
    }
    if (went) document.body.dataset.input = 'gamepad';
    if (edit) {
      if (went & B('A')) endEdit(true);
      else if (went & B('B')) endEdit(false);
      else if (d.dx || d.dy) stepEdit(d.dy || d.dx);
      return;
    }
    if (went & B('A')) confirm(s);
    else if (went & B('B')) back(s);
    else if (went & B('Start')) {
      const main = defaultTarget(focusables(s.roots, pads.remote));
      if (main && main === document.activeElement) confirm(s);
      else focus(main);
    } else if (went & B('Select')) s.view?.querySelector('.ctl-block')?.scrollIntoView({ block: 'center' });
    else if (d.dx || d.dy) move(s, d.dx, d.dy, d.stick);
    if (pads.ry) (s.scroller ?? window).scrollBy(0, pads.ry * SCROLL * dt);
  }

  function start() {
    if (raf) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (edit) endEdit(false);
    pads.capture(false);
  }

  let wasRemote = false;
  let real = pads.list?.().length ?? 0; // real controllers (the phone remote is not in the list)
  const off = pads.onChange(() => {
    if (pads.connected) start();
    if (pads.connected) wasRemote = pads.remote;
    const before = real;
    real = pads.list?.().length ?? 0;
    if (pads.connected === seen) {
      // Still connected through the phone remote: a real controller came or went.
      if (!pane && seen && real !== before) toast(real > before ? 'Controller verbonden.' : 'Controller weg.', real > before ? { type: 'ok' } : undefined);
      return;
    }
    seen = pads.connected;
    if (pane) return; // the nav of the page says it
    if (seen && pads.remote) {
      if (!remoteToldOnce) toast('Telefoon als afstandsbediening: kruis = kiezen, OK = drukken, Terug = terug.', { type: 'ok' });
      remoteToldOnce = true;
    } else if (seen) toast(`${pads.name} verbonden. ${padLabel('A', pads.kind).text} = kiezen, ${padLabel('B', pads.kind).text} = terug.`, { type: 'ok' });
    else {
      delete document.body.dataset.input;
      if (!wasRemote) toast('Controller weg.');
    }
  });
  const poll = () => pads.poll();
  // Mouse or keys again: the normal focus ring.
  const human = (e) => {
    if (e.isTrusted) delete document.body.dataset.input;
  };
  window.addEventListener('gamepadconnected', poll);
  window.addEventListener('gamepaddisconnected', poll);
  if (!pane) for (const type of ['pointerdown', 'pointermove', 'keydown']) window.addEventListener(type, human, { passive: true, capture: true });
  pads.poll(); // already there (page reload)
  if (pads.connected) start();

  return {
    destroy() {
      stop();
      off();
      pads.dropSink(sink);
      window.removeEventListener('gamepadconnected', poll);
      window.removeEventListener('gamepaddisconnected', poll);
      for (const type of ['pointerdown', 'pointermove', 'keydown']) window.removeEventListener(type, human, { capture: true });
    },
  };
}

export const INSECURE_TEXT = 'Een controller werkt alleen als je de arcade opent via https of localhost.';
const DEAD_LABELS = { small: 'Klein', normal: 'Normaal', large: 'Groot (bij een versleten stick)' };
export const SENS_LABELS = { low: 'Langzaam', normal: 'Normaal', high: 'Snel' };

// Lobby: the connected controller with its settings, or null.
export function gamepadBlock(pads = gamepads) {
  if (!pads.connected || pads.remote) return null; // the phone remote has no settings
  const select = (key, label, options, value, onchange) => h('div', { class: 'field' },
    h('label', { for: `gp-${key}` }, label),
    h('select', { id: `gp-${key}`, class: 'select', 'data-key': `gp-${key}`, onchange: (e) => onchange(e.target.value) },
      ...options.map(([v, text]) => h('option', { value: String(v), selected: String(v) === String(value) }, text))));
  const list = pads.list();
  return h('section', { class: 'gp-block', 'aria-labelledby': 'gp-title' },
    h('h3', { id: 'gp-title', class: 'ctl-block__title' }, `Controller: ${pads.name}`),
    list.length > 1 ? select('index', 'Welke controller', [[-1, 'De laatst gebruikte'], ...list.map((p, i) => [p.index, `${i + 1}. ${p.id.replace(/\s*\(.*$/, '').slice(0, 40) || 'Controller'}`])], pads.chosen, (v) => pads.choose(Number(v))) : null,
    select('sens', 'Kijksnelheid', Object.entries(SENS_LABELS), pads.settings.sens, (v) => pads.set('sens', v)),
    select('dead', 'Dode zone', Object.entries(DEAD_LABELS), pads.settings.dead, (v) => pads.set('dead', v)),
    h('div', { class: 'field field--toggle' },
      h('input', { id: 'gp-rumble', type: 'checkbox', class: 'checkbox', 'data-key': 'gp-rumble', checked: pads.settings.rumble, onchange: (e) => pads.set('rumble', e.target.checked) }),
      h('label', { for: 'gp-rumble' }, 'Trillen bij een treffer of botsing')));
}
