import './style.css';
import { type Hall, type Manifest, calm, el, loadManifest, makeHalls } from './data';
import type { Gallery } from './gallery';
import { musicButton } from './music';
import { Pages, icon } from './pages';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const home = $('#home');
const intro = $('#intro');
const box = $<HTMLDialogElement>('#box');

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

  $('#top nav').after(...musicButton());
  const halls = makeHalls(m);
  const unique = new Set(halls.flatMap((h) => h.photos.map((p) => p.s))).size;
  let gallery: Gallery | null = null;
  let flat = !('WebGL2RenderingContext' in window); // без WebGL галереи не будет, но альбомы работают
  let making: Promise<void> | null = null;
  const pages = new Pages(halls, !flat);
  document.body.classList.toggle('flat', flat);

  /** Трёхмерная часть нужна только на стене: альбомы открываются, не дожидаясь её. */
  const build = async () => {
    // надписи на стенах рисуются шрифтами сайта, поэтому ждём и их
    const text = `AITUSA Memories Галерея, 0123456789. ${halls.map((h) => h.title).join(' ')}`;
    const fonts = ['400 40px Forum', '500 20px "Ysabeau Variable"'].map((f) => document.fonts.load(f, text));
    const [{ Gallery }] = await Promise.all([
      import('./gallery'),
      Promise.race([Promise.allSettled(fonts), new Promise((r) => setTimeout(r, 2500))]),
    ]);
    try {
      gallery = new Gallery($<HTMLCanvasElement>('#scene'), halls, unique);
      controls(gallery, halls);
      pages.gallery = gallery;
      await gallery.prepare();
    } catch (err) {
      console.warn('Трёхмерная галерея недоступна', err);
      gallery = null;
      flat = true;
      document.body.classList.add('flat');
    }
  };

  // ---------- адреса ----------

  let entered = false;
  let ready = false;
  let timer = 0;
  const route = () => {
    let [, page, id, n] = location.hash.split('/');
    if (flat && (!page || page === 'h')) {
      history.replaceState(null, '', page ? `#/e/${id}${n ? `/${n}` : ''}` : '#/halls');
      [, page, id, n] = location.hash.split('/');
    }
    const covered = pages.route();
    for (const a of document.querySelectorAll<HTMLElement>('#top [data-page]')) {
      a.ariaCurrent = (a.dataset.page === 'home') !== covered ? 'page' : null;
    }
    home.inert = covered || box.open;
    clearTimeout(timer);
    if (covered) {
      intro.remove();
      // галерея замирает, только когда страница её уже закрыла
      timer = window.setTimeout(() => gallery?.pause(), 950);
      return;
    }
    if (!ready || !gallery) {
      making ??= build().then(() => { ready = true; route(); });
      return;
    }
    const hall = page === 'h' ? halls.findIndex((h) => h.id === id) : -1;
    if (!entered) {
      entered = true;
      void enter(gallery, hall >= 0);
      if (hall >= 0 && n) gallery.follow(id, Number(n) - 1);
    } else gallery.wake();
    if (hall >= 0 && !n) gallery.goHall(hall);
  };
  addEventListener('hashchange', route);
  route();
}

/**
 * Двери распахиваются один раз за посещение. По ссылке на зал или снимок ведём сразу к нему,
 * а при повторной загрузке сразу к стене.
 */
async function enter(gallery: Gallery, direct: boolean) {
  const again = !!sessionStorage.getItem('entered');
  sessionStorage.setItem('entered', '1');
  const still = direct || again || calm.matches;
  if (still) gallery.enter(true);
  $('#scene').classList.add('ready');
  if (!still) {
    // название успевают прочитать, но если загрузка шла долго, лишнего не ждём
    await new Promise((r) => setTimeout(r, Math.max(300, 1300 - performance.now())));
    gallery.enter(false);
  }
  intro.classList.add('gone');
  setTimeout(() => intro.remove(), 1000);
}

function controls(gallery: Gallery, halls: Hall[]) {
  // ---------- залы на полосе прогресса ----------
  const rooms = $('#rooms');
  rooms.classList.toggle('many', halls.length > 6);
  rooms.classList.toggle('dated', new Set(halls.map((h) => h.year).filter(Boolean)).size > 1);
  const parts = halls.map((h, i) => {
    const b = el('button', { type: 'button' }, el('i'), el('span', { textContent: h.label }));
    // год стоит над первым залом этого года: нажатие ведёт в его начало
    if (h.year && h.year !== halls[i - 1]?.year && rooms.classList.contains('dated')) b.prepend(el('b', { textContent: h.year, ariaHidden: 'true' }));
    b.addEventListener('click', () => gallery.goHall(i));
    rooms.append(b);
    return b;
  });
  // полосу можно тянуть: длинный зал проматывается за одно движение
  let hold: { id: number; x: number; on: boolean } | null = null;
  const shareAt = (x: number) => {
    const edges = [0, ...gallery.marks, 1];
    const boxes = parts.map((b) => b.getBoundingClientRect());
    const i = Math.max(0, boxes.filter((r) => x >= r.left).length - 1);
    return edges[i] + (edges[i + 1] - edges[i]) * Math.min(1, Math.max(0, (x - boxes[i].left) / boxes[i].width));
  };
  rooms.addEventListener('pointerdown', (e) => { if (!hold && !e.button) hold = { id: e.pointerId, x: e.clientX, on: false }; });
  rooms.addEventListener('pointermove', (e) => {
    if (e.pointerId !== hold?.id) return;
    if (!hold.on) {
      if (Math.abs(e.clientX - hold.x) < 6) return;
      hold.on = true;
      rooms.setPointerCapture(e.pointerId);
      rooms.classList.add('seek');
    }
    say(gallery.seek(shareAt(e.clientX)));
  });
  const drop = (e: PointerEvent) => {
    if (e.pointerId !== hold?.id) return;
    if (hold.on) {
      rooms.classList.remove('seek');
      say();
      // после перетаскивания браузер пришлёт ещё и нажатие, оно увело бы в начало зала
      const eat = (c: Event) => c.stopPropagation();
      rooms.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => rooms.removeEventListener('click', eat, true));
    }
    hold = null;
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);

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
    const a = el('a', { href: `#/h/${h.id}/${i + 1}`, textContent: `${h.label}, фото ${i + 1}` });
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) gallery.show(hi, i); });
    list.append(el('li', {}, a));
  }));

  // ---------- экскурсия и ночь ----------
  const now = $('#now');
  let hint = matchMedia('(pointer: coarse)').matches ? 'Листайте пальцем, полосу внизу можно тянуть' : 'Крутите колесо, чтобы идти';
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
