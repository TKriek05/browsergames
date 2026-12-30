# Ontwerp UI: de kaartjeskraam

Status: **gebouwd** (december 2026, branch `ai/ontwerp`, de 9 stappen hieronder). Screenshots van de echte app en de
afwijkingen van dit ontwerp: `docs/ontwerp-ui/gebouwd/`. Dit is de huisstijl van de site zelf: hub, lobby,
party-lobby, kiezers, uitslag, spelbalk, koppel- en splitscreen-onderdelen en de telefoonpagina `/pad`. De spellen houden
hun eigen sfeer (zie "Stijl per game" in `CLAUDE.md`).

- Prototype: `docs/ontwerp-ui/prototype/` (open `index.html` via een webserver, zie onderaan)
- Screenshots van het prototype: `docs/ontwerp-ui/img/`
- Screenshots van de gebouwde app: `docs/ontwerp-ui/gebouwd/`
- Tokens: `docs/ontwerp-ui/prototype/tokens.css`, schermen: `prototype/schermen.css`

## Het idee

Timon's Arcade is een avond met vrienden: iemand maakt een kamer, de rest doet mee met een code. Dat is precies wat een
**kaartjeskraam op de kermis** doet. Je haalt een kaartje, je laat het zien, je mag erin.

Alles op de site volgt daaruit:

| Op de kermis | Op de site |
| --- | --- |
| Het geverfde hout van de kraam, donkergroen | De achtergrond (`--groen-950`) en de vlakken (`--groen-900`) |
| De luifel met de geschulpte rand | De bovenbalk (`.kraam`) met een geschulpte onderrand |
| Het kaartje met een afscheurstrook en gaatjes | Het kamerkaartje met de code, het code-invoerkaartje op de hub, de trekking |
| De kaartjesprinter met puntjes | Het eigen 5×7-font van de arcade als puntjes: logo, kamercode, plaatsen, klok, padknoppen |
| Het bonnetje van de kassa | Het uitslagscherm, met een afgescheurde onderrand |
| Fiches en munten | Spelers als ronde fiche in hun eigen kleur, altijd met hun eerste letter |
| Het rode bordje "hier" | Signaalrood, alleen voor de actie die je nu moet doen |

Het onthoudbare ding is **het kamerkaartje**: een geel kaartje met een afscheurstrook waarop de code in puntjes staat,
zoals een kermiskaartje uit de printer. Wie de lobby één keer gezien heeft, herkent hem. De rest blijft rustig.

### Waarom dit en niet iets generieks

De AI-toets uit de designregels, eerlijk beantwoord:

1. **Kun je de stijl raden uit alleen "arcade"?** Nee. Een arcade raad je als neon, zwart en paars met glow. Dat was de
   oude stijl. Hier is het groen hout, geel karton en één rood.
2. **Werkt het met een ander logo voor een ander bedrijf?** Nauwelijks. De vormen komen uit wat de site doet: een kamer
   met een code (kaartje), spelers (fiches), een uitslag (bonnetje), een willekeurig spel (trekking). Het puntjesfont is
   het eigen font van de spellen.
3. **Gelooft iemand meteen dat het AI is?** Geen gradients, geen glow, geen blur, geen emoji, geen cards met icoon in een
   rondje, geen gecentreerde hero. De kaartjes zijn gewone rechthoeken met radius 4 en twee gaatjes.
4. **Twee patronen uit "Niet doen" tegelijk?** Nee, geen enkele.
5. **Wat onthoud je na één scherm?** "Dat gele kaartje met de puntjescode."

Wat ik bewust niet deed: crème met een terracotta accent (de bekende AI-look), zwart met één felle kleur, of een
krantenlayout met haarlijnen. Het geel is kaartjeskarton (`#F3E7B3`), duidelijk geler dan crème, en het staat altijd
op groen.

## Kleur

Eén merkkleur (signaalrood, alleen voor acties) plus neutrale tinten: groen voor de kraam en geel papier voor wat van
jou is of wat je moet lezen. Spelerkleuren zijn functioneel en staan los van de huisstijl.

| Token | Waarde | Waarvoor | Contrast |
| --- | --- | --- | --- |
| `--groen-950` | `#0f2a22` | Achtergrond | — |
| `--groen-900` | `#173a2f` | Vlakken, spelrek, spelersrijen | — |
| `--groen-800` | `#1f4a3c` | Hover op groen | — |
| `--groen-700` | `#2e5e4c` | Lijnen (decoratief) | — |
| `--groen-400` | `#6e9884` | Randen van invoer en knoppen op groen | 4,7:1 op 950 |
| `--groen-300` | `#a9c9b8` | Tweede tekst op groen | 8,5:1 op 950, 7,0:1 op 900 |
| `--papier` | `#f3e7b3` | Tekst op groen, kaartjes | 12,3:1 op 950, 10,0:1 op 900 |
| `--papier-2` | `#e6d693` | Afscheurstrook, ingedrukt papier | — |
| `--papier-3` | `#fbf4d6` | Invoer op papier | — |
| `--inkt` | `#1d1a14` | Tekst op papier | 14,0:1 |
| `--inkt-2` | `#5e5644` | Tweede tekst op papier | 5,8:1 (5,0:1 op de strook) |
| `--rood` | `#cf3a30` | **Alleen acties**: start, doe mee, maak kamer, hoofdknop telefoon | wit erop 4,9:1, rand 3,1:1 op groen |
| `--rood-diep` | `#a82b23` | Actie ingedrukt/hover | — |

Spelerkleuren houden de volgorde van de spellen (0 rood … 5 oranje), alleen iets meer als kermisverf getint:
`--p0 #e0525a`, `--p1 #3d8fe0`, `--p2 #f2c230`, `--p3 #3fae62`, `--p4 #a173db`, `--p5 #ee8a3a`. Er staat altijd donkere
inkt op (minimaal 4,5:1) en altijd een letter, dus kleur is nooit het enige kenmerk.

Regels:

- Rood staat nooit als tekst op papier (3,9:1 is te weinig voor kleine tekst). Rood is een vlak met witte tekst.
- Per scherm één rode knop. Op de lobby is dat "Start spel" (host) of "Ik ben klaar" (gast).
- Gekozen/ingedrukt = papier (geel vlak, inkt erop). Dat werkt voor modusknoppen, filters, stemmen, de gekozen knokker.

## Typografie

Twee "fonts", allebei zonder bestand en zonder CDN:

1. **De systeemletter** (`system-ui`: San Francisco, Segoe UI, Roboto) voor alles wat je leest. Snel, scherp, alle
   Nederlandse tekens, en het voelt op elk apparaat vertrouwd. Gewichten 400, 600, 700 en 800.
2. **Het eigen 5×7-puntjesfont** uit `public/js/core/pixelfont.js`, getekend als ronde puntjes in één SVG-pad. Dat is
   hetzelfde font als het logo en de HUD's in de spellen, maar dan als de puntjes van een kaartjesprinter. Alleen voor
   korte dingen: logo, kamercode, de trekking, plaatsnummers, de klok in de kiezer, labels op de padknoppen, "UITSLAG".
   Nooit voor zinnen.

Schaal (rem, basis 16):

| Token | px | Gebruik |
| --- | --- | --- |
| `--t-14` | 14 | Labels, tweede tekst, tags |
| `--t-16` | 16 | Lopende tekst, knoppen |
| `--t-20` | 20 | Sectiekoppen, spelnamen in kaarten |
| `--t-28` | 28 | Paginakop op telefoon, spel op de bon |
| `--t-40` | 40 | Paginakop op desktop, "Sanne wint" |

Puntjestekst krijgt een hoogte (`--dot-h`): 64–80 px voor de kamercode, 40 px voor de trekking, 16–22 px voor kleine
labels. Onder ongeveer 32 px krijgen de puntjes meer gewicht (`.dots--vet`), anders worden ze te dun.

Regellengte: `--measure: 66ch` voor lopende tekst. Koppen zijn links uitgelijnd, nergens gecentreerd behalve in
knoppen. Geen hoofdletterlabels met letterspatiëring: het puntjesfont is al hoofdletters en dat is genoeg.

## Ruimte, grid, vorm en beweging

- **Spacing** op 4 px: `--s-1` 4, `--s-2` 8, `--s-3` 12, `--s-4` 16, `--s-6` 24, `--s-8` 32, `--s-12` 48, `--s-16` 64.
- **Grid**: 4 kolommen op telefoon, 8 vanaf 768 px, 12 vanaf 1024 px, gutter 16/24, maximaal 1200 px breed. De hub is
  7 + 5 (asymmetrisch: tekst en nieuwe kamer links, het kaartje rechts en een tikje scheef), de lobby 7 + 5, de
  party-lobby 5 + 7 (stemmen krijgen de ruimte), de uitslag 6 + 5.
- **Radius**: 4 px voor kaartjes en invoer (`--r-ticket`), 6 px voor knoppen (`--r-btn`). Rond alleen waar het echte ding
  rond is: fiches, de stick en de knoppen op de telefoon.
- **Schaduw** alleen voor wat zweeft: de startbalk op de telefoon, toasts, dialogen (`--shadow-float`). Niets anders.
- **Beweging** alleen als antwoord op een actie: 160 ms voor hover, indrukken en wisselen, 220 ms voor dialogen. Eén
  uitzondering met een doel: de trekking rolt (zie "Schermen"). Met `prefers-reduced-motion` springt alles meteen naar
  de eindstand.

## Tokens

Alle tokens staan bovenin `prototype/tokens.css`, als custom properties op `:root`:

```css
:root {
  --groen-950: #0f2a22; --groen-900: #173a2f; --groen-800: #1f4a3c; --groen-700: #2e5e4c;
  --groen-400: #6e9884; --groen-300: #a9c9b8;
  --papier: #f3e7b3; --papier-2: #e6d693; --papier-3: #fbf4d6;
  --inkt: #1d1a14; --inkt-2: #5e5644;
  --rood: #cf3a30; --rood-diep: #a82b23; --wit: #ffffff;
  --p0: #e0525a; --p1: #3d8fe0; --p2: #f2c230; --p3: #3fae62; --p4: #a173db; --p5: #ee8a3a;

  --font: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --t-14: 0.875rem; --t-16: 1rem; --t-20: 1.25rem; --t-28: 1.75rem; --t-40: 2.5rem;
  --lh-tight: 1.15; --lh: 1.5; --measure: 66ch;

  --s-1: 4px; --s-2: 8px; --s-3: 12px; --s-4: 16px; --s-6: 24px; --s-8: 32px; --s-12: 48px; --s-16: 64px;

  --r-ticket: 4px; --r-btn: 6px; --r-pill: 999px; --hole: 10px;
  --shadow-float: 0 8px 24px rgb(5 15 11 / 0.45);

  --ease: cubic-bezier(0.2, 0.7, 0.3, 1); --t-fast: 160ms; --t-med: 220ms;
  --page: 1200px; --tap: 44px;
}
```

## Componenten

| Component | Klasse | Wat |
| --- | --- | --- |
| Bovenbalk | `.kraam` | Logo in puntjes, rechts geluid/muziek (en "Verlaat kamer" in een kamer). Geschulpte onderrand. |
| Kaartje | `.kaartje`, `.kaartje--strook` | Geel papier, links een strook met een stempel in puntjes, een stippellijn en twee gaatjes in de kleur van de ondergrond (`--gat`). |
| Puntjestekst | `.dots`, `.dots--v`, `.dots--vet` | SVG met één pad; `role="img"` en `aria-label` als het inhoud is (de code), anders `aria-hidden`. |
| Knop | `.btn`, `.btn--actie`, `--groot`, `--klein`, `--kaal` | Groen met lichte rand, of rood voor de actie. Op papier wordt de rand inkt. Min. 44 px hoog. |
| Iconknop | `.icon-btn` | 44 × 44, alleen icoon, altijd met `aria-label`. |
| Iconen | `icons.svg` | Eén eigen set van 18 iconen: 24-grid, lijn 2 px, ronde uiteinden, geen vulling. Geen emoji meer. |
| Fiche | `.fiche`, `--klein`, `--groot`, `--leeg` | Speler: rond, eigen kleur, eerste letter in inkt. Stippelrand = vrije plek. |
| Keuzerij | `.knoppenrij` | Modus, filters, knopgrootte: `aria-pressed`, gekozen = papier. |
| Modus | `.modus` | Radio met naam en een regel uitleg (hub). |
| Spelerrij | `.speler` | Fiche, naam, tags (host, jij, bot, telefoon/controller als icoon), status rechts. Jij = papieren streep links. |
| Speltegel | `.spel`, `.spel--breed` | Pixel-art-thumbnail van het spel (onveranderd), naam, aantal spelers. Breed = nieuw spel met beschrijving. |
| Stemtegel | `.stem` | Thumbnail, naam, fiches van wie erop stemt. Past niet = stippelrand en grijs. |
| Startbalk | `.startbalk` | Papier: reden ("3 van 4 klaar. Joris nog niet.") en de rode actie. Op telefoon vast onderaan. |
| Bonnetje | `.bon` | Uitslag op papier, stippellijnen tussen de delen, afgescheurde onderrand. |
| Spelbalk | `.spelbalk` | Tijdens een spel: terug naar de lobby, spelnaam en stand, iconen voor besturing (H), telefoon, geluid, volledig scherm. |
| Koppelblok | `.koppelblok` | Wit papier met dikke stippelrand: "Niet doorsturen". Bewust anders dan het gele uitnodigingskaartje. |
| Splitscreen-vak | `.split__kop` | Fiche, naam, icoon voor telefoon/controller, ✕ voor gasten; onderrand in de spelerkleur. |
| Toast, dialoog | `.toast`, `.dialoog` | Papier met schaduw (het enige dat zweeft). Toast met een gekleurde rand links. |
| Telefoonknoppen | `.padknop`, `.pad__ring` | Rond, label in puntjes; de hoofdactie rood en het grootst in de duimhoek. |

## Schermen

Alle schermen gebruiken echte inhoud: de 38 spellen uit `shared/catalog.js` met hun eigen thumbnails, de echte
instellingen van Turbo Kart GP, de tien knokkers uit `shared/games/duel-roster.js` met hun echte poppetjes, de echte
botnamen en een echte QR-code uit `public/js/core/qr.js`. De spelers (Timon, Sanne, Joris, bot Bliep) en hun tijden zijn
voorbeelden van een potje, geen statistieken.

### Hub

`img/hub-desktop.webp`, `img/hub-telefoon.webp`

- Kop links: "Eén kamer, één code, en iedereen speelt mee." met één alinea uitleg die zegt wat er echt is: 38 spellen,
  2 tot 6 spelers, bots, telefoon als controller.
- Rechts het **code-kaartje**, licht scheef, alsof het op de toonbank ligt. Op de telefoon staat het bovenaan: wie op een
  telefoon de hub opent, komt meestal meedoen. De host zit vaker achter de laptop.
- Nieuwe kamer: je naam, dan de vier manieren van kiezen als radio's met één regel uitleg, dan één rode knop "Maak een
  kamer". Dat vervangt de vier gelijke knoppen met emoji.
- Het spelrek: filters met echte aantallen (Alles 38, Actie 24, Bord en kaart 13, Quiz 1, Met z'n tweeën 8), de twee
  nieuwste spellen breed met hun beschrijving, daarna alle spellen in rijen (telefoon) of een raster van 4 (desktop).

### Lobby

`img/lobby-desktop.webp`, `img/lobby-telefoon.webp`, `img/lobby-telefoon-boven.webp`

- Links het **kamerkaartje**: strook "KAMER" met "4 van 6", de code groot in puntjes, de link, "Kopieer link" en op
  desktop de QR-code op het kaartje zelf. Op de telefoon zit de QR achter een knop: je scant niet je eigen scherm.
- Spelers als één blok rijen. Status rechts in tekst met een vinkje ("Klaar", "Nog niet klaar"). Telefoon of controller
  is een icoon met een verborgen label. Vrije plekken met stippelrand en "Bot erbij".
- Snelle reacties worden korte teksten ("Kom op!", "Haha", "Wacht even", "Nog één!") in plaats van emoji.
- Rechts het spel (thumbnail, naam, beschrijving, "Ander spel", "Besturing") en de instellingen.
- De **startbalk** zegt waarom je wel of niet kunt starten. Op de telefoon zit hij vast onderaan (zie "-boven"), op
  desktop staat hij onder de instellingen en blijft de rechterkolom staan bij scrollen.

### Party-lobby: stemmen

`img/party-desktop.webp`, `img/party-telefoon.webp`, `img/party-telefoon-boven.webp`

- Modus kiezen met vier knoppen en één zin uitleg per modus.
- Bovenaan een papieren strook "Nu de meeste stemmen" met de fiches van wie erop stemt.
- Het stemraster: wat past bij het aantal spelers eerst, wat niet past achteraan met stippelrand en het aantal spelers.
  Jouw stem = papier. Stemmen zijn fiches in de spelerkleur, dus je ziet wie wat wil zonder legenda.
- In de spelerslijst staat per speler waar die op stemt; bots stemmen niet en dat staat er ook.

### Party-lobby: willekeurig

`img/party-willekeurig-desktop.webp`, `img/party-willekeurig-telefoon.webp`, `img/party-willekeurig-telefoon-boven.webp`

- **De trekking** is een kaartje met strook "LOT" en een venster waarin spelnamen in puntjes voorbijrollen, zoals een
  kaartjesprinter. Gebouwd: de namen rollen 1,2 s in `steps()` (geen vloeiende blur), vertragen en stoppen op het
  getrokken spel; daarna staat er in gewone tekst wat er getrokken is en uit hoeveel spellen (`role="status"`). Met
  reduced motion staat het resultaat er meteen.
- Daaronder welke spellen meedoen, met "Alles aan" en "Alles uit". Uitgezet = doorgestreept.
- Links "Eerder vanavond": welke spellen al gespeeld zijn en wie won.

### Uitslag

`img/uitslag-desktop.webp`, `img/uitslag-telefoon.webp`

- **Het bonnetje**: "UITSLAG" in puntjes, het spel en de instellingen, dan groot wie er won met een grote fiche, daarna de
  tabel met plaatsen in puntjes en de kolommen uit `results.columns` van het spel (bij Turbo Kart GP: Tijd, Beste ronde).
  Jouw rij heeft een donkerder papier. Onderaan een afgescheurde rand.
- Rechts de toernooistand (gewonnen, punten, uitleg van de plaatspunten) en de gespeelde spellen, dan de acties: "Naar
  spel 4" (rood) en "Terug naar de lobby".

### Knokkerkiezer (Kermisknokkers)

`img/kiezer-desktop.webp`, `img/kiezer-telefoon.webp`, `img/kiezer-liggend.webp`

- Boven de **spelbalk** zoals die tijdens elk spel staat.
- Een donkere kermisgrond (de sfeer van het spel zelf), daarop de site-onderdelen: "Kies je knokker", de klok in
  puntjes, twee vakken (jij op papier, de ander nog groen tot hij kiest) en het rooster van tien knokkers met hun echte
  poppetje, naam en streek. Waar de ander kijkt staat zijn fiche op de tegel.
- Liggend op een telefoon vallen de twee vakken weg en past alles op één scherm. De Rammelrand-kiezer gebruikt dezelfde
  onderdelen (zes vechters, rooster van 3).

### Telefoon (`/pad`)

`img/pad-liggend.webp`, `img/pad-koppel-telefoon.webp`

- Liggend: bovenaan fiche, naam en spel, rechts instellingen. Links de zwevende stick (stippelring), het midden leeg
  (38–62 % van de breedte, zoals `pad-layout.js` eist), rechts de knoppen in een boog. De hoofdactie (GAS) is rood en
  96 px in de duimhoek, de rest 64 px. Labels in puntjes. Geen spelinhoud, zoals nu.
- Staand: het **koppelkaartje** ("Gekoppeld met Sanne", met wat de telefoon wel en niet doet), "Draai je telefoon een
  kwartslag om te spelen" en de instellingen (linkshandig, knopgrootte, snelheid). Onderaan "Ontkoppel".

### Onderdelen

`img/onderdelen-desktop.webp`: knoppen, fiches, de iconenset, de spelbalk, het koppelblok, splitscreen-vakken, toast en
dialoog.

## Toegankelijkheid (gecontroleerd)

- **axe-core** (`kijk --a11y`) op alle negen pagina's: 0 problemen.
- **Contrast**: alle tekstcombinaties hierboven halen AA (de laagste is wit op rood, 4,9:1). Randen van invoer en
  knoppen halen 3:1. Puntjestekst onder 32 px krijgt dikkere puntjes.
- **Focus**: 3 px omlijning met 2 px afstand, papier op groen en inkt op papier (kaartjes, bon, startbalk, dialoog).
  Met Tab nagelopen op hub en lobby: de volgorde volgt de leesvolgorde (op de hub eerst het code-kaartje, dan de nieuwe
  kamer, dan het rek).
- **Klikdoelen**: knoppen, rijen en iconknoppen minimaal 44 px; op de telefoon de padknoppen 64 en 96 px.
- **Overloop**: het screenshotscript meet horizontale overloop op 390 en 1280 px; nergens overloop. Elke screenshot
  nagekeken op overlap en afgekapte tekst (o.a. het codeveld op 768 px en de tabel op het bonnetje zijn daarna aangepast).
- **Beweging**: alles 160–220 ms en uit bij `prefers-reduced-motion`.

## Bouwen in stappen

Elke stap is los te mergen en laat de site werkend achter. Pas na een ja van Timon op dit ontwerp.

1. **Tokens en basis.** `public/css/base.css` krijgt de tokens en basisregels uit `prototype/tokens.css`. Oude
   variabelen (`--cyan`, `--pink`, `--glow-*`) tijdelijk laten verwijzen naar de nieuwe, zodat niets breekt.
   `meta theme-color` naar `#173a2f`.
2. **Puntjesfont en iconen.** `dotText(text, { label })` in `public/js/core/ui.js`: bouwt de SVG met `createElementNS`
   uit de glyphs van `pixelfont.js` (exporteer daarvoor de glyphtabel). Iconen als `public/icons.svg` (onder `/v/<build>/`
   dus cachebaar) met `<use>`. Logo-canvas wordt `dotText`. Test: puntjes per letter, `aria-label`.
3. **Hub.** `index.html` en `hub.css`: kop, code-kaartje, modusradio's, spelrek met filters. De spelkaarten tonen dezelfde
   thumbnails (`drawThumb`). Filters zijn puur client-side.
4. **Lobby.** `lobby.css` en `lobby.js`: kamerkaartje, spelerrijen, startbalk met reden, reacties als tekst: `REACTIONS` in
   `shared/messages.js` is een lijst van acht emoji. Vervang die door acht korte teksten (in het prototype staan er vier);
   verandert wat er over de lijn gaat, verhoog dan `PROTOCOL_VERSION`. `gamepad-nav.js` moet de nieuwe knoppen
   vinden (het zijn gewone `button`s, dus dat werkt vanzelf).
5. **Party.** `party.js`: modusknoppen, strook "meeste stemmen", stemtegels met fiches, de trekking (puntjes, `steps()`,
   reduced motion), pool met "Alles aan/uit", toernooistand.
6. **Uitslag.** Het bonnetje, gevoed door het bestaande resultaatformaat `{ title, columns, rows }`.
7. **Spelbalk, overlays en kiezers.** HUD-knoppen in `game.css`/`gamehost.js` met iconen in plaats van emoji, het
   besturingspaneel (`controls.css`) in papier, de Kermisknokkers- en Rammelrand-kiezer (die tekenen nu op canvas; het
   rooster als DOM-laag boven het spel, met `data-pad="no"` waar nodig).
8. **Koppelen en splitscreen.** `padlink.css` (wit met stippelrand; pas de zin over "geel" in `CLAUDE.md` aan) en
   `split.css` (vakkop met fiche en onderrand in de spelerkleur).
9. **Telefoonpagina.** `pad.css`: kleuren, puntjeslabels, de rode hoofdknop. `pad-layout.js` en zijn ergonomietest blijven
   de bron voor maten en posities.

Per stap: `npm test`, `kijk` op 360/390, 768 en 1280 px, `--a11y`, en de bestaande browserchecks
(`tools/pad-browsercheck.js`, `tools/split-browsercheck.js`, `tools/gamepad-browsercheck.js`, `tools/stats-browsercheck.js`).

## Keuzes voor Timon

- **Reacties als tekst** in plaats van emoji. Emoji als icoon mag niet, maar een reactie is ook een bericht. Ik koos tekst
  omdat het rustiger is en past bij de rest; zeg het als je de emoji terug wilt.
- **Code-kaartje bovenaan op de telefoon**, nieuwe kamer daaronder. Op desktop andersom.
- **Het koppelblok wordt wit** in plaats van geel, omdat geel nu de kleur van het uitnodigingskaartje is.

## Bestanden

```
docs/ontwerp-ui/
  README.md                 dit document
  prototype/
    index.html              overzicht van de schermen
    hub.html lobby.html party.html party-willekeurig.html uitslag.html kiezer.html pad.html pad-koppel.html onderdelen.html
    tokens.css              tokens, basis, gedeelde componenten (wordt later base.css)
    schermen.css            layout per scherm, breekpunten 768 en 1024
    icons.svg               iconenset
    thumbs/                 de echte thumbnails van de 38 spellen (48 × 32, uit thumbs.js)
    knokkers/               de tien knokkers (uit duel/rig.js en looks.js)
    qr-kamer.png qr-koppel.png
  tools/
    bouw-prototype.mjs      bouwt de HTML uit de echte catalogus (lib.mjs, schermen-lobby.mjs, schermen-extra.mjs)
    screenshots.mjs         maakt de screenshots met Playwright
  img/                      screenshots (WebP)
```

Opnieuw bouwen en fotograferen:

```bash
node docs/ontwerp-ui/tools/bouw-prototype.mjs
(cd docs/ontwerp-ui/prototype && python3 -m http.server 3418)   # in een andere terminal
node docs/ontwerp-ui/tools/screenshots.mjs
cd docs/ontwerp-ui/img && for f in *.png; do cwebp -quiet -q 80 "$f" -o "${f%.png}.webp" && rm "$f"; done
```
