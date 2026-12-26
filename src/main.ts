import '@fontsource/oranienbaum/400.css';
import '@fontsource/old-standard-tt/400.css';
import '@fontsource/old-standard-tt/700.css';
import '@fontsource/marck-script/400.css';
import './style.css';
import { CANDLE, hangArt } from './art';
import { type Manifest, calm, el, loadManifest, makeHalls } from './data';
import { Gallery } from './gallery';
import { Pages, icon } from './pages';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const home = $('#home');
const curtain = $('#curtain');
hangArt();

async function boot() {
  let m: Manifest;
  try {
    m = await loadManifest();
    if (!m.events.length) throw new Error('empty');
  } catch {
    curtain.remove();
    $('#hud').hidden = true;
    home.append(el('p', { className: 'empty', textContent: 'Фотографий пока нет. Положите папку с ними в images/ и запустите npm run photos' }));
    return;
  }

  const halls = makeHalls(m);
  const unique = new Set(halls.flatMap((h) => h.photos.map((p) => p.s))).size;
  const candle = $('#candle');
  candle.innerHTML = CANDLE;
  const gallery = new Gallery($('#room'), candle, halls, unique);
  const pages = new Pages(halls, gallery);

  // ---------- нижняя панель ----------

  const plates = $('#plates');
  const marks = halls.map((h, i) => {
    const b = el('button', { type: 'button', className: 'plate', textContent: h.title });
    b.addEventListener('click', () => gallery.goHall(i));
    plates.append(b);
    return b;
  });
  gallery.onHall = (i) => {
    marks.forEach((b, j) => { b.ariaCurrent = j === i ? 'true' : null; });
    const b = marks[i];
    plates.scrollTo({ left: b.offsetLeft - (plates.clientWidth - b.offsetWidth) / 2, behavior: calm.matches ? 'instant' : 'smooth' });
  };
  const path = $('#path');
  gallery.onProgress = (k) => { path.style.transform = `scaleX(${k.toFixed(4)})`; };

  const now = $('#now');
  const hud = $('#hud');
  const say = (text: string) => { now.textContent = text; hud.classList.toggle('talking', !!text); };
  const tour = $<HTMLButtonElement>('#tour');
  const night = $<HTMLButtonElement>('#night');
  const label = (b: HTMLElement, name: Parameters<typeof icon>[0], text: string) => {
    b.replaceChildren(icon(name), el('span', { textContent: text }));
    b.ariaLabel = b.title = text;
  };
  const isNight = () => home.classList.contains('night');
  const nightHint = 'Ведите свечой по стене';
  label(tour, 'play', 'Экскурсия');
  label(night, 'moon', 'Ночь в музее');
  gallery.onTour = (text) => {
    label(tour, text ? 'stop' : 'play', text ? 'Остановить' : 'Экскурсия');
    say(text || (isNight() ? nightHint : ''));
  };
  const setNight = (on: boolean) => {
    home.classList.toggle('night', on);
    night.ariaPressed = String(on);
    label(night, on ? 'sun' : 'moon', on ? 'Включить свет' : 'Ночь в музее');
    gallery.setNight(on);
    if (!gallery.isTouring) say(on ? nightHint : '');
  };
  night.addEventListener('click', () => { if (!isNight()) gallery.stopTour(); setNight(!isNight()); });
  tour.addEventListener('click', () => {
    if (gallery.isTouring) { gallery.stopTour(); return; }
    setNight(false); // в темноте экскурсию не разглядеть
    gallery.startTour();
  });
  gallery.onHall(0);

  // ---------- адреса ----------

  let entered = false;
  let timer = 0;
  const route = () => {
    const covered = pages.route();
    const [, page, id, n] = location.hash.split('/');
    if (page === 'h' && !n) {
      const i = halls.findIndex((h) => h.id === id);
      if (i >= 0) gallery.goHall(i);
    }
    for (const a of document.querySelectorAll<HTMLElement>('#top [data-page]')) {
      a.ariaCurrent = (a.dataset.page === 'home') !== covered ? 'page' : null;
    }
    home.inert = covered;
    clearTimeout(timer);
    // галерея замирает, только когда страница её уже закрыла
    if (covered) timer = window.setTimeout(() => gallery.pause(), 750);
    else if (entered) gallery.wake();
    if (!covered && !entered) void enter();
  };

  /** Занавес открывается один раз, при первом входе в галерею. */
  async function enter() {
    entered = true;
    const first = [...document.querySelectorAll<HTMLImageElement>('.frame img')].filter((i) => i.src).slice(0, 3);
    await Promise.race([
      Promise.all([document.fonts.ready, ...first.map((i) => i.complete || new Promise((r) => { i.addEventListener('load', r); i.addEventListener('error', r); }))]),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
    const still = calm.matches || $<HTMLDialogElement>('#box').open;
    if (!still) await new Promise((r) => setTimeout(r, 700)); // название на занавесе успевают прочитать
    curtain.classList.add('open');
    gallery.enter();
    setTimeout(() => curtain.remove(), still ? 0 : 2600);
  }

  addEventListener('hashchange', route);
  route();
  if (home.inert) curtain.classList.add('waiting');
  addEventListener('hashchange', () => curtain.classList.remove('waiting'), { once: true });

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || $<HTMLDialogElement>('#box').open) return;
    if (home.inert) {
      if (e.key === 'Escape') location.hash = '/';
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') gallery.step(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') gallery.step(-1);
    else if (e.key === 'Home') gallery.goHall(0);
    else if (e.key === 'End') gallery.goHall(-1);
    else if (e.key === 'Escape' && gallery.isTouring) gallery.stopTour();
    else if (e.key === 'Escape' && isNight()) setNight(false);
    else return;
    e.preventDefault();
  });
}

void boot();
