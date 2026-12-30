// Screenshots of every prototype screen (Playwright, global install).
// Serve ../prototype first, e.g.: (cd docs/ontwerp-ui/prototype && python3 -m http.server 3418)
// node docs/ontwerp-ui/tools/screenshots.mjs [baseUrl]   → ../img/*.png (convert to WebP afterwards)
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = execSync('npm root -g').toString().trim();
const { chromium } = await import(pathToFileURL(path.join(root, 'playwright', 'index.mjs')).href);
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'img');
const base = process.argv[2] ?? 'http://localhost:3418';

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const LAND = { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESK = { width: 1280, height: 800, deviceScaleFactor: 1 };
const shots = [
  ['hub', PHONE, 'telefoon'], ['hub', DESK, 'desktop'],
  ['lobby', PHONE, 'telefoon'], ['lobby', DESK, 'desktop'],
  ['party', PHONE, 'telefoon'], ['party', DESK, 'desktop'],
  ['party-willekeurig', PHONE, 'telefoon'], ['party-willekeurig', DESK, 'desktop'],
  ['uitslag', PHONE, 'telefoon'], ['uitslag', DESK, 'desktop'],
  ['kiezer', PHONE, 'telefoon'], ['kiezer', LAND, 'liggend'], ['kiezer', DESK, 'desktop'],
  ['pad', LAND, 'liggend'],
  ['pad-koppel', PHONE, 'telefoon'],
  ['onderdelen', DESK, 'desktop'],
];
const only = process.env.ONLY?.split(',');

const browser = await chromium.launch();
const problems = [];
for (const [name, vp, label] of shots) {
  if (only && !only.includes(name)) continue;
  const { width, height, ...rest } = vp;
  const ctx = await browser.newContext({ viewport: { width, height }, ...rest });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  await page.goto(`${base}/${name}.html`, { waitUntil: 'networkidle' });
  // Horizontal overflow = something sticks out.
  const overflow = await page.evaluate((w) => document.documentElement.scrollWidth - w, width);
  if (overflow > 0) problems.push(`${name} ${label}: ${overflow}px horizontale overloop`);
  const full = name !== 'pad';
  if (full && label === 'telefoon' && await page.$('.startbalk')) {
    // First what a phone shows (start bar fixed at the bottom), then the whole page.
    await page.screenshot({ path: path.join(out, `${name}-${label}-boven.png`) });
    await page.addStyleTag({ content: '.startbalk { position: static !important; box-shadow: none !important; margin-top: 24px; }' });
  }
  await page.screenshot({ path: path.join(out, `${name}-${label}.png`), fullPage: full });
  await ctx.close();
}
await browser.close();
console.log(problems.length ? problems.join('\n') : 'geen fouten of overloop');
