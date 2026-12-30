// Fighter picker with the game bar, the phone controller (/pad) and the
// component sheet.
import { dot, dotV, icon, fiche, kraam, page, esc } from './lib.mjs';
import { ROSTER } from '../../../shared/games/duel-roster.js';

export function gameBar(title, status) {
  return `<header class="spelbalk">
  <a class="btn btn--kaal btn--klein kraam__verlaat" href="lobby.html">${icon('terug', 'icon--16')}<span class="kraam__verlaat-tekst">Lobby</span></a>
  <p class="spelbalk__titel"><strong>${esc(title)}</strong> <span class="zacht">${esc(status)}</span></p>
  <div class="spelbalk__knoppen">
    <button class="icon-btn" type="button" aria-label="Besturing (H)">${icon('toetsen')}</button>
    <button class="icon-btn" type="button" aria-label="Telefoon als controller">${icon('telefoon')}</button>
    <button class="icon-btn" type="button" aria-label="Geluid" aria-pressed="true">${icon('geluid')}</button>
    <button class="icon-btn" type="button" aria-label="Volledig scherm">${icon('volscherm')}</button>
  </div>
</header>`;
}

export function extraPages() {
  // --- Fighter picker (Kermisknokkers) ------------------------------------------
  const mine = 'oma';
  const hers = 'ringo';
  const me = ROSTER.find((f) => f.id === mine);
  const pick = (f) => `<li><button class="knokker" type="button" aria-pressed="${f.id === mine}">
    <img class="knokker__beeld" src="knokkers/${f.id}.png" width="240" height="300" alt="">
    <span class="knokker__naam">${esc(f.name)}</span>
    <span class="knokker__streek">${esc(f.move)}</span>
    ${f.id === hers ? `<span class="knokker__ander" title="Sanne kijkt hier">${fiche('Sanne', 1, 'fiche--klein')}<span class="visually-hidden">Sanne kijkt naar deze knokker</span></span>` : ''}
  </button></li>`;
  page('kiezer.html', {
    title: 'Knokkerkiezer',
    bodyClass: 'scherm-kiezer',
    body: `${gameBar('Kermisknokkers', 'Ronde 1, beste van 3')}
<main id="main" class="kiezer">
  <div class="kiezer__kop">
    <h1>Kies je knokker</h1>
    <p class="kiezer__klok" role="timer" aria-label="Nog 8 seconden">${dot('0:08')}</p>
  </div>
  <div class="kiezer__duel">
    <section class="kiezer__vak kiezer__vak--ik op-papier" aria-label="Jouw keuze">
      <img class="kiezer__groot" src="knokkers/${me.id}.png" width="240" height="300" alt="">
      <div>
        <p class="kiezer__wie">${fiche('Timon', 0, 'fiche--klein')}Timon</p>
        <p class="kiezer__naam">${esc(me.name)}</p>
        <p><strong>${esc(me.move)}:</strong> ${esc(me.line)}.</p>
        <p class="zacht klein">105 leven, iets sterker, iets trager.</p>
      </div>
    </section>
    <p class="kiezer__tegen" aria-hidden="true">${dot('vs', { cls: 'dots--vet' })}</p>
    <section class="kiezer__vak" aria-label="Sanne">
      <div>
        <p class="kiezer__wie">${fiche('Sanne', 1, 'fiche--klein')}Sanne</p>
        <p class="kiezer__naam zacht">Kiest nog</p>
      </div>
    </section>
  </div>
  <ul class="kiezer__rooster" aria-label="Knokkers">${ROSTER.map(pick).join('')}</ul>
  <div class="kiezer__actie">
    <p class="zacht klein">Pijltjes of stick om te kiezen, A of Enter om vast te zetten.</p>
    <button class="btn btn--actie btn--groot" type="button">Kies ${esc(me.name)}</button>
  </div>
</main>`,
  });

  // --- Phone: controller, landscape -----------------------------------------------
  page('pad.html', {
    title: 'Telefoon: controller',
    bodyClass: 'scherm-pad',
    body: `<main id="main" class="pad">
  <header class="pad__balk">
    <p class="pad__wie">${fiche('Sanne', 1, 'fiche--klein')}<strong>Sanne</strong> <span class="zacht">Turbo Kart GP</span></p>
    <button class="icon-btn" type="button" aria-label="Instellingen">${icon('instellingen')}</button>
  </header>
  <h1 class="visually-hidden">Controller voor Sanne</h1>
  <div class="pad__stick" aria-label="Stuur: sleep hier met je duim" role="application">
    <span class="pad__ring"><span class="pad__knop"></span></span>
    <span class="pad__hint zacht klein">Sleep om te sturen</span>
  </div>
  <div class="pad__knoppen">
    <button class="padknop padknop--hoofd" type="button" aria-label="Gas">${dot('Gas', { cls: 'dots--vet' })}</button>
    <button class="padknop padknop--a" type="button" aria-label="Drift">${dot('Drift', { cls: 'dots--vet' })}</button>
    <button class="padknop padknop--b" type="button" aria-label="Item">${dot('Item', { cls: 'dots--vet' })}</button>
  </div>
</main>`,
  });

  // --- Phone: paired, portrait ----------------------------------------------------
  page('pad-koppel.html', {
    title: 'Telefoon: gekoppeld',
    bodyClass: 'scherm-pad-koppel',
    body: `<header class="kraam kraam--pad"><div class="kraam__in"><span class="kraam__merk">${dot("Timon's Arcade", { label: "Timon's Arcade" })}</span></div></header>
<main id="main" class="pagina padkoppel">
  <section class="kaartje kaartje--strook padkoppel__kaart" aria-labelledby="koppel-titel">
    <div class="kaartje__strook">${dotV('Pad')}</div>
    <div class="kaartje__lijf">
      <p class="padkoppel__wie">${fiche('Sanne', 1)}<span class="zacht klein">Turbo Kart GP, in de lobby</span></p>
      <h1 id="koppel-titel" class="kaartje__kop">Gekoppeld met Sanne</h1>
      <p>Deze telefoon is nu de controller van Sanne op het grote scherm. Van het spel zelf komt hier niets te staan.</p>
    </div>
  </section>
  <p class="padkoppel__draai">${icon('draai', 'icon--24')}<span>Draai je telefoon een kwartslag om te spelen.</span></p>
  <section class="padkoppel__inst" aria-labelledby="pinst-titel">
    <h2 id="pinst-titel" class="instellingen__kop">Instellingen</h2>
    <label class="schakel"><input type="checkbox"> Linkshandig (knoppen links)</label>
    <div class="veld">
      <span class="veld__label" id="grootte">Knopgrootte</span>
      <div class="knoppenrij" role="group" aria-labelledby="grootte"><button type="button" aria-pressed="false">Klein</button><button type="button" aria-pressed="true">Normaal</button><button type="button" aria-pressed="false">Groot</button></div>
    </div>
    <div class="veld"><label class="veld__label" for="snel">Snelheid van pijltje en kijken</label>
      <select id="snel" class="keuze"><option>Rustig</option><option selected>Normaal</option><option>Snel</option></select></div>
  </section>
  <button class="btn btn--vol" type="button">Ontkoppel</button>
</main>`,
  });

  // --- Component sheet ----------------------------------------------------------------
  page('onderdelen.html', {
    title: 'Onderdelen',
    bodyClass: 'scherm-onderdelen',
    body: `${kraam()}
<main id="main" class="pagina onderdelen">
  <h1>Onderdelen</h1>
  <section class="ond" aria-labelledby="o-knop"><h2 id="o-knop">Knoppen</h2>
    <div class="ond__rij"><button class="btn btn--actie btn--groot" type="button">Start spel</button><button class="btn btn--actie" type="button">Doe mee</button><button class="btn" type="button">${icon('kopieer')}Kopieer link</button><button class="btn btn--klein" type="button">${icon('plus', 'icon--16')}Bot erbij</button><button class="btn btn--kaal" type="button">${icon('terug', 'icon--16')}Lobby</button><button class="btn" type="button" disabled>Niet beschikbaar</button></div>
    <div class="ond__rij op-papier ond__papier"><button class="btn btn--actie" type="button">Doe mee</button><button class="btn" type="button">${icon('qr')}QR-code</button></div>
  </section>
  <section class="ond" aria-labelledby="o-fiche"><h2 id="o-fiche">Fiches (spelerkleuren)</h2>
    <div class="ond__rij">${['Timon', 'Sanne', 'Joris', 'Bliep', 'Pixel', 'Ayla'].map((n, i) => fiche(n, i)).join('')}<span class="fiche fiche--leeg" aria-hidden="true"></span></div>
    <p class="zacht klein">Altijd met de eerste letter: kleur is nooit het enige kenmerk.</p>
  </section>
  <section class="ond" aria-labelledby="o-icon"><h2 id="o-icon">Iconen</h2>
    <div class="ond__rij ond__iconen">${['geluid', 'geluid-uit', 'muziek', 'telefoon', 'controller', 'toetsen', 'kopieer', 'qr', 'sluit', 'vink', 'terug', 'bot', 'host', 'wissel', 'instellingen', 'plus', 'draai', 'volscherm'].map((n) => `<span class="ond__icon">${icon(n, 'icon--24')}<span class="klein zacht">${n}</span></span>`).join('')}</div>
  </section>
  <section class="ond" aria-labelledby="o-balk"><h2 id="o-balk">Spelbalk</h2>
    <div class="ond__balk">${gameBar('Turbo Kart GP', 'Ronde 2 van 3')}</div>
  </section>
  <section class="ond ond--twee" aria-labelledby="o-koppel"><h2 id="o-koppel">Koppelblok (telefoon als controller)</h2>
    <div class="koppelblok op-papier">
      <img src="qr-koppel.png" width="148" height="148" alt="QR-code om je telefoon te koppelen">
      <div>
        <p class="koppelblok__kop">${icon('telefoon')}Je telefoon als controller</p>
        <p>Scan met je eigen telefoon. Hij bestuurt dan jouw speler.</p>
        <p class="koppelblok__let">Niet doorsturen: wie deze code scant, bestuurt jou.</p>
        <p class="zacht klein">Nieuwe code over 1:48.</p>
      </div>
    </div>
    <p class="zacht klein ond__uitleg">Het koppelblok is wit papier met een stippelrand, zodat het nooit lijkt op het gele uitnodigingskaartje.</p>
  </section>
  <section class="ond" aria-labelledby="o-split"><h2 id="o-split">Splitscreen</h2>
    <div class="split">
      ${[['Timon', 0, 'telefoon'], ['Sanne', 1, 'controller'], ['Joris', 2, null]].map(([n, c, d], i) => `<div class="split__vak">
        <div class="split__kop" data-color="${c}">${fiche(n, c, 'fiche--klein')}<strong>${n}</strong>${d ? icon(d, 'icon--16') : ''}${i ? `<button class="icon-btn split__weg" type="button" aria-label="Haal ${n} van dit scherm">${icon('sluit', 'icon--16')}</button>` : ''}</div>
        <div class="split__spel">${i === 2 ? '<p class="split__wacht">Druk op een knop van je controller</p>' : '<span class="zacht klein">spel</span>'}</div>
      </div>`).join('')}
    </div>
  </section>
  <section class="ond" aria-labelledby="o-mel"><h2 id="o-mel">Toast en dialoog</h2>
    <div class="ond__rij ond__zwevend"><div class="toast" role="status">${icon('vink')}Link gekopieerd</div><div class="toast toast--fout" role="status">Kamer zit vol</div></div>
    <div class="dialoog ond__dialoog" role="dialog" aria-labelledby="dlg-t">
      <h3 id="dlg-t" class="kaartje__kop">Hoe heet je?</h3>
      <p class="zacht">Kies een bijnaam. Die onthouden we op dit apparaat.</p>
      <input class="invoer" value="Timon" aria-label="Bijnaam">
      <div class="dialoog__acties"><button class="btn" type="button">Annuleer</button><button class="btn btn--actie" type="button">Doe mee</button></div>
    </div>
  </section>
</main>`,
  });
}
