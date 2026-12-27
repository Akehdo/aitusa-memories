import { el } from './data';
import { icon } from './pages';

/**
 * Фоновая музыка: песни из public/music в случайном порядке.
 * Браузер не даёт звуку включиться самому, поэтому музыка вступает с первым касанием.
 */
const list: string[] = JSON.parse(document.querySelector('#music')?.textContent || '[]');
const KEY = 'music';
const LOUD = 0.35;

const audio = new Audio();
audio.preload = 'none';
let wanted = list.length > 0 && localStorage.getItem(KEY) !== 'off';
let on = false; // звучит или вот-вот зазвучит
let bag: string[] = [];
let last = '';
let fails = 0;
let fade = 0;

/** Пока не прозвучат все песни, ни одна не повторяется. */
function next(): string {
  if (!bag.length) {
    bag = [...list];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    if (bag.length > 1 && bag.at(-1) === last) bag.unshift(bag.pop()!);
  }
  return (last = bag.pop()!);
}

function swell() {
  clearInterval(fade);
  audio.volume = 0;
  fade = window.setInterval(() => {
    audio.volume = Math.min(LOUD, audio.volume + LOUD / 30);
    if (audio.volume >= LOUD) clearInterval(fade);
  }, 50);
}

async function play(fresh = false) {
  if (fresh || !audio.src) audio.src = `./music/${encodeURIComponent(next())}`;
  on = true;
  swell();
  try {
    await audio.play();
    fails = 0;
  } catch (e) {
    // касание не засчитано: ждём следующего; битый файл обработает error
    if ((e as Error).name === 'NotAllowedError') on = false;
  }
  show();
}

function stop() {
  on = false;
  audio.pause();
  show();
}

const buttons: HTMLElement[] = [];
function show() {
  for (const b of buttons) {
    b.replaceChildren(icon(on ? 'music' : 'mute'));
    b.ariaLabel = b.title = on ? 'Выключить музыку' : 'Включить музыку';
  }
}

/** Кнопка музыки. Без песен её нет. */
export function musicButton(): HTMLElement[] {
  if (!list.length) return [];
  const b = el('button', { type: 'button', className: 'btn btn-icon music' });
  b.addEventListener('click', () => {
    wanted = !on;
    localStorage.setItem(KEY, wanted ? 'on' : 'off');
    if (wanted) void play();
    else stop();
  });
  buttons.push(b);
  show();
  return [b];
}

if (list.length) {
  audio.addEventListener('ended', () => void play(true));
  audio.addEventListener('error', () => {
    if (++fails < list.length) void play(true);
    else stop();
  });
  const start = (e: Event) => {
    // кнопка включает музыку сама
    if (wanted && !on && !(e.target as Element).closest?.('.music')) void play();
  };
  for (const type of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, start, { capture: true, passive: true });
  // свернули вкладку: музыка молчит, вернулись: продолжается
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.pause();
    else if (on) void play();
  });
}
