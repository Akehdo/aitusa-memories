import { SCONCE } from './art';
import { type Hall, type Photo, about, calm, count, el, media, shots } from './data';

const EYE = 0.42; // высота глаз зрителя, доля высоты экрана
const LENS = 1100; // perspective сцены, px
const PIER = 84; // ширина простенка между залами
const DEPTH = 150; // насколько простенок выступает к зрителю
const TILE = 240; // шаг паркета
const HOLD = 3400; // сколько экскурсия стоит у одной картины, мс
const GLIDE_MAX = 5200; // предел скорости по инерции, px/с

interface Picture {
  node: HTMLAnchorElement; img: HTMLImageElement; photo: Photo;
  hall: number; index: number;
  x: number; y: number; w: number; h: number; // центр на стене и размер вместе с рамой
  lit: boolean; heft: number;
}
interface Room { hall: Hall | null; node: HTMLElement; from: number; to: number; sign: number; hung: boolean }
interface Pose { x: number; y: number; z: number }

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export class Gallery {
  onHall: (index: number) => void = () => {};
  onProgress: (share: number) => void = () => {};
  /** Подпись экскурсии; пустая строка, когда экскурсия закончилась. */
  onTour: (text: string) => void = () => {};

  private W = 0;
  private H = 0;
  private hud = 0;
  private total = 0;
  private pictures: Picture[] = [];
  private rooms: Room[] = [];
  private pose: Pose = { x: 0, y: 0, z: 0 };
  private target = 0;
  private glide = 0;
  private vel = 0;
  private swing = [{ a: 0, v: 0, k: 22 }, { a: 0, v: 0, k: 31 }];
  private flight: { from: Pose; to: Pose; t: number; dur: number; done?: () => void } | null = null;
  private dragging = false;
  private moved = false;
  private raf = 0;
  private last = 0;
  private active = -1;
  private open = false; // занавес раздвинут, можно включать лампы
  private touring = false;
  private timer = 0;
  private night = false;
  private light = { x: 0, y: 0, tx: 0, ty: 0 };

  private cam = el('div', { className: 'cam' });
  private track = el('div', { className: 'track' });
  private floor = el('div', { className: 'floor' }, el('i', { className: 'planks' }), el('i', { className: 'gloss' }));
  private planks = this.floor.firstElementChild as HTMLElement;
  private gloss = this.floor.lastElementChild as HTMLElement;

  constructor(private room: HTMLElement, private candle: HTMLElement, private halls: Hall[], private unique: number) {
    this.cam.append(this.floor, this.track);
    room.prepend(this.cam);
    this.build();
    let wait = 0;
    new ResizeObserver(() => {
      if (room.clientWidth === this.W && room.clientHeight === this.H) return;
      clearTimeout(wait);
      wait = window.setTimeout(() => this.build(), 120);
    }).observe(room);
    this.bind();
  }

  // ---------- развеска ----------

  private build() {
    const W = this.room.clientWidth, H = this.room.clientHeight;
    if (!W || !H) return;
    const at = this.total ? this.pose.x / this.total : 0;
    this.stopTour();
    this.flight = null;
    this.W = W;
    this.H = H;
    const tall = W / H < 0.8;
    const floorY = Math.round(H * 0.84);
    const dado = Math.round(H * (tall ? 0.07 : 0.1));
    const rail = Math.round(clamp(H * 0.115, 60, 112));
    const top = rail + (H < 500 ? 18 : 34);
    const area = floorY - dado - top - (H < 500 ? 10 : 24);
    this.hud = H - floorY;
    const css = this.room.style;
    css.setProperty('--floor-y', `${floorY}px`);
    css.setProperty('--dado', `${dado}px`);
    css.setProperty('--rail', `${rail}px`);

    this.pictures = [];
    this.rooms = [];
    this.track.replaceChildren();
    const gapX = tall ? 34 : clamp(W * 0.045, 40, 72);
    const maxW = W * (tall ? 0.82 : 0.6);
    let x = 0;

    this.halls.forEach((hall, hi) => {
      const from = x;
      const inner = el('div', { className: 'hall-in' });
      const node = el('section', { className: 'hall', ariaLabel: hall.title }, inner);
      node.style.setProperty('--wall', hall.wall);
      x += PIER + gapX;

      const place = (i: number, cx: number, cy: number, box: { w: number; h: number; b: number }, upper: boolean, nail = rail) => {
        const p = this.frame(hall, hi, i, cx - from, cy, box, nail, upper);
        p.x = cx;
        inner.append(p.node);
        this.pictures.push(p);
      };
      const fit = (i: number, h: number, w: number) => {
        const p = hall.photos[i];
        const r = p.w / p.h;
        const b = Math.round(clamp(h * 0.085, 13, 38));
        const ih = Math.min(h - b * 2, (w - b * 2) / r);
        return { w: Math.round(ih * r) + b * 2, h: Math.round(ih) + b * 2, b };
      };

      // табличка зала прямо на стене; на телефоне под ней сразу висит первый снимок
      let i = 0;
      const signW = tall ? maxW : clamp(W * 0.4, 280, 640);
      const sign = this.sign(hall, hi);
      sign.style.left = `${x - from}px`;
      sign.style.width = `${signW}px`;
      sign.style.top = `${top}px`;
      if (tall) {
        // снимку достаётся место, которое осталось под текстом: названия бывают длинными
        this.track.append(sign);
        const text = sign.offsetHeight;
        const box = fit(0, clamp(area - text - 46, area * 0.3, area * 0.58), maxW);
        // свой гвоздь под табличкой, иначе проволока пойдёт прямо по тексту
        place(0, x + signW / 2, top + area - box.h / 2, box, false, top + area - box.h - 30);
        i = 1;
      } else sign.style.height = `${area}px`;
      inner.append(sign);
      const signAt = x + signW / 2;
      x += signW + gapX;

      const small = area < 300;
      const rhythm = small ? ['big'] : tall ? ['pair'] : ['big', 'pair', 'mid', 'pair', 'pair'];
      for (let k = 0; i < hall.photos.length; k++) {
        const kind = rhythm[k % rhythm.length];
        if (kind === 'pair' && i + 1 < hall.photos.length) {
          const lane = (area - 34) / 2;
          const a = fit(i, lane, maxW), b = fit(i + 1, lane * (k % 2 ? 0.94 : 1), maxW);
          const wide = Math.max(a.w, b.w);
          const shift = Math.min(26, (wide - Math.min(a.w, b.w)) / 2 + 12) * (k % 2 ? 1 : -1);
          place(i, x + wide / 2 + shift / 2, top + lane / 2, a, true);
          place(i + 1, x + wide / 2 - shift / 2, top + area - lane / 2, b, false);
          x += wide + gapX;
          i += 2;
        } else {
          const box = fit(i, area * (kind === 'mid' ? 0.72 : tall ? 0.7 : 0.96), maxW);
          place(i, x + box.w / 2, top + area * (kind === 'mid' ? 0.46 : 0.5), box, true);
          x += box.w + gapX;
          i++;
        }
      }
      this.room3d(node, hall.wall, from, x, inner);
      this.rooms.push({ hall, node: inner, from, to: x, sign: signAt, hung: true });
    });

    // последний простенок: пустая рама ждёт следующего события
    const from = x;
    const inner = el('div', { className: 'hall-in' });
    const node = el('section', { className: 'hall', ariaLabel: 'Конец галереи' }, inner);
    const endW = Math.min(tall ? W * 0.82 : 460, area * 1.1);
    const back = el('button', { type: 'button', className: 'btn', textContent: 'Вернуться ко входу' });
    back.addEventListener('click', () => this.goHall(0));
    const blank = el('div', { className: 'blank' },
      el('p', { textContent: 'Здесь повесим снимки со следующего события' }), back);
    const bh = Math.min(area * 0.8, endW * 0.8);
    blank.style.cssText = `left:${PIER + gapX}px;top:${top + (area - bh) / 2}px;width:${endW}px;height:${bh}px;--b:${Math.round(clamp(bh * 0.085, 13, 38))}px;--hang:${top + (area - bh) / 2 - rail}px`;
    blank.prepend(el('i', { className: 'wire' }), el('i', { className: 'gilt' }));
    inner.append(blank);
    x += PIER + gapX + endW + gapX * 1.6;
    this.room3d(node, this.halls.at(-1)!.wall, from, x, inner);
    this.rooms.push({ hall: null, node: inner, from, to: x, sign: from + PIER + gapX + endW / 2, hung: true });

    this.track.firstElementChild!.classList.add('first');
    this.track.lastElementChild!.classList.add('last');
    this.total = x;
    // на телефоне начинаем напротив таблички, иначе её текст обрезан краем экрана
    this.pose = { x: this.bound(at ? at * x : tall ? this.rooms[0].sign : 0), y: 0, z: 0 };
    this.target = this.pose.x;
    this.active = -1;
    this.light.x = this.light.tx = W * 0.6;
    this.light.y = this.light.ty = H * 0.45;
    this.render();
  }

  /** Стена зала и простенок, который выступает к зрителю и показывает торец при проходе. */
  private room3d(node: HTMLElement, wall: string, from: number, to: number, inner: HTMLElement) {
    node.style.setProperty('--wall', wall);
    node.style.left = `${from}px`;
    node.style.width = `${to - from}px`;
    const pier = el('div', { className: 'pier' }, el('i', { className: 'side l' }), el('i', { className: 'side r' }), el('i', { className: 'face' }));
    const sconce = el('i', { className: 'sconce' });
    sconce.innerHTML = SCONCE;
    pier.lastElementChild!.append(sconce);
    pier.style.setProperty('--pier', `${PIER}px`);
    pier.style.setProperty('--depth', `${DEPTH}px`);
    inner.append(pier, el('i', { className: 'rope' }));
    node.prepend(el('div', { className: 'wall' }, el('i', { className: 'cornice' }), el('i', { className: 'rail' }), el('i', { className: 'dado' })));
    this.track.append(node);
  }

  private sign(hall: Hall, hi: number) {
    if (hi === 0) {
      const events = this.halls.filter((h) => h.date).length;
      const start = el('button', { type: 'button', className: 'btn btn-gold', textContent: 'Начать экскурсию' });
      start.addEventListener('click', () => this.startTour());
      return el('div', { className: 'sign sign-main' },
        el('h1', { textContent: 'AITUSA Memories' }),
        el('p', { textContent: `Галерея студенческого правительства: ${count(events, 'событие', 'события', 'событий')}, ${shots(this.unique)}. ${hall.date ? 'У каждого события свой зал.' : 'Здесь висят общие фотографии, дальше у каждого события свой зал.'}` }),
        start);
    }
    return el('div', { className: 'sign' },
      el('h2', { textContent: hall.title }),
      el('p', { textContent: about(hall) }),
      el('a', { className: 'btn', href: `#/e/${hall.id}`, textContent: 'Открыть альбом' }));
  }

  private frame(hall: Hall, hi: number, i: number, cx: number, cy: number, box: { w: number; h: number; b: number }, rail: number, upper: boolean): Picture {
    const photo = hall.photos[i];
    const img = el('img', { alt: '', draggable: false, decoding: 'async' });
    const node = el('a', {
      className: `frame ${upper ? 'upper' : ''}`, href: `#/h/${hall.id}/${i + 1}`, draggable: false,
      ariaLabel: `${hall.title}, фото ${i + 1} из ${hall.photos.length}`,
    }, el('i', { className: 'glow' }), el('i', { className: 'wire' }), el('span', { className: 'pic' }, img, el('i', { className: 'veil' })),
      el('i', { className: 'gilt' }), el('i', { className: 'lamp' }));
    const y = Math.round(cy - box.h / 2);
    // одна рама на все снимки выглядела бы как шаблон: чередуем резную, ореховую и гладкую
    const kind = [0, 2, 1, 0, 1, 2, 0][(i + hi * 2) % 7];
    node.style.cssText = `left:${Math.round(cx - box.w / 2)}px;top:${y}px;width:${box.w}px;height:${box.h}px;--b:${box.b}px;--hang:${y - rail}px;--gilt:var(--frame-${kind})`;
    return { node, img, photo, hall: hi, index: i, x: 0, y: cy, w: box.w, h: box.h, lit: false, heft: 0.75 + ((i * 7) % 5) * 0.12 };
  }

  // ---------- управление ----------

  private bound(x: number) {
    const half = this.W / 2;
    return clamp(x, half, Math.max(half, this.total - half));
  }

  private bind() {
    const room = this.room;
    room.addEventListener('wheel', (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      this.push(clamp(e.deltaMode === 1 ? d * 32 : d, -260, 260) * 1.5);
    }, { passive: false });

    let drag: { id: number; x: number; y: number; axis: 'x' | 'y' | null; speed: number; at: number } | null = null;
    room.addEventListener('pointerdown', (e) => {
      this.moved = false;
      this.shine(e);
      if (drag || e.button) return;
      if (Math.abs(this.glide) > 60) this.moved = true; // касание останавливает разбег, а не открывает снимок
      this.glide = 0;
      this.target = this.flight ? this.target : this.pose.x;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null, speed: 0, at: e.timeStamp };
    });
    room.addEventListener('pointermove', (e) => {
      this.shine(e);
      if (!drag || e.pointerId !== drag.id) return;
      const dx = drag.x - e.clientX, dy = drag.y - e.clientY;
      if (!drag.axis) {
        if (Math.hypot(dx, dy) < 8) return;
        // по галерее идут и свайпом вбок, и привычным свайпом вверх; ось выбираем один раз
        drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        room.setPointerCapture(e.pointerId);
        this.dragging = this.moved = true;
      }
      const step = drag.axis === 'x' ? dx : dy * 1.3;
      const dt = Math.max(1, e.timeStamp - drag.at) / 1000;
      drag.speed += (step / dt - drag.speed) * Math.min(1, dt * 25);
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.at = e.timeStamp;
      this.push(step);
    });
    const release = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      this.dragging = false;
      if (d.axis && e.timeStamp - d.at < 90) this.glide = clamp(d.speed, -GLIDE_MAX, GLIDE_MAX);
      this.wake();
    };
    room.addEventListener('pointerup', release);
    room.addEventListener('pointercancel', release);
    room.addEventListener('click', (e) => {
      if (this.moved && e.detail) { e.preventDefault(); e.stopPropagation(); }
      this.moved = false;
    }, true);
    // с клавиатуры: снимок в фокусе сам выезжает на середину
    room.addEventListener('focusin', (e) => {
      const t = e.target as HTMLElement;
      if (!t.matches(':focus-visible')) return;
      const p = this.pictures.find((q) => q.node === t);
      if (p) this.flyTo({ x: p.x, y: 0, z: 0 });
      else {
        const r = this.rooms.find((q) => q.node.contains(t));
        if (r) this.flyTo({ x: r.sign, y: 0, z: 0 });
      }
    });
  }

  private shine(e: PointerEvent) {
    const r = this.room.getBoundingClientRect();
    this.light.tx = e.clientX - r.left;
    this.light.ty = e.clientY - r.top;
    if (this.night) this.wake();
  }

  push(by: number) {
    this.stopTour();
    if (this.flight) { this.flight = null; this.target = this.pose.x; }
    this.glide = 0;
    this.target = this.bound(this.target + by);
    this.wake();
  }

  /** К соседней картине: стрелки на клавиатуре. */
  step(dir: 1 | -1) {
    this.stopTour();
    const here = this.flight ? this.flight.to.x : this.pose.x;
    const xs = [...new Set([...this.pictures.map((p) => this.bound(p.x)), ...this.rooms.map((r) => this.bound(r.sign))])].sort((a, b) => a - b);
    const next = dir > 0 ? xs.find((x) => x > here + 90) : xs.filter((x) => x < here - 90).at(-1);
    if (next !== undefined) this.flyTo({ x: next, y: 0, z: 0 });
  }

  goHall(i: number) {
    this.stopTour();
    const r = this.rooms.at(i)!;
    // зал показываем от входа: табличка слева, первые снимки сразу за ней
    this.flyTo({ x: this.W / this.H < 0.8 ? r.sign : r.from + this.W / 2, y: 0, z: 0 });
  }

  private flyTo(to: Pose, done?: () => void, dur?: number) {
    to = { ...to, x: to.z ? to.x : this.bound(to.x) };
    this.glide = 0;
    this.target = to.x;
    if (calm.matches) {
      this.pose = to;
      this.flight = null;
      this.render();
      done?.();
      return;
    }
    const far = Math.abs(to.x - this.pose.x);
    this.flight = { from: { ...this.pose }, to, t: 0, dur: dur ?? 700 + Math.min(1700, far * 0.42), done };
    this.wake();
  }

  // ---------- экскурсия ----------

  get isTouring() { return this.touring; }

  startTour() {
    this.stopTour();
    if (!this.pictures.length) return;
    this.touring = true;
    const list = [...this.pictures].sort((a, b) => a.hall - b.hall || a.index - b.index);
    // продолжаем с того места, где стоит зритель; из конца галереи начинаем сначала
    const left = this.pose.x - this.W * 0.5;
    let i = Math.max(0, list.findIndex((p) => p.x > left));
    if (this.pose.x > this.total - this.W * 0.75) i = 0;
    const visit = () => {
      const p = list[i++];
      if (!p) { this.stopTour(); this.goHall(-1); return; }
      const hall = this.halls[p.hall];
      this.onTour(`${hall.title}, фото ${p.index + 1} из ${hall.photos.length}`);
      const free = this.H - this.hud;
      const s = clamp(Math.min((free * 0.84) / p.h, (this.W * 0.92) / p.w), 1, 1.5);
      const eye = this.H * EYE;
      this.flyTo({ x: p.x, y: (free * 0.53 - eye) / s - p.y + eye, z: LENS * (1 - 1 / s) }, () => {
        this.timer = window.setTimeout(visit, HOLD);
      }, i === 1 ? undefined : 1500);
    };
    visit();
  }

  stopTour() {
    if (!this.touring) return;
    this.touring = false;
    clearTimeout(this.timer);
    this.flight = null;
    this.target = this.bound(this.pose.x);
    this.onTour('');
    this.wake();
  }

  setNight(on: boolean) {
    this.night = on;
    this.wake();
  }

  // ---------- связь с просмотром ----------

  /** Снимок на стене, из которого вырастает большое фото. */
  thumb(hall: string, i: number): HTMLElement | undefined {
    return this.pictures.find((p) => this.halls[p.hall].id === hall && p.index === i)?.img;
  }

  /** Пока листают большое фото, галерея под ним переходит к тому же снимку. */
  follow(hall: string, i: number) {
    const p = this.pictures.find((q) => this.halls[q.hall].id === hall && q.index === i);
    if (!p) return;
    this.stopTour();
    const off = p.x - this.pose.x;
    if (Math.abs(off) < this.W / 2 - p.w / 2) return; // уже на виду, сдвигать незачем
    this.flight = null;
    this.glide = 0;
    this.pose = { x: this.bound(p.x), y: 0, z: 0 };
    this.target = this.pose.x;
    this.render();
  }

  // ---------- кадр ----------

  /** Занавес открывается: зритель подходит к стене, лампы загораются по очереди. */
  enter() {
    this.open = true;
    if (!calm.matches) {
      this.pose.z = -340;
      this.flyTo({ x: this.pose.x, y: 0, z: 0 }, undefined, 2400);
    }
    this.wake();
  }

  pause() {
    this.stopTour();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Кадры считаем, только пока что-то движется: стоящая галерея не тратит батарею. */
  wake() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frameStep);
  }

  private frameStep = (now: number) => {
    const real = now - this.last;
    const dt = clamp(real / 1000, 0.001, 0.04);
    this.last = now;
    const p = this.pose;
    const before = p.x;
    let done: (() => void) | undefined;

    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + Math.min(real, 100) / f.dur);
      const k = ease(f.t);
      p.x = f.from.x + (f.to.x - f.from.x) * k;
      p.y = f.from.y + (f.to.y - f.from.y) * k;
      p.z = f.from.z + (f.to.z - f.from.z) * k;
      if (f.t === 1) { done = f.done; this.flight = null; }
    } else if (!this.touring) {
      if (Math.abs(this.glide) > 12) {
        this.target = this.bound(this.target + this.glide * dt);
        this.glide *= Math.exp(-dt * 2.4);
      } else this.glide = 0;
      const tight = calm.matches ? 60 : this.dragging || this.glide ? 22 : 7;
      p.x += (this.target - p.x) * (1 - Math.exp(-dt * tight));
      const rest = Math.exp(-dt * 5);
      p.y *= rest;
      p.z *= rest;
    }

    const vel = (p.x - before) / dt;
    const pull = clamp((vel - this.vel) / dt, -14000, 14000);
    this.vel += (vel - this.vel) * (1 - Math.exp(-dt * 10));
    let sway = 0;
    if (!calm.matches) {
      for (const s of this.swing) {
        s.v += (-s.k * s.a - 1.5 * s.v + pull * 0.0032) * dt;
        s.a = clamp(s.a + s.v * dt, -3.2, 3.2);
        sway = Math.max(sway, Math.abs(s.a), Math.abs(s.v) * 0.2);
      }
    }
    const l = this.light;
    const soft = 1 - Math.exp(-dt * 9);
    l.x += (l.tx - l.x) * soft;
    l.y += (l.ty - l.y) * soft;

    this.render();
    const busy = this.flight || this.dragging || this.glide || Math.abs(this.target - p.x) > 0.3 && !this.touring
      || Math.abs(this.vel) > 2 || sway > 0.02 || (!this.touring && Math.abs(p.z) + Math.abs(p.y) > 0.5)
      || (this.night && Math.hypot(l.tx - l.x, l.ty - l.y) > 0.5) || done;
    this.raf = busy ? requestAnimationFrame(this.frameStep) : 0;
    done?.();
  };

  private render() {
    const { x, y, z } = this.pose;
    const W = this.W;
    const tilt = calm.matches ? 0 : clamp(this.vel * 0.0016, -4.5, 4.5);
    this.cam.style.transform = `translate3d(0,${y.toFixed(2)}px,${z.toFixed(2)}px) rotateY(${tilt.toFixed(3)}deg)`;
    this.track.style.transform = `translate3d(${(W / 2 - x).toFixed(2)}px,0,0)`;
    this.planks.style.transform = `translate3d(${(-(((x % TILE) + TILE) % TILE)).toFixed(2)}px,0,0)`;
    this.candle.style.transform = `translate3d(${this.light.x.toFixed(1)}px,${this.light.y.toFixed(1)}px,0)`;

    const reach = W * 1.3 + 400;
    let hall = 0;
    this.rooms.forEach((r, i) => {
      const near = r.to > x - reach && r.from < x + reach;
      if (near !== r.hung) { r.hung = near; r.node.style.display = near ? '' : 'none'; }
      if (r.from <= x - W * 0.1) hall = i;
    });
    if (x >= this.bound(this.total) - 2 && this.rooms.length > 1) hall = Math.max(hall, this.rooms.length - 2);

    for (const p of this.pictures) {
      const off = Math.abs(p.x - x);
      if (off < reach && !p.img.src) {
        p.img.onload = () => p.node.classList.add('ready');
        p.img.src = media(p.h * devicePixelRatio > 620 ? p.photo.l : p.photo.s);
      }
      if (off > reach) continue;
      const lit = this.open && off < W * (p.lit ? 0.62 : 0.5);
      if (lit !== p.lit) {
        p.lit = lit;
        // при входе лампы щёлкают по очереди слева направо
        p.node.style.setProperty('--wait', `${lit && this.flight ? Math.round(clamp((p.x - x + W / 2) / W, 0, 1) * 700) : 0}ms`);
        p.node.classList.toggle('lit', lit);
        if (lit) p.node.classList.add('seen'); // проявленный снимок обратно не бледнеет
      }
      const a = this.swing[p.index % 2].a * p.heft;
      p.node.style.rotate = Math.abs(a) > 0.01 ? `${a.toFixed(3)}deg` : '';
    }

    const at = Math.min(hall, this.halls.length - 1);
    if (at !== this.active) {
      this.active = at;
      this.gloss.style.setProperty('--tint', this.halls[at].wall);
      this.onHall(at);
    }
    const half = W / 2;
    this.onProgress(this.total > W ? clamp((x - half) / (this.total - W), 0, 1) : 1);
  }

}
