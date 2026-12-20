// Рисует абстрактные «снимки», чтобы сайт было на чём смотреть до импорта настоящих
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { buildMedia } from './media.mjs';

let seed = 7;
const rnd = (a = 1, b) => {
  seed = (seed * 16807) % 2147483647;
  const r = seed / 2147483647;
  return b === undefined ? r * a : a + r * (b - a);
};
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const hsl = (h, s, l, a = 1) => `hsla(${Math.round((h + 360) % 360)},${s}%,${l}%,${a})`;

const person = (x, y, s, fill, arms = 0) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}"><circle r="26" cy="-92"/><path d="M-52 60 Q-54 -52 0 -56 Q54 -52 52 60 L60 420 H-60Z"/>${
    arms ? `<path d="M-40 -30 L-${60 + arms * 20} -150 M40 -30 L${70 + arms * 10} -160" stroke="${fill}" stroke-width="24" stroke-linecap="round"/>` : ''}</g>`;
const crowd = (w, h, rows, hue, l = 8) =>
  times(rows, (r) => times(Math.ceil(w / 95) + 1, (i) =>
    person(i * 95 + rnd(-30, 30), h - (rows - r) * 75 + rnd(-20, 30) + 110, rnd(0.85, 1.15), hsl(hue, 45, l + (rows - r) * 5), rnd() > 0.72 ? rnd(0.4, 1.6) : 0)));
const bokeh = (w, h, n, hue, spread) =>
  times(n, () => `<circle cx="${rnd(w)}" cy="${rnd(h)}" r="${rnd(14, 70)}" fill="${hsl(hue + rnd(-spread, spread), 90, rnd(55, 78), rnd(0.15, 0.6))}"/>`);

const scenes = {
  stage: (w, h, hue) => `<rect width="${w}" height="${h}" fill="${hsl(hue, 70, 14)}"/>
    <g filter="url(#b2)">${times(7, (i) => { const x = (w / 6) * i, t = x + rnd(-400, 400); return `<path d="M${x} -20 L${t - 130} ${h} L${t + 130} ${h}Z" fill="${hsl(hue + rnd(-45, 45), 95, 62, 0.42)}"/>`; })}
    <ellipse cx="${w / 2}" cy="${h * 0.62}" rx="${w * 0.45}" ry="${h * 0.16}" fill="${hsl(hue + 25, 100, 75, 0.8)}"/></g>
    <g filter="url(#b0)">${times(4, (i) => person(w * (0.3 + i * 0.14), h * 0.58, 0.6, hsl(hue, 60, 12), rnd(2)))}${crowd(w, h, 3, hue)}</g>`,
  lights: (w, h, hue) => `<rect width="${w}" height="${h}" fill="${hsl(hue, 60, 20)}"/><g filter="url(#b1)">${bokeh(w, h * 0.8, 46, hue, 30)}</g>
    <g filter="url(#b0)">${times(3, (i) => person(w * (0.25 + i * 0.25) + rnd(-30, 30), h * 0.62, 1.7, hsl(hue, 45, 9 + i * 3), rnd() > 0.5 ? 1 : 0))}</g>`,
  steppe: (w, h, hue) => `<rect width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="${rnd(w * 0.2, w * 0.8)}" cy="${h * 0.36}" r="${h * 0.09}" fill="#fff6da" filter="url(#b1)"/>
    ${times(4, (i) => { const y = h * (0.46 + i * 0.12); return `<path d="M0 ${y} Q${w * rnd(0.15, 0.4)} ${y - rnd(60, 220)} ${w * 0.5} ${y} T${w} ${y - rnd(60)} V${h} H0Z" fill="${hsl(hue - i * 6, 50, 58 - i * 13)}"/>`; })}
    <g filter="url(#b0)">${times(6, (i) => person(w * (0.22 + i * 0.11), h * 0.76 + rnd(-12, 12), 0.75, hsl(hue, 50, 10), rnd() > 0.5 ? 1.2 : 0))}</g>`,
  court: (w, h, hue) => `<rect width="${w}" height="${h}" fill="${hsl(hue + 160, 35, 26)}"/><path d="M0 ${h * 0.5} H${w} V${h} H0Z" fill="${hsl(hue, 78, 50)}"/>
    <path d="M${w * 0.1} ${h} L${w * 0.3} ${h * 0.5} M${w * 0.9} ${h} L${w * 0.7} ${h * 0.5} M0 ${h * 0.7} H${w}" stroke="#fff" stroke-width="12"/>
    <g filter="url(#b0)" stroke="#fff" stroke-width="3" opacity=".75">${times(26, (i) => `<path d="M${(w / 25) * i} ${h * 0.22} V${h * 0.42}"/>`)}${times(6, (i) => `<path d="M0 ${h * (0.22 + i * 0.04)} H${w}"/>`)}</g>
    <g filter="url(#b0)">${times(5, () => person(rnd(w * 0.1, w * 0.9), h * rnd(0.56, 0.74), rnd(0.9, 1.35), hsl(hue + 190, 50, rnd(12, 24)), 1.5))}</g>
    <circle cx="${rnd(w * 0.3, w * 0.7)}" cy="${h * rnd(0.12, 0.3)}" r="44" fill="#fffbe6"/>`,
  screens: (w, h, hue) => `<rect width="${w}" height="${h}" fill="${hsl(hue, 55, 10)}"/>
    <g filter="url(#b1)">${times(9, () => `<rect x="${rnd(-60, w - 100)}" y="${rnd(h * 0.6)}" width="${rnd(160, 380)}" height="${rnd(110, 230)}" rx="10" fill="${hsl(hue + rnd(-25, 25), 85, rnd(45, 72), 0.75)}"/>`)}</g>
    <g filter="url(#b0)">${times(4, (i) => { const x = w * (0.16 + i * 0.23); return person(x, h * 0.72, 1.25, hsl(hue, 45, 7)) + `<rect x="${x - 105}" y="${h * 0.84}" width="210" height="130" rx="10" fill="${hsl(hue, 80, 70)}"/>`; })}</g>
    <rect y="${h * 0.93}" width="${w}" height="${h * 0.07}" fill="${hsl(hue, 40, 16)}"/>`,
};

const svg = (kind, w, h, hue) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>
  <filter id="b0"><feGaussianBlur stdDeviation="2.2"/></filter><filter id="b1"><feGaussianBlur stdDeviation="9"/></filter><filter id="b2"><feGaussianBlur stdDeviation="22"/></filter>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hsl(hue + 12, 70, 48)}"/><stop offset=".6" stop-color="${hsl(hue - 30, 85, 82)}"/></linearGradient>
  </defs>${scenes[kind](w, h, hue)}</svg>`;

const EVENTS = [
  ['2026-12-18', 'Новогодний концерт', ['stage', 'lights'], 345, 16],
  ['2026-12-05', 'Хакатон 24 часа', ['screens', 'screens', 'lights'], 225, 13],
  ['2026-11-21', 'Кубок по волейболу', ['court'], 28, 12],
  ['2026-11-07', 'Осенний бал', ['lights', 'stage'], 295, 15],
  ['2026-10-17', 'Поездка в Бурабай', ['steppe'], 160, 14],
  ['2026-09-26', 'День клубов', ['lights', 'court'], 48, 11],
  ['2026-09-05', 'Посвящение в студенты', ['stage', 'stage', 'steppe'], 195, 17],
];
const SIZES = [[1500, 1000], [1500, 1000], [1000, 1400], [1300, 1300], [1600, 900]];

const tmp = await mkdtemp(path.join(os.tmpdir(), 'aitusa-demo-'));
try {
  const events = [];
  for (const [date, title, kinds, hue, n] of EVENTS) {
    const files = [];
    for (let i = 0; i < n; i++) {
      const [w, h] = SIZES[Math.floor(rnd(SIZES.length))];
      const src = path.join(tmp, `${date}-${i}.png`);
      const grain = await sharp({ create: { width: w, height: h, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 20 } } }).png().toBuffer();
      const img = await sharp(Buffer.from(svg(kinds[i % kinds.length], w, h, hue + rnd(-10, 10)))).flatten().png().toBuffer();
      await sharp(img).composite([{ input: grain, blend: 'soft-light' }]).toFile(src);
      files.push({ name: `demo-${date}-${i}`, src });
    }
    events.push({ id: date, date, title, files });
  }
  await buildMedia(events, { demo: true });
} finally {
  await rm(tmp, { recursive: true, force: true });
}
