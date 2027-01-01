// One icon set for the site: 24×24 grid, 2 px stroke, round caps, no fills
// (styles in base.css, .icon). Built with createElementNS, so no extra file
// and nothing for the CSP to block. Icons replace the emoji of the old style.
const SVG = 'http://www.w3.org/2000/svg';

const p = (d) => ['path', { d }];
const rect = (x, y, width, height, rx = 0) => ['rect', { x, y, width, height, rx }];
const circle = (cx, cy, r) => ['circle', { cx, cy, r }];

export const ICONS = {
  geluid: [p('M4 9h4l5-4v14l-5-4H4z'), p('M16.5 8.5a5 5 0 0 1 0 7'), p('M19 6a8.5 8.5 0 0 1 0 12')],
  'geluid-uit': [p('M4 9h4l5-4v14l-5-4H4z'), p('M17 9.5l5 5M22 9.5l-5 5')],
  muziek: [p('M9 18V5l11-2v13'), circle(6, 18, 3), circle(17, 16, 3)],
  telefoon: [rect(6, 2.5, 12, 19, 2), p('M10.5 18.5h3')],
  controller: [p('M7 7h10a5 5 0 0 1 4.8 6.4l-1 3.4a2.5 2.5 0 0 1-4.3.9L14.3 15H9.7l-2.2 2.7a2.5 2.5 0 0 1-4.3-.9l-1-3.4A5 5 0 0 1 7 7z'), p('M7 10v4M5 12h4'), p('M16 11h.01M18 13h.01')],
  toetsen: [rect(2, 6, 20, 12, 2), p('M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10')],
  kopieer: [rect(9, 9, 12, 12, 2), p('M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1')],
  delen: [circle(18, 5, 2.5), circle(6, 12, 2.5), circle(18, 19, 2.5), p('M8.2 10.8l7.6-4.6M8.2 13.2l7.6 4.6')],
  qr: [rect(3, 3, 7, 7, 1), rect(14, 3, 7, 7, 1), rect(3, 14, 7, 7, 1), p('M14 14h3v3M21 14v.01M14 21h7v-4')],
  sluit: [p('M6 6l12 12M18 6L6 18')],
  vink: [p('M4.5 12.5l5 5 10-11')],
  terug: [p('M15 5l-7 7 7 7')],
  bot: [rect(4, 8, 16, 12, 2), p('M12 8V4M9 13h.01M15 13h.01M9 17h6')],
  host: [p('M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z')],
  wissel: [p('M4 8h14l-3-3M20 16H6l3 3')],
  instellingen: [p('M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12'), circle(16, 6, 2), circle(10, 12, 2), circle(18, 18, 2)],
  plus: [p('M12 5v14M5 12h14')],
  draai: [rect(3, 7, 18, 10, 2), p('M8 3.5h6l-2-2M16 20.5h-6l2 2')],
  volscherm: [p('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')],
  spelers: [circle(9, 8, 3.5), p('M2.5 20a6.5 6.5 0 0 1 13 0'), p('M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14a6.5 6.5 0 0 1 3 6')],
  lot: [rect(3, 3, 18, 18, 3), p('M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01')],
  stem: [p('M4 12l5 5L20 6'), rect(2, 2, 20, 20, 3)],
  beker: [p('M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z'), p('M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4')],
  tv: [rect(3, 4, 18, 13, 2), p('M8 21h8M12 17v4')],
  pijl: [p('M6 15l6-6 6 6')],
};

// <svg class="icon"> with the shapes of one icon. Always decorative: the
// button or text next to it carries the name.
export function icon(name, cls = '') {
  const shapes = ICONS[name];
  if (!shapes) throw new Error(`unknown icon ${name}`);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', `icon${cls ? ` ${cls}` : ''}`);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const [tag, attrs] of shapes) {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}
