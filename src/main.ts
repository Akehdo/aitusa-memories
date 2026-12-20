import '@fontsource-variable/sofia-sans-extra-condensed';
import '@fontsource-variable/sofia-sans';
import './style.css';
import { type Manifest, el, eventsCount, ground, loadManifest, longDate } from './data';
import { Pages, words } from './pages';
import { Tunnel } from './tunnel';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const home = $('#home');

async function boot() {
  let m: Manifest;
  try {
    m = await loadManifest();
    if (!m.events.length) throw new Error('empty');
  } catch {
    home.append(el('p', { className: 'empty', textContent: 'Фотографий пока нет. Запустите импорт: npm run photos -- "папка экспорта Telegram"' }));
    return;
  }

  const pages = new Pages(m);
  const total = m.events.reduce((a, e) => a + e.photos.length, 0);

  // названия рисуются на canvas, поэтому шрифт нужен заранее
  const sample = m.events.map((e) => e.title).join('') + 'Aitusa memories';
  await document.fonts.load('850 100px "Sofia Sans Extra Condensed Variable"', sample).catch(() => {});

  let tunnel: Tunnel | null = null;
  try {
    tunnel = new Tunnel($<HTMLCanvasElement>('#tunnel'), m.events);
  } catch {
    // нет WebGL: вместо тоннеля сразу список событий
    if (!location.hash.startsWith('#/e')) location.replace('#/events');
  }

  if (tunnel) {
    const t = tunnel;
    const ticks = $('#ticks');
    const most = Math.max(...m.events.map((e) => e.photos.length));
    const marks = m.events.map((e, i) => {
      const b = el('button', { type: 'button', title: e.title, ariaLabel: `${e.title}, ${longDate(e.date)}` }, el('i'));
      b.style.setProperty('--tick', ground(e.hue));
      b.style.setProperty('--h', String(0.25 + 0.75 * (e.photos.length / most)));
      b.addEventListener('click', () => t.flyTo(i));
      ticks.append(b);
      return b;
    });

    const now = $('#now');
    const open = $<HTMLAnchorElement>('#open');
    const all = $('#all');
    t.onSegment = (i) => {
      const e = m.events[i];
      now.replaceChildren(
        el('p', { className: 'now-title' }, ...words(e ? e.title : 'Листайте, чтобы лететь')),
        el('p', { className: 'now-meta', textContent: e
          ? `${longDate(e.date)}, ${e.photos.length} фото`
          : `${eventsCount(m.events.length)}, ${total} фото${m.demo ? '. Пока это демо-снимки' : ''}` }));
      open.textContent = e ? 'Открыть событие' : 'Все события';
      open.href = e ? `#/e/${e.id}` : '#/events';
      all.hidden = !e;
      marks.forEach((b, j) => { b.ariaCurrent = j === i ? 'true' : null; });
      if (e) ticks.scrollTo({ left: marks[i].offsetLeft - ticks.offsetLeft - 80, behavior: 'smooth' });
    };
    t.onPick = (i, n) => { location.hash = `/e/${m.events[i].id}/${n + 1}`; };
  }

  let timer = 0;
  let started = false;
  const route = () => {
    const covered = pages.route();
    home.inert = covered;
    clearTimeout(timer);
    // тоннель замирает, только когда страница его уже закрыла
    if (covered) timer = window.setTimeout(() => tunnel?.pause(), 750);
    else if (started) tunnel?.resume();
  };
  addEventListener('hashchange', route);
  route();

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (home.inert) {
      if (e.key === 'Escape' && !$<HTMLDialogElement>('#box').open) location.hash = '/';
      return;
    }
    if (e.key === 'ArrowDown') tunnel?.push(4);
    else if (e.key === 'ArrowUp') tunnel?.push(-4);
    else if (e.key === 'ArrowRight') tunnel?.step(1);
    else if (e.key === 'ArrowLeft') tunnel?.step(-1);
    else if (e.key === 'Home') tunnel?.flyTo(-1);
    else return;
    e.preventDefault();
  });

  await tunnel?.start();
  started = true;
  if (!home.inert) tunnel?.resume();
  home.classList.add('ready');
}

void boot();
