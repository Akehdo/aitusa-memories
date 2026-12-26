import '@fontsource/forum/400.css';
import '@fontsource-variable/ysabeau/index.css';
import './style.css';
import { type Hall, type Manifest, calm, el, loadManifest, makeHalls } from './data';
import { Gallery } from './gallery';
import { Pages, icon } from './pages';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const home = $('#home');
const intro = $('#intro');
const box = $<HTMLDialogElement>('#box');

/** Без WebGL галереи не будет, но альбомы работают. */
function makeGallery(halls: Hall[], unique: number): Gallery | null {
  try {
    return new Gallery($<HTMLCanvasElement>('#scene'), halls, unique);
  } catch (err) {
    console.warn('Трёхмерная галерея недоступна', err);
    return null;
  }
}

async function boot() {
  let m: Manifest;
  try {
    m = await loadManifest();
    if (!m.events.length) throw new Error('empty');
  } catch {
    intro.remove();
    $('#hud').hidden = true;
    home.append(el('p', { className: 'empty', textContent: 'Фотографий пока нет. Положите папку с ними в images/ и запустите npm run photos' }));
    return;
  }

  const halls = makeHalls(m);
  const unique = new Set(halls.flatMap((h) => h.photos.map((p) => p.s))).size;
  // надписи на стенах рисуются шрифтами сайта, поэтому сначала ждём их
  const fonts = ['400 40px Forum', '500 20px "Ysabeau Variable"'].map((f) => document.fonts.load(f, 'Aa Яя'));
  await Promise.race([Promise.allSettled(fonts), new Promise((r) => setTimeout(r, 3000))]);
  const gallery = makeGallery(halls, unique);
  const pages = new Pages(halls, gallery);
  if (gallery) controls(gallery, halls);
  else document.body.classList.add('flat');

  // ---------- адреса ----------

  let entered = false;
  let timer = 0;
  const route = () => {
    let [, page, id, n] = location.hash.split('/');
    if (!gallery && (!page || page === 'h')) {
      history.replaceState(null, '', page ? `#/e/${id}${n ? `/${n}` : ''}` : '#/halls');
      [, page, id, n] = location.hash.split('/');
    }
    // по ссылке на зал или снимок ведём сразу к нему, без дверей
    if (gallery && !entered && page === 'h') {
      entered = true;
      intro.remove();
      gallery.enter(true);
    }
    const covered = pages.route();
    for (const a of document.querySelectorAll<HTMLElement>('#top [data-page]')) {
      a.ariaCurrent = (a.dataset.page === 'home') !== covered ? 'page' : null;
    }
    home.inert = covered;
    clearTimeout(timer);
    if (covered) {
      intro.remove();
      // галерея замирает, только когда страница её уже закрыла
      timer = window.setTimeout(() => gallery?.pause(), 950);
      return;
    }
    if (!gallery) return;
    if (!entered) {
      entered = true;
      void enter(gallery);
    } else gallery.wake();
    const hall = page === 'h' && !n ? halls.findIndex((h) => h.id === id) : -1;
    if (hall >= 0) gallery.goHall(hall);
  };
  addEventListener('hashchange', route);
  route();
}

/** Двери распахиваются один раз, при первом входе. */
async function enter(gallery: Gallery) {
  if (calm.matches) {
    gallery.enter(true);
    intro.remove();
    return;
  }
  gallery.wake();
  await gallery.prepare();
  await new Promise((r) => setTimeout(r, 900)); // название на дверях успевают прочитать
  intro.classList.add('gone');
  gallery.enter(false);
  setTimeout(() => intro.remove(), 1800);
}

function controls(gallery: Gallery, halls: Hall[]) {
  // ---------- залы на полосе прогресса ----------
  const rooms = $('#rooms');
  const parts = halls.map((h, i) => {
    const b = el('button', { type: 'button' }, el('i'), el('span', { textContent: h.title }));
    b.addEventListener('click', () => gallery.goHall(i));
    rooms.append(b);
    return b;
  });
  gallery.onHall = (i) => parts.forEach((b, j) => { b.ariaCurrent = j === i ? 'true' : null; });
  gallery.onProgress = (k) => {
    const edges = [0, ...gallery.marks, 1];
    parts.forEach((b, i) => {
      const a = edges[i], z = edges[i + 1];
      b.style.flexGrow = (z - a).toFixed(3);
      b.style.setProperty('--done', Math.min(1, Math.max(0, (k - a) / (z - a))).toFixed(4));
    });
  };

  // клавиатура и скринридеры ходят по обычным ссылкам, галерея следует за ними
  const list = $('#list');
  halls.forEach((h, hi) => h.photos.forEach((_, i) => {
    const a = el('a', { href: `#/h/${h.id}/${i + 1}`, textContent: `${h.title}, фото ${i + 1}` });
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) gallery.show(hi, i); });
    list.append(el('li', {}, a));
  }));

  // ---------- экскурсия и ночь ----------
  const now = $('#now');
  let hint = matchMedia('(pointer: coarse)').matches ? 'Проведите по экрану, чтобы идти' : 'Крутите колесо, чтобы идти';
  const night = $<HTMLButtonElement>('#night'), tour = $<HTMLButtonElement>('#tour');
  let dark = false;
  const say = (text = '') => {
    const t = text || (dark ? 'Ведите свечой по стене' : hint);
    if (t) now.textContent = t;
    now.classList.toggle('on', !!t);
  };
  const label = (b: HTMLElement, name: Parameters<typeof icon>[0], text: string) => {
    b.replaceChildren(icon(name), el('span', { textContent: text }));
    b.ariaLabel = b.title = text;
  };
  const setNight = (on: boolean) => {
    dark = on;
    night.ariaPressed = String(on);
    label(night, on ? 'sun' : 'moon', on ? 'Включить свет' : 'Ночь в музее');
    gallery.setNight(on);
    if (!gallery.isTouring) say();
  };
  gallery.onMove = () => { if (hint) { hint = ''; say(); } };
  gallery.onTour = (text) => {
    hint = '';
    label(tour, text ? 'stop' : 'play', text ? 'Остановить' : 'Экскурсия');
    say(text);
  };
  label(tour, 'play', 'Экскурсия');
  setNight(false);
  night.addEventListener('click', () => { if (!dark) gallery.stopTour(); setNight(!dark); });
  tour.addEventListener('click', () => {
    if (gallery.isTouring) { gallery.stopTour(); return; }
    setNight(false); // в темноте экскурсию не разглядеть
    gallery.startTour();
  });

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || box.open) return;
    if (home.inert) {
      if (e.key === 'Escape') location.hash = '/';
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') gallery.step(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') gallery.step(-1);
    else if (e.key === 'Home') gallery.goHall(0);
    else if (e.key === 'End') gallery.goHall(-1);
    else if (e.key === 'Escape' && gallery.isTouring) gallery.stopTour();
    else if (e.key === 'Escape' && dark) setNight(false);
    else return;
    e.preventDefault();
  });
}

void boot();
