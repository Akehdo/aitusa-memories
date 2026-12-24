import '@fontsource-variable/sofia-sans-extra-condensed';
import '@fontsource-variable/sofia-sans';
import './style.css';
import { type Manifest, el, eventsCount, ground, loadManifest, longDate, shortDate } from './data';
import { Pages, words } from './pages';
import { Tunnel } from './tunnel';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const home = $('#home');
const loading = el('p', { className: 'loading', textContent: 'Загружаем фотографии' });
home.append(loading);

async function boot() {
  let m: Manifest;
  try {
    m = await loadManifest();
    if (!m.events.length) throw new Error('empty');
  } catch {
    loading.remove();
    home.append(el('p', { className: 'empty', textContent: 'Фотографий пока нет. Положите папку с ними в images/ и запустите npm run photos' }));
    return;
  }

  const pages = new Pages(m);
  const total = m.events.reduce((a, e) => a + e.photos.length, 0);

  // названия рисуются на canvas, поэтому шрифт нужен заранее
  const sample = m.events.map((e) => e.title).join('') + 'AITUSA Memories';
  await document.fonts.load('850 100px "Sofia Sans Extra Condensed Variable"', sample).catch(() => {});

  let tunnel: Tunnel | null = null;
  try {
    tunnel = new Tunnel($<HTMLCanvasElement>('#tunnel'), m.events);
  } catch {
    // нет WebGL: тоннель недоступен, главной становится список событий
    $('#top [data-page=home]').hidden = true;
  }

  if (tunnel) {
    const t = tunnel;
    const ticks = $('#ticks');
    const most = Math.max(...m.events.map((e) => e.photos.length));
    const marks = m.events.map((e, i) => {
      const b = el('button', { type: 'button', title: e.title, ariaLabel: `${e.title}, ${longDate(e.date)}` }, el('i'), el('span', { textContent: shortDate(e.date) }));
      b.style.setProperty('--tick', ground(e.hue));
      b.style.setProperty('--h', String(0.25 + 0.75 * (e.photos.length / most)));
      b.addEventListener('click', () => t.flyTo(i));
      ticks.append(b);
      return b;
    });

    const now = $('#now');
    const open = $<HTMLAnchorElement>('#open');
    t.onSegment = (i) => {
      const e = m.events[i];
      now.replaceChildren(
        el('p', { className: 'now-title' }, ...words(e ? e.title : 'Листайте, чтобы лететь')),
        el('p', { className: 'now-meta', textContent: e
          ? `${longDate(e.date)}, ${e.photos.length} фото`
          : `${eventsCount(m.events.length)}, ${total} фото` }));
      open.textContent = e ? 'Открыть событие' : 'Все события';
      open.href = e ? `#/e/${e.id}` : '#/events';
      marks.forEach((b, j) => { b.ariaCurrent = j === i ? 'true' : null; });
      if (e) ticks.scrollTo({ left: marks[i].offsetLeft - ticks.offsetLeft - 80, behavior: 'smooth' });
    };
    t.onPick = (i, n) => { location.hash = `/e/${m.events[i].id}/${n + 1}`; };
  }

  let timer = 0;
  let started = false;
  const route = () => {
    const covered = pages.route();
    if (!covered && !tunnel) { location.replace('#/events'); return; }
    for (const a of document.querySelectorAll<HTMLElement>('#top [data-page]')) {
      a.ariaCurrent = (a.dataset.page === 'home') !== covered ? 'page' : null;
    }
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
  loading.remove();
  started = true;
  if (!home.inert) tunnel?.resume();
  home.classList.add('ready');
}

void boot();
