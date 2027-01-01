// Splitscreen in the lobby: "Spelers op dit scherm" (docs/plan-splitscreen.md §3).
// Add a player on this screen, give each one a phone (its own pairing QR) or a
// controller ("press a button"), change name or colour, remove it.
import { C2S, ERROR_TEXT } from '../../shared/messages.js';
import { NAME_MAX_LENGTH, PLAYER_COLORS } from '../../shared/constants.js';
import { getGame } from '../../shared/catalog.js';
import { phonePad } from '../../shared/pads.js';
import { h, toast, dialog } from './core/ui.js';
import { gamepads } from './core/gamepad.js';
import { isTouchFirst } from './core/input.js';
import { padLinkFor } from './pad-link.js';
import * as sfx from './core/audio.js';
import { icon } from './core/icons.js';
import { initial } from './lobby-bits.js';

export function localBlock(party) {
  const room = party.main.room;
  const game = getGame(room?.game);
  const reason = party.blockReason();
  const list = h('ul', { class: 'local__list' });
  party.guests.forEach((g, i) => {
    if (g.myPlayer) list.append(guestRow(party, g, i + 2));
  });
  const add = h('button', {
    class: 'btn', type: 'button', 'data-key': 'local-add', disabled: !!reason || party.busy,
    'aria-describedby': reason ? 'local-reason' : null,
    onclick: () => addGuest(party),
  }, party.busy ? 'Speler toevoegen…' : [icon('plus'), 'Speler toevoegen op dit scherm']);
  const secret = game?.split === false && party.guests.length
    ? h('p', { class: 'padlink__warn' }, 'Dit spel heeft geheime informatie: met meer spelers op één scherm kan het niet starten. Zet de extra spelers op ‘Kijk mee’ of kies een ander spel.')
    : null;
  // Out of reach of the phone remote until phase M5 (docs/plan-telefoon-beter.md).
  return h('section', { class: 'panel local', 'aria-labelledby': 'local-title', 'data-pad': 'no' },
    h('h2', { id: 'local-title', class: 'panel__title' }, icon('spelers'), 'Spelers op dit scherm'),
    h('p', { class: 'muted small' }, party.guests.length
      ? 'Elke speler krijgt een eigen vak op dit scherm en bestuurt met een eigen telefoon of controller. Het toetsenbord blijft van jou.'
      : 'Met meer mensen voor dit scherm? Voeg ze toe: iedereen krijgt een eigen vak en speelt met een eigen telefoon of controller.'),
    list.children.length ? list : null,
    secret,
    needsPad(party) ? mainPadNotice(party) : null,
    h('div', { class: 'local__actions' }, add),
    reason ? h('p', { id: 'local-reason', class: 'muted small' }, reason) : null, // a greyed-out button always says why
  );
}

// A tablet has no keyboard, and a pane has no touch buttons: player 1 cannot
// steer a game with a stick without a phone or controller either. Games with a
// pointer (board games …) work by tapping in the pane. With random games or
// votes the next one is not known yet.
export function needsPad(party) {
  const { room, myPlayer } = party.main;
  if (!party.guests.length || myPlayer?.role !== 'player' || !isTouchFirst() || party.mainHasPad()) return false;
  return (room.party?.mode ?? 'free') !== 'free' || ['stick', 'twin'].includes(phonePad(room.game)?.mode);
}

function mainPadNotice(party) {
  const link = padLinkFor(party.main);
  return h('div', { class: 'local__notice' },
    h('p', { class: 'padlink__warn' }, `${party.main.myPlayer.name}, jij hebt ook een telefoon of controller nodig. Met meer spelers op één scherm zijn er geen knoppen op het scherm zelf. Alleen met een toetsenbord kan het zonder.`),
    link.isOpen ? null : h('button', { class: 'btn btn--small btn--pad', type: 'button', 'data-key': 'local-main-pad', onclick: () => link.open() }, icon('telefoon', 'icon--16'), 'Koppel jouw telefoon'));
}

async function addGuest(party) {
  sfx.play('click');
  try {
    const guest = await party.add();
    padLinkFor(guest).open(); // straight away: the QR for this player's phone
  } catch (err) {
    if (err.code === 'BUSY') return;
    sfx.play('error');
    toast(err.reason ?? ERROR_TEXT[err.code] ?? 'Toevoegen lukte niet.', { type: 'error' });
  }
}

function guestRow(party, g, n) {
  const p = g.myPlayer;
  const link = padLinkFor(g);
  const pad = party.padOf(g);
  const waiting = party.waitingPad?.session === g;
  let control = 'Nog geen telefoon of controller';
  if (g.pad.paired) control = g.pad.connected ? 'Telefoon gekoppeld' : 'Telefoon even weg';
  else if (pad >= 0) control = `Controller ${pad + 1}`;
  const tools = h('span', { class: 'player__tools' },
    h('button', {
      class: 'btn btn--small btn--pad', type: 'button', 'data-key': `local-pad-${p.id}`, 'aria-pressed': String(link.isOpen),
      onclick: () => (link.isOpen ? link.close() : link.open()),
      'aria-label': g.pad.paired ? `Telefoon van ${p.name}` : null,
    }, icon('telefoon', 'icon--16'), g.pad.paired ? null : 'Telefoon'),
    gamepads.supported ? h('button', {
      class: 'btn btn--small', type: 'button', 'data-key': `local-gp-${p.id}`, 'aria-pressed': String(waiting),
      onclick: () => (waiting ? party.cancelPad() : pad >= 0 ? party.releasePad(g) : party.assignPad(g).then((i) => i < 0 || toast(`Controller ${i + 1} is van ${g.myPlayer?.name ?? 'deze speler'}.`, { type: 'ok' }))),
    }, waiting ? 'Druk op een knop…' : [icon('controller', 'icon--16'), pad >= 0 ? 'Los' : 'Controller']) : null,
    h('button', {
      class: 'btn btn--small', type: 'button', 'data-key': `local-role-${p.id}`, 'aria-label': p.role === 'player' ? `Kijk mee: ${p.name}` : `Speel mee: ${p.name}`,
      onclick: () => g.send(C2S.ROLE, { role: p.role === 'player' ? 'spectator' : 'player' }),
    }, p.role === 'player' ? 'Kijk mee' : 'Speel mee'),
    h('button', { class: 'btn btn--small', type: 'button', 'data-key': `local-color-${p.id}`, 'aria-label': `Andere kleur voor ${p.name}`, onclick: () => g.send(C2S.COLOR) }, 'Kleur'),
    h('button', { class: 'btn btn--small', type: 'button', 'data-key': `local-name-${p.id}`, 'aria-label': `Naam van ${p.name} wijzigen`, onclick: () => rename(party, g) }, 'Naam'),
    h('button', {
      class: 'btn btn--small btn--ghost', type: 'button', 'data-key': `local-rm-${p.id}`, 'aria-label': `${p.name} van dit scherm halen`,
      onclick: async () => {
        const ok = await dialog({
          title: `${p.name} weghalen?`,
          body: 'Deze speler verlaat de kamer.',
          actions: [{ label: 'Annuleer', value: false }, { label: 'Haal weg', value: true, primary: true }],
          pad: false,
        });
        if (ok) party.remove(g);
      },
    }, icon('sluit')),
  );
  return h('li', { class: 'local__item' },
    h('div', { class: 'player', 'aria-label': `Speler ${n}, ${p.name}, kleur ${PLAYER_COLORS[p.color]?.name ?? ''}` },
      h('span', { class: 'player__chip', 'aria-hidden': 'true', dataset: { color: String(p.color) } }, initial(p.name)),
      h('span', { class: 'player__name' }, p.name),
      h('span', { class: 'player__status' }, p.role === 'player' ? control : `Kijkt mee, ${control.toLowerCase()}`),
      tools),
    link.isOpen || (g.pad.paired && !g.pad.connected) ? link.element() : null);
}

async function rename(party, g) {
  const input = h('input', { class: 'input', value: g.myPlayer?.name ?? '', maxlength: String(NAME_MAX_LENGTH), 'aria-label': 'Nieuwe naam', autocomplete: 'off', 'data-pad': 'no' });
  const ok = await dialog({
    title: 'Naam wijzigen',
    body: input,
    actions: [{ label: 'Annuleer', value: false }, { label: 'Opslaan', value: true, primary: true }],
  });
  const name = input.value.trim();
  if (!ok || !name) return;
  g.fixedName = name;
  party.save();
  g.send(C2S.NAME, { name });
}
