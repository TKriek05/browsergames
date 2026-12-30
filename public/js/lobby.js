// Shared lobby UI for every game: room code + share options, player list with
// colours and ready state, host controls (settings, bots, kick, start),
// quick reactions and the results of the last round.
import { PLAYER_COLORS, BOT_LEVELS, NAME_MAX_LENGTH } from '../../shared/constants.js';
import { C2S, REACTIONS } from '../../shared/messages.js';
import { getGame, BOT_LEVEL_LABELS } from '../../shared/catalog.js';
import { settingLabel, settingVisible } from '../../shared/settings.js';
import { checkCanStart } from '../../shared/lobbyrules.js';
import { h, clear, preserveFocus, toast, copyText, dialog } from './core/ui.js';
import { PARTY_MODE_LABELS, votesPick } from '../../shared/party.js';
import { PartyUi } from './party.js';
import { controlsBlock } from './controls-panel.js';
import { createQr, drawQr } from './core/qr.js';
import { local } from './core/storage.js';
import { gamepads } from './core/gamepad.js';
import { padLinkFor, isLocalHost, LOCALHOST_TEXT } from './pad-link.js';
import * as sfx from './core/audio.js';
import { localBlock } from './local-lobby.js';
import { dotText } from './core/dots.js';
import { icon } from './core/icons.js';

// First letter for the player's fiche (colour is never the only cue).
export const initial = (name) => (Array.from(String(name ?? '').trim())[0] ?? '?').toUpperCase();
// Votes count in vote mode and as advice in free mode; never with random draws.
const votesShown = (room) => room.state === 'lobby' && (votesPick(room.party) || room.party.mode === 'free');

export class Lobby {
  constructor(root, session, { onLeave, party = null }) {
    this.root = root;
    this.session = session;
    this.onLeave = onLeave;
    this.local = party; // splitscreen: the other players on this screen (local-party.js)
    party?.onChange(() => !this.root.hidden && this.render());
    this.showQr = false;
    this.botLevel = local.get('botLevel', 'normal');
    this.party = new PartyUi(this);
    session.on('room', ({ room, prev }) => {
      if (!room) return;
      this._sounds(room, prev);
      this.party.noteRoom(room);
      if (!this.root.hidden) this.render();
    });
    session.on('react', (msg) => this.showReaction(msg.id, msg.r));
    this.pad = padLinkFor(session);
    this.pad.onChange(() => !this.root.hidden && this.render());
    gamepads.onChange(() => !this.root.hidden && this.render());
  }

  get link() {
    return `${location.origin}/?room=${this.session.room?.code ?? ''}`;
  }

  _sounds(room, prev) {
    if (!prev || prev.code !== room.code) return;
    if (room.players.length > prev.players.length) sfx.play('join');
    else if (room.players.length < prev.players.length) sfx.play('leave');
    else if (room.players.filter((p) => p.ready).length > prev.players.filter((p) => p.ready).length) sfx.play('ready');
  }

  send(type, payload) {
    sfx.play('click');
    this.session.send(type, payload);
  }

  render() {
    const room = this.session.room;
    if (!room) return;
    preserveFocus(this.root, () => {
      clear(this.root);
      this.root.append(this._build(room));
    });
  }

  _build(room) {
    const game = getGame(room.game);
    const me = this.session.myPlayer;
    const isHost = this.session.isHost;
    const seated = room.players.filter((p) => p.role === 'player').sort((a, b) => a.slot - b.slot);
    const spectators = room.players.filter((p) => p.role === 'spectator');
    const party = room.party.mode !== 'free';

    const wrap = h('div', { class: `lobby${party ? ' lobby--party' : ''}` });
    wrap.append(h('h1', { class: 'visually-hidden' }, party ? `Party-lobby, ${PARTY_MODE_LABELS[room.party.mode]}` : 'Lobby'));

    // Last game's receipt next to the tournament standings.
    const tournament = this.party.tournament(room, isHost);
    const results = room.results ? this._results(room) : null;
    if (tournament || results) wrap.append(h('div', { class: 'lobby__uitslag' }, results, tournament));

    // --- Left: room ticket, phone, players on this screen, players ------------------------
    const left = h('div', { class: 'lobby__links' }, this._ticket(room, game, seated));
    if (this.pad.isOpen || this.session.pad.paired) left.append(this.pad.element());
    if (this.local && (!me?.group)) left.append(localBlock(this.local));

    const list = h('ul', { class: 'players' });
    for (const p of seated) list.append(this._playerRow(p, room, isHost));
    for (let i = seated.length; i < game.max; i++) {
      const canAdd = isHost && game.bots && room.players.length < 6;
      list.append(h('li', { class: 'player player--empty' },
        h('span', { class: 'player__chip', 'aria-hidden': 'true' }),
        h('span', { class: 'player__name' }, 'Vrije plek'),
        canAdd ? h('button', { class: 'btn btn--small player__add', type: 'button', 'data-key': `addbot-${i}`, onclick: () => this.send(C2S.ADD_BOT, { level: this.botLevel }) }, icon('plus', 'icon--16'), 'Bot erbij') : null,
      ));
    }
    const playersPanel = h('section', { class: 'panel', 'aria-labelledby': 'players-title' },
      h('h2', { id: 'players-title', class: 'panel__title' }, 'Spelers', h('span', { class: 'panel__count' }, `${seated.length} van ${game.max}`)),
      list,
    );
    if (spectators.length) {
      const specList = h('ul', { class: 'players players--spectators' });
      for (const p of spectators) specList.append(this._playerRow(p, room, isHost));
      playersPanel.append(h('h3', { class: 'panel__subtitle' }, `Toeschouwers (${spectators.length})`), specList);
    }
    if (me) {
      playersPanel.append(h('div', { class: 'lobby__mine', role: 'group', 'aria-label': 'Jouw plek' },
        h('button', {
          class: 'btn btn--small', type: 'button', 'data-key': 'role',
          onclick: () => this.send(C2S.ROLE, { role: me.role === 'player' ? 'spectator' : 'player' }),
        }, me.role === 'player' ? 'Kijk alleen mee' : 'Speel mee'),
        h('button', { class: 'btn btn--small', type: 'button', 'data-key': 'color', onclick: () => this.send(C2S.COLOR) }, 'Andere kleur'),
        h('button', { class: 'btn btn--small', type: 'button', 'data-key': 'rename', onclick: () => this._rename() }, 'Naam wijzigen'),
        h('button', { class: 'btn btn--small btn--ghost', type: 'button', 'data-key': 'leave', 'data-back': 'focus', onclick: () => this.onLeave() }, icon('terug', 'icon--16'), 'Verlaat kamer')));
    }
    playersPanel.append(h('div', { class: 'reactions', role: 'group', 'aria-label': 'Snelle reacties' },
      ...REACTIONS.map((text, i) => h('button', {
        class: 'reactions__btn', type: 'button', 'data-key': `react-${i}`, 'aria-label': `Reageer: ${text}`,
        onclick: () => this.session.send(C2S.REACT, { r: i }),
      }, text))));
    left.append(playersPanel);

    // --- Right: the game (party mode, card, tools, grid), settings, start bar -------------
    const gamePanel = h('section', { class: 'panel panel--game', 'aria-labelledby': 'settings-title' },
      h('h2', { id: 'settings-title', class: party ? 'panel__title' : 'visually-hidden' }, party ? 'Spellen kiezen' : 'Spel'),
      this.party.modeControls(room, isHost),
      this.party.gameCard(room),
      this.party.gameTools(room, isHost));
    const grid = this.party.gameGrid(room);
    const settingsPanel = h('section', { class: 'panel panel--settings', 'aria-labelledby': 'opts-title' },
      h('h2', { id: 'opts-title', class: 'panel__title' }, 'Instellingen'));
    const fields = h('div', { class: 'lobby__velden' });
    if (!game.settings.length) fields.append(h('p', { class: 'muted small' }, 'Dit spel heeft geen instellingen.'));
    for (const s of game.settings) {
      if (!settingVisible(s, room.settings)) continue; // e.g. lives only matter on lives
      const id = `setting-${s.key}`;
      if (isHost && s.type === 'toggle') {
        fields.append(h('div', { class: 'field field--toggle' },
          h('input', {
            id, type: 'checkbox', class: 'checkbox', 'data-key': id, checked: room.settings[s.key] === true,
            onchange: (e) => this.send(C2S.SETTINGS, { settings: { [s.key]: e.target.checked } }),
          }),
          h('label', { for: id }, s.label)));
      } else if (isHost) {
        const select = h('select', {
          id, class: 'select', 'data-key': id,
          onchange: (e) => {
            const opt = s.options.find((o) => String(o.value) === e.target.value);
            if (opt) this.send(C2S.SETTINGS, { settings: { [s.key]: opt.value } });
          },
        }, ...s.options.map((o) => h('option', { value: String(o.value), selected: o.value === room.settings[s.key] }, o.label)));
        fields.append(h('div', { class: 'field' }, h('label', { for: id }, s.label), select));
      } else {
        fields.append(h('div', { class: 'field field--readonly' },
          h('span', { class: 'field__label' }, s.label),
          h('span', { class: 'field__value' }, settingLabel(room.game, s.key, room.settings[s.key]))));
      }
    }
    if (isHost && game.bots) {
      const levelSelect = h('select', {
        id: 'bot-level', class: 'select', 'data-key': 'bot-level',
        onchange: (e) => { this.botLevel = e.target.value; local.set('botLevel', this.botLevel); },
      }, ...BOT_LEVELS.map((l) => h('option', { value: l, selected: l === this.botLevel }, BOT_LEVEL_LABELS[l])));
      fields.append(
        h('div', { class: 'field' }, h('label', { for: 'bot-level' }, 'Niveau nieuwe bots'), levelSelect),
        h('button', {
          class: 'btn', type: 'button', 'data-key': 'fill-bots',
          disabled: seated.length >= game.max || room.players.length >= 6,
          onclick: () => this.send(C2S.FILL_BOTS, { level: this.botLevel }),
        }, 'Vul lege plekken met bots'),
      );
    }
    settingsPanel.append(fields);
    const controls = controlsBlock(room.game);
    if (controls) settingsPanel.append(controls);
    else if (game.controls) settingsPanel.append(h('p', { class: 'muted small' }, `Besturing: ${game.controls}`));

    // --- Start bar: why you can or cannot start, and the one action -----------------------
    const check = checkCanStart(room);
    let action = null;
    if (isHost) {
      action = h('button', {
        class: 'btn btn--primary btn--big startbalk__knop', type: 'button', 'data-key': 'start',
        disabled: !check.ok, 'aria-describedby': 'start-reason',
        onclick: () => this.send(C2S.START),
      }, 'Start spel');
    } else if (me?.role === 'player') {
      action = h('button', {
        class: `btn btn--big startbalk__knop ${me.ready ? 'btn--ok' : 'btn--primary'}`, type: 'button', 'data-key': 'ready',
        'aria-pressed': String(me.ready),
        onclick: () => this.send(C2S.READY, { ready: !me.ready }),
      }, me.ready ? [icon('vink'), 'Klaar'] : 'Ik ben klaar');
    }
    let reason = check.reason;
    if (check.ok) reason = isHost ? 'Iedereen is klaar. Start maar!' : 'Wachten tot de host start…';
    else if (!isHost && me?.role === 'player' && !me.ready) reason = 'Druk op ‘Ik ben klaar’ als je zover bent.';
    if (!isHost && me?.role === 'player' && me.ready && !check.ok) reason = `${reason} Nog eens drukken = toch niet klaar.`;
    const bar = h('div', { class: `startbalk papier${action ? '' : ' startbalk--alleen'}` },
      h('p', { id: 'start-reason', class: 'startbalk__reden', role: 'status' }, reason), action);

    wrap.append(left, h('div', { class: 'lobby__rechts' }, gamePanel, grid, settingsPanel, bar));
    return wrap;
  }

  // The room ticket: stub, the code in printer dots, the link and sharing.
  _ticket(room, game, seated) {
    const spelled = room.code.split('').join(' ');
    const share = h('div', { class: 'kamerkaart__acties' },
      h('button', { class: 'btn btn--small', type: 'button', 'data-key': 'copy', onclick: () => this._copy() }, icon('kopieer', 'icon--16'), 'Kopieer link'),
      navigator.share ? h('button', { class: 'btn btn--small', type: 'button', 'data-key': 'share', onclick: () => this._share(game) }, icon('delen', 'icon--16'), 'Delen') : null,
      h('button', {
        class: 'btn btn--small', type: 'button', 'data-key': 'qr', 'aria-expanded': String(this.showQr), 'aria-controls': 'lobby-qr',
        onclick: () => { this.showQr = !this.showQr; this.render(); },
      }, icon('qr', 'icon--16'), this.showQr ? 'Verberg QR' : 'QR-code'),
      h('button', {
        class: 'btn btn--small btn--pad', type: 'button', 'data-key': 'pad', 'aria-pressed': String(this.pad.isOpen || this.session.pad.paired),
        title: 'Je eigen telefoon als controller',
        onclick: () => (this.pad.isOpen ? this.pad.close() : this.pad.open()),
      }, icon('telefoon', 'icon--16'), this.session.pad.paired ? 'Telefoon gekoppeld' : 'Telefoon als controller'),
    );
    return h('section', { class: 'kamerkaart kaartje papier', 'aria-labelledby': 'room-title' },
      h('div', { class: 'kaartje__strook' }, dotText('Kamer', { vertical: true }),
        h('span', { class: 'kamerkaart__plek' }, `${seated.length} van ${game.max}`)),
      h('div', { class: 'kaartje__lijf kamerkaart__lijf' },
        h('div', { class: 'kamerkaart__code' },
          h('h2', { id: 'room-title', class: 'kamerkaart__label' }, room.party.mode === 'free' ? 'Kamercode' : `Kamercode, party: ${PARTY_MODE_LABELS[room.party.mode].toLowerCase()}`),
          dotText(room.code, { label: `Kamercode ${spelled}`, cls: 'kamerkaart__dots' }),
          h('p', { class: 'muted small kamerkaart__link' }, 'Deel de link of de code. Wie hem opent, zit meteen in deze lobby: ',
            h('span', { class: 'kamerkaart__url' }, this.link.replace(/^https?:\/\//, ''))),
          share),
        this.showQr ? this._qr() : null));
  }

  _playerRow(p, room, isHost) {
    const isMe = p.id === this.session.me;
    const here = !isMe && !!p.group && (p.group === this.session.me || p.group === this.session.myPlayer?.group); // on this screen
    const color = PLAYER_COLORS[p.color];
    const chip = h('span', { class: 'player__chip', 'aria-hidden': 'true', dataset: { color: String(p.color) } }, initial(p.name));
    const nameEl = h('span', { class: 'player__name' }, p.name);
    const badges = h('span', { class: 'player__badges' });
    if (p.id === room.hostId) badges.append(h('span', { class: 'badge' }, icon('host', 'icon--16'), 'Host'));
    if (isMe) badges.append(h('span', { class: 'badge' }, 'Jij'));
    else if (here) badges.append(h('span', { class: 'badge' }, 'Dit scherm'));
    if (isMe && this.session.pad.paired) badges.append(h('span', { class: 'badge', title: 'Telefoon gekoppeld' }, icon('telefoon', 'icon--16'), h('span', { class: 'visually-hidden' }, 'Telefoon gekoppeld')));
    if (p.bot) badges.append(h('span', { class: 'badge' }, icon('bot', 'icon--16'), `Bot, ${BOT_LEVEL_LABELS[p.bot].toLowerCase()}`));

    let status;
    if (!p.connected) status = h('span', { class: 'player__status player__status--away' }, 'Verbinding weg…');
    else if (p.role === 'spectator') status = h('span', { class: 'player__status' }, p.wants ? 'Wacht op een plek' : 'Kijkt mee');
    else if (p.vote && votesShown(room)) status = h('span', { class: 'player__status' }, getGame(p.vote)?.title ?? '');
    else if (p.bot || p.id === room.hostId || p.ready) status = h('span', { class: 'player__status player__status--ok' }, icon('vink', 'icon--16'), 'Klaar');
    else status = h('span', { class: 'player__status' }, 'Nog niet klaar');

    const tools = h('span', { class: 'player__tools' });
    if (isHost && p.bot && room.state === 'lobby') {
      const id = `lvl-${p.id}`;
      tools.append(
        h('label', { class: 'visually-hidden', for: id }, `Niveau van ${p.name}`),
        h('select', {
          id, class: 'select select--small', 'data-key': id,
          onchange: (e) => this.send(C2S.BOT_LEVEL, { id: p.id, level: e.target.value }),
        }, ...BOT_LEVELS.map((l) => h('option', { value: l, selected: l === p.bot }, BOT_LEVEL_LABELS[l]))),
        h('button', { class: 'icon-btn', type: 'button', 'data-key': `rm-${p.id}`, 'aria-label': `Verwijder ${p.name}`, onclick: () => this.send(C2S.REMOVE_BOT, { id: p.id }) }, icon('sluit')),
      );
    } else if (isHost && !isMe && !here && !p.bot) {
      tools.append(h('button', {
        class: 'icon-btn', type: 'button', 'data-key': `kick-${p.id}`, 'aria-label': `Verwijder ${p.name} uit de kamer`, title: 'Uit de kamer zetten',
        onclick: async () => {
          const ok = await dialog({
            title: `${p.name} verwijderen?`,
            body: 'Deze speler wordt uit de kamer gezet.',
            actions: [{ label: 'Annuleer', value: false }, { label: 'Verwijder', value: true, primary: true }],
          });
          if (ok) this.send(C2S.KICK, { id: p.id });
        },
      }, icon('sluit')));
    }
    if (!tools.children.length) tools.hidden = true;

    return h('li', {
      class: `player ${isMe || here ? 'player--me' : ''} ${p.connected ? '' : 'player--away'}`,
      dataset: { player: p.id },
      'aria-label': `${p.name}, kleur ${color.name}${p.id === room.hostId ? ', host' : ''}${isMe ? ', jij' : ''}`,
    }, chip, nameEl, badges, status, tools);
  }

  // The receipt of the last game: stamp, winner, places in printer dots.
  _results(room) {
    const r = room.results;
    const allTied = r.rows.length > 1 && r.rows.every((row) => row.rank === r.rows[0].rank); // a draw
    const winners = r.rows.filter((row) => row.rank === 1);
    const title = getGame(r.game)?.title ?? r.title;
    const table = h('table', { class: 'results bon__tabel' },
      h('caption', { class: 'visually-hidden' }, r.title),
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Plaats')),
        h('th', { scope: 'col' }, 'Speler'),
        ...r.columns.map((c) => h('th', { scope: 'col', class: 'getal' }, c)))),
      h('tbody', {}, ...r.rows.map((row) => h('tr', { class: row.id === this.session.me ? 'is-me' : '' },
        h('td', {}, allTied ? h('span', { class: 'bon__gelijk' }, '=') : dotText(String(row.rank), { label: `${row.rank}e`, cls: 'bon__plaats dots--vet' })),
        h('th', { scope: 'row' }, h('span', { class: 'bon__speler' },
          h('span', { class: 'player__chip player__chip--small', dataset: { color: String(row.color) }, 'aria-hidden': 'true' }, initial(row.name)),
          row.name, row.id === this.session.me ? h('span', { class: 'muted bon__jij' }, ' (jij)') : null)),
        ...row.values.map((v) => h('td', { class: 'getal' }, String(v)))))));
    const top = winners[0];
    const headline = allTied ? 'Gelijkspel'
      : winners.length > 1 ? `${winners.map((w) => w.name).join(' en ')} winnen`
        : top ? `${top.name} wint` : '';
    return h('article', { class: 'bon papier', 'aria-labelledby': 'results-title' },
      h('header', { class: 'bon__kop' },
        dotText('Uitslag', { cls: 'bon__stempel dots--vet' }),
        h('h2', { id: 'results-title', class: 'bon__spel' }, title)),
      headline ? h('div', { class: 'bon__winnaar' },
        top && !allTied ? h('span', { class: 'player__chip player__chip--groot', dataset: { color: String(top.color) }, 'aria-hidden': 'true' }, initial(top.name)) : null,
        h('p', { class: 'bon__wint' }, headline)) : null,
      table);
  }

  _qr() {
    const canvas = h('canvas', { class: 'qr', role: 'img', 'aria-label': `QR-code met de link ${this.link}` });
    try {
      const qr = createQr(this.link);
      const px = 5;
      canvas.width = canvas.height = (qr.size + 8) * px;
      drawQr(canvas.getContext('2d'), qr, px, { dark: '#1d1a14', light: '#f3e7b3' });
    } catch {
      /* link too long: unlikely */
    }
    return h('figure', { class: 'lobby__qr', id: 'lobby-qr' },
      canvas,
      h('figcaption', { class: 'muted small' }, 'Scan met een telefoon om mee te doen als speler.'),
      isLocalHost() ? h('p', { class: 'padlink__warn' }, LOCALHOST_TEXT) : null);
  }

  async _copy() {
    if (await copyText(this.link)) {
      sfx.play('coin');
      toast('Link gekopieerd!', { type: 'ok' });
    } else {
      await dialog({
        title: 'Kopieer de link',
        body: h('input', { class: 'input', value: this.link, readonly: true, 'aria-label': 'Link naar de kamer', onfocus: (e) => e.target.select() }),
      });
    }
  }

  async _share(game) {
    try {
      const what = this.session.room.party?.mode === 'free' ? game.title : 'een party';
      await navigator.share({ title: `${what} in Timon's Arcade`, text: `Doe mee met ${what}! Code: ${this.session.room.code}`, url: this.link });
    } catch {
      /* user cancelled */
    }
  }

  async _rename() {
    const me = this.session.myPlayer;
    const input = h('input', { class: 'input', value: me?.name ?? '', maxlength: String(NAME_MAX_LENGTH), 'aria-label': 'Nieuwe bijnaam', autocomplete: 'nickname' });
    const ok = await dialog({
      title: 'Naam wijzigen',
      body: input,
      actions: [{ label: 'Annuleer', value: false }, { label: 'Opslaan', value: true, primary: true }],
    });
    const name = input.value.trim();
    if (ok && name) {
      local.set('name', name);
      this.send(C2S.NAME, { name });
    }
  }

  // A short text bubble next to the player's row (or in the corner during a game).
  showReaction(playerId, index) {
    const text = REACTIONS[index];
    if (!text) return;
    sfx.play('react');
    const row = this.root.hidden ? null : this.root.querySelector(`[data-player="${CSS.escape(playerId)}"]`);
    const bubble = h('span', { class: 'reaction-float papier', 'aria-hidden': 'true' }, text);
    if (row) row.append(bubble);
    else {
      const name = this.session.room?.players.find((p) => p.id === playerId)?.name ?? '';
      bubble.classList.add('reaction-float--corner');
      bubble.prepend(h('strong', {}, `${name}: `));
      document.body.append(bubble);
    }
    setTimeout(() => bubble.remove(), 1800);
  }
}
