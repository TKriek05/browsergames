// The arcade's own 5×7 pixel font, drawn as round printer dots in one SVG
// path (the ticket printer of "de kaartjeskraam"). Logo, room code, the draw,
// places on the result receipt, labels on the phone pad. Never sentences.
import { GLYPHS, GLYPH_W, GLYPH_H, normalizeText } from './pixelfont.js';

const SVG = 'http://www.w3.org/2000/svg';
const ADVANCE = GLYPH_W + 1;
const LINE = GLYPH_H + 2; // vertical stamps: one letter per line

// Pure: the path data for a text. Each lit pixel is a zero-length line with a
// round cap ("M x y h0"), so the stroke width sets the dot size.
export function dotPath(text, { vertical = false } = {}) {
  const chars = Array.from(normalizeText(text));
  let d = '';
  chars.forEach((ch, i) => {
    const rows = GLYPHS[ch] ?? GLYPHS['?'];
    const ox = vertical ? 0 : i * ADVANCE;
    const oy = vertical ? i * LINE : 0;
    for (let y = 0; y < GLYPH_H; y++) {
      for (let x = 0; x < GLYPH_W; x++) if (rows[y] & (0x10 >> x)) d += `M${ox + x + 0.5} ${oy + y + 0.5}h0`;
    }
  });
  const n = chars.length;
  const width = vertical ? GLYPH_W : Math.max(1, n * ADVANCE - 1);
  const height = vertical ? Math.max(1, n * LINE - 2) : GLYPH_H;
  return { d, width, height };
}

// SVG element. label: accessible name (the text is content, e.g. a room code);
// without a label the dots are decoration and hidden from screen readers.
export function dotText(text, { label = null, cls = '', vertical = false } = {}) {
  const { d, width, height } = dotPath(text, { vertical });
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', `dots${vertical ? ' dots--v' : ''}${cls ? ` ${cls}` : ''}`);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'xMinYMid meet');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
