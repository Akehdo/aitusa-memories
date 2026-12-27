import songs from '../content/music.json';
import { el } from './data';
import { icon } from './pages';

/**
 * Музыка: песни из content/music.json в случайном порядке, играет плеер YouTube в раме.
 * По правилам YouTube плеер должен быть виден целиком и не меньше 200 × 200,
 * поэтому свёрнутый он стоит на паузе, и поверх него ничего не рисуем.
 */
interface Player {
  loadVideoById(id: string): void;
  playVideo(): void;
  pauseVideo(): void;
  setVolume(v: number): void;
  getPlayerState(): number;
}
interface YouTube { Player: new (at: HTMLElement, options: object) => Player }
declare global { interface Window { YT?: YouTube; onYouTubeIframeAPIReady?: () => void } }

const KEY = 'music', LOUD = 'music-volume';
const ENDED = 0, PLAYING = 1, PAUSED = 2;
// на телефоне плеер занял бы заметную часть экрана, поэтому музыки там нет
const phone = matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600;
const list = (phone ? [] : songs).map((s) => ({ ...s, id: /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(s.url)?.[1] ?? '' })).filter((s) => s.id);
type Song = (typeof list)[number];

let player: Player | null = null;
let making: Promise<void> | null = null;
let open = false;
let bag: Song[] = [];
let last: Song | null = null;
let fails = 0;
const buttons: HTMLElement[] = [];

const title = el('strong');
const artist = el('span');
const screen = el('div', { className: 'player-screen' });
const small = (name: Parameters<typeof icon>[0], text: string, fn: () => void) => {
  const b = el('button', { type: 'button', className: 'btn-icon', ariaLabel: text, title: text }, icon(name));
  b.addEventListener('click', fn);
  return b;
};
/** Своя громкость: в маленьком плеере YouTube его ползунок прячется раньше, чем до него доведёшь мышь. */
const saved = Number(localStorage.getItem(LOUD) ?? 45);
const loud = el('input', { type: 'range', min: '0', max: '100', ariaLabel: 'Громкость' });
loud.value = String(saved >= 0 && saved <= 100 ? saved : 45);
const setLoud = () => {
  loud.style.setProperty('--v', `${loud.value}%`);
  player?.setVolume(Number(loud.value));
};
loud.addEventListener('input', () => { setLoud(); localStorage.setItem(LOUD, loud.value); });
// стрелки на ползунке меняют громкость, а не листают галерею; после мыши они снова листают
loud.addEventListener('keydown', (e) => { if (/^(Arrow|Home|End|Page)/.test(e.key)) e.stopPropagation(); });
loud.addEventListener('pointerup', () => loud.blur());
setLoud();

const panel = el('section', { id: 'player', hidden: true, ariaLabel: 'Музыка' },
  screen,
  el('div', { className: 'plate' }, el('p', {}, title, artist), small('next', 'Следующая песня', () => skip()), small('down', 'Свернуть и остановить', () => close()),
    el('label', { className: 'loud', title: 'Громкость' }, icon('sound'), loud)));

/** Пока не прозвучат все песни, ни одна не повторяется. */
function draw(): Song {
  if (!bag.length) {
    bag = [...list];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    if (bag.length > 1 && bag.at(-1) === last) bag.unshift(bag.pop()!);
  }
  last = bag.pop()!;
  title.textContent = last.title;
  artist.textContent = last.artist;
  return last;
}

function skip() { player?.loadVideoById(draw().id); }

/** Пока ролик или реклама загружаются, YouTube может пропустить паузу, поэтому повторяем её несколько секунд. */
let quiet = 0;
function pause(times = 12) {
  clearTimeout(quiet);
  player?.pauseVideo();
  if (times) quiet = window.setTimeout(pause, 400, times - 1);
}
function resumePlay() {
  clearTimeout(quiet);
  player?.playVideo();
}

/** Сам YouTube загружается, только когда музыку включили. */
function make(): Promise<void> {
  return (making ??= new Promise<void>((resolve, reject) => {
    const build = () => {
      const at = el('div');
      screen.replaceChildren(at);
      const p = new window.YT!.Player(at, {
        host: 'https://www.youtube-nocookie.com',
        width: '100%', height: '100%',
        videoId: draw().id,
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => {
            player = p;
            setLoud();
            if (open && !document.hidden) resumePlay();
            else pause();
            resolve();
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === PLAYING) fails = 0;
            if (e.data === ENDED) skip();
          },
          // ролик удалили или запретили вставлять: берём следующий
          onError: () => { if (++fails < list.length) skip(); },
        },
      });
    };
    if (window.YT?.Player) { build(); return; }
    window.onYouTubeIframeAPIReady = build;
    const s = el('script', { src: 'https://www.youtube.com/iframe_api' });
    s.onerror = () => { s.remove(); reject(new Error('YouTube недоступен')); };
    document.head.append(s);
  }));
}

function show() {
  panel.hidden = !open;
  document.body.classList.toggle('playing', open);
  for (const b of buttons) {
    b.replaceChildren(icon(open ? 'music' : 'mute'));
    b.ariaLabel = b.title = open ? 'Выключить музыку' : 'Включить музыку';
  }
}

function start() {
  open = true;
  show();
  if (player) { resumePlay(); return; }
  if (!making) { title.textContent = 'Музыка'; artist.textContent = 'Загружается'; }
  make().catch(() => {
    making = null;
    title.textContent = 'Музыка недоступна';
    artist.textContent = 'YouTube не отвечает';
  });
}

function close() {
  open = false;
  localStorage.setItem(KEY, 'off');
  pause();
  show();
}

/** Кнопка музыки. Без песен её нет. */
export function musicButton(): HTMLElement[] {
  if (!list.length) return [];
  const b = el('button', { type: 'button', className: 'btn btn-icon music' });
  b.addEventListener('click', () => {
    if (open) { close(); return; }
    localStorage.setItem(KEY, 'on');
    start();
  });
  buttons.push(b);
  show();
  return [b];
}

if (list.length) {
  document.body.append(panel);
  // На компьютере музыка вступает с первым нажатием. На планшете его включают кнопкой.
  if (matchMedia('(pointer: fine)').matches && localStorage.getItem(KEY) !== 'off') {
    const types = ['pointerup', 'keydown'];
    const first = (e: Event) => {
      for (const t of types) removeEventListener(t, first, true);
      // кнопка включает музыку сама
      if (!open && !(e.target as Element).closest?.('.music')) start();
    };
    for (const t of types) addEventListener(t, first, true);
  }
  // свернули вкладку: музыка молчит, вернулись: продолжается
  let resume = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // реклама и загрузка числятся не как «играет», но звук у них тоже есть
      resume = open && player?.getPlayerState() !== PAUSED;
      pause();
    } else if (resume && open) resumePlay();
  });
}
