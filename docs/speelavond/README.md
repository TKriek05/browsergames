# Speelavondtest

`tools/speelavond.js` speelt een spel zoals op een speelavond: maximaal zes gesimuleerde telefoons in één kamer,
met echte touch-events, van lege lobby tot de uitslag en door naar een tweede ronde. Het script verzamelt fouten,
layoutproblemen, tijden en schermafbeeldingen. Het repareert niets.

Het harnas kwam in december op `ai/sp-samen` tot stand en staat sinds fase T0 van `docs/plan-telefoon-beter.md` op
`main`, aangepast aan de kraamlobby en met Kermisknokkers en Krochtkruipers erbij. De meting van dat moment staat in
[RAPPORT.md](RAPPORT.md).

**Tests die erbij horen:** `test/phone-layout.test.js`, `test/artillery-panel.test.js` en `test/touch-hints.test.js`.
Wat fase T1 of T2 nog moet bouwen (staande bordmaten, lang drukken in Mijnenveger, de schuifbalkjes van Knalkanon, uitleg
op touch) staat daarin als `todo`: de test draait en meldt, maar `npm test` faalt er niet op. De fase die het bouwt, haalt
de `todo` weg.

## Draaien

```bash
npm ci                                             # alleen `ws`; de server heeft het nodig
node tools/speelavond.js --game tanks              # één game
node tools/speelavond.js --game snake,chess,quiz   # een groep, na elkaar
node tools/speelavond.js --all                     # alles
```

| Optie | Betekenis |
| --- | --- |
| `--url <adres>` | Gebruik een server die al draait. Dan zijn er geen serverlog en tickduur, en gelden de limieten per IP van die server. |
| `--clients <n>` | Aantal echte telefoons (standaard het maximum uit `GAME_LIMITS`). Onder het minimum vult de host aan met bots. |
| `--timeout <s>` | Tijd per game. Standaard 120 s, voor langere games meer (`tools/speelavond/config.js`). |
| `--scale <n>` | Pixeldichtheid van de telefoons. Standaard 1, dat scheelt veel rekenwerk bij 3D. |
| `--render <n>` | Zoveel telefoons tekenen 3D echt, standaard 2. De rest draait dezelfde code en speelt mee, maar slaat de WebGL-tekenopdrachten over en draait in een eigen browser, zodat hij niet op het trage tekenen wacht. |
| `--out <map>` | Uitvoermap, standaard `docs/speelavond`. |
| `--headed` | Zichtbare browser. |

Zonder `--url` start het script zelf een server op een vrije poort. Playwright moet buiten de repo staan: het script
zoekt in `PLAYWRIGHT_PATH`, daarna in `npm root -g` en in de npx-cache, en neemt de eerste versie waarvan Chromium
geïnstalleerd is. De exitcode is 0, ook bij bevindingen; 1 betekent dat het harnas zelf niet kon draaien.

**Draai geen twee runs tegelijk op dezelfde machine.** 3D wordt in software getekend en gebruikt alle cores.
Tijden, fps, ping en langste tick zeggen dan niets meer.

## Uitvoer

Per game in `docs/speelavond/<game>/`:

- `resultaat.json`: status, tijd tot elke fase (in seconden vanaf het begin), instellingen, metingen per scherm,
  bevindingen, de eindstand (niet bij bordspellen), en per client de meldingen, fps en aantallen zetten. Een nieuwe run overschrijft de vorige.
- `lobby-`, `spel-` en `uitslag-` met `staand.jpg` en `liggend.jpg`, van de host, maximaal ± 60 kB. Loopt een spel
  vast, dan staat het laatste beeld in `vast.jpg`.

| Status | Betekenis |
| --- | --- |
| `ok` | Uitgespeeld, uitslag gezien en de tweede ronde begon. Er kunnen wel bevindingen zijn. |
| `niet-uitgespeeld` | De tijd was op terwijl het spel nog liep. De host drukt dan op *Stop* en start opnieuw. |
| `blocker` | `blocker: vastgelopen bij fase X`: een stap lukte niet, of de server stuurde 40 s niets meer. |

| Ernst | Soorten |
| --- | --- |
| fout | `console-error`, `pageerror`, `request-mislukt`, `verbinding-weg`, `horizontale-overflow`, `bodyscroll`, `buiten-beeld`, `knop-bedekt`, `overlap`, `bord-bedekt`, `status-buiten-beeld`, `tik-mislukt`, `geen-uitslag`, `afgebroken`, `serverlog` |
| waarschuwing | `console-warning`, `tekst-afgekapt`, `tekst-buiten-knop`, `canvastekst-afgekapt`, `canvastekst-klein` (onder 9 px), `knop-over-hud`, `tikken-zonder-zet`, `servermelding`, `serverlog` |
| info | `klein-tikdoel` (onder 32 px), `pas-na-scrollen`, `onder-vaste-balk`, `tickduur` |

`onder-vaste-balk`: buiten een spel ligt een knop onder een vaste balk (de startbalk van de lobby). Door te scrollen komt
hij vrij, dus dat is geen fout. Tijdens een spel blijft het `knop-bedekt`.

## Hoe het speelt

- De host maakt een kamer (*Maak een kamer*, vrij kiezen), de rest doet mee met de code, de host kiest de game en de kortste instellingen
  (`config.js`), iedereen drukt op klaar.
- **Staand en liggend:** lobby, spel en uitslag worden in beide standen gemeten. Vraagt de client om te draaien, of
  zitten de knoppen staand vaker in de weg, dan spelen speler 1, 3 en 5 liggend verder en 2, 4 en 6 staand.
- **Realtime:** joystick en touch-knoppen via `Input.dispatchTouchEvent`. Kwek Kwek Knal, Minigolf, Raak de Roos en
  Quizkoorts worden op het veld zelf bediend. In Turbo Kart GP volgt de stick de weg.
- **Bordspellen:** het bord is een canvas, dus zetten staan niet in de DOM. Het harnas vraagt aan de `pick()` en
  `onPick()` van de game welke tik een geldige zet geeft en tikt daarna echt op die plek.
- **Nog een keer:** bordspellen via *Nog een potje*, de rest via *Ik ben klaar* en *Start spel* in de lobby.

Een game anders laten spelen: pas de regel in `config.js` aan (`settings`, `play`, `hold`, `look`, `timeout`) of voeg
een methode toe in `drivers.js`.

## Beperkingen

- Chromium met telefoonviewport is geen iPhone: Safari, adresbalk, notch en echte pointer-latency test je op een toestel.
- De layoutcontrole kent DOM-elementen en `fillText` op het canvas. Pixelfont, iconen en 3D ziet ze niet: kijk
  daarvoor naar de schermafbeeldingen.
- Alleen de host wordt gemeten en gefotografeerd (bij Knalkanon tijdens het spel: wie er aan de beurt is). Fouten worden bij alle clients verzameld.
- De spelers zijn niet slim. Schaken eindigt bewust in het kortste mat, bij actiegames is veel willekeur.
- Fps, ping en langste tick zijn gemeten terwijl alle telefoons op dezelfde machine draaien. Zonder videokaart haalt een
  telefoon die 3D tekent hier 5 tot 12 fps. Dat zegt niets over een echt toestel, en die speler speelt dus ook slechter.
