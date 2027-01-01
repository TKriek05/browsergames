# Speelavondtest: meting op `main` (1 januari 2027)

Fase T0 uit `docs/plan-telefoon-beter.md`. Het harnas van `ai/sp-samen` staat nu op `main` en is aangepast aan de
kraamlobby. Dit is de eerste meting ermee, **zonder** de telefoonreparaties van `ai/sp-samen` (die komen in T1 en T2). Basis:
`main` na PR #19 (kaartjeskraam) en het plan.

Gedraaid met `node tools/speelavond.js --all`: per game het maximum aantal spelers als gesimuleerde telefoons (390 × 844
staand, 844 × 390 liggend), echte touch-events, van lege lobby tot de uitslag en een tweede ronde. Per game staan
`resultaat.json` en de beelden in `docs/speelavond/<game>/`.

## Uitkomst

- **38 van 38 games helemaal uitgespeeld**, tweede ronde gestart. Geen blockers, geen consolefouten, geen verbroken
  verbindingen, niets op stderr van de server. Kermisknokkers en Krochtkruipers doen voor het eerst mee.
- Server: gemiddelde tick 0,03 ms (Raak de Roos) tot 1,2 ms (Blokval met zes borden), langste tick 7,4 ms.
- De kraamlobby (PR #19) loste de spelbalk op: *Stop* en *Verlaat* vallen niet meer buiten een smalle telefoon. De
  oude bevinding A1 is weg.
- De rest van wat in december op `ai/sp-samen` gerepareerd werd, is op `main` nog open. Daarbij komen twee nieuwe
  punten die de kraamlobby en de touchlaag meebrachten (punten 1 en 2 hieronder).

## Wat de avond blokkeert of erg hindert

| # | Punt | Games | Fase |
| --- | --- | --- | --- |
| 1 | **Uitslagbon te breed (staand).** Een uitslag met veel kolommen maakt de lobby 3 tot 249 px breder dan het scherm. De pagina zoomt uit en *Ik ben klaar* is voor gasten niet te raken (`tik-mislukt`). Oude bevinding A2, in de nieuwe bon opnieuw. | Krochtkruipers (249 px), Rammelrand (125), Tuimelrace (115), Kermisknokkers (58), Verstoppertje (52), Boemstad (46), Kwek Kwek Knal (42), Slangenstrijd (40), Spetterveld (35), Pinguïnbotsen (27), Luchtgevecht (19), Hapvis (11), Spookjesdoolhof (8), Knalkanon (3) | T2 |
| 2 | **Touchlaag over de spelbalk (staand).** `.touch__zone` ligt over het hele scherm, dus ook over *Stop* en *Verlaat*. Je ziet de knoppen, maar een tik komt bij de joystick terecht. **Nieuw.** Liggend gaat het goed. | alle 20 games met joystick: Blokval, Boemstad, Rammelrand, Stenenbreker, Luchtgevecht, Kermisknokkers, Hapvis, Spookjesdoolhof, Verstoppertje, Ruimtegolf, Turbo Kart GP, Kladderkoning, Paddle Party, Spetterveld, Pinguïnbotsen, Rotsregen, Slangenstrijd, Neon Tikkertje, Tank Tumult, Tuimelrace | T2 |
| 3 | **Dubbeltik op het bord.** Het bordcanvas heeft geen `touch-action`. Twee snelle tikken (stuk, vakje) worden een dubbeltik en de tweede valt weg. Dammen liep er in de eerste run op vast. `ai/sp-samen` had de oplossing al (`touch-action: manipulation`). | alle 12 bordspellen | T1 |
| 4 | **Beurt of uitslag onder de rand.** `.bp__status` is 0 px zichtbaar zonder te scrollen. | Dammen voor 4, Onthoud ’m, Mijnenveger, Pesten, Knalkanon (staand en liggend), Zeeslag (staand), Ganzenbord en Erger je niet! (liggend) | T1 (Knalkanon T2) |
| 5 | **Knalkanon: *Vuur!* en het wapen pas na scrollen** in het zijpaneel (beide standen); de schuifbalkjes springen nog (zie `test/artillery-panel.test.js`). | Knalkanon | T2 |

## Hinderlijk

- **Kleine canvastekst (onder 9 px)** in 24 games. Staand kleiner dan liggend. Het kleinst: Pesten (3,2 px), Zeeslag (3,1
  px liggend), Knalkanon (*WIND* 4,0 px), Raak de Roos (4,1 px), Dammen (vaknummers 4,3 px), Krochtkruipers (4,7 px),
  Rammelrand (5,0 px). Staand is het veld van een actiegame 390 × 219 px (26 % van het scherm). Dit lost de
  zakspel-indeling op (T3) en de tekstondergrens in `drawText`.
- **Namen buiten het veld** getekend (`canvastekst-afgekapt`): Verstoppertje en Spetterveld, beide standen.
- **Uitleg met toetsen op touch** (Tuimelrace, Spetterveld, Luchtgevecht, Verstoppertje): staat als `todo` in
  `test/touch-hints.test.js`. Fase T2.
- **Staande bordmaten en lang drukken in Mijnenveger**: staan als `todo` in `test/phone-layout.test.js`. Fase T1.

## Vals alarm en wat het harnas niet ziet

- Knoppen onder de vaste startbalk van de lobby komen vrij door te scrollen. Die staan als `onder-vaste-balk` (info) in de
  resultaten, niet als fout.
- De besturingslijst die de eerste keer per game openflitst, laat bewust alle tikken door. Het harnas slaat zulke knoppen
  over (`pointer-events: none`).
- Pixelfont, iconen en 3D ziet de layoutcontrole niet. Kijk daarvoor naar de beelden.
- De spelers zijn niet slim. Kermisknokkers eindigt daardoor vaak in gelijke rondes op tijd.

## Aanpassingen aan het harnas (ten opzichte van `ai/sp-samen`)

- Hub: *Maak een kamer* (`#party-create`) en *Doe mee*. De uitslag staat in `.lobby__uitslag`.
- `onder-vaste-balk` (zie hierboven) en `dubbeltik` (bordcanvas zonder `touch-action`) zijn nieuw.
- Touch-id's worden hergebruikt. Chrome weigert id's boven een kleine grens, en daarna deed een telefoon niets meer. In
  december viel dat niet op, omdat de games toen korter duurden.
- Tussen twee tikken van één zet (stuk, vakje) wacht het harnas 400 ms, zoals een mens.
- Playwright met alleen de headless shell van Chromium wordt ook gevonden.
- Kermisknokkers (eerst tot 2 rondes, 45 s) en Krochtkruipers (korte run, makkelijk) in `config.js`.

## Alleen op een echte telefoon te controleren

Zie de lijst in het eindrapport van `ai/sp-samen` (`docs/speelavond/RAPPORT.md` op die branch): Safari met adresbalk,
twee duimen tegelijk, lang drukken, vloeiendheid van 3D, kantelen halverwege een potje. Daarbij nu ook: is *Stop* staand
echt niet te raken (punt 2), en werkt slepen in Kermisknokkers en Krochtkruipers prettig?
