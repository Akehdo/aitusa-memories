export interface Photo { s: string; l: string; w: number; h: number }
export interface Event { id: string; title: string; date: string; hue: number; photos: Photo[] }
export interface Manifest { events: Event[]; common?: Photo[] }
/** Зал галереи: событие или общий зал (у него нет даты). */
export interface Hall { id: string; title: string; date: string; wall: string; photos: Photo[] }

export const COMMON = 'common';

export const media = (file: string) => `${import.meta.env.BASE_URL}media/${file}`;

export async function loadManifest(): Promise<Manifest> {
  const r = await fetch(media('manifest.json'), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`manifest ${r.status}`);
  return r.json();
}

// музейные цвета стен: изумруд, прусская синь, баклажан. Общий зал всегда багровый
const WALLS = [
  { hue: 168, wall: 'oklch(0.37 0.066 168)' },
  { hue: 250, wall: 'oklch(0.36 0.078 250)' },
  { hue: 325, wall: 'oklch(0.35 0.088 325)' },
];
const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Залы по порядку обхода. Цвет стен ближе всего к цвету фото, но у соседей не повторяется. */
export function makeHalls(m: Manifest): Hall[] {
  let prev = '';
  const halls = m.events.map((e) => {
    prev = WALLS.filter((w) => w.wall !== prev).sort((a, b) => gap(a.hue, e.hue) - gap(b.hue, e.hue))[0].wall;
    return { id: e.id, title: e.title, date: e.date, wall: prev, photos: e.photos };
  });
  if (m.common?.length) {
    halls.unshift({ id: COMMON, title: 'Общий зал', date: '', wall: 'oklch(0.37 0.125 22)', photos: m.common });
  }
  return halls;
}

export const longDate = (d: string) =>
  new Date(`${d}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '');

const rules = new Intl.PluralRules('ru');
export const count = (n: number, one: string, few: string, many: string) => {
  const r = rules.select(n);
  return `${n}\u00a0${r === 'one' ? one : r === 'few' ? few : many}`;
};
export const shots = (n: number) => count(n, 'снимок', 'снимка', 'снимков');
export const about = (h: Hall) => (h.date ? `${longDate(h.date)}, ${shots(h.photos.length)}` : `${shots(h.photos.length)} с разных событий`);

export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Маленький конструктор DOM: текст всегда попадает как текст, а не как HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}
