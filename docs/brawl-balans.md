# Rammelrand: balanstool en eerste bevindingen

## De tool

`tools/brawl-balance.js` laat de serverbots van Rammelrand tegen elkaar spelen, zonder netwerk en zonder server:
de echte gamemodule (`server/games/brawl.js`) draait met een nepkamer die alleen een klok is. Een potje van
± 110 s speltijd kost ± 0,1 s. Alles is deterministisch: dezelfde `--seed` geeft dezelfde uitslag, met hoeveel
`--jobs` je het ook draait.

```sh
node tools/brawl-balance.js                          # alle vechters, alle podia, 4 potjes per paar en podium, 3 vrij-voor-allen
node tools/brawl-balance.js --games 10 --ffa 6 --jobs 0   # zoals de cijfers hieronder (± 7 s op 4 kernen)
node tools/brawl-balance.js --fighters wekker,ketel --stages zolder --games 20
node tools/brawl-balance.js --level mix --items      # botniveaus door elkaar, power-ups aan
node tools/brawl-balance.js --json uit.json          # ook alles als JSON (samenvatting + elk potje)
node tools/brawl-balance.js --json - --quiet         # alleen JSON op stdout
```

| Optie | Betekenis (standaard) |
| --- | --- |
| `--games N` | potjes per paar en podium (4); de kanten wisselen elk potje |
| `--ffa N` | aantal opstellingen van 4 voor vrij-voor-allen (3), elk op alle podia × `--games` |
| `--level` | `easy`, `normal`, `hard` of `mix` (hard) |
| `--fighters a,b` / `--stages a,b` | alleen deze vechters/podia (id's) |
| `--mirror` | ook X tegen X |
| `--lives N` | levens (3) |
| `--items` | power-ups aan (standaard uit, voor zuivere balans) |
| `--seed S` | basisseed (1) |
| `--jobs N` | worker threads, 0 = alle kernen (1) |
| `--no-moves` | zonder de tabellen per aanval |

Wat er uitkomt: winst % per vechter (1v1 en vrij-voor-allen met gemiddelde plek), een 1v1-matrix, winst per
podium, per potje KO's, keren gevallen, zelf eraf (gevallen zonder KO-punt voor een ander), door een gevaar eraf,
schade gedaan en gekregen; per podium de duur en hoeveel valpartijen zelf waren; per vechter per aanval hoe vaak
gebruikt, treffers per gebruik (grijpen telt als treffer, multi-hits tellen elke tik), schade per treffer en per
potje; aanvallen die nooit gebruikt of nooit raak zijn; en ongeldige toestanden. Exitcode 1 bij een crash of NaN.

Ongeldige toestanden die de tool zoekt: crash (exception), `vastgelopen` (geen einde ruim na de tijdslimiet),
`NaN`, `buiten de wereld` (leeft buiten de grenzen), `geen respawn`, `hangt vast` (> 20 s in één actie die niet
idle/rennen/schild/vallen is), `hulpeloos op de grond`, `in de vloer` (zit in een vast blok) en
`vastgehouden in een blok` (zie bug 1).

**Let op:** met alleen bots kort de game een levens-potje in tot 20 s na de eerste die eruit ligt
(`BOTS_ONLY_S`). De tool zet dat uit, anders beslist de klok de vrij-voor-allen. Items staan standaard uit.

### Bouw en het nieuwe roster

- `tools/brawl/adapter.js` is het **enige** bestand dat weet waar de vechters, podia, actie-id's en
  game-internals zitten (`fighters()`, `stages()`, `createMatch()`, `readFighter()`, `instrument()`). Verandert de
  rosterstructuur, pas dan alleen dit bestand aan. Vechters kiezen gaat via `onAction({ pick })`, net als een
  speler, dus meer vechters werkt vanzelf zodra de game ze kent.
- `instrument()` vangt schade, grepen, gevaren, de bom en KO's door methoden van de game-**instantie** in te
  pakken (`_damage`, `_shotOn` (valstrik), `_burns` (brand), `_grab`, `_hazard`, `_boom`, `room.emit('ko')`). Hernoemt de motor die, pas de adapter aan.
- `tools/brawl/sim.js` speelt één potje en controleert de toestanden, `plan.js` maakt de matrix en draait
  hem (eventueel op worker threads, `worker.js`), `report.js` maakt de samenvatting en de tabellen.
- De tool verandert niets in `shared/` of `server/`.

### Tests

- `test/brawl-balance.test.js`: rooktest (2 vechters, 1 podium, 2 potjes), deterministisch, samenvatting en tabel.
- `test/brawl-bot-robust.test.js`: 24 willekeurige potjes (2–6 vechters, dubbele toegestaan, alle podia,
  niveaus per bot, levens/tijd, teams, items). Niets mag crashen of een ongeldige toestand geven. Langer:
  `BRAWL_ROBUST_N=400 node --test test/brawl-bot-robust.test.js`. Bekende bugs staan in `KNOWN` in de test:
  die worden gemeld maar laten de test niet falen. Haal ze daar weg zodra ze gerepareerd zijn.

## Eerste bevindingen (24-12-2026, 6 vechters)

**Let op:** gemeten vóór het samenvoegen met de nieuwe motor, de nieuwe botlogica en de aangepaste podia (Zolder).
Meet opnieuw voordat je op deze cijfers balanceert.

Gemeten met `--games 10 --ffa 6` (1050 potjes): op `hard` (seed 1) en ter controle op `normal` (seed 2) en
`mix --items` (seed 3, 6 potjes). Elke vechter speelt 250 duels: één standaardfout is ± 3 procentpunt; per paar
(50 duels) ± 7. Dit zegt iets over hoe de **bots** met elke vechter spelen; een sterke speler haalt meer uit
een vechter met lastige technieken.

### Winst

| Vechter | 1v1 hard | 1v1 normal | 1v1 mix+items | ffa hard (25 % = gemiddeld) | ffa normal |
| --- | --- | --- | --- | --- | --- |
| Wekker | 58,8 | 59,6 | 53,3 | 26,5 | 32,7 |
| Kabouter | 49,6 | 49,6 | 46,7 | 28,8 | 27,3 |
| Fluitketel | **63,6** | 58,8 | 56,7 | 30,0 | 31,0 |
| Bezem | **40,4** | 50,4 | 50,0 | 24,7 | 23,0 |
| Schaar | 45,6 | **35,2** | 41,3 | **16,4** | **11,6** |
| Gieter | 42,0 | 46,4 | 52,0 | 26,0 | 29,2 |

1v1-matrix op hard (winst % van de rij tegen de kolom):

| | wekker | kabouter | ketel | bezem | schaar | gieter |
| --- | --- | --- | --- | --- | --- | --- |
| wekker | · | 62 | 48 | 62 | 60 | 62 |
| kabouter | 38 | · | 42 | 52 | 54 | 62 |
| ketel | 52 | 58 | · | 70 | 64 | 74 |
| bezem | 38 | 48 | 30 | · | 40 | 46 |
| schaar | 40 | 46 | 36 | 60 | · | 46 |
| gieter | 38 | 38 | 26 | 54 | 54 | · |

- **Te sterk: Fluitketel** (64 % op hard, op alle niveaus de beste of op één na). Wint van iedereen behalve
  Wekker (52 %), vooral van Gieter (74 %) en Bezem (70 %). Het pantser (zijspecial en neerwaartse special, die
  laatste raakt 51 % voor 18 schade) en de zware smashes werken voor bots heel goed.
- **Te sterk: Wekker** (59–60 % op hard en normal). Wint van iedereen behalve Fluitketel. Licht en drie
  sprongen: valt het minst van iedereen (2,3 per potje).
- **Te zwak: Schaar.** Laagste winst op normal (35 %), slechtste in vrij-voor-allen op elk niveau (gemiddelde plek
  2,8–3,0 van 4). Kort bereik; de neerwaartse special (duik) raakt bijna nooit (4 %).
- **Zwak: Bezem** op hard (40 %), vooral op Werkbank (28 %) en Vensterbank (22 %). Op normal gemiddeld.
- **Gieter** is zwak in duels (42–46 %) maar goed in vrij-voor-allen (beste gemiddelde plek op hard en
  normal): spuiten op afstand werkt in een drukte. Verwacht gedrag van een zoner, maar let op de 1v1.
- **Kabouter** zit precies in het midden, met één uitschieter: zijn neutrale special (zand gooien) wordt
  26 keer per potje gebruikt en levert 22 % van al zijn schade. Geen balansprobleem in de cijfers, wel eentonig.

### Podia

| Podium | duur s | zelf eraf (van alle vallen) | gevaar-schade per vechter per potje |
| --- | --- | --- | --- |
| Zolderplank | 114 | 2 % | **111 van 381** |
| Werkbank | 103 | **19 %** | 10 |
| Dakgoot | 125 | 4 % | 0 |
| Vensterbank | 127 | 4 % | 0 |
| Speelgoedkist | 85 | **32 %** | 35 |

- **De lamp op de Zolderplank** doet bijna 30 % van alle schade op dat podium (111 per vechter per potje op
  hard, 91 op normal), ook al ontwijken harde bots hem met 90 % kans. Hij gooit zelden iemand eraf (5 % van de
  vallen), maar verdeelt veel schade. Te sterk of te vaak, of de bots ontwijken hem slecht.
- **Speelgoedkist en Werkbank (de podia met een gat):** een derde en een vijfde van alle valpartijen is zelf eraf,
  allemaal door de onderkant: bots vallen in het gat of halen de overkant niet. Speelgoedkist-potjes zijn
  daardoor het kortst. Per vechter (zelf eraf per potje op Speelgoedkist): Gieter 1,17, Kabouter 0,91,
  Fluitketel 0,72, Schaar 0,68, Wekker en Bezem 0,44. Gieter en Kabouter winnen daar maar 24 %.
  Waarschijnlijk vooral botnavigatie/herstel over het gat; daarna pas te zien of Gieter/Kabouter te slecht
  terugkomen.

### Aanvallen

- **Dash attack wordt door bots nooit gebruikt** (0 per potje bij iedereen). `followUp` in
  `server/games/brawl-bots.js` geeft `false` terug voor `DASHATK` en hij staat niet in `GROUND` van
  `brawl-bot-moves.js`. Een botgat, geen balans.
- **Grijpen en gooien** komt weinig voor: 1,1–1,6 grepen per potje, 27–40 % raak, dus ± 0,5 worp per potje.
- **Fair en dair** raken slecht bij de zware/brede vechters: Fluitketel fair 10 %, dair 15 %; Gieter fair 17 %.
- **Specials die bijna nooit raken:** Schaar dspec (duik) 4 %, Kabouter dspec (duik) 9 % en uspec 11 %,
  Wekker dspec (counter) 0,2× per potje gebruikt. Kabouters pound (landing van de duik) raakt wel 50 %.
- POUND bestaat alleen voor vechters met een duik die pound (nu alleen Kabouter); de tool telt hem bij de
  anderen niet als "nooit gebruikt".

### Bugs

1. **Gegrepen vanaf de lift belandt in de muur** (Speelgoedkist). Wie op het zakkende blok-liftje staat (dat
   komt tot y = −0,8, onder de vloer) en iemand grijpt, hangt die in het blok ernaast: `_placeHeld` in
   `server/games/brawl-hits.js` zet de gegrepene op de hoogte van de grijper zonder op vaste blokken te letten.
   De worp lanceert hem daarna vanuit de muur, of hij zakt na het loslaten door het blok (`in de vloer`).
   Na te spelen met `runMatch({ fighters: [0, 0, 0, 2], levels: ['hard', 'easy', 'normal', 'hard'],
   lives: 2, stage: 'speelkist', seed: 4028290571 })` (t ≈ 10,5 s) en
   `node tools/brawl-balance.js --games 20 --ffa 20 --jobs 0 --level mix --items --seed 77`.
2. Verder in ± 3500 potjes (alle niveaus, items aan en uit, 400 willekeurige robuustheidspotjes): geen crash,
   geen vastgelopen potje, geen NaN, niemand buiten de wereld zonder dood, iedereen respawnt.
