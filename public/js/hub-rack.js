// The game rack on the hub: filters with real counts, the newest games wide,
// a tile per game (opens a room) with a small Solo button.
import { CATALOG, getGame } from '../../shared/catalog.js';
import { h, $ } from './core/ui.js';
import { icon } from './core/icons.js';
import { drawThumb } from './thumbs.js';

// The newest games, shown wide at the top of the rack (roadmap 10 and 11).
const NEW_GAMES = ['crypt', 'duel'];

let createRoom = () => {};

export function renderRack(opts) {
  createRoom = opts.createRoom;
  const available = Object.values(CATALOG).filter((g) => g.available);
  $('#hub-lead').textContent = `${available.length} eigen spellen voor 2 tot 6 spelers, van Dammen tot Turbo Kart GP. Maak een kamer en stuur de link of de code naar wie er meedoet. Lege plekken vullen bots, en een telefoon kan controller zijn.`;
  $('#games-count').textContent = `${available.length} spellen`;

  const games = Object.values(CATALOG).sort((a, b) => Number(b.available) - Number(a.available) || a.phase - b.phase);
  const playable = $('#games-playable');
  const fresh = $('#games-new');
  const soon = $('#games-soon');
  for (const game of games) {
    if (!game.available) soon.append(gameCard(game));
    else if (NEW_GAMES.includes(game.id)) fresh.append(gameCard(game, { wide: true }));
    else playable.append(gameCard(game));
  }
  // Nothing left to announce: hide the empty "Binnenkort" section.
  const nothingSoon = !soon.children.length;
  soon.hidden = nothingSoon;
  $('#soon-title').hidden = nothingSoon;
  renderFilters(available);

}

// Filters above the game rack, with real counts.
const FILTERS = [
  ['all', 'Alles', () => true],
  ['realtime', 'Actie', (g) => g.kind === 'realtime'],
  ['board', 'Bord en kaart', (g) => g.kind === 'board'],
  ['quiz', 'Quiz', (g) => g.kind === 'quiz'],
  ['two', 'Met z’n tweeën', (g) => g.max === 2],
];

function renderFilters(available) {
  const bar = $('#games-filter');
  const apply = (key) => {
    const test = FILTERS.find((f) => f[0] === key)[2];
    let shown = 0;
    for (const li of document.querySelectorAll('#games-new > li, #games-playable > li')) {
      const on = test(getGame(li.dataset.game));
      li.hidden = !on;
      if (on) shown++;
    }
    $('#games-new').hidden = ![...$('#games-new').children].some((li) => !li.hidden);
    $('#games-empty').hidden = shown > 0;
    for (const b of bar.children) b.setAttribute('aria-pressed', String(b.dataset.filter === key));
  };
  for (const [key, label, test] of FILTERS) {
    const n = available.filter(test).length;
    if (!n) continue;
    bar.append(h('button', { type: 'button', 'data-filter': key, 'aria-pressed': String(key === 'all'), onclick: () => apply(key) },
      label, h('span', { class: 'knoppenrij__tal' }, String(n))));
  }
}

function gameCard(game, { wide = false } = {}) {
  const thumb = h('canvas', { class: 'card__thumb', 'aria-hidden': 'true' });
  drawThumb(thumb, game.id);
  const players = game.min === game.max ? `${game.max} spelers` : `${Math.max(1, game.min)}–${game.max} spelers`;
  if (!game.available) {
    return h('li', { class: 'card card--soon', 'data-game': game.id },
      h('div', { class: 'card__open' }, thumb,
        h('span', { class: 'card__title' }, game.title),
        h('span', { class: 'card__info' }, 'Binnenkort speelbaar')));
  }
  const open = h('button', {
    class: 'card__open', type: 'button', 'data-key': `card-${game.id}`,
    onclick: () => createRoom(game.id),
  },
  thumb,
  h('span', { class: 'visually-hidden' }, 'Maak kamer: '),
  h('span', { class: 'card__text' },
    wide ? h('span', { class: 'card__new' }, 'Nieuw') : null,
    h('span', { class: 'card__title' }, game.title),
    wide ? h('span', { class: 'card__tagline' }, game.tagline) : null,
    h('span', { class: 'card__info' }, players)));
  const solo = game.bots ? h('button', {
    class: 'btn btn--small btn--ghost card__solo', type: 'button', 'data-key': `solo-${game.id}`,
    'aria-label': `${game.title} solo tegen bots`, onclick: () => createRoom(game.id, true),
  }, icon('bot', 'icon--16'), 'Solo') : null;
  return h('li', { class: `card${wide ? ' card--breed' : ''}`, 'data-game': game.id }, open, solo);
}

// Opened an invite link without a saved nickname: ask for it inline.
