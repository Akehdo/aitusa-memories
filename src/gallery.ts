import * as THREE from 'three';
import { type Hall, about, calm, count, media, shots } from './data';
import { BACK, type Hung, Palace, type PhotoMesh, type Plan, WALL, hang } from './palace';

const EYE = 1.68; // высота глаз
const TURN_IN = 3.1; // за сколько метров до арки взгляд поворачивается вперёд
const TURN_OUT = 2.9; // и за сколько после неё возвращается к стене
const START = -5.4; // откуда зритель идёт к дверям
const HOLD = 3600; // сколько экскурсия стоит у одной картины, мс
const FRICTION = 2; // как быстро гаснет разбег после броска, 1/с
const LANES = 5; // сколько снимков качаем одновременно, ближние первыми
const FAR = 45; // дальше этого не идём пешком через все залы, а переносимся
const NEAR = matchMedia('(pointer: coarse)').matches ? 15 : 24; // дальше этого снимки выгружаются из памяти

/** Где стоит зритель: x вдоль залов, z от стены, y высота глаз, c высота центра кадра. */
interface Pose { x: number; y: number; z: number; c: number }
interface Picture extends Hung { mesh: PhotoMesh | null; state: 'idle' | 'loading' | 'ready'; big: boolean; job?: Promise<void> }
export interface Frame { x: number; y: number; width: number; height: number }

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const smooth = (a: number, b: number, n: number) => { const t = clamp((n - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class Gallery {
  onHall: (index: number) => void = () => {};
  onProgress: (share: number) => void = () => {};
  /** Подпись экскурсии; пустая строка, когда она закончилась. */
  onTour: (text: string) => void = () => {};
  onMove: () => void = () => {};
  /** Границы залов на полосе прогресса, доли от 0 до 1. */
  marks: number[] = [];

  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(46, 1, 0.1, 90);
  private under = new THREE.PerspectiveCamera(46, 1, 0.1, 60); // смотрит из-под пола: отражение в паркете
  private pool: THREE.WebGLRenderTarget;
  private plan!: Plan;
  private palace!: Palace;
  private pictures: Picture[] = [];
  private tall = false;
  private W = 0;
  private H = 0;
  private view = { h: 4.4, w: 6, dist: 5, c: 1.72, z: 0 };
  private pose: Pose = { x: START, y: EYE, z: 0, c: 1.72 };
  private target = 0;
  private stops: number[] = []; // напротив чего встают: картины и вывески
  private coast: { to: number; k: number } | null = null; // разбег после броска
  private seekAt = 0;
  private vel = 0;
  private flight: { from: Pose; to: Pose; t: number; dur: number; done?: () => void } | null = null;
  private door = 0;
  private opened = false;
  private entering = false;
  private night = 0;
  private wantNight = 0;
  private pointer = new THREE.Vector2(0.15, 0);
  private look = new THREE.Vector2();
  private dragging = false;
  private moved = false;
  private touring = false;
  private timer = 0;
  private raf = 0;
  private last = 0;
  private clock = 0;
  private restAt = 0;
  private active = -1;
  private slow = 0;
  private ratio: number;
  private mirrored = false; // отражения включаются, когда для них готовы шейдеры
  private weak = false;
  private shine = 0;
  private ready = false; // можно рисовать
  private warming = false;
  private resized = false;
  private warmed: Promise<void> = Promise.resolve();
  private crew: { room: number; work: ReturnType<Palace['raise']> } | null = null;
  private ray = new THREE.Raycaster();
  private light = matchMedia('(pointer: coarse)').matches;
  private sway = this.light ? 0.03 : 0.16; // поворот взгляда на ходу; на телефоне он уводил бы картину из-под пальца

  constructor(private canvas: HTMLCanvasElement, private halls: Hall[], private unique: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.ratio = Math.min(devicePixelRatio, this.light ? 1.75 : 2);
    this.pool = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.resize();
    new ResizeObserver(() => { this.resize(); this.wake(); }).observe(canvas);
    this.bind();
  }

  // ---------- размер и развеска ----------

  private resize() {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (!W || !H || (W === this.W && H === this.H)) return;
    if (this.warming) { this.resized = true; return; } // пересоберём, когда закончится подготовка
    this.W = W;
    this.H = H;
    const a = W / H;
    const tall = a < 0.82;
    // на телефоне держим ширину стены, на компьютере высоту
    const v = tall ? { w: 2.72, h: clamp(2.72 / a, 4.75, 6.3), dist: 5.5, z: 0.5, c: 2.05 } : { h: Math.max(4.45, 3.6 / a), w: 0, dist: 5, z: 0, c: 1.86 };
    v.w = v.h * a;
    this.view = v;
    this.camera.aspect = a;
    this.camera.fov = (Math.atan(v.h / 2 / v.dist) * 360) / Math.PI;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(W, H, false);
    const k = this.light ? 0.4 : 0.5;
    this.pool.setSize(Math.round(W * k), Math.round(H * k));
    if (!this.plan || tall !== this.tall) {
      this.tall = tall;
      this.build();
    }
    const p = this.pose;
    p.z = v.z;
    p.c = v.c;
    p.x = this.opened ? this.bound(p.x) : p.x;
    this.target = p.x;
    this.marks = this.plan.rooms.slice(1, -1).map((r) => (r.x0 - WALL / 2 - this.first) / (this.plan.end - this.first));
  }

  private build() {
    const at = this.plan && this.opened ? (this.pose.x - this.first) / (this.plan.end - this.first) : 0;
    // после поворота экрана зритель остаётся у того же снимка или у той же вывески
    const room = this.plan && this.opened ? this.roomAt(this.pose.x) : -1;
    const stops = () => (this.halls[room] ? [this.plan.rooms[room].sign.x, ...this.plan.pictures.filter((p) => p.hall === room).map((p) => p.x)] : []);
    const off = stops().map((x) => Math.abs(x - this.pose.x));
    const stop = off.indexOf(Math.min(...off));
    this.stopTour();
    this.flight = null;
    if (this.palace) this.dispose();
    const events = this.halls.filter((h) => h.date).length;
    this.plan = hang(this.halls, this.tall, {
      title: 'AITUSA Memories',
      note: `Галерея студенческого правительства. ${count(events, 'событие', 'события', 'событий')}, ${shots(this.unique)}`,
    }, this.halls.map(about));
    this.palace = new Palace(this.plan, this.renderer, this.light);
    this.pictures = this.plan.pictures.map((p) => ({ ...p, mesh: null, state: 'idle', big: false }));
    this.stops = [...new Set([...this.pictures.map((p) => p.x), ...this.plan.rooms.map((r) => r.sign.x)])].map((x) => this.bound(x)).sort((a, b) => a - b);
    this.crew = null;
    this.palace.doors(this.door);
    if (this.opened) this.pose.x = stops()[stop] ?? lerp(this.first, this.plan.end, at);
    this.active = -1;
    this.finish(this.roomAt(this.pose.x));
    this.stock(Math.max(this.pose.x, this.first));
    this.warmed = this.warm();
  }

  /** Шейдеры компилируются в фоне: страница не замирает, а первый кадр выходит сразу готовым. */
  private async warm() {
    const { palace, renderer } = this;
    this.ready = this.mirrored = false;
    this.shine = 0;
    this.warming = true;
    await renderer.compileAsync(palace.scene, this.camera);
    this.ready = true;
    this.wake();
    void this.polish();
  }

  /** Отражения в паркете рисуются отдельным набором шейдеров, их ждать не нужно. */
  private async polish() {
    const { palace, renderer } = this;
    if (!this.weak) {
      palace.scene.remove(palace.floor);
      renderer.setRenderTarget(this.pool);
      const done = renderer.compileAsync(palace.scene, this.under);
      renderer.setRenderTarget(null);
      palace.scene.add(palace.floor);
      await done;
      this.mirrored = true;
    }
    this.warming = false;
    if (this.resized) { this.resized = false; this.resize(); }
    this.wake();
  }

  // ---------- залы строятся вокруг зрителя ----------

  private roomAt(x: number) {
    let i = 0;
    this.plan.rooms.forEach((r, j) => { if (x > r.x0 - WALL / 2) i = j; });
    return i;
  }

  /** Достраивает зал сразу, если зритель уже там. */
  private finish(room: number) {
    if (room < 0 || room >= this.plan.rooms.length || this.palace.has(room)) return;
    if (this.crew?.room !== room) this.crew = { room, work: this.palace.raise(room) };
    while (!this.advanceCrew());
  }

  private advanceCrew() {
    const { room, work } = this.crew!;
    const r = work.next();
    if (!r.done) return false;
    this.pictures.filter((p) => p.hall === room).forEach((p, i) => { p.mesh = r.value[i]; });
    this.crew = null;
    return true;
  }

  private staff(x: number, turn: number) {
    const here = this.roomAt(x);
    this.finish(here);
    if (turn > 0 && x > this.plan.rooms[here].x1 - TURN_IN - WALL) this.finish(here + 1);
    const has = (i: number) => i < 0 || i >= this.plan.rooms.length || this.palace.has(i);
    const next = [here + 1, here - 1, here + 2].find((i) => !has(i));
    if (next !== undefined) {
      if (!this.crew) this.crew = { room: next, work: this.palace.raise(next) };
      const end = performance.now() + 4;
      while (performance.now() < end && !this.advanceCrew());
      return;
    }
    const old = this.palace.built.find((i) => i < here - 2 || i > here + 3);
    if (old === undefined) return;
    for (const p of this.pictures) if (p.hall === old) { this.unload(p); p.mesh = null; }
    this.palace.raze(old);
  }

  private dispose() {
    this.palace.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const x of m.material ? [m.material].flat() : []) x.dispose();
    });
    for (const p of this.pictures) this.unload(p);
  }

  private get first() { return this.plan.rooms[0].sign.x; }
  private bound(x: number) { return clamp(x, this.first, this.plan.end); }

  // ---------- управление ----------

  private bind() {
    const c = this.canvas;
    c.addEventListener('wheel', (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      this.push(clamp(e.deltaMode === 1 ? d * 32 : d, -260, 260) * 1.5);
    }, { passive: false });

    let drag: { id: number; x: number; y: number; axis: 'x' | 'y' | null; speed: number; at: number; from: number; start: number; boost: number } | null = null;
    c.addEventListener('pointerdown', (e) => {
      this.aim(e);
      if (drag || e.button) return;
      const boost = this.coast ? ((this.coast.to - this.target) * this.coast.k * this.W) / this.view.w : 0;
      this.moved = Math.abs(boost) > 80; // касание останавливает разбег, а не открывает снимок
      this.coast = null;
      if (!this.flight) this.target = this.pose.x;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null, speed: 0, at: e.timeStamp, from: e.timeStamp, start: this.target, boost };
    });
    c.addEventListener('pointermove', (e) => {
      this.aim(e);
      if (!drag) { c.style.cursor = this.pick() ? 'pointer' : ''; return; }
      if (e.pointerId !== drag.id) return;
      const dx = drag.x - e.clientX, dy = drag.y - e.clientY;
      if (!drag.axis) {
        if (Math.hypot(dx, dy) < 8) return;
        // идут и свайпом вбок, и привычным свайпом вверх; ось выбираем один раз
        drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        c.setPointerCapture(e.pointerId);
        this.dragging = this.moved = true;
      }
      const step = drag.axis === 'x' ? dx : dy * 1.2;
      const dt = Math.max(1, e.timeStamp - drag.at) / 1000;
      drag.speed += (step / dt - drag.speed) * Math.min(1, dt * 25);
      Object.assign(drag, { x: e.clientX, y: e.clientY, at: e.timeStamp });
      this.push(step);
    });
    const release = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      this.dragging = false;
      if (d.axis || this.moved) {
        let v = d.axis && e.timeStamp - d.at < 90 ? clamp(d.speed, -4500, 4500) : 0;
        // несколько быстрых свайпов подряд разгоняют, как в обычной ленте
        if (v * d.boost > 0 && e.timeStamp - d.from < 350) v = clamp(v + d.boost, -14000, 14000);
        this.land(v, this.target - d.start);
      } else if (e.type === 'pointerup' && this.opened) {
        const p = this.pick();
        if (p) location.hash = `/h/${this.halls[p.hall].id}/${p.index + 1}`;
      }
      this.wake();
    };
    c.addEventListener('pointerup', release);
    c.addEventListener('pointercancel', release);
  }

  private aim(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    this.wake();
  }

  private pick(): Picture | null {
    if (this.entering) return null;
    this.ray.setFromCamera(this.pointer, this.camera);
    // картина откликается вся, вместе с рамой
    const { origin: o, direction: d } = this.ray.ray;
    const t = (BACK + 0.05 - o.z) / d.z;
    if (t < 0 || t > 14) return null;
    const x = o.x + d.x * t, y = o.y + d.y * t;
    return this.pictures.find((p) => Math.abs(x - p.x) < p.w / 2 && Math.abs(y - p.y) < p.h / 2) ?? null;
  }

  private nearest(x: number) { return this.stops.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)); }

  /** Палец отпустили, скорость в пикселях в секунду. На телефоне разбег кончается ровно напротив картины. */
  private land(speed: number, pulled: number) {
    if (!this.opened) return;
    const v = (speed * this.view.w) / this.W, from = this.target;
    let to = this.bound(from + v / FRICTION);
    if (this.tall) {
      // протянули хотя бы на четверть экрана: идём дальше, а не назад
      to = this.nearest(to + (Math.abs(pulled) > this.view.w * 0.25 ? Math.sign(pulled) * this.view.w * 0.25 : 0));
      // даже короткий бросок ведёт к следующей картине, а не возвращает к прежней
      if (Math.abs(speed) > 220 && (to - from) * v <= 0)
        to = (v > 0 ? this.stops.find((x) => x > from + 0.05) : this.stops.filter((x) => x < from - 0.05).at(-1)) ?? to;
    }
    const way = to - from;
    if (Math.abs(way) < 0.002) return;
    this.coast = { to, k: clamp(v / way, Math.abs(way) < 4 && this.tall ? 3.4 : FRICTION * 0.8, 8) };
  }

  /** Перемотка за полосу залов: доля пути от 0 до 1. Возвращает подпись места. */
  seek(share: number): string {
    if (!this.opened) return '';
    this.settle();
    this.stopTour();
    this.flight = this.coast = null;
    const x = this.nearest(lerp(this.first, this.plan.end, clamp(share, 0, 1)));
    // через арки не идём: взгляд бы метался между стеной и проходом
    if (this.roomAt(x) !== this.roomAt(this.pose.x) || Math.abs(x - this.pose.x) > 12) this.pose = { x, y: EYE, z: this.view.z, c: this.view.c };
    if (x !== this.target) this.seekAt = performance.now();
    this.target = x;
    this.onMove();
    this.wake();
    const p = this.pictures.find((q) => this.bound(q.x) === x);
    const h = this.halls[this.roomAt(x)];
    return p ? `${h.label}, фото ${p.index + 1} из ${h.photos.length}` : h?.label ?? '';
  }

  /** Сдвиг в пикселях экрана. В арках шаг длиннее, чтобы не застревать между залами. */
  push(px: number) {
    if (!this.opened) return;
    this.settle();
    this.stopTour();
    if (this.flight) { this.flight = null; this.target = this.pose.x; }
    this.coast = null;
    this.advance(px);
    this.onMove();
    this.wake();
  }

  private advance(px: number) {
    const m = (px * this.view.w) / this.W;
    this.target = this.bound(this.target + m * (1 + 0.9 * this.turn(this.target)));
  }

  step(dir: 1 | -1) {
    if (!this.opened) return;
    this.settle();
    this.stopTour();
    const here = this.target;
    const next = dir > 0 ? this.stops.find((x) => x > here + 0.3) : this.stops.filter((x) => x < here - 0.3).at(-1);
    if (next !== undefined) this.flyTo({ x: next });
    this.onMove();
  }

  goHall(i: number) {
    this.settle();
    this.stopTour();
    this.flyTo({ x: this.plan.rooms.at(i)!.sign.x });
  }

  /** Картина в фокусе с клавиатуры выходит на середину. */
  show(hall: number, index: number) {
    const p = this.pictures.find((q) => q.hall === hall && q.index === index);
    if (!p || !this.opened) return;
    this.settle();
    this.stopTour();
    this.flyTo({ x: p.x });
  }

  private flyTo(to: Partial<Pose>, done?: () => void, dur?: number) {
    const end: Pose = { x: this.pose.x, y: EYE, z: this.view.z, c: this.view.c, ...to };
    this.coast = null;
    this.target = end.x;
    if (calm.matches) {
      this.pose = end;
      this.flight = null;
      this.wake();
      done?.();
      return;
    }
    const far = Math.abs(end.x - this.pose.x);
    const go = (d: number) => { this.flight = { from: { ...this.pose }, to: end, t: 0, dur: d, done }; };
    if (far > FAR) {
      // далеко: гасим сцену и открываем её уже у цели
      this.canvas.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], 1000);
      this.flight = { from: { ...this.pose }, to: { ...this.pose }, t: 0, dur: 420, done: () => {
        this.pose = { ...end, x: this.bound(end.x - Math.sign(end.x - this.pose.x) * 2.4) };
        go(1500);
      } };
    } else go(dur ?? 900 + Math.min(3600, far * 130));
    this.wake();
  }

  // ---------- вход ----------

  /** Ждём снимки у входа, чтобы за дверями сразу было на что смотреть. */
  async prepare() {
    await this.warmed;
    const first = this.pictures.filter((p) => p.hall === 0).slice(0, 3);
    await Promise.race([Promise.all(first.map((p) => this.load(p))), new Promise((r) => setTimeout(r, 1200))]);
  }

  /** Двери распахиваются, зритель входит и поворачивается к первой стене. */
  enter(still: boolean) {
    this.opened = true;
    if (still || calm.matches) {
      this.door = 1;
      this.palace.doors(1);
      this.pose = { x: this.first, y: EYE, z: this.view.z, c: this.view.c };
      this.target = this.first;
      this.wake();
      return;
    }
    this.entering = true;
    this.pose.x = START;
    this.flyTo({ x: this.first }, () => { this.entering = false; }, 4600);
  }

  /** Зритель начал листать, не дождавшись конца входа. */
  private settle() {
    if (!this.entering) return;
    this.entering = false;
    this.door = 1;
    this.palace.doors(1);
    this.pose.x = Math.max(this.pose.x, this.first - 3);
    this.flight = null;
    this.target = this.first;
  }

  // ---------- экскурсия ----------

  get isTouring() { return this.touring; }

  startTour() {
    this.settle();
    this.stopTour();
    this.touring = true;
    const list = [...this.pictures].sort((a, b) => a.hall - b.hall || a.index - b.index);
    // продолжаем оттуда, где стоит зритель; из конца галереи начинаем сначала
    let i = this.pose.x > this.plan.rooms.at(-1)!.x0 ? 0 : Math.max(0, list.findIndex((p) => p.x > this.pose.x - this.view.w * 0.3));
    let first = true;
    const visit = () => {
      const p = list[i++];
      if (!p) { this.stopTour(); this.goHall(-1); return; }
      const h = this.halls[p.hall];
      void this.load(p, true);
      this.onTour(`${h.label}, фото ${p.index + 1} из ${h.photos.length}`);
      // подходим так, чтобы картина заняла две трети кадра
      const d = clamp(Math.max(p.h / (this.view.h * 0.74), p.w / (this.view.w * 0.9)) * this.view.dist, 1.9, this.view.dist);
      const drop = (this.view.h * d) / this.view.dist * 0.03;
      this.flyTo({ x: p.x, y: lerp(EYE, p.y, 0.7), z: BACK + d, c: p.y - drop }, () => { this.timer = window.setTimeout(visit, HOLD); }, first ? undefined : this.flightTime(p.x));
      first = false;
    };
    visit();
  }

  private flightTime(x: number) { return 1500 + Math.min(3600, Math.max(0, Math.abs(x - this.pose.x) - 3) * 320); }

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
    this.wantNight = on ? 1 : 0;
    if (calm.matches) this.night = this.wantNight;
    this.wake();
  }

  // ---------- связь с просмотром ----------

  /** Где на экране висит снимок: из этого места вырастает большое фото. */
  frame(hall: string, i: number): Frame | null {
    const p = this.pictures.find((q) => this.halls[q.hall].id === hall && q.index === i);
    if (!p) return null;
    const m = p.mesh;
    if (!m) return null;
    const g = m.geometry.parameters;
    const r = this.canvas.getBoundingClientRect();
    const at = (sx: number, sy: number) => {
      const v = new THREE.Vector3(m.position.x + (sx * g.width) / 2, m.position.y + (sy * g.height) / 2, m.position.z).project(this.camera);
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height, v.z];
    };
    const [x, y, z] = at(-1, 1), [x2, y2, z2] = at(1, -1);
    return z < 1 && z2 < 1 && x2 > x ? { x, y, width: x2 - x, height: y2 - y } : null;
  }

  /** Пока листают большое фото, галерея под ним переходит к тому же снимку. */
  follow(hall: string, i: number) {
    const p = this.pictures.find((q) => this.halls[q.hall].id === hall && q.index === i);
    if (!p) return;
    this.settle();
    this.stopTour();
    if (Math.abs(p.x - this.pose.x) < (this.view.w - p.w) / 2 && this.turn(this.pose.x) < 0.05) return;
    this.flight = this.coast = null;
    this.pose = { x: this.bound(p.x), y: EYE, z: this.view.z, c: this.view.c };
    this.target = this.pose.x;
    this.draw(0);
  }

  // ---------- снимки ----------

  /** Сначала лёгкий файл, крупный только для close: зритель стоит у большой картины. */
  private load(p: Picture, close = false) {
    if (p.state === 'idle' || (p.state === 'ready' && close && !p.big)) p.job = this.fetchPhoto(p, close);
    return p.job;
  }

  private async fetchPhoto(p: Picture, big: boolean) {
    p.state = 'loading';
    const photo = this.halls[p.hall].photos[p.index];
    try {
      const r = await fetch(media(big ? photo.l : photo.s));
      if (!r.ok) throw new Error(String(r.status));
      const image = await createImageBitmap(await r.blob()); // распаковка идёт не в главном потоке
      const u = p.mesh?.material.uniforms;
      if (!u) { image.close(); p.state = 'idle'; return; } // зал успели разобрать
      const t = new THREE.Texture(image);
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.needsUpdate = true;
      t.addEventListener('dispose', () => image.close());
      (u.uMap.value as THREE.Texture | null)?.dispose();
      u.uMap.value = t;
      p.big = big;
      p.state = 'ready';
      this.wake();
    } catch {
      // сеть моргнула: рама пока пустая, через несколько секунд попробуем снова
      setTimeout(() => { if (p.state === 'loading') p.state = p.mesh?.material.uniforms.uMap.value ? 'ready' : 'idle'; }, 5000);
    }
  }

  /** Очередь снимков вокруг точки x: ближние раньше, дальние выгружаются. */
  private stock(x: number) {
    let free = LANES;
    const wait: Picture[] = [];
    for (const p of this.pictures) {
      const off = Math.abs(p.x - x);
      if (p.state === 'loading') free--;
      else if (p.state === 'idle' && p.mesh && off < NEAR) wait.push(p);
      else if (p.state === 'ready' && off > NEAR + 8 && Math.abs(p.x - this.pose.x) > NEAR + 8) this.unload(p);
    }
    if (free <= 0) return;
    if (wait.length) {
      wait.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
      for (const p of wait.slice(0, free)) void this.load(p);
    } else if (!this.flight && Math.abs(this.vel) < 0.2) {
      // остановились, соседние снимки на месте: меняем крупные картины в кадре на чёткий файл
      const soft = this.pictures.find((p) => p.state === 'ready' && !p.big && Math.abs(p.x - x) < this.view.w / 2 && (p.h / this.view.h) * this.H * this.ratio > 760);
      if (soft) void this.load(soft, true);
    }
  }

  private unload(p: Picture) {
    const u = p.mesh?.material.uniforms;
    if (u) {
      (u.uMap.value as THREE.Texture | null)?.dispose();
      u.uMap.value = null;
      u.uReady.value = 0;
    }
    p.state = 'idle';
    p.big = false;
  }

  // ---------- кадр ----------

  /** 0: смотрим на стену с картинами, 1: вперёд, сквозь арку. */
  private turn(x: number) {
    if (x < 0) return 1;
    let w = 1 - smooth(0.6, Math.max(TURN_OUT, this.first - 0.2), x);
    for (const r of this.plan.rooms.slice(1)) {
      const d = x - (r.x0 - WALL / 2);
      w = Math.max(w, d < 0 ? smooth(-TURN_IN, -0.7, d) : 1 - smooth(0.5, TURN_OUT, d));
    }
    return w;
  }

  pause() {
    this.stopTour();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  wake() {
    this.restAt = performance.now() + 9000; // пылинки ещё немного летают и после остановки
    if (this.raf || !this.ready) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    const real = now - this.last;
    const dt = clamp(real / 1000, 0.001, 0.05);
    this.last = now;
    this.clock += dt;
    const p = this.pose, was = p.x;
    let done: (() => void) | undefined;
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + Math.min(real, 100) / f.dur);
      const k = this.entering ? smooth(0.1, 1, f.t) : ease(f.t);
      for (const a of ['x', 'y', 'z', 'c'] as const) p[a] = lerp(f.from[a], f.to[a], k);
      if (this.entering) {
        this.door = smooth(0, 0.42, f.t);
        this.palace.doors(this.door);
      }
      if (f.t === 1) { done = f.done; this.flight = null; }
    } else if (!this.touring) {
      const c = this.coast;
      if (c) {
        this.target = lerp(c.to, this.target, Math.exp(-dt * c.k));
        if (Math.abs(c.to - this.target) < 0.002) { this.target = c.to; this.coast = null; }
      }
      // под пальцем картина не должна отставать
      const grip = calm.matches ? 60 : this.light && (this.dragging || c) ? 45 : this.dragging || c || now - this.seekAt < 500 ? 16 : 5;
      p.x += (this.target - p.x) * (1 - Math.exp(-dt * grip));
      const back = 1 - Math.exp(-dt * 4);
      p.y += (EYE - p.y) * back;
      p.z += (this.view.z - p.z) * back;
      p.c += (this.view.c - p.c) * back;
    }
    this.vel += ((p.x - was) / dt - this.vel) * (1 - Math.exp(-dt * 6));
    this.night += (this.wantNight - this.night) * (1 - Math.exp(-dt * 2.6));
    if (Math.abs(this.wantNight - this.night) < 0.002) this.night = this.wantNight;
    this.look.lerp(calm.matches || this.light ? zero : this.pointer, 1 - Math.exp(-dt * 3));
    this.draw(dt);
    this.tune(real);

    const busy = this.flight || this.dragging || this.coast || this.touring || this.night !== this.wantNight || this.night > 0
      || (this.opened && Math.abs(this.target - p.x) > 0.002) || now < this.restAt;
    this.raf = busy && !(calm.matches && now > this.restAt - 7000) ? requestAnimationFrame(this.tick) : 0;
    done?.();
  };

  private draw(dt: number) {
    if (!this.ready) return;
    const { x, y, z, c } = this.pose;
    const cam = this.camera;
    const turn = this.turn(x);
    cam.position.set(x + this.look.x * 0.12, y + this.look.y * 0.05, z);
    cam.rotation.set(0, -(turn * Math.PI) / 2 - this.look.x * 0.045 - (1 - turn) * (calm.matches ? 0 : clamp(this.vel * 0.028, -this.sway, this.sway)), 0);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    // сдвиг кадра вместо наклона камеры: вертикали остаются прямыми, как на архитектурной съёмке
    const e = cam.projectionMatrix.elements;
    e[9] = e[5] * ((c - y) / Math.max(1, z - BACK)) * (1 - turn * 0.6);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    // свеча стоит между зрителем и стеной, там, куда показывает курсор
    if (this.night > 0) {
      this.ray.setFromCamera(this.pointer, cam);
      const d = this.ray.ray.direction;
      const far = d.z < -0.25 ? (BACK + 0.75 - z) / d.z : 3;
      const spot = this.ray.ray.at(Math.min(far, 6), tmp);
      spot.y = clamp(spot.y, 0.3, 4.4);
      this.palace.shared.uCandle.value.lerp(spot, dt ? 1 - Math.exp(-dt * 7) : 1);
    }

    this.staff(x, turn);
    // в полёте и на быстром разбеге качаем снимки там, где остановимся, а не всё по дороге
    const ahead = this.flight?.to.x ?? (this.coast && Math.abs(this.vel) > 9 ? this.coast.to : x);
    if (performance.now() - this.seekAt > 90) this.stock(Math.max(ahead, this.first));
    for (const p of this.pictures) {
      if (!p.mesh) continue;
      const off = Math.abs(p.x - x);
      const u = p.mesh.material.uniforms;
      if (p.state === 'ready') u.uReady.value = Math.min(1, u.uReady.value + dt * 1.6 + (dt ? 0 : 1));
      // картина светлеет, когда к ней подходят
      const want = off < this.view.w * 0.5 + 0.7 ? 1 : 0.35;
      u.uLit.value += (want - u.uLit.value) * (dt ? 1 - Math.exp(-dt * 2.6) : 1);
    }

    // карта теней одна на оба прохода и рисуется, только когда что-то сдвинулось
    if (this.palace.update(x, this.clock, this.night, 14, turn)) this.renderer.shadowMap.needsUpdate = true;
    this.reflect();
    this.renderer.render(this.palace.scene, cam);

    const hall = Math.min(this.roomAt(x), this.halls.length - 1);
    if (hall !== this.active) { this.active = hall; this.onHall(hall); }
    this.onProgress(clamp((x - this.first) / (this.plan.end - this.first), 0, 1));
  }

  /** Второй взгляд на ту же сцену из-под пола: он и становится отражением в лаке. */
  private reflect() {
    const { mirror, floor, scene } = this.palace;
    mirror.uMirror.value = this.pool.texture;
    const on = this.mirrored && !this.weak;
    this.shine = on ? Math.min(1, this.shine + 0.03) : 0;
    mirror.uShine.value = this.shine;
    if (!on) return;
    const cam = this.camera, low = this.under;
    low.position.set(cam.position.x, -cam.position.y, cam.position.z);
    low.up.set(0, -1, 0);
    cam.getWorldDirection(tmp);
    low.lookAt(tmp.multiplyScalar(5).add(low.position));
    low.updateMatrixWorld();
    low.projectionMatrix.copy(cam.projectionMatrix);
    low.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    mirror.uMirrorMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(low.projectionMatrix).multiply(low.matrixWorldInverse);
    floor.visible = false;
    this.renderer.setRenderTarget(this.pool);
    this.renderer.render(scene, low);
    this.renderer.setRenderTarget(null);
    floor.visible = true;
  }

  /** Слабое устройство: сначала снижаем чёткость, потом убираем отражения. */
  private tune(ms: number) {
    if (document.hidden || ms > 250) return;
    this.slow = clamp(this.slow + (ms > 27 ? 1 : -1.5), 0, 90);
    if (this.slow < 90) return;
    this.slow = 0;
    if (this.ratio > 1) {
      this.ratio = Math.max(1, this.ratio - 0.4);
      this.renderer.setPixelRatio(this.ratio);
      this.renderer.setSize(this.W, this.H, false);
    } else this.weak = true;
  }
}

const zero = new THREE.Vector2();
const tmp = new THREE.Vector3();
