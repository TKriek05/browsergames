// Dot-matrix text (public/js/core/dots.js) and the icon set (icons.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installFakeDom } from './fake-dom.js';
import { dotPath, dotText } from '../public/js/core/dots.js';
import { ICONS, icon } from '../public/js/core/icons.js';
import { GLYPHS } from '../public/js/core/pixelfont.js';

const dotsIn = (d) => (d.match(/h0/g) ?? []).length;
const lit = (ch) => GLYPHS[ch].reduce((n, row) => n + row.toString(2).split('1').length - 1, 0);

test('one dot per lit pixel of the 5×7 font', () => {
  assert.equal(dotsIn(dotPath('K').d), lit('K'));
  assert.equal(dotsIn(dotPath('KXQF').d), lit('K') + lit('X') + lit('Q') + lit('F'));
  // Lowercase and accents become the same letters.
  assert.equal(dotPath('é').d, dotPath('E').d);
  assert.equal(dotsIn(dotPath(' ').d), 0);
});

test('width and height follow the glyph grid', () => {
  assert.deepEqual([dotPath('KXQF').width, dotPath('KXQF').height], [23, 7]);
  assert.deepEqual([dotPath('A').width, dotPath('A').height], [5, 7]);
  const v = dotPath('LOT', { vertical: true });
  assert.deepEqual([v.width, v.height], [5, 25]);
  // Every dot sits inside the view box.
  for (const m of dotPath('Tuimelrace').d.matchAll(/M([\d.]+) ([\d.]+)/g)) {
    assert.ok(Number(m[1]) < dotPath('Tuimelrace').width && Number(m[2]) < 7);
  }
});

test('a dot text with a label is an image with a name; without one it is hidden', () => {
  const dom = installFakeDom();
  try {
    const code = dotText('KXQF', { label: 'K X Q F' });
    assert.equal(code.getAttribute('role'), 'img');
    assert.equal(code.getAttribute('aria-label'), 'K X Q F');
    assert.equal(code.getAttribute('viewBox'), '0 0 23 7');
    const deco = dotText('Kamer', { vertical: true, cls: 'x' });
    assert.equal(deco.getAttribute('aria-hidden'), 'true');
    assert.match(deco.className, /dots dots--v x/);
  } finally {
    dom.restore();
  }
});

test('icons: 24 grid, decorative, and every icon the site asks for exists', () => {
  const dom = installFakeDom();
  try {
    for (const name of Object.keys(ICONS)) {
      const el = icon(name);
      assert.equal(el.getAttribute('viewBox'), '0 0 24 24');
      assert.equal(el.getAttribute('aria-hidden'), 'true');
      assert.ok(el.children.length > 0, name);
    }
    assert.throws(() => icon('nope'));
  } finally {
    dom.restore();
  }
  const dir = new URL('../public/js/', import.meta.url);
  const files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js'));
  for (const f of files) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/\bicon\('([\w-]+)'/g)) assert.ok(ICONS[m[1]], `${f}: icon '${m[1]}'`);
  }
});
