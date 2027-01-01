// Laptop side of "phone as controller": ask for a pairing token, show it as a
// QR code, refresh it while it is open, show the pairing state and unpair.
// One instance per session (padLinkFor); the lobby and the in-game overlay
// both render its block. Looks different from the invite QR on purpose:
// a friend must not scan this one.
import { C2S } from '../../shared/messages.js';
import { PAD_TOKEN_REFRESH_MS } from '../../shared/constants.js';
import { createQr, drawQr } from './core/qr.js';
import { h, toast } from './core/ui.js';
import { icon } from './core/icons.js';

const links = new WeakMap();
let nextId = 0;

export function padLinkFor(session) {
  if (!links.has(session)) links.set(session, new PadLink(session));
  return links.get(session);
}

// The QR only works for a phone when the page is opened via a network address.
export function isLocalHost(hostname = location.hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost');
}

export const LOCALHOST_TEXT = 'Je opent de arcade via localhost. Een telefoon kan dat adres niet bereiken: open de arcade op deze computer via het netwerkadres (bijvoorbeeld http://192.168.1.20:3000) en toon de code opnieuw.';

class PadLink {
  constructor(session) {
    this.session = session;
    this.isOpen = false;
    this.token = null;
    this.refreshTimer = 0;
    this.listeners = new Set();
    this.qrCanvas = null;
    this.qrFor = null;
    this.id = ++nextId; // several players on one screen: ids and focus keys of its own
    this.titleId = `padlink-title-${this.id}`;
    this.who = ''; // splitscreen: whose phone this is (name), shown in the title
    session.on('padToken', ({ token }) => {
      if (!this.isOpen) return;
      this.token = token;
      this._changed();
    });
    session.on('padState', ({ paired, connected, prev, replaced }) => {
      if (replaced) toast('Andere telefoon gekoppeld. De vorige is losgekoppeld.', { type: 'ok' });
      else if (connected && !prev?.paired) toast('Telefoon gekoppeld.', { type: 'ok' });
      else if (!paired && prev?.paired) toast('Telefoon losgekoppeld.');
      if (connected) this.close(false); // the QR goes away as soon as a phone is paired
      this._changed();
    });
    // No QR (and no token refresh nobody sees) after leaving the room or once
    // the game starts; the in-game overlay opens it again on request.
    session.on('left', () => this.close());
    session.on('start', () => this.close());
  }

  get state() {
    return this.session.pad;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _changed() {
    for (const fn of [...this.listeners]) fn();
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.token = null;
    if (!isLocalHost()) {
      this._ask();
      this.refreshTimer = setInterval(() => this._ask(), PAD_TOKEN_REFRESH_MS);
    }
    this._changed();
  }

  close(notify = true) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.token = null;
    clearInterval(this.refreshTimer);
    this.refreshTimer = 0;
    if (notify) this._changed();
  }

  _ask() {
    this.session.send(C2S.PAD_TOKEN);
  }

  unpair() {
    this.session.send(C2S.PAD_UNPAIR);
  }

  get url() {
    return this.token ? `${location.origin}/pad#${this.token}` : '';
  }

  _qr() {
    if (this.qrFor !== this.token) {
      const canvas = h('canvas', { class: 'qr qr--pad', role: 'img', 'aria-label': 'QR-code om je eigen telefoon als controller te koppelen' });
      try {
        const qr = createQr(this.url);
        const px = 5;
        canvas.width = canvas.height = (qr.size + 8) * px;
        drawQr(canvas.getContext('2d'), qr, px, { dark: '#1d1a14', light: '#ffffff' });
      } catch {
        /* link too long: cannot happen with a 22-character token */
      }
      this.qrCanvas = canvas;
      this.qrFor = this.token;
    }
    return this.qrCanvas;
  }

  // The block for the lobby or the in-game overlay.
  element({ onHide } = {}) {
    const { paired, connected } = this.state;
    const body = [];
    if (paired) {
      body.push(
        h('p', { class: 'padlink__status', 'data-state': connected ? 'on' : 'lost' },
          connected ? 'Je telefoon is gekoppeld en stuurt jouw speler aan.' : 'Je telefoon is even weg. Hij komt vanzelf terug zodra het scherm weer aan is.'),
        h('button', { class: 'btn btn--small', type: 'button', 'data-key': `pad-unpair-${this.id}`, onclick: () => this.unpair() }, 'Telefoon ontkoppelen'),
      );
    } else if (!this.isOpen) {
      body.push(
        h('p', { class: 'muted small' }, 'Gebruik je eigen telefoon als knoppen. Je speelt gewoon op dit scherm.'),
        h('button', { class: 'btn btn--small', type: 'button', 'data-key': `pad-open-${this.id}`, onclick: () => this.open() }, 'Toon koppelcode'),
      );
    } else if (isLocalHost()) {
      body.push(h('p', { class: 'padlink__warn' }, LOCALHOST_TEXT));
    } else {
      body.push(
        this.token ? this._qr() : h('p', { class: 'muted small' }, 'Koppelcode ophalen…'),
        h('p', { class: 'padlink__warn padlink__warn--stop' }, h('strong', {}, 'Niet doorsturen.'), ' Scan met je eigen telefoon: wie deze code scant, bestuurt jouw speler.'),
        h('p', { class: 'muted small' }, 'De code werkt één keer en ververst zichzelf.'),
      );
    }
    if (this.isOpen && !paired) {
      body.push(h('button', { class: 'btn btn--small', type: 'button', 'data-key': `pad-hide-${this.id}`, onclick: () => { this.close(); onHide?.(); } }, 'Verberg'));
    }
    // Pairing is never done by a phone (the remote skips it, gamepad-nav.js).
    return h('section', { class: 'padlink papier', 'aria-labelledby': this.titleId, 'data-pad': 'no' },
      h('h3', { id: this.titleId, class: 'padlink__title' }, icon('telefoon'), this.who ? `Telefoon van ${this.who}` : 'Telefoon als controller'),
      ...body);
  }
}
