# Statistieken in Umami

De arcade stuurt anonieme events naar de eigen, cookieloze Umami. Alleen als `UMAMI_URL` én `UMAMI_WEBSITE_ID` in `.env`
staan; anders laadt er niets. De code staat in `public/js/core/stats.js`, de tests in `test/stats.test.js`.

## Paginaweergaven

De arcade is één pagina; de echte URL verandert alleen in `/?room=<code>`, en die mag nooit mee. Daarom stuurt
`stats.js` zelf **virtuele paginaweergaven** met een vast pad en een vaste titel:

| Pad | Titel | Wie, wanneer |
| --- | --- | --- |
| `/` | Timon's Arcade | iedere bezoeker, één keer per paginalading |
| `/lobby` | Lobby - Timon's Arcade | de host, één keer per kamer (tegelijk met het event `lobby`, dus pas na 5 s stilstand of bij de start) |
| `/spel/<game-id>` | spelnaam uit de catalogus, bijv. `Turbo Kart GP` | de host, één keer per gestart spel, vlak vóór `game_start` |

Nooit een kamercode, naam, query (`?…`) of hash (`#…`) in pad, titel of verwijzer. Als verwijzer gaat alleen de
herkomst van een andere site mee (bijv. `https://chat.example`), en alleen bij `/`.

**Waarom `data-auto-track="false"`:** met automatisch tellen telt het Umami-script zelf de pagina bij het laden en bij
elke URL-wijziging. Dan komen er paginaweergaven uit twee bronnen: het script en `stats.js`. De bezoeker van `/` zou
dubbel tellen, en de echte URL (met de kamercode) zou alleen nog door `data-exclude-search` worden tegengehouden. Nu is
`stats.js` de enige bron: elke paginaweergave is precies één keer en altijd een vast pad. Het script laadt `defer`; wat
`stats.js` stuurt voordat het geladen is, wacht erop (hooguit 20), en wordt weggegooid als het niet laadt (adblocker).

Net als de events komt alles over de kamer alleen van de host. `/spel/kartrace` telt dus **potjes**, geen spelers.
Gasten tellen alleen als bezoeker van `/`.

## Events en velden

| Event | Wanneer | Velden |
| --- | --- | --- |
| `lobby` | de samenstelling van de lobby staat 5 s stil, of het spel start | `players` (mensen met een speelplek), `bots`, `kijkers` |
| `party_mode` | idem, voor de party-instellingen | `mode` (`free`, `vote`, `random`, `tournament`); bij een toernooi `order` en `lengte`; bij willekeurige trekking `pool` (aantal games) |
| `game_gekozen` | idem, na een andere game in de lobby | `game`, `via` (`host`, `stemmen`, `willekeurig`) |
| `game_start` | een spel start | `game` (id), `naam` (spelnaam uit de catalogus), `players`, `bots`, `mode` (party-modus), `kaart` (baan, kaart, arena, podium …), `variant` (spelvorm), `telefoon` (`ja`/`nee`), `telefoons` (aantal), `lokaal` (spelers op het scherm van de host, 1 = geen splitscreen) |
| `game_end` | een spel is klaar | `game`, `naam`, `players`, `mode` (party-modus), `duur` (seconden), `afgemaakt` (`ja`/`nee`) |
| `pad_koppelen` | er komt een telefoon bij in de kamer | `telefoons` (aantal erna) |
| `pad_ontkoppelen` | er gaat een telefoon af, ook als die speler vertrekt | `telefoons` (aantal erna) |
| `reconnect` | een speler is na een onderbreking terug in de kamer | `fase` (`lobby`, `spel`), `game` |
| `fout` | een speler krijgt een foutmelding | `code` (uit `ERR` in `shared/messages.js`, `GEEN_VERBINDING` of `SPEL_GESTOPT`) |
| `apparaat` | een speler komt in de eerste kamer sinds het laden | `touch` (`ja`/`nee`), `scherm` (langste kant: `klein` < 1000 px, `middel` < 1600 px, `groot`) |

`kaart` en `variant` ontbreken bij games zonder zo'n instelling.

## Wie meldt wat

- Alles over de kamer komt alleen van de **host**, dus elk potje telt één keer. `SPEL_GESTOPT` (fout in een spel) ook.
- `reconnect`, `fout` en `apparaat` gaan over één speler; die meldt zijn eigen pagina. Hooguit 20 fouten per paginalading.
- Splitscreen: extra spelers op hetzelfde scherm hebben een eigen verbinding, maar melden niets; alleen de eerste speler van de pagina roept `stats.js` aan.
- De telefoonpagina `/pad` heeft geen Umami. De server telt de gekoppelde telefoons (`phones` in de kamerstatus).
- Herlaadt de host in de lobby, dan komen `lobby` en `party_mode` opnieuw. Herlaadt hij tijdens een spel, dan ontbreekt `game_end`.
- Wie binnen 5 seconden vertrekt zonder te starten, telt niet als lobby.
- Browsers met Do Not Track of een adblocker tellen niet mee. De cijfers zijn dus een ondergrens.

## Privacy

Elk veld heeft een vaste lijst waarden, een klein geheel getal of `ja`/`nee`. Al het andere valt weg in `payload()`; `naam`
moet precies een titel uit de catalogus zijn. Paginaweergaven hebben alleen de paden en titels uit `page()`. Namen,
kamercodes, tokens, chat, uitslagen en spelinhoud gaan nooit mee. Een nieuw event of veld komt eerst in `EVENTS`
(`stats.js`), in `ALLOWED` (`test/stats.test.js`) en in de tabel hierboven.

## Gespeelde games bekijken in Umami (v3)

De menunamen hieronder zijn die van de Engelse interface van Umami v3; in het Nederlands heten ze vergelijkbaar
(*Overview* = Overzicht, *Events* = Gebeurtenissen). Formuliervelden van funnels en doelen zijn nagekeken in de
documentatie van Umami (docs.umami.is, december 2026). Kies rechtsboven steeds de periode (bijv. *Last 30 days*).

### 1. Ranglijst van gespeelde games via de pagina's

1. Log in op Umami en klik bij *Websites* op de arcade.
2. Je staat op *Overview*. Scrol naar de tabel met pagina's (tab *Path*).
3. Elke `/spel/<id>` is één game; *Views* = aantal gestarte potjes. Bovenaan staat de populairste game.
4. Wil je de spelnamen zien in plaats van id's? Kies in dezelfde tabel de tab *Title*.
5. Klik op een pad (bijv. `/spel/kartrace`) om de grafiek te filteren op die game: dan zie je wanneer hij gespeeld is.

`/` = bezoekers van de arcade, `/lobby` = kamers die een host heeft geopend. Zo zie je ook hoeveel lobby's nooit starten.

### 2. Ranglijst via events met een eigenschap

1. Open de website en kies *Events* in het menu links.
2. Kies de tab *Properties* (eigenschappen).
3. Kies het event `game_start` en de eigenschap `naam` (of `game` voor de id): een nette ranglijst van gestarte games.
4. Andere handige combinaties:
   - afgemaakte potjes per game: `game_end` → `naam`, en `game_end` → `afgemaakt` voor afgebroken potjes
   - in welke party-modus: `game_start` → `mode`
   - populairste banen en kaarten: `game_start` → `kaart`
   - groepsgrootte: `game_start` → `players`
   - gebruik van de telefoon: `game_start` → `telefoon`

### 3. Funnel: lobby → spel → einde

1. Kies *Funnels* in het menu links en klik op *Add funnel*.
2. Geef een naam, bijv. `Lobby tot einde`.
3. Klik bij de stappen op *Add* en kies het soort stap:
   1. *Viewed page*: `/lobby`
   2. *Viewed page*: `/spel*` (een `*` mag alleen aan het eind en betekent "begint met"; dit telt elke game)
   3. *Triggered event*: `game_end`
4. Zet *Window* op `60` (minuten): de tijd die tussen twee stappen mag zitten. Laat *Strict order* uit: er komen andere
   events tussendoor.
5. Klik op *Save*. De funnel telt bezoekers (hosts), geen potjes. Wil je één game volgen, gebruik dan `/spel/kartrace` als stap 2.

### 4. Doel: hoeveel bezoekers spelen echt

1. Kies *Goals* in het menu links en klik op *Add goal*.
2. Kies bij *Action* voor *Viewed page* en vul `/spel*` in (of één game, bijv. `/spel/chess`).
   Of kies *Triggered event* met `game_start`.
3. Klik op *Save*. Het doel toont welk deel van alle bezoekers in de periode een spel heeft gestart (*Conversion rate*),
   en hoe vaak (*Completions*). Omdat gasten niet meetellen, is dit het deel van de bezoekers dat als host een spel startte.

## Controleren

`node tools/stats-browsercheck.js` speelt een kort rondje met host, gast en telefoon tegen een nep-Umami en toont alle
paginaweergaven en events. Hij controleert ook dat het script zelf niets telt (`data-auto-track="false"`), dat elk pad één
keer komt en dat er geen query, kamercode, naam of token in zit.
