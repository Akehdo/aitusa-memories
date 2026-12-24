export interface Photo { s: string; l: string; w: number; h: number }
export interface Event { id: string; title: string; date: string; hue: number; photos: Photo[] }
export interface Manifest { events: Event[] }

export const media = (file: string) => `${import.meta.env.BASE_URL}media/${file}`;

export async function loadManifest(): Promise<Manifest> {
  const r = await fetch(media('manifest.json'), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`manifest ${r.status}`);
  return r.json();
}

export const longDate = (d: string) =>
  new Date(`${d}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '');

export const shortDate = (d: string) =>
  new Date(`${d}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');

const rules = new Intl.PluralRules('ru');
export const eventsCount = (n: number) => {
  const r = rules.select(n);
  return `${n} ${r === 'one' ? 'событие' : r === 'few' ? 'события' : 'событий'}`;
};

export const ground = (hue: number) => `oklch(0.76 0.135 ${hue})`;
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Маленький конструктор DOM: текст всегда попадает как текст, а не как HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}
