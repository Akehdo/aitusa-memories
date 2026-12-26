// Всё убранство галереи рисуется кодом: картинок, кроме самих фотографий, на сайте нет.

const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

type Tone = [string, string, string, string]; // свет сверху, справа, снизу, слева

const GOLD: Tone[] = [
  ['#8a6428', '#5d3f14', '#3d280b', '#75531f'],
  ['#f7dd95', '#b98a38', '#7d5819', '#dcb35a'],
  ['#c99a45', '#8f6524', '#6a4813', '#b08036'],
  ['#5a3d14', '#3f290b', '#8a6426', '#4d3410'],
  ['#e9c470', '#b1812f', '#fbe7a8', '#c99a45'],
];
const WALNUT: Tone[] = [
  ['#4a2a18', '#2a160b', '#1c0e07', '#3a2012'],
  ['#8a5535', '#4d2c19', '#301a0e', '#6b3f26'],
  ['#5f3820', '#3a2012', '#28150b', '#4d2c19'],
  ['#22120a', '#1a0d06', '#3a2012', '#1f1008'],
  ['#e9c470', '#b1812f', '#fbe7a8', '#c99a45'],
];

/** Багет для border-image: 240×240, толщина 60. Грани сходятся на углах «в ус», как у настоящей рамы. */
function frame(tones: Tone[], carved: boolean) {
  const S = 240;
  const cuts = [0, 7, 24, 46, 53, 60];
  const sides = range(4).map((side) => {
    const bars = tones.map((t, k) => {
      const a = cuts[k], b = cuts[k + 1];
      return `<path d="M${a} ${a}H${S - a}L${S - b} ${b}H${b}z" fill="${t[side]}"/>`;
    }).join('');
    const lit = tones[1][side], low = tones[0][side];
    // на прямой части 120 единиц: узор обязан укладываться в неё целиком, чтобы повторяться без шва
    const run = carved
      ? range(12).map((i) => {
          const x = 30 + i * 15 + 7.5;
          return `<path d="M${x - 6.5} 44Q${x - 7} 29 ${x} 26Q${x + 7} 29 ${x + 6.5} 44Q${x} 38 ${x - 6.5} 44z" fill="${lit}" stroke="${low}" stroke-width="1.2"/>
            <path d="M${x} 29V38" stroke="${low}" stroke-width="1.4"/>
            <circle cx="${x + 7.5}" cy="14" r="3.6" fill="${low}"/><circle cx="${x + 6.8}" cy="13" r="2.5" fill="${lit}"/>`;
        }).join('')
      : range(15).map((i) => `<circle cx="${30 + i * 12 + 6}" cy="50" r="2.6" fill="${lit}"/>`).join('');
    return `<g transform="rotate(${side * 90} 120 120)">${bars}${run}</g>`;
  }).join('');
  const corner = (side: number) => {
    const petals = [-62, -34, 0, 34, 62].map((a, i) => {
      const l = [25, 31, 36, 31, 25][i];
      return `<path transform="rotate(${a})" d="M0 0Q-10 ${-l * 0.55} 0 ${-l}Q10 ${-l * 0.55} 0 0z" fill="${i % 2 ? '#d3a54c' : '#f3d587'}" stroke="#5a3d14" stroke-width="1.3"/>`;
    }).join('');
    return `<g transform="rotate(${side * 90} 120 120) translate(41 41) rotate(-45)">
      <circle r="21" fill="#7d5819"/>${petals}
      <g transform="rotate(180) scale(.62)">${petals}</g>
      <circle r="7.5" fill="#5a3d14"/><circle cx="-1" cy="-1" r="6" fill="#fbe7a8"/><circle cx="1" cy="1.4" r="4" fill="#d3a54c"/></g>`;
  };
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${sides}${carved ? range(4).map(corner).join('') : ''}</svg>`);
}

/** Дамаск: пальметта в стрельчатой сетке, ряды сдвинуты на полшага. */
function damask() {
  const half = `
    <path d="M0 -58C10 -46 17 -36 13 -24C9 -13 3 -10 0 -2z"/>
    <path d="M4 -4C16 -10 28 -22 27 -38C38 -26 36 -6 20 2C13 5 6 4 4 -4z"/>
    <path d="M4 6C18 6 32 4 41 -8C44 8 32 21 18 19C10 18 5 13 4 6z"/>
    <path d="M3 16C10 24 20 27 29 24C24 36 11 38 4 30z"/>
    <path d="M0 34C7 40 8 50 0 62z"/>
    <path d="M0 -84C5 -78 5 -70 0 -64z"/>
    <circle cx="13" cy="-52" r="2.6"/><circle cx="33" cy="-46" r="2.2"/><circle cx="20" cy="44" r="2.6"/><circle cx="13" cy="54" r="1.8"/>`;
  const motif = (x: number, y: number) => `<g transform="translate(${x} ${y})">${half}<g transform="scale(-1 1)">${half}</g></g>`;
  const lattice = (x: number, y: number) =>
    `<path d="M${x} ${y - 100}C${x + 8} ${y - 62} ${x + 62} ${y - 46} ${x + 60} ${y}C${x + 62} ${y + 46} ${x + 8} ${y + 62} ${x} ${y + 100}C${x - 8} ${y + 62} ${x - 62} ${y + 46} ${x - 60} ${y}C${x - 62} ${y - 46} ${x - 8} ${y - 62} ${x} ${y - 100}z" fill="none" stroke="#fff" stroke-width="2.4"/>`;
  const spots: [number, number][] = [[60, 100], [0, 0], [120, 0], [0, 200], [120, 200]];
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="200" viewBox="0 0 120 200"><g fill="#fff" fill-opacity=".075" stroke-opacity=".07">${spots.map(([x, y]) => lattice(x, y) + motif(x, y)).join('')}</g></svg>`);
}

/** Паркет «французская ёлка». */
function parquet() {
  const tones = ['#8a5a30', '#6f4522', '#9a683a', '#7b4e28', '#845530', '#63401f'];
  const planks = range(12).map((i) => {
    const y = i * 30 - 90;
    const a = tones[(i * 5 + 1) % 6], b = tones[(i * 5 + 4) % 6];
    return `<path d="M0 ${y}L120 ${y + 90}V${y + 120}L0 ${y + 30}z" fill="${a}"/><path d="M240 ${y}L120 ${y + 90}V${y + 120}L240 ${y + 30}z" fill="${b}"/>
      <path d="M0 ${y}L120 ${y + 90}L240 ${y}" fill="none" stroke="#2c190b" stroke-width="1.6"/>
      <path d="M14 ${y + 24}L104 ${y + 92}M226 ${y + 21}L140 ${y + 86}" stroke="#2c190b" stroke-opacity=".22"/>`;
  }).join('');
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="180" viewBox="0 0 240 180">${planks}<path d="M120 0V180M0 0V180M240 0V180" stroke="#2c190b" stroke-width="1.6"/></svg>`);
}

/** Латунная стойка с бархатным канатом, звено 320 единиц. */
function rope() {
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="130" viewBox="0 0 320 130">
    <defs><linearGradient id="b"><stop offset="0" stop-color="#6a4813"/><stop offset=".35" stop-color="#fbe7a8"/><stop offset=".6" stop-color="#c99a45"/><stop offset="1" stop-color="#4d3410"/></linearGradient></defs>
    <ellipse cx="160" cy="124" rx="34" ry="6" fill="#000" fill-opacity=".45"/>
    <path d="M-8 92C60 92 120 76 160 32C200 76 260 92 328 92" fill="none" stroke="#3d0a12" stroke-width="13"/>
    <path d="M-8 90C60 90 120 74 160 30C200 74 260 90 328 90" fill="none" stroke="#8e1b2b" stroke-width="9"/>
    <path d="M-8 87C60 87 120 71 160 27C200 71 260 87 328 87" fill="none" stroke="#cf5160" stroke-opacity=".6" stroke-width="2"/>
    <path d="M155 24H165V116H155z" fill="url(#b)"/><path d="M138 122Q140 113 155 112H165Q180 113 182 122z" fill="url(#b)"/>
    <path d="M150 24H170V32H150z" fill="url(#b)"/><circle cx="160" cy="14" r="10" fill="url(#b)"/></svg>`);
}

/** Бра со свечой. Пламя отдельным элементом, чтобы оно могло дрожать. */
export const SCONCE = `<svg viewBox="0 0 60 130" aria-hidden="true">
  <defs><linearGradient id="br"><stop offset="0" stop-color="#6a4813"/><stop offset=".4" stop-color="#fbe7a8"/><stop offset="1" stop-color="#7d5819"/></linearGradient></defs>
  <path d="M30 62C42 70 42 96 30 124C18 96 18 70 30 62z" fill="url(#br)" stroke="#4d3410"/>
  <path d="M30 100C8 104 6 78 20 74" fill="none" stroke="#c99a45" stroke-width="4" stroke-linecap="round"/>
  <path d="M30 100C52 104 54 78 40 74" fill="none" stroke="#8f6524" stroke-width="4" stroke-linecap="round"/>
  <path d="M17 66H43L38 74H22z" fill="url(#br)" stroke="#4d3410"/>
  <path d="M25 34H35V66H25z" fill="#f3ead2"/><path d="M31 34H35V66H31z" fill="#cdbd97"/>
  <g class="flame"><path d="M30 6C39 18 37 32 30 33C23 32 21 18 30 6z" fill="#ffb648"/><path d="M30 15C35 23 34 31 30 32C26 31 25 23 30 15z" fill="#fff6d2"/></g></svg>`;

export const CANDLE = `<svg viewBox="0 0 90 130" aria-hidden="true">
  <defs><linearGradient id="cb"><stop offset="0" stop-color="#6a4813"/><stop offset=".4" stop-color="#fbe7a8"/><stop offset="1" stop-color="#6a4813"/></linearGradient></defs>
  <circle cx="74" cy="106" r="10" fill="none" stroke="#c99a45" stroke-width="5"/>
  <path d="M8 104H72Q68 122 40 122Q12 122 8 104z" fill="url(#cb)"/><path d="M28 92H52V106H28z" fill="url(#cb)"/>
  <path d="M32 44H48V94H32z" fill="#f3ead2"/><path d="M42 44H48V94H42z" fill="#cdbd97"/><path d="M32 46Q29 60 33 66V46z" fill="#fffaf0"/>
  <g class="flame"><path d="M40 4C52 20 50 41 40 43C30 41 28 20 40 4z" fill="#ffb648"/><path d="M40 17C47 28 45 40 40 42C35 40 33 28 40 17z" fill="#fff6d2"/></g></svg>`;

export function hangArt() {
  const s = document.documentElement.style;
  s.setProperty('--frame-0', frame(GOLD, true));
  s.setProperty('--frame-1', frame(WALNUT, false));
  s.setProperty('--frame-2', frame(GOLD, false));
  s.setProperty('--damask', damask());
  s.setProperty('--parquet', parquet());
  s.setProperty('--rope', rope());
}
