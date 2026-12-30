# Statistieken in Umami

De arcade stuurt anonieme events naar de eigen, cookieloze Umami. Alleen als `UMAMI_URL` én `UMAMI_WEBSITE_ID` in `.env`
staan; anders laadt er niets. De code staat in `public/js/core/stats.js`, de tests in `test/stats.test.js`.

## Events en velden

| Event | Wanneer | Velden |
| --- | --- | --- |
| `lobby` | de samenstelling van de lobby staat 5 s stil, of het spel start | `players` (mensen met een speelplek), `bots`, `kijkers` |
| `party_mode` | idem, voor de party-instellingen | `mode` (`free`, `vote`, `random`, `tournament`); bij een toernooi `order` en `lengte`; bij willekeurige trekking `pool` (aantal games) |
| `game_gekozen` | idem, na een andere game in de lobby | `game`, `via` (`host`, `stemmen`, `willekeurig`) |
| `game_start` | een spel start | `game`, `players`, `bots`, `mode` (party-modus), `kaart` (baan, kaart, arena, podium …), `variant` (spelvorm), `telefoon` (`ja`/`nee`), `telefoons` (aantal), `lokaal` (spelers op het scherm van de host, 1 = geen splitscreen) |
| `game_end` | een spel is klaar | `game`, `players`, `duur` (seconden), `afgemaakt` (`ja`/`nee`) |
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

Elk veld heeft een vaste lijst waarden, een klein geheel getal of `ja`/`nee`. Al het andere valt weg in `payload()`. Namen,
kamercodes, tokens, chat, uitslagen en spelinhoud gaan nooit mee. Een nieuw event of veld komt eerst in `EVENTS`
(`stats.js`), in `ALLOWED` (`test/stats.test.js`) en in de tabel hierboven.

## Bekijken in Umami

De namen van menu's verschillen per Umami-versie.

- **Events:** open de website en kies *Events*. Je ziet per event hoe vaak het voorkwam in de gekozen periode.
- **Properties:** kies daar *Properties*, dan een event en een veld. Zo zie je bijvoorbeeld:
  - populairste games: `game_start` → `game`; populairste banen: `game_start` → `kaart`
  - hoe groot groepen zijn: `game_start` → `players`, of `lobby` → `players` voor lobby's die nooit starten
  - gebruik van de telefoon: `game_start` → `telefoon`
  - afgebroken spellen: `game_end` → `afgemaakt`
- **Funnel:** maak een funnel (in v2 onder *Reports*) met drie stappen van het type event: `lobby`, `game_start`, `game_end`.
  Zet het venster op 60 minuten: dat is de tijd die tussen twee stappen mag zitten. Laat *Strict order* uit, want er komen
  andere events tussendoor. De funnel telt bezoekers (hosts), geen potjes.

## Controleren

`node tools/stats-browsercheck.js` speelt een kort rondje met host, gast en telefoon tegen een nep-Umami en toont alle events.
