// Builds the static prototype pages in ../prototype/ from real catalog data.
// node docs/ontwerp-ui/tools/bouw-prototype.mjs
import { dot, dotV, icon, games, game, players, thumb, fiche, kraam, page, esc } from './lib.mjs';
import { lobbyPages } from './schermen-lobby.mjs';
import { extraPages } from './schermen-extra.mjs';

// --- Hub ---------------------------------------------------------------------
const NEW = ['crypt', 'duel'];
const counts = {
  all: games.length,
  action: games.filter((g) => g.kind === 'realtime').length,
  board: games.filter((g) => g.kind === 'board').length,
  quiz: games.filter((g) => g.kind === 'quiz').length,
  two: games.filter((g) => g.max === 2).length,
};

const modes = [
  ['free', 'Vrij kiezen', 'De host kiest elk spel.', true],
  ['vote', 'Stemmen', 'Iedereen stemt, het spel met de meeste stemmen gaat door.'],
  ['random', 'Willekeurig', 'Na elk spel trekt de arcade een nieuw spel.'],
  ['tournament', 'Toernooi', '3 tot 10 spellen. Wie de meeste wint, is kampioen.'],
];

const tile = (g) => `<li><a class="spel" href="lobby.html">
  ${thumb(g.id, 'spel__plaatje')}
  <span class="spel__naam">${esc(g.title)}</span>
  <span class="spel__info">${players(g)}</span>
</a></li>`;

const wide = (g) => `<li><a class="spel spel--breed" href="lobby.html">
  ${thumb(g.id, 'spel__plaatje')}
  <span class="spel__tekst">
    <span class="spel__nieuw">Nieuw</span>
    <span class="spel__naam">${esc(g.title)}</span>
    <span class="spel__regel">${esc(g.tagline)}</span>
    <span class="spel__info">${players(g)}</span>
  </span>
</a></li>`;

page('hub.html', {
  title: 'Hub',
  bodyClass: 'scherm-hub',
  body: `${kraam()}
<main id="main" class="pagina hub">
  <section class="hub__intro" aria-labelledby="hub-titel">
    <h1 id="hub-titel">Eén kamer, één code, en iedereen speelt mee.</h1>
    <p class="hub__lead">${games.length} eigen spellen voor 2 tot 6 spelers, van Dammen tot Turbo Kart GP. Maak een kamer en stuur de link of de code naar wie er meedoet. Lege plekken vullen bots, en een telefoon kan controller zijn.</p>
  </section>

  <form class="hub__kaartje kaartje kaartje--strook" action="lobby.html" aria-labelledby="code-titel">
    <div class="kaartje__strook">${dotV('Kamer')}</div>
    <div class="kaartje__lijf">
      <h2 id="code-titel" class="kaartje__kop">Heb je een code?</h2>
      <p class="zacht">Vier letters, van wie de kamer maakte.</p>
      <div class="code">
        <label class="visually-hidden" for="code">Kamercode</label>
        <input id="code" class="invoer code__invoer" value="KXQ" maxlength="4" autocapitalize="characters" spellcheck="false" autocomplete="off" aria-describedby="code-hulp">
        <button class="btn btn--actie" type="submit">Doe mee</button>
      </div>
      <p id="code-hulp" class="zacht klein">Zonder I, L en O, dus geen gedoe met 1 en 0.</p>
    </div>
  </form>

  <form class="hub__nieuw" action="lobby.html" aria-labelledby="nieuw-titel">
    <h2 id="nieuw-titel" class="visually-hidden">Nieuwe kamer</h2>
    <div class="veld hub__naam">
      <label class="veld__label" for="naam">Je speelt als</label>
      <input id="naam" class="invoer" value="Timon" autocomplete="nickname" maxlength="16">
    </div>
    <fieldset class="modi">
      <legend class="veld__label">Hoe kiezen jullie de spellen?</legend>
      ${modes.map(([v, name, text, on]) => `<label class="modus">
        <input type="radio" name="modus" value="${v}"${on ? ' checked' : ''}>
        <span class="modus__naam">${name}</span>
        <span class="modus__uitleg">${text}</span>
      </label>`).join('\n      ')}
    </fieldset>
    <button class="btn btn--actie btn--groot" type="submit">Maak een kamer</button>
  </form>

  <section class="rek" aria-labelledby="rek-titel">
    <div class="kop rek__kop">
      <h2 id="rek-titel">Of begin meteen met een spel</h2>
      <span class="kop__tal">${counts.all} spellen</span>
    </div>
    <div class="knoppenrij rek__filters" role="group" aria-label="Filter de spellen">
      <button type="button" aria-pressed="true">Alles<span class="tal">${counts.all}</span></button>
      <button type="button" aria-pressed="false">Actie<span class="tal">${counts.action}</span></button>
      <button type="button" aria-pressed="false">Bord en kaart<span class="tal">${counts.board}</span></button>
      <button type="button" aria-pressed="false">Quiz<span class="tal">${counts.quiz}</span></button>
      <button type="button" aria-pressed="false">Met z’n tweeën<span class="tal">${counts.two}</span></button>
    </div>
    <ul class="rek__nieuw">${NEW.map((id) => wide(game(id))).join('')}</ul>
    <ul class="rek__lijst">${games.filter((g) => !NEW.includes(g.id)).map(tile).join('')}</ul>
  </section>

  <footer class="voet zacht klein">
    <p>Eigen pixel art en eigen geluiden. Geen cookies, geen accounts. Je bijnaam blijft op dit apparaat.</p>
  </footer>
</main>`,
});

lobbyPages();
extraPages();

// --- Overview ----------------------------------------------------------------
const list = [
  ['hub.html', 'Hub', 'Gamekiezer, nieuwe kamer en meedoen met een code.'],
  ['lobby.html', 'Lobby', 'Kamerkaartje, spelers, spel en instellingen (host).'],
  ['party.html', 'Party-lobby: stemmen', 'Modus kiezen en stemmen met fiches.'],
  ['party-willekeurig.html', 'Party-lobby: willekeurig', 'De trekking en welke spellen meedoen.'],
  ['uitslag.html', 'Uitslag', 'Het bonnetje en de toernooistand.'],
  ['kiezer.html', 'Knokkerkiezer', 'Kermisknokkers, met de spelbalk erboven.'],
  ['pad.html', 'Telefoon: controller', 'Liggend, Turbo Kart GP.'],
  ['pad-koppel.html', 'Telefoon: gekoppeld', 'Staand: status en instellingen.'],
  ['onderdelen.html', 'Onderdelen', 'Knoppen, fiches, kaartjes, koppelblok, splitscreen, toast en dialoog.'],
];
page('index.html', {
  title: 'Overzicht',
  body: `${kraam()}
<main id="main" class="pagina overzicht">
  <h1>Ontwerp: de kaartjeskraam</h1>
  <p class="overzicht__lead zacht">Statisch prototype van de nieuwe vormgeving. Alleen HTML en CSS; de spellen zelf veranderen niet. Uitleg staat in <code>docs/ontwerp-ui/README.md</code>.</p>
  <ul class="overzicht__lijst">
    ${list.map(([f, t, d]) => `<li><a href="${f}"><span class="overzicht__naam">${t}</span><span class="zacht">${d}</span></a></li>`).join('\n    ')}
  </ul>
</main>`,
});

console.log('prototype gebouwd');
