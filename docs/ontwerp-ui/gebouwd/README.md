# De kaartjeskraam, gebouwd

Screenshots van de echte app (niet het prototype), gemaakt met Playwright tegen een lokale server op 30 december 2026.
Maten: `-1280` (desktop), `-390` (telefoon staand), `-liggend` (telefoon liggend, 844 × 390). Lange pagina's zijn
afgekapt op 3200 px, alles is verkleind tot hoogstens 640 px breed.

| Scherm | Bestanden |
| --- | --- |
| Hub | `hub-*.webp`, `focus-hub-1280.webp` |
| Lobby (gast, bot, reactie) | `lobby-*.webp`, `focus-lobby-1280.webp` |
| Party: willekeurig, trekking | `trekking-*.webp` (tijdens het trekken), `party-willekeurig-*.webp` (daarna), `reduced-trekking-390.webp` |
| Party: stemmen | `party-stemmen-*.webp` |
| Uitslag (bonnetje) | `uitslag-*.webp` |
| Bordspel met zijpaneel | `zijpaneel-*.webp` |
| Kiezer Kermisknokkers | `kiezer-*.webp` |
| Besturingslijst | `besturing-*.webp` |
| Splitscreen-lobby met koppelblok | `split-lobby-*.webp` |
| Telefoon `/pad` | `pad-telefoon-*.webp` (uit `tools/pad-browsercheck.js --shots`) |

## Gecontroleerd

- Geen horizontale overloop op 1280, 390 en 844 × 390 (gemeten tegen de breedte van het venster).
- axe-core: 0 problemen op hub, lobby, party (willekeurig en stemmen), uitslag en splitscreen-lobby, op alle drie de maten.
- Contrast: de vaste kleurparen staan in `test/design-tokens.test.js` (tekst ≥ 4,5:1, randen van bedieningselementen ≥ 3:1).
- Focus: papieren ring op groen, inkt op papier; met een controller dezelfde ring, 4 px.
- Reduced motion: de trekking slaat over en het getrokken spel staat er meteen, het codekaartje staat recht.
- Geen consolefouten. De enige meldingen in deze testomgeving komen van software-WebGL en van http zonder https.

## Afwijkingen van het prototype

- **Kiezers in de spellen** (Kermisknokkers, Rammelrand, Krochtkruipers) zijn canvas en horen bij de sfeer van het spel. Ze
  hebben niet de papieren vakken en de klok in puntjes uit het prototype gekregen. Ombouwen naar DOM raakt de
  gamepad- en telefoonbesturing van die kiezers; dat is een eigen klus. De spelbalk en de besturingslijst erboven zijn wel nieuw.
- **De Tuimelrace-banenkiezer** is in de lobby een gewone keuzelijst met 16 banen. Die heeft de nieuwe stijl gekregen,
  zonder eigen tegels per baan.
- **De telefoon staand** toont tijdens het spel nog steeds de knoppen in de staande indeling van `pad-layout.js`, met de
  tip om te draaien. Het koppelkaartje uit het prototype staat tussen de spellen (lobby, meekijken) en niet tijdens het spel.
- **Spelbalk op een staande telefoon**: titel en ping vallen weg en de knoppen krijgen een tweede regel in plaats van af te
  kappen. In het prototype paste alles op één regel, omdat daar minder knoppen stonden.
- **Startbalk op desktop** blijft plakken (sticky) onder in de rechterkolom in plaats van vast op zijn plek te staan. Zo blijft
  Start in beeld als de spellijst open staat.
- **Hub-rek**: 3 kolommen op desktop in plaats van 4, omdat lange spelnamen anders afbraken naast de Solo-knop.
