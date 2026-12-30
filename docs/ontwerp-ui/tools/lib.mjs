// Helpers for the static UI prototype: the arcade's own 5×7 dot-matrix font
// as SVG, icons from the sprite, real catalog data and the page shell.
// Run via bouw-prototype.mjs; the output in ../prototype/ is plain HTML.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../../../shared/catalog.js';
import { GAME_LIMITS } from '../../../shared/constants.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const OUT = path.join(here, '..', 'prototype');

// Read the glyph table from the real pixel font, so the prototype uses the
// exact letters of the logo and the in-game HUDs.
const fontSrc = fs.readFileSync(path.join(here, '../../../public/js/core/pixelfont.js'), 'utf8');
const table = fontSrc.slice(fontSrc.indexOf('const G = {') + 10, fontSrc.indexOf('};', fontSrc.indexOf('const G = {')) + 1);
const G = new Function(`return ${table}`)();

const norm = (t) => String(t).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function glyphDots(ch, ox, oy) {
  const rows = G[ch] ?? G['?'];
  let d = '';
  rows.forEach((bits, y) => {
    for (let x = 0; x < 5; x++) if (bits & (0x10 >> x)) d += `M${ox + x + 0.5} ${oy + y + 0.5}h0`;
  });
  return d;
}

// Horizontal dot-matrix text. label = accessible name (omit = decorative).
export function dot(text, { label, cls = '' } = {}) {
  const t = norm(text);
  let d = '';
  [...t].forEach((ch, i) => { d += glyphDots(ch, i * 6, 0); });
  const w = Math.max(1, t.length * 6 - 1);
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg class="dots ${cls}" viewBox="0 0 ${w} 7" preserveAspectRatio="xMinYMid meet" ${a11y}><path d="${d}"/></svg>`;
}

// Vertical stamp: letters stacked top to bottom (ticket stubs).
export function dotV(text, { cls = '' } = {}) {
  const t = norm(text);
  let d = '';
  [...t].forEach((ch, i) => { d += glyphDots(ch, 0, i * 9); });
  return `<svg class="dots dots--v ${cls}" viewBox="0 0 5 ${t.length * 9 - 2}" aria-hidden="true"><path d="${d}"/></svg>`;
}

export const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="icons.svg#${name}"/></svg>`;

export const games = Object.values(CATALOG).map((g) => ({
  id: g.id, title: g.title, tagline: g.tagline, kind: g.kind,
  min: GAME_LIMITS[g.id]?.min ?? 2, max: GAME_LIMITS[g.id]?.max ?? 6,
}));
export const game = (id) => games.find((g) => g.id === id);
export const players = (g) => (g.min === g.max ? `${g.min} spelers` : `${g.min}–${g.max} spelers`);
export const thumb = (id, cls = 'plaatje') => `<img class="${cls}" src="thumbs/${id}.png" width="48" height="32" alt="">`;

export function fiche(name, color, cls = '') {
  return `<span class="fiche ${cls}" data-color="${color}" aria-hidden="true">${esc(name[0])}</span>`;
}

export function kraam({ right = '', room = '' } = {}) {
  return `<header class="kraam">
  <div class="kraam__in">
    <a class="kraam__merk" href="hub.html" aria-label="Timon's Arcade, naar het begin">${dot("Timon's Arcade", { cls: 'dots--vet' })}</a>
    ${room}
    <div class="kraam__plek">
      ${right}
      <button class="icon-btn" type="button" aria-label="Muziek" aria-pressed="true">${icon('muziek')}</button>
      <button class="icon-btn" type="button" aria-label="Geluid" aria-pressed="true">${icon('geluid')}</button>
    </div>
  </div>
</header>`;
}

export function page(file, { title, body, bodyClass = '' }) {
  const html = `<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="dark">
  <meta name="theme-color" content="#173a2f">
  <title>${esc(title)} – ontwerp Timon's Arcade</title>
  <link rel="stylesheet" href="tokens.css">
  <link rel="stylesheet" href="schermen.css">
</head>
<body class="${bodyClass}">
<a class="skip-link" href="#main">Naar de inhoud</a>
${body}
</body>
</html>
`;
  fs.writeFileSync(path.join(OUT, file), html);
}
