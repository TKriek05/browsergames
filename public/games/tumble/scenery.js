// Tuimelrace: the scenery around each course (static, built once per course).
// Game (x, y, z) → 3D (x, z, -y).
import { createRng } from '../../../shared/rng.js';
import { RAINBOW } from './themes.js';
import { LOOKS } from './looks/index.js';

export function scenery(m, C, theme) {
  const rnd = createRng(C.seed * 7 + C.id.length);
  const len = C.length;
  if (C.id === 'fabriek') {
    // Factory halls, chimneys, giant toy blocks and gears beside the course.
    for (let y = -20; y < len + 40; y += 24) {
      for (const s of [-1, 1]) {
        const x = s * (34 + rnd() * 10);
        m.color('#c9b8a0').box(x, -7, -y, 16, 14 + rnd() * 8, 20, { top: '#8c7a66' });
        if (rnd() < 0.6) m.color('#9a3b32').cylinder(x + s * 4, 0, -y - 4, 1.6, 26 + rnd() * 10, 10, { top: '#3a3a44' });
      }
    }
    const toys = ['#e8423f', '#3e7bff', '#ffd23e', '#5dd46a', '#ff9a3e', '#b77dff'];
    for (let i = 0; i < 40; i++) {
      const s = rnd() < 0.5 ? -1 : 1;
      const x = s * (12 + rnd() * 14);
      const y = rnd() * len;
      const size = 1.5 + rnd() * 3;
      m.color(toys[i % toys.length]).orientedBox(x, -7, -y, size, size + 7, size, rnd() * 3);
      if (rnd() < 0.4) m.color(toys[(i + 2) % toys.length]).sphere(x, size, -y, size * 0.45, 8, 5);
    }
    for (let i = 0; i < 10; i++) {
      const s = i % 2 ? -1 : 1;
      m.color('#9fb0c4').wheel(s * (20 + rnd() * 6), 4 + rnd() * 8, -rnd() * len, 3 + rnd() * 2, 0.8, 12, '#6f8096');
    }
  } else if (C.id === 'kasteel') {
    // Grass banks, towers with pointed roofs, the castle at the end.
    m.color(theme.ground).box(-62, -7, -len / 2, 90, 4, len + 160).box(62, -7, -len / 2, 90, 4, len + 160);
    for (let y = -10; y < len + 30; y += 18) {
      for (const s of [-1, 1]) {
        const x = s * (22 + rnd() * 8);
        const h = 13 + rnd() * 10;
        m.color('#a29b8e').cylinder(x, -3, -y, 3.2, h, 10, { top: '#8c8576' });
        m.color('#b83a3a').cone(x, h - 3, -y, 3.8, 5 + rnd() * 3, 10);
      }
    }
    for (let i = 0; i < 50; i++) {
      const s = rnd() < 0.5 ? -1 : 1;
      const x = s * (19 + rnd() * 40);
      const y = rnd() * (len + 40);
      m.color('#3f7a35').cone(x, -3, -y, 1.6 + rnd(), 4 + rnd() * 3, 6);
    }
    m.color('#a29b8e').box(0, 0, -(len + 30), 60, 22, 14, { top: '#8c8576' });
    for (let x = -28; x <= 28; x += 4) m.color('#a29b8e').box(x, 22, -(len + 30) + 6, 2, 2, 2);
  } else if (C.id === 'wolken') {
    // A sea of clouds below, puffs and floating islands around.
    m.color('#ffffff');
    for (let i = 0; i < 90; i++) {
      const x = (rnd() - 0.5) * 220;
      const y = rnd() * (len + 120) - 40;
      const r = 3 + rnd() * 5;
      const base = Math.abs(x) < 12 + r ? -24 : -18; // deeper right under the course
      m.color(rnd() < 0.3 ? '#f4ecff' : '#ffffff').sphere(x, base - r * 0.3 + rnd() * 3, -y, r, 8, 5);
    }
    for (let i = 0; i < 12; i++) {
      const s = i % 2 ? -1 : 1;
      const x = s * (26 + rnd() * 30);
      const y = rnd() * len;
      const z = 6 + rnd() * 18;
      const r = 3 + rnd() * 3;
      m.color('#7bbf4a').cylinder(x, z, -y, r, 1, 8, { top: '#8ed35a' });
      m.color('#9a7a5a').cone(x, z, -y, r, -r * 1.6, 8);
      m.color('#3f7a35').cone(x, z + 1, -y, 1.2, 3, 6);
    }
    // A rainbow arc behind the finish.
    const zf = -(len + 50);
    for (let i = 0; i < RAINBOW.length; i++) {
      const R = 40 - i * 1.6;
      const r = R - 1.6;
      m.color(RAINBOW[i], { emissive: 0.4 });
      for (let a = 0; a < 24; a++) {
        const t0 = (a / 24) * Math.PI;
        const t1 = ((a + 1) / 24) * Math.PI;
        const p = (t, rr) => [Math.cos(t) * rr, Math.sin(t) * rr - 8, zf];
        m.face([p(t0, R), p(t1, R), p(t1, r), p(t0, r)], [0, 0, 1]);
      }
    }
  } else if (C.id === 'ijs') glacier(m, C, theme, rnd);
  else if (C.id === 'jungle') jungle(m, C, theme, rnd);
  else if (C.id === 'ruimte') station(m, C, theme, rnd);
  else LOOKS[C.id]?.scenery(m, C, theme, rnd);
}

// Snow banks along the icy water, snow-capped peaks, pines, an igloo and drifting floes.
function glacier(m, C, theme, rnd) {
  const len = C.length;
  m.color(theme.ground).box(-60, -7, -len / 2, 86, 4.5, len + 160, { top: '#ffffff' }).box(60, -7, -len / 2, 86, 4.5, len + 160, { top: '#ffffff' });
  for (let i = 0; i < 14; i++) {
    const s = i % 2 ? -1 : 1;
    const x = s * (60 + rnd() * 40);
    const y = rnd() * (len + 120) - 20;
    const r = 14 + rnd() * 12;
    const h = 26 + rnd() * 22;
    m.color('#8a9cb4').cone(x, -3, -y, r, h, 7);
    m.color('#ffffff').cone(x, -3 + h * 0.62, -y, r * 0.38, h * 0.38, 7);
  }
  for (let i = 0; i < 46; i++) {
    const s = rnd() < 0.5 ? -1 : 1;
    const x = s * (19 + rnd() * 34);
    const y = rnd() * (len + 40);
    const h = 4 + rnd() * 4;
    m.color('#2f5e4a').cone(x, -2.5, -y, 1.6 + rnd() * 0.6, h, 6);
    m.color('#ffffff').cone(x, -2.5 + h * 0.55, -y, 0.9, h * 0.45, 6);
  }
  // Igloo by the start.
  m.color('#ffffff').sphere(-24, -3, 4, 4, 10, 5);
  m.color('#cfe2ee').box(-21, -3, 4, 2.2, 2.2, 2.4);
  // Floes in the water.
  for (let i = 0; i < 24; i++) {
    const s = rnd() < 0.5 ? -1 : 1;
    m.color('#f4fbff').orientedBox(s * (9 + rnd() * 6), theme.pitZ - 0.2, -rnd() * len, 2 + rnd() * 3, 0.5, 1.5 + rnd() * 2, rnd() * 3);
  }
}

// Jungle banks with trees and ferns, ruined columns, a stepped temple at the end.
function jungle(m, C, theme, rnd) {
  const len = C.length;
  m.color(theme.ground).box(-60, -7, -len / 2, 88, 4.5, len + 160, { top: '#5f9a42' }).box(60, -7, -len / 2, 88, 4.5, len + 160, { top: '#5f9a42' });
  for (let i = 0; i < 60; i++) {
    const s = rnd() < 0.5 ? -1 : 1;
    const x = s * (18 + rnd() * 40);
    const y = rnd() * (len + 50) - 10;
    const h = 7 + rnd() * 9;
    m.color('#7a5a3a').cylinder(x, -2.5, -y, 0.5 + rnd() * 0.3, h, 6);
    const g = rnd() < 0.5 ? '#2f7a3a' : '#3f8f3f';
    m.color(g).sphere(x, h - 2.5, -y, 2.4 + rnd() * 1.4, 7, 4);
    if (rnd() < 0.5) m.color('#4f9a42').sphere(x + 1.2, h - 3.6, -y + 0.8, 1.6, 6, 4);
  }
  for (let i = 0; i < 40; i++) {
    const s = rnd() < 0.5 ? -1 : 1;
    m.color('#5aa848').cone(s * (13.5 + rnd() * 6), -2.5, -rnd() * len, 1.2 + rnd(), 1.2 + rnd() * 1.4, 5);
  }
  // Broken columns among the trees.
  for (let i = 0; i < 14; i++) {
    const s = i % 2 ? -1 : 1;
    const x = s * (15 + rnd() * 10);
    const y = rnd() * len;
    const h = 2 + rnd() * 7;
    m.color('#b8a888').cylinder(x, -2.5, -y, 1.1, h, 8, { top: '#9a8a6a' });
    if (rnd() < 0.4) m.color('#a89878').orientedBox(x + 2, -2.5, -y + 1, 1.6, 1.6, 4, rnd() * 3);
  }
  // A stepped temple behind the finish.
  const zt = -(len + 34);
  for (let i = 0; i < 5; i++) m.color(i % 2 ? '#b8a888' : '#a89878').box(0, -3 + i * 4, zt, 54 - i * 10, 4, 30 - i * 5, { top: '#9a8a6a' });
  m.color('#3a2f24').box(0, -3, zt + 15.1, 6, 8, 0.2);
  m.color('#4f9a42');
  for (let i = 0; i < 10; i++) m.box(-20 + rnd() * 40, 2 + rnd() * 14, zt + 15.2 - rnd() * 2, 0.3, 2 + rnd() * 4, 0.3);
}

// Stars, a ringed planet, station modules with solar panels, struts into the void.
function station(m, C, theme, rnd) {
  const len = C.length;
  m.color('#ffffff', { emissive: 1 });
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2;
    const e = rnd() * 1.2 - 0.25;
    const R = 220;
    const x = Math.cos(a) * Math.cos(e) * R;
    const y = Math.sin(e) * R;
    const z = Math.sin(a) * Math.cos(e) * R - len / 2;
    const sz = 0.5 + rnd() * 0.9;
    m.box(x, y, z, sz, sz, sz);
  }
  // The planet with a ring.
  const pz = -(len + 120);
  m.color('#e08a5a', { emissive: 0.15 }).sphere(70, 40, pz, 34, 18, 10);
  m.color('#f2c49a', { emissive: 0.2 });
  for (let a = 0; a < 32; a++) {
    const t0 = (a / 32) * Math.PI * 2;
    const t1 = ((a + 1) / 32) * Math.PI * 2;
    const p = (t, rr) => [70 + Math.cos(t) * rr, 40 + Math.sin(t) * rr * 0.18, pz + Math.sin(t) * rr * 0.3];
    m.face([p(t0, 60), p(t1, 60), p(t1, 48), p(t0, 48)], [0, 1, 0.3]);
  }
  // Modules beside the course.
  for (let y = -10; y < len + 30; y += 26) {
    for (const s of [-1, 1]) {
      const x = s * (30 + rnd() * 12);
      const z = -4 + rnd() * 10;
      m.color('#c8ced8').wheel(x, z, -y, 4 + rnd() * 2, 12, 12, '#7d8696');
      m.color('#5ad1ff', { emissive: 0.7 }).box(x - s * 4.6, z - 0.5, -y, 0.2, 1, 6);
      m.color('#2f4f9a').box(x + s * 14, z - 0.1, -y, 14, 0.2, 7);
      m.color('#7d8696').box(x + s * 6, z - 0.2, -y, 6, 0.4, 0.4);
    }
  }
  // Struts from the course down into the void.
  for (let y = 0; y < len; y += 12) for (const s of [-1, 1]) m.color('#3a3f55').box(s * 9, -30, -y, 0.5, 28, 0.5);
}
