// The site's design tokens (public/css/base.css, docs/ontwerp-ui/README.md):
// every token exists, and the colour pairs the design uses for text and
// controls pass WCAG AA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/css/base.css', import.meta.url), 'utf8');
const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
const tokens = Object.fromEntries([...root.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

const hex = (name) => {
  const v = tokens[name];
  assert.match(v ?? '', /^#[0-9a-f]{6}$/i, `--${name} is a hex colour`);
  return v;
};
function luminance(h) {
  const c = h.slice(1).match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('every token of the design exists', () => {
  const need = [
    'groen-950', 'groen-900', 'groen-800', 'groen-700', 'groen-400', 'groen-300', 'papier', 'papier-2', 'papier-3',
    'inkt', 'inkt-2', 'rood', 'rood-diep', 'wit', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5',
    'font', 't-14', 't-16', 't-20', 't-28', 't-40', 'measure',
    's-1', 's-2', 's-3', 's-4', 's-6', 's-8', 's-12', 's-16', 'r-ticket', 'r-btn', 'shadow-float', 't-fast', 't-med', 'tap',
  ];
  for (const n of need) assert.ok(tokens[n], `--${n}`);
  // Spacing stays on the 4 px grid; radius stays small.
  for (const n of ['s-1', 's-2', 's-3', 's-4', 's-6', 's-8', 's-12', 's-16']) assert.equal(parseInt(tokens[n], 10) % 4, 0, n);
  assert.ok(parseInt(tokens['r-ticket'], 10) <= 10 && parseInt(tokens['r-btn'], 10) <= 10);
  // Motion within 150–250 ms.
  for (const n of ['t-fast', 't-med']) assert.ok(parseInt(tokens[n], 10) >= 150 && parseInt(tokens[n], 10) <= 250, n);
});

test('text pairs pass AA (4.5:1)', () => {
  const pairs = [
    ['papier', 'groen-950'], ['papier', 'groen-900'], ['papier', 'groen-800'],
    ['groen-300', 'groen-950'], ['groen-300', 'groen-900'],
    ['inkt', 'papier'], ['inkt', 'papier-2'], ['inkt', 'papier-3'], ['inkt-2', 'papier'], ['inkt-2', 'papier-3'],
    ['wit', 'rood'],
  ];
  for (const [a, b] of pairs) assert.ok(contrast(hex(a), hex(b)) >= 4.5, `${a} on ${b}: ${contrast(hex(a), hex(b)).toFixed(2)}`);
  // Dark ink on every player colour (fiches carry a letter).
  for (let i = 0; i < 6; i++) assert.ok(contrast(hex('inkt'), hex(`p${i}`)) >= 4.5, `ink on p${i}`);
});

test('control edges pass 3:1', () => {
  for (const [a, b] of [['groen-400', 'groen-950'], ['groen-400', 'groen-900'], ['rood', 'groen-950'], ['inkt', 'papier']]) {
    assert.ok(contrast(hex(a), hex(b)) >= 3, `${a} on ${b}`);
  }
});
