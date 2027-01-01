#!/usr/bin/env node
// Game night test: plays complete games with up to six simulated phones
// (Playwright, real touch events) and reports what breaks. See
// docs/speelavond/README.md.
//
//   node tools/speelavond.js --game tanks,snake,chess
//   node tools/speelavond.js --all --out /tmp/speelavond
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { availableGameIds } from '../shared/party.js';
import { loadPlaywright } from './speelavond/playwright.js';
import { startArcade } from './speelavond/server.js';
import { playGame } from './speelavond/game-run.js';

const HELP = `Gebruik: node tools/speelavond.js --game <id>[,<id>…] | --all
  --url <adres>     bestaande server gebruiken (dan geen serverlog en tickduur)
  --clients <n>     aantal echte telefoons (standaard: het maximum van de game)
  --timeout <s>     tijd per game (standaard per game, zie tools/speelavond/config.js)
  --scale <n>       pixeldichtheid van de telefoons (standaard 1, sneller)
  --render <n>      zoveel telefoons tekenen 3D echt (standaard 2, de rest speelt zonder beeld)
  --out <map>       uitvoer (standaard docs/speelavond)
  --headed          met zichtbare browser`;
const LAUNCH_ARGS = ['--enable-unsafe-swiftshader', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'];
const DEFAULT_RENDER = 2; // software WebGL on six phones at once leaves about 4 fps
const BROWSER_CLOSE_MS = 10_000;

function parseArgs(argv) {
  const known = new Set(['game', 'all', 'url', 'clients', 'timeout', 'scale', 'render', 'out', 'headed', 'help']);
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !known.has(key)) throw new Error(`Onbekende optie: ${argv[i]}`);
    args[key] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  for (const key of ['clients', 'timeout', 'scale', 'render']) {
    if (args[key] === undefined) continue;
    args[key] = Number(args[key]);
    if (!(args[key] > 0)) throw new Error(`--${key} moet een getal boven 0 zijn`);
  }
  if (args.clients < 2) throw new Error('--clients moet minstens 2 zijn');
  return args;
}

function printGame(r) {
  const n = (e) => r.bevindingen.filter((b) => b.ernst === e).length;
  const fps = r.clients.map((c) => c.fps).filter((v) => v !== null);
  console.log(`\n${r.status === 'ok' ? '✓' : '✗'} ${r.titel} (${r.game}): ${r.blocker ?? r.status}, ${r.duurS} s`);
  console.log(`  spelers ${r.spelers.echt}${r.spelers.bots ? ` + ${r.spelers.bots} bots` : ''} · ${r.orientatie ?? 'staand'}`
    + `${fps.length ? ` · fps ${Math.min(...fps)}–${Math.max(...fps)}` : ''}`
    + `${r.server?.tickGemMs != null ? ` · tick gem. ${r.server.tickGemMs} ms, max ${r.server.tickMaxMs} ms` : ''}`);
  console.log(`  fasen: ${Object.entries(r.fasen).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  console.log(`  bevindingen: ${n('blocker')} blocker, ${n('fout')} fout, ${n('waarschuwing')} waarschuwing, ${n('info')} info`);
  for (const b of r.bevindingen.filter((x) => x.ernst === 'blocker' || x.ernst === 'fout').slice(0, 8)) {
    console.log(`   - [${b.ernst}] ${b.soort}${b.orientatie ? ` (${b.orientatie})` : ''}: ${b.wat.split('\n')[0].slice(0, 140)}${b.aantal > 1 ? ` ×${b.aantal}` : ''}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.game && !args.all)) return console.log(HELP);
  const known = availableGameIds();
  const ids = args.all ? known : String(args.game).split(',').map((s) => s.trim()).filter(Boolean);
  const wrong = ids.filter((id) => !known.includes(id));
  if (wrong.length) throw new Error(`Onbekende game: ${wrong.join(', ')}\nBekend: ${known.join(', ')}`);

  const outDir = resolve(typeof args.out === 'string' ? args.out : join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'speelavond'));
  const { chromium } = loadPlaywright();
  const opts = { clients: args.clients, timeout: args.timeout, scale: args.scale ?? 1, render: args.render ?? DEFAULT_RENDER };
  const reports = [];
  let server = null;
  try {
    for (const id of ids) {
      if (!args.url && !server?.alive()) server = await startArcade(); // also after a crash
      // Fresh browsers per game: one that hangs cannot spoil the next. The phones
      // that skip 3D drawing get their own, so they do not wait for a busy GPU process.
      const launch = () => chromium.launch({ headless: !args.headed, args: LAUNCH_ARGS });
      const browsers = [await launch(), await launch()];
      try {
        const report = await playGame({ id, browsers, server, url: args.url ?? server.url, outDir, opts });
        reports.push(report);
        printGame(report);
      } finally {
        await Promise.race([Promise.all(browsers.map((b) => b.close().catch(() => {}))), new Promise((r) => setTimeout(r, BROWSER_CLOSE_MS))]);
      }
    }
  } finally {
    await server?.stop();
  }
  const bad = reports.filter((r) => r.status !== 'ok');
  console.log(`\n${reports.length - bad.length} van ${reports.length} games helemaal uitgespeeld. Uitvoer: ${outDir}`);
  for (const r of bad) console.log(`  ✗ ${r.game}: ${r.blocker ?? r.status}`);
}

// Findings are not an error of this script (exit 0); a broken harness is.
main().then(() => process.exit(0), (err) => {
  console.error(err.message);
  process.exit(1);
});
