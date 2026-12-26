import * as THREE from 'three';

function paper(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

/** Повторяемая случайность: узор одинаков при каждой загрузке. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finish(c: HTMLCanvasElement, color: boolean) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Версальский паркет: диагональная плетёнка в квадратной обвязке. */
export function versailles() {
  const S = 1024;
  const [c, g] = paper(S, S);
  const rnd = dice(7);
  const plank = (x: number, y: number, w: number, h: number) => {
    const along = w > h;
    const l = 35 + rnd() * 11, hue = 27 + rnd() * 6;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = `hsl(${hue} 38% ${l}%)`;
    g.fillRect(x, y, w, h);
    const long = along ? w : h, short = along ? h : w;
    for (let i = 0; i < short / 2.2; i++) {
      const o = rnd() * short, wave = rnd() * 5;
      g.strokeStyle = `hsla(${hue - 4} 45% ${rnd() < 0.6 ? l - 13 : l + 9}% / ${0.12 + rnd() * 0.2})`;
      g.lineWidth = 0.6 + rnd() * 1.6;
      g.beginPath();
      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * long, b = o + Math.sin(k * 0.9 + wave) * 2.4;
        const px = along ? x + a : x + b, py = along ? y + b : y + a;
        if (k) g.lineTo(px, py); else g.moveTo(px, py);
      }
      g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgb(28 15 8 / .8)';
    g.lineWidth = 2;
    g.strokeRect(x, y, w, h);
  };
  g.fillStyle = '#3a2414';
  g.fillRect(0, 0, S, S);
  // плетёнка: ленты проходят друг над другом через одну
  const band = 78, step = (S * Math.SQRT2) / 8;
  g.save();
  g.translate(S / 2, S / 2);
  g.rotate(Math.PI / 4);
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) plank(i * step + band / 2, j * step + band / 2, step - band, step - band);
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    if ((i + j) % 2) plank(i * step - step + band / 2, j * step - band / 2, step * 2 - band, band);
    else plank(i * step - band / 2, j * step - step + band / 2, band, step * 2 - band);
  }
  g.restore();
  const rim = 92;
  plank(0, 0, S, rim);
  plank(0, S - rim, S, rim);
  plank(0, rim, rim, S - rim * 2);
  plank(S - rim, rim, rim, S - rim * 2);
  return finish(c, true);
}

/** Шёлковый дамаск. Узор почти того же тона, что ткань: его видно по блеску, когда идёшь мимо. */
export function silk() {
  const W = 512, H = 1024;
  const make = (ground: string, figure: string) => {
    const [c, g] = paper(W, H);
    g.fillStyle = ground;
    g.fillRect(0, 0, W, H);
    g.fillStyle = g.strokeStyle = figure;
    const leaf = (x: number, y: number, a: number, l: number, w: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(-w, -l * 0.3, -w * 0.7, -l * 0.8, 0, -l);
      g.bezierCurveTo(w * 0.7, -l * 0.8, w, -l * 0.3, 0, 0);
      g.fill();
      g.restore();
    };
    const motif = (x: number, y: number) => {
      g.save();
      g.translate(x, y);
      g.scale(0.8, 0.8);
      for (const s of [1, -1]) {
        g.save();
        g.scale(s, 1);
        // стебель-волюта и расходящиеся акантовые листья
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(0, 210);
        g.bezierCurveTo(150, 170, 205, 40, 120, -30);
        g.bezierCurveTo(80, -62, 38, -20, 74, 6);
        g.stroke();
        leaf(20, 176, 1.25, 120, 24);
        leaf(92, 132, 0.85, 118, 25);
        leaf(140, 66, 0.35, 120, 24);
        leaf(118, -34, -0.1, 104, 21);
        leaf(8, 60, 0.62, 96, 21);
        leaf(6, 20, 0.95, 70, 16);
        leaf(4, -60, 0.42, 128, 24);
        leaf(4, -46, 0.86, 92, 18);
        g.beginPath();
        g.arc(62, -150, 8, 0, 7);
        g.arc(40, 224, 7, 0, 7);
        g.fill();
        g.restore();
      }
      leaf(0, -70, 0, 160, 30);
      leaf(0, 74, 0, 120, 24);
      leaf(0, 196, Math.PI, 62, 18);
      g.restore();
    };
    // стрельчатая сетка: две ленты сходятся между медальонами, вдоль них листья
    for (const s of [1, -1]) {
      const at = (y: number) => W / 2 + s * (W / 4 + (W / 4) * Math.cos((2 * Math.PI * (y - H / 4)) / H));
      for (const [o, w] of [[-6, 5], [7, 2.5]]) {
        g.lineWidth = w;
        g.beginPath();
        for (let y = -8; y <= H + 8; y += 8) g.lineTo(at(y) + s * o, y);
        g.stroke();
      }
      for (let y = 32; y < H; y += 64) {
        const a = Math.atan2(at(y + 4) - at(y - 4), 8);
        leaf(at(y) - s * 8, y, -a - s * 0.75, 36, 9);
        leaf(at(y) + s * 8, y, -a + s * 0.75, 30, 7);
      }
    }
    for (const [x, y] of [[W / 2, H / 4], [0, (H * 3) / 4], [W, (H * 3) / 4], [0, -H / 4], [W, -H / 4], [W / 2, H * 1.25]]) motif(x, y);
    return c;
  };
  return { map: finish(make('#ffffff', '#e9e9e9'), true), rough: finish(make('#d8d8d8', '#6e6e6e'), false) };
}

/** Мягкая тень рамы на стене. */
export function softShadow() {
  const [c, g] = paper(128, 128);
  g.fillStyle = '#000'; // маска читает яркость, поэтому фон должен быть чёрным, а не прозрачным
  g.fillRect(0, 0, 128, 128);
  g.shadowColor = '#fff';
  g.shadowBlur = 26;
  g.shadowOffsetX = 200;
  g.fillStyle = '#fff';
  g.fillRect(28 - 200, 28, 72, 72);
  g.fillRect(28 - 200, 28, 72, 72);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/** Круглое сияние: свеча, люстра, свет над картиной. */
export function halo() {
  const [c, g] = paper(128, 128);
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgb(255 255 255 / ${(1 - i / 10) ** 2.4})`);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Надпись на стене: заглавие и строка под ним отдельными масками, чтобы у них был разный материал. */
export function lettering(title: string, note: string, width: number, big: number) {
  const px = 300; // пикселей на метр
  const W = Math.round(width * px);
  const [probe, m] = paper(8, 8);
  void probe;
  const wrap = (text: string, font: string) => {
    m.font = font;
    const lines: string[] = [];
    for (const w of text.split(' ')) {
      const last = lines.at(-1);
      if (last !== undefined && m.measureText(`${last} ${w}`).width <= W) lines[lines.length - 1] = `${last} ${w}`;
      else lines.push(w);
    }
    return lines;
  };
  let size = Math.round(big * px);
  const face = (s: number) => `400 ${s}px Forum, "Times New Roman", serif`;
  m.font = face(size);
  const widest = Math.max(...title.split(' ').map((w) => m.measureText(w).width));
  if (widest > W * 0.98) size = Math.floor((size * W * 0.98) / widest); // самое длинное слово должно влезть целиком
  const draw = (text: string, s: number, font: string, lead: number) => {
    const lines = wrap(text, font);
    const [c, g] = paper(W, Math.ceil(lines.length * s * lead + s * 0.3));
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff';
    g.font = font;
    g.textAlign = 'center';
    lines.forEach((l, i) => g.fillText(l, W / 2, s * (0.92 + i * lead)));
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    return { map: t, w: width, h: c.height / px };
  };
  const small = Math.round(0.116 * px);
  return { title: draw(title, size, face(size), 0.98), note: draw(note, small, `500 ${small}px "Ysabeau Variable", Georgia, serif`, 1.36) };
}
