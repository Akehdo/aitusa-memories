export interface Photo { s: string; l: string; w: number; h: number }
export interface Event { id: string; title: string; date: string; hue: number; photos: Photo[] }
export interface Manifest { events: Event[]; common?: Photo[] }
/** Зал галереи: событие или общий зал (у него нет даты). */
export interface Hall { id: string; title: string; date: string; wall: string; photos: Photo[] }

export const COMMON = 'common';

export const media = (file: string) => `${import.meta.env.BASE_URL}media/${file}`;

export async function loadManifest(): Promise<Manifest> {
  const ready = document.querySelector('#manifest')?.textContent; // вписан в страницу при сборке
  if (ready) return JSON.parse(ready);
  const r = await fetch(media('manifest.json'), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`manifest ${r.status}`);
  return r.json();
}

// цвет зала закреплён за событием: считаем от самого старого, чтобы новые события его не меняли
const WALLS = ['#3a1b2b', '#122a4c', '#3d3b1a', '#552c1e'];

/** Залы по порядку обхода: общий, затем события от новых к старым. */
export function makeHalls(m: Manifest): Hall[] {
  const n = m.events.length;
  const halls = m.events.map((e, i) => ({ id: e.id, title: e.title, date: e.date, wall: WALLS[(n - 1 - i) % WALLS.length], photos: e.photos }));
  if (m.common?.length) halls.unshift({ id: COMMON, title: 'Общий зал', date: '', wall: '#2e463a', photos: m.common });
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
