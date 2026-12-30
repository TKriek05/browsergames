// Lobby, party-lobby (stemmen, willekeurig) and the result screen.
import { dot, dotV, icon, games, game, players, thumb, fiche, kraam, page, esc } from './lib.mjs';

const leave = `<a class="btn btn--kaal btn--klein kraam__verlaat" href="hub.html">${icon('terug', 'icon--16')}<span class="kraam__verlaat-tekst">Verlaat kamer</span></a>`;

export function roomTicket({ seats = '4 van 6', qr = true } = {}) {
  return `<section class="kamerkaart kaartje kaartje--strook" aria-labelledby="kamer-titel">
  <div class="kaartje__strook">${dotV('Kamer')}<span class="kamerkaart__plek">${seats}</span></div>
  <div class="kaartje__lijf kamerkaart__lijf">
    <div class="kamerkaart__code">
      <h2 id="kamer-titel" class="kamerkaart__label">Kamercode</h2>
      ${dot('KXQF', { label: 'K X Q F', cls: 'kamerkaart__dots' })}
      <p class="zacht klein">Of stuur de link: <span class="kamerkaart__url">games.kriekies.online/?room=KXQF</span></p>
      <div class="kamerkaart__acties">
        <button class="btn" type="button">${icon('kopieer')}Kopieer link</button>
        <button class="btn kamerkaart__qrknop" type="button" aria-expanded="false">${icon('qr')}QR-code</button>
      </div>
    </div>
    ${qr ? `<figure class="kamerkaart__qr">
      <img src="qr-kamer.png" width="148" height="148" alt="QR-code met de link naar kamer KXQF">
      <figcaption class="zacht klein">Scan om mee te doen</figcaption>
    </figure>` : ''}
  </div>
</section>`;
}

const PEOPLE = [
  { name: 'Timon', color: 0, host: true, me: true, ready: true, device: 'telefoon' },
  { name: 'Sanne', color: 1, ready: true, device: 'controller' },
  { name: 'Joris', color: 2, ready: false },
  { name: 'Bliep', color: 3, bot: 'normaal', ready: true },
];

function person(p, { vote } = {}) {
  const tags = [
    p.host ? `<span class="tag">${icon('host', 'icon--16')}Host</span>` : '',
    p.me ? '<span class="tag">Jij</span>' : '',
    p.bot ? `<span class="tag">${icon('bot', 'icon--16')}Bot, ${p.bot}</span>` : '',
    p.device ? `<span class="tag" title="${p.device === 'telefoon' ? 'Telefoon gekoppeld' : 'Controller'}">${icon(p.device, 'icon--16')}<span class="visually-hidden">${p.device === 'telefoon' ? 'Telefoon gekoppeld' : 'Controller'}</span></span>` : '',
  ].join('');
  const status = vote
    ? `<span class="speler__status">${vote}</span>`
    : p.ready ? `<span class="speler__status speler__status--klaar">${icon('vink', 'icon--16')}Klaar</span>`
      : '<span class="speler__status">Nog niet klaar</span>';
  const tools = p.bot ? `<button class="icon-btn speler__weg" type="button" aria-label="Haal ${p.name} weg">${icon('sluit')}</button>` : '';
  return `<li class="speler${p.me ? ' speler--ik' : ''}">
    ${fiche(p.name, p.color)}
    <span class="speler__naam">${esc(p.name)}</span>
    <span class="speler__tags">${tags}</span>
    ${status}${tools}
  </li>`;
}

function seats({ votes, free = 2 } = {}) {
  const empty = Array.from({ length: free }, () => `<li class="speler speler--leeg">
    <span class="fiche fiche--leeg" aria-hidden="true"></span>
    <span class="speler__naam">Vrije plek</span>
    <button class="btn btn--klein speler__bot" type="button">${icon('plus', 'icon--16')}Bot erbij</button>
  </li>`).join('');
  return `<section class="spelers" aria-labelledby="spelers-titel">
  <div class="kop"><h2 id="spelers-titel">Spelers</h2><span class="kop__tal">4 van 6</span></div>
  <ul class="spelers__lijst">${PEOPLE.map((p, i) => person(p, { vote: votes?.[i] })).join('')}${empty}</ul>
  <div class="reacties">
    <h3 class="visually-hidden">Snelle reacties</h3>
    <div class="knoppenrij knoppenrij--klein" role="group" aria-label="Stuur een reactie">
      <button type="button">Kom op!</button><button type="button">Haha</button><button type="button">Wacht even</button><button type="button">Nog één!</button>
    </div>
  </div>
</section>`;
}

const startBar = (reason, label = 'Start spel') => `<div class="startbalk op-papier">
  <p class="startbalk__reden" role="status">${reason}</p>
  <button class="btn btn--actie btn--groot startbalk__knop" type="button">${label}</button>
</div>`;

function select(label, id, options, chosen) {
  return `<div class="veld"><label class="veld__label" for="${id}">${label}</label>
    <select id="${id}" class="keuze">${options.map((o) => `<option${o === chosen ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
}

const MODE_BUTTONS = (on) => `<div class="knoppenrij" role="group" aria-label="Hoe kiezen jullie de spellen?">
  ${['Vrij kiezen', 'Stemmen', 'Willekeurig', 'Toernooi'].map((m) => `<button type="button" aria-pressed="${m === on}">${m}</button>`).join('')}
</div>`;

export function lobbyPages() {
  const kart = game('kartrace');
  // --- Lobby (one game, host) ------------------------------------------------
  page('lobby.html', {
    title: 'Lobby',
    bodyClass: 'scherm-lobby',
    body: `${kraam({ right: leave })}
<main id="main" class="pagina lobby">
  <h1 class="visually-hidden">Lobby van kamer KXQF</h1>
  <div class="lobby__links">
    ${roomTicket()}
    ${seats()}
  </div>
  <div class="lobby__rechts">
    <section class="spelkaart" aria-labelledby="spel-titel">
      ${thumb(kart.id, 'spelkaart__plaatje')}
      <div class="spelkaart__tekst">
        <h2 id="spel-titel">${esc(kart.title)}</h2>
        <p class="zacht">${esc(kart.tagline)}</p>
        <p class="zacht klein">${players(kart)}, besturing met toetsen, controller of telefoon.</p>
      </div>
      <div class="spelkaart__acties">
        <button class="btn btn--klein" type="button">${icon('wissel', 'icon--16')}Ander spel</button>
        <button class="btn btn--klein btn--kaal" type="button">${icon('toetsen', 'icon--16')}Besturing</button>
      </div>
    </section>
    <section class="instellingen" aria-labelledby="inst-titel">
      <h2 id="inst-titel" class="instellingen__kop">Instellingen</h2>
      <div class="instellingen__velden">
        ${select('Circuit', 'circuit', ['Groene Vallei', 'Herfstbos', 'Strandboulevard', 'Havenstad (groot, brug + sprong)', 'Grand Prix: Klassiek (3 races)'], 'Havenstad (groot, brug + sprong)')}
        ${select('Rondes', 'rondes', ['2 rondes', '3 rondes', '5 rondes'], '3 rondes')}
        ${select('Niveau nieuwe bots', 'niveau', ['Makkelijk', 'Normaal', 'Moeilijk'], 'Normaal')}
        <label class="schakel"><input type="checkbox" checked> Items</label>
        <label class="schakel"><input type="checkbox"> Vul lege plekken met bots</label>
      </div>
    </section>
    ${startBar('3 van 4 klaar. Joris nog niet.')}
  </div>
</main>`,
  });

  // --- Party-lobby: voting --------------------------------------------------
  const fits = (g) => g.min <= 4 && g.max >= 4;
  const VOTES = { tumble: [0, 1], bomber: [2], kartrace: [], quiz: [] };
  const voteTile = (g) => {
    const v = VOTES[g.id] ?? [];
    const mine = v.includes(0);
    const ok = fits(g);
    return `<li><button class="stem${ok ? '' : ' stem--past-niet'}" type="button" aria-pressed="${mine}"${ok ? '' : ' disabled'}>
      ${thumb(g.id, 'stem__plaatje')}
      <span class="stem__naam">${esc(g.title)}</span>
      ${ok ? (v.length ? `<span class="stem__fiches" aria-label="${v.length} ${v.length === 1 ? 'stem' : 'stemmen'}">${v.map((c) => fiche(PEOPLE[c].name, PEOPLE[c].color, 'fiche--klein')).join('')}</span>` : '')
    : `<span class="stem__info">${players(g)}</span>`}
    </button></li>`;
  };
  const fitting = games.filter(fits).length;
  const tumble = game('tumble');
  page('party.html', {
    title: 'Party-lobby: stemmen',
    bodyClass: 'scherm-party',
    body: `${kraam({ right: leave })}
<main id="main" class="pagina lobby lobby--party">
  <h1 class="visually-hidden">Party-lobby van kamer KXQF</h1>
  <div class="lobby__links">
    ${roomTicket({ qr: false })}
    ${seats({ votes: ['Tuimelrace', 'Tuimelrace', 'Boemstad', 'Bots stemmen niet'] })}
  </div>
  <div class="lobby__rechts">
    <section class="modus-kies" aria-labelledby="modus-titel">
      <h2 id="modus-titel" class="instellingen__kop">Spellen kiezen</h2>
      ${MODE_BUTTONS('Stemmen')}
      <p class="zacht">Iedereen stemt. Het spel met de meeste stemmen gaat door; bij gelijkspel kiest het lot.</p>
    </section>
    <section class="leider op-papier" aria-labelledby="leider-titel">
      ${thumb(tumble.id, 'leider__plaatje')}
      <div>
        <p class="zacht klein" id="leider-titel">Nu de meeste stemmen</p>
        <p class="leider__naam">${esc(tumble.title)}</p>
        <p class="leider__fiches">${fiche('Timon', 0, 'fiche--klein')}${fiche('Sanne', 1, 'fiche--klein')}<span>2 van 3 stemmen</span></p>
      </div>
    </section>
    <section class="stemmen" aria-labelledby="stem-titel">
      <div class="kop"><h2 id="stem-titel">Stem op een spel</h2><span class="kop__tal">${fitting} van ${games.length} passen bij 4 spelers</span></div>
      <ul class="stemmen__lijst">${[...games.filter(fits), ...games.filter((g) => !fits(g))].map(voteTile).join('')}</ul>
    </section>
    ${startBar('Timon en Sanne zijn klaar, Joris nog niet.', 'Start Tuimelrace')}
  </div>
</main>`,
  });

  // --- Party-lobby: random draw -----------------------------------------------
  const pool = games.filter((g) => g.min <= 4 && g.max >= 4);
  const off = new Set(['chess', 'battleship', 'tictactoe']);
  page('party-willekeurig.html', {
    title: 'Party-lobby: willekeurig',
    bodyClass: 'scherm-party',
    body: `${kraam({ right: leave })}
<main id="main" class="pagina lobby lobby--party">
  <h1 class="visually-hidden">Party-lobby van kamer KXQF</h1>
  <div class="lobby__links">
    ${roomTicket({ qr: false })}
    ${seats()}
    <section class="avond" aria-labelledby="avond-titel">
      <div class="kop"><h2 id="avond-titel">Eerder vanavond</h2><span class="kop__tal">2 spellen</span></div>
      <ol class="avond__lijst">
        <li><span class="avond__nr">${dot('1', { cls: 'dots--vet' })}</span><span>Boemstad</span><span class="zacht">Timon won</span></li>
        <li><span class="avond__nr">${dot('2', { cls: 'dots--vet' })}</span><span>Hapvis</span><span class="zacht">Sanne won</span></li>
      </ol>
    </section>
  </div>
  <div class="lobby__rechts">
    <section class="modus-kies" aria-labelledby="modus-titel">
      <h2 id="modus-titel" class="instellingen__kop">Spellen kiezen</h2>
      ${MODE_BUTTONS('Willekeurig')}
      <p class="zacht">Na elk spel trekt de arcade een nieuw spel uit de spellen hieronder.</p>
    </section>
    <section class="trekking kaartje kaartje--strook" aria-labelledby="trek-titel">
      <div class="kaartje__strook">${dotV('Lot')}</div>
      <div class="kaartje__lijf">
        <h2 id="trek-titel" class="kamerkaart__label">Spel 3 van de avond</h2>
        <div class="trekking__venster" aria-hidden="true">
          <div class="trekking__rol">${dot('Hapvis', { cls: 'trekking__vaag dots--vet' })}${dot('Tank Tumult', { cls: 'trekking__nu' })}${dot('Blokval', { cls: 'trekking__vaag dots--vet' })}</div>
        </div>
        <p class="trekking__uit" role="status">Getrokken: <strong>Tank Tumult</strong>, uit ${pool.length - off.size} spellen voor 4 spelers.</p>
        <div class="kamerkaart__acties">
          <button class="btn" type="button">${icon('wissel')}Trek opnieuw</button>
        </div>
      </div>
    </section>
    <section class="pot" aria-labelledby="pot-titel">
      <div class="kop"><h2 id="pot-titel">Doen mee in de trekking</h2><span class="kop__tal">${pool.length - off.size} van ${pool.length}</span></div>
      <div class="pot__bulk"><button class="btn btn--klein" type="button">Alles aan</button><button class="btn btn--klein" type="button">Alles uit</button></div>
      <ul class="pot__lijst">${pool.map((g) => `<li><label class="pot__item"><input type="checkbox"${off.has(g.id) ? '' : ' checked'}>${thumb(g.id, 'pot__plaatje')}<span>${esc(g.title)}</span></label></li>`).join('')}</ul>
    </section>
    ${startBar('3 van 4 klaar. Joris nog niet.', 'Start Tank Tumult')}
  </div>
</main>`,
  });

  // --- Result: the receipt ------------------------------------------------------
  const rows = [
    ['Sanne', 1, '2:41,08', '0:51,90'],
    ['Timon', 0, '2:43,55', '0:52,31', true],
    ['Bliep', 3, '2:49,12', '0:54,02'],
    ['Joris', 2, '3:02,77', '0:55,48'],
  ];
  const stand = [['Sanne', 1, 2, 8], ['Timon', 0, 1, 7], ['Bliep', 3, 0, 2], ['Joris', 2, 0, 1]];
  page('uitslag.html', {
    title: 'Uitslag',
    bodyClass: 'scherm-uitslag',
    body: `${kraam({ right: leave })}
<main id="main" class="pagina uitslag">
  <article class="bon" aria-labelledby="bon-titel">
    <header class="bon__kop">
      ${dot('Uitslag', { cls: 'bon__stempel dots--vet' })}
      <h1 id="bon-titel" class="bon__spel">${esc(kart.title)}</h1>
      <p class="zacht">Havenstad, 3 rondes. Spel 3 van het toernooi.</p>
    </header>
    <div class="bon__winnaar">
      ${fiche('Sanne', 1, 'fiche--groot')}
      <div><p class="bon__wint">Sanne wint</p><p class="zacht">2:41,08, en ook de beste ronde.</p></div>
    </div>
    <table class="bon__tabel">
      <caption class="visually-hidden">Uitslag ${esc(kart.title)}</caption>
      <thead><tr><th scope="col"><span class="visually-hidden">Plaats</span></th><th scope="col">Speler</th><th scope="col" class="getal">Tijd</th><th scope="col" class="getal">Beste ronde</th></tr></thead>
      <tbody>
        ${rows.map(([n, c, t, r, me], i) => `<tr${me ? ' class="bon__ik"' : ''}>
          <td>${dot(String(i + 1), { label: `${i + 1}e`, cls: 'bon__plaats dots--vet' })}</td>
          <th scope="row"><span class="bon__speler">${fiche(n, c, 'fiche--klein')}${n}${me ? ' <span class="zacht bon__jij">(jij)</span>' : ''}</span></th>
          <td class="getal">${t}</td><td class="getal">${r}</td></tr>`).join('')}
      </tbody>
    </table>
  </article>

  <div class="uitslag__rechts">
    <section class="toernooi" aria-labelledby="toernooi-titel">
      <div class="kop"><h2 id="toernooi-titel">Toernooi</h2><span class="kop__tal">na spel 3 van 5</span></div>
      <table class="stand">
        <caption class="visually-hidden">Toernooistand</caption>
        <thead><tr><th scope="col">Speler</th><th scope="col" class="getal">Gewonnen</th><th scope="col" class="getal">Punten</th></tr></thead>
        <tbody>${stand.map(([n, c, w, p]) => `<tr><th scope="row"><span class="bon__speler">${fiche(n, c, 'fiche--klein')}${n}</span></th><td class="getal">${w}</td><td class="getal">${p}</td></tr>`).join('')}</tbody>
      </table>
      <p class="zacht klein">Winst telt eerst. Bij gelijke winst beslissen de plaatspunten: 3, 2, 1 en 0 per spel.</p>
      <ol class="avond__lijst">
        <li><span class="avond__nr">${dot('1', { cls: 'dots--vet' })}</span><span>Boemstad</span><span class="zacht">Timon won</span></li>
        <li><span class="avond__nr">${dot('2', { cls: 'dots--vet' })}</span><span>Hapvis</span><span class="zacht">Sanne won</span></li>
        <li><span class="avond__nr">${dot('3', { cls: 'dots--vet' })}</span><span>Turbo Kart GP</span><span class="zacht">Sanne won</span></li>
      </ol>
    </section>
    <div class="uitslag__acties">
      <a class="btn btn--actie btn--groot" href="party.html">Naar spel 4</a>
      <a class="btn" href="lobby.html">Terug naar de lobby</a>
    </div>
  </div>
</main>`,
  });
}
