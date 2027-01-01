// Finds the globally available Playwright: this repo deliberately has no
// devDependencies. Order: PLAYWRIGHT_PATH, `npm root -g`, the npx cache.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

function candidates() {
  const dirs = [];
  if (process.env.PLAYWRIGHT_PATH) dirs.push(process.env.PLAYWRIGHT_PATH);
  try {
    dirs.push(join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright'));
  } catch {
    /* no npm on the PATH */
  }
  const npx = join(homedir(), '.npm', '_npx');
  if (existsSync(npx)) for (const d of readdirSync(npx)) dirs.push(join(npx, d, 'node_modules', 'playwright'));
  return dirs.filter((d) => existsSync(join(d, 'package.json')));
}

// Headless runs use chromium_headless_shell when only that one is installed,
// so a browser folder of either kind is enough.
function hasHeadlessShell() {
  const dir = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), '.cache', 'ms-playwright');
  return existsSync(dir) && readdirSync(dir).some((d) => d.startsWith('chromium_headless_shell-'));
}

// The first Playwright whose Chromium is really installed.
export function loadPlaywright() {
  const found = candidates();
  for (const dir of found) {
    const pw = createRequire(join(dir, 'package.json'))(dir);
    if (existsSync(pw.chromium.executablePath())) return pw;
  }
  if (found.length && hasHeadlessShell()) return createRequire(join(found[0], 'package.json'))(found[0]);
  throw new Error(found.length
    ? `Playwright gevonden (${found.join(', ')}), maar zonder Chromium. Draai: npx playwright install chromium`
    : 'Playwright niet gevonden. Installeer het globaal (npm i -g playwright) of zet PLAYWRIGHT_PATH.');
}
