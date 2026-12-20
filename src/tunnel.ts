import * as THREE from 'three';
import { type Event, type Photo, calm, media } from './data';

const FOV = 50;
const FOCUS = 7; // на каком расстоянии перед камерой событие считается текущим
const FAR_IN = 10; // ближе этого фото полностью проявлены
const FAR_OUT = 22; // дальше этого ничего не видно
const TITLE_AT = 9; // на каком расстоянии от названия останавливаемся при переходе
const HOME_HUE = 252;
const DRAG = 0.05; // сколько пролетаем за пиксель свайпа
const GLIDE_MAX = 42; // предел скорости по инерции: быстрее снимки не успевают загрузиться
const PER_EVENT = 16; // остальные фото есть на странице события

const vert = /* glsl */ `
  uniform float uBend; uniform float uHover;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    vec2 c = uv - .5;
    p.z -= dot(c, c) * uBend * 2.4;
    p.xy *= 1. + uHover * .07;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }`;
const frag = /* glsl */ `
  uniform sampler2D uMap; uniform float uAlpha; uniform float uBend;
  varying vec2 vUv;
  void main() {
    vec2 d = (vUv - .5) * uBend * .035;
    vec3 col = vec3(texture2D(uMap, vUv - d).r, texture2D(uMap, vUv).g, texture2D(uMap, vUv + d).b);
    gl_FragColor = vec4(col, uAlpha);
  }`;

interface Base { d: number; w: number; h: number }
interface PhotoSlot extends Base {
  x: number; y: number;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  ready: number; hover: number;
  src: Photo; ev: number; index: number; state: 'idle' | 'loading' | 'done';
}
interface TitleSlot extends Base { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> }
interface Segment { ev: number; start: number; end: number; title: number; hue: number }

const mod = (n: number, m: number) => ((n % m) + m) % m;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const smooth = (a: number, b: number, n: number) => {
  const t = clamp((n - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export class Tunnel {
  onSegment: (ev: number) => void = () => {};
  onPick: (ev: number, index: number) => void = () => {};

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  private photos: PhotoSlot[] = [];
  private titles: TitleSlot[] = [];
  private segments: Segment[] = [];
  private total = 0;
  private cur = -TITLE_AT;
  private target = -TITLE_AT;
  private vel = 0;
  private glide = 0;
  private dragging = false;
  private flight: { from: number; to: number; t: number; dur: number } | null = null;
  private pointer = new THREE.Vector2(9, 9);
  private look = new THREE.Vector2();
  private hovered: PhotoSlot | null = null;
  private ray = new THREE.Raycaster();
  private running = false;
  private raf = 0;
  private last = 0;
  private idle = 0;
  private active = -2;
  private narrow = 1;
  private loader = new THREE.TextureLoader();
  private plane = new THREE.PlaneGeometry(1, 1, 20, 20);

  constructor(private canvas: HTMLCanvasElement, private events: Event[]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.build();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bind();
  }

  // ---------- раскладка ----------

  private addPhoto(ev: number, index: number, d: number) {
    const n = this.photos.length;
    const src = this.events[ev].photos[index];
    const mesh = new THREE.Mesh(this.plane, new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
      uniforms: { uMap: { value: null }, uAlpha: { value: 0 }, uBend: { value: 0 }, uHover: { value: 0 } },
    }));
    mesh.visible = false;
    this.scene.add(mesh);
    const area = 5.4 + ((n * 7) % 5) * 0.7;
    const ratio = clamp(src.w / src.h, 0.5, 2.2);
    // чередуем стороны, высоту разносим золотым сечением: центр остаётся свободен для названий
    this.photos.push({
      d, mesh, src, ev, index, state: 'idle', ready: 0, hover: 0,
      w: Math.sqrt(area * ratio), h: Math.sqrt(area / ratio),
      x: (n % 2 ? 1 : -1) * (3.9 + mod(n * 0.618, 1) * 1.4),
      y: (mod(n * 0.618 + 0.25, 1) - 0.5) * 4.6,
    });
  }

  private addTitle(text: string, d: number) {
    const lines: string[] = [];
    for (const w of text.split(/\s+/)) {
      const prev = lines.at(-1);
      if (prev && `${prev} ${w}`.length <= 13) lines[lines.length - 1] = `${prev} ${w}`;
      else lines.push(w);
    }
    const size = 260, lead = size * 0.86, pad = 30;
    const c = document.createElement('canvas');
    const g = c.getContext('2d')!;
    const font = `850 ${size}px "Sofia Sans Extra Condensed Variable", sans-serif`;
    g.font = font;
    c.width = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + pad * 2;
    c.height = Math.ceil(lead * lines.length + size * 0.35);
    g.font = font; // смена размера canvas сбрасывает шрифт
    g.textAlign = 'center';
    g.fillStyle = '#131722';
    lines.forEach((l, i) => g.fillText(l, c.width / 2, lead * (i + 0.92)));
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const mesh = new THREE.Mesh(this.plane, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    this.scene.add(mesh);
    const s = Math.min(8.4 / c.width, 4.6 / c.height);
    this.titles.push({ d, mesh, w: c.width * s, h: c.height * s });
  }

  private build() {
    // вступление: снимки из разных событий вокруг названия сайта
    const intro = Math.min(8, this.events.reduce((a, e) => a + e.photos.length, 0));
    for (let i = 0; i < intro; i++) {
      const ev = i % this.events.length;
      const list = this.events[ev].photos;
      this.addPhoto(ev, (Math.floor(i / this.events.length) * 3 + 1) % list.length, -6.5 + i * 0.8);
    }
    this.addTitle('Aitusa memories', 0);
    let d = 8;
    this.segments.push({ ev: -1, start: -8, end: d - 2, title: 0, hue: HOME_HUE });

    this.events.forEach((e, ev) => {
      const start = d - 2;
      const count = Math.min(PER_EVENT, e.photos.length);
      const before = Math.min(5, Math.ceil(count / 3));
      for (let i = 0; i < before; i++, d += 1.5) this.addPhoto(ev, i, d);
      d += 1;
      const title = d;
      this.addTitle(e.title, d);
      d += 8; // за названием пусто, чтобы оно читалось
      for (let i = before; i < count; i++, d += 1.5) this.addPhoto(ev, i, d);
      d += 3;
      this.segments.push({ ev, start, end: d - 2, title, hue: e.hue });
    });
    // тоннель замкнут: за самым старым событием снова начало
    this.total = Math.max(d + 8, FAR_OUT + 35);
    this.segments.at(-1)!.end = this.total - 8;
  }

  // ---------- управление ----------

  private bind() {
    const c = this.canvas;
    c.addEventListener('wheel', (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
      this.push(clamp(px, -240, 240) * 0.016);
    }, { passive: false });

    // тянуть можно за весь экран, включая нижнюю панель
    const zone = c.parentElement!;
    let drag: { id: number; x: number; y: number; axis: 'x' | 'y' | null; speed: number; at: number; onCanvas: boolean } | null = null;
    const aim = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    };
    zone.addEventListener('pointerdown', (e) => {
      if (drag || e.button) return;
      const caught = Math.abs(this.glide) > 3;
      this.glide = 0; // касание останавливает полёт по инерции
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null, speed: 0, at: e.timeStamp, onCanvas: e.target === c && !caught };
      aim(e);
    });
    zone.addEventListener('pointermove', (e) => {
      aim(e);
      if (!drag || e.pointerId !== drag.id) return;
      const dx = drag.x - e.clientX;
      const dy = drag.y - e.clientY;
      if (!drag.axis) {
        if (Math.hypot(dx, dy) < 8) return;
        // ось выбираем один раз, чтобы при диагональном свайпе движения не гасили друг друга
        drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        zone.setPointerCapture(e.pointerId); // после захвата кнопка под пальцем не нажмётся
        this.dragging = true;
      }
      const step = (drag.axis === 'x' ? dx : dy) * DRAG;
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
      if (d.axis) {
        // палец замер перед отпусканием: значит, хотели остановиться
        if (e.timeStamp - d.at < 90) this.glide = clamp(d.speed, -GLIDE_MAX, GLIDE_MAX);
      } else if (d.onCanvas && e.type === 'pointerup') {
        const s = this.pick();
        if (s) this.onPick(s.ev, s.index);
      }
      if (e.pointerType !== 'mouse') this.pointer.set(9, 9);
    };
    zone.addEventListener('pointerup', release);
    zone.addEventListener('pointercancel', release);
    zone.addEventListener('pointerleave', () => this.pointer.set(9, 9));
  }

  push(by: number) {
    if (this.flight) { this.flight = null; this.target = this.cur; }
    this.idle = 0;
    this.glide = 0;
    this.target += by;
  }

  /** Пролететь к событию кратчайшим путём; -1 означает название сайта. */
  flyTo(ev: number) {
    const seg = this.segments.find((s) => s.ev === ev)!;
    let delta = mod(seg.title - TITLE_AT - this.cur, this.total);
    if (delta > this.total / 2) delta -= this.total;
    this.fly(this.cur, this.cur + delta, 900 + Math.min(1300, Math.abs(delta) * 14));
  }

  step(dir: 1 | -1) {
    const i = this.segments.findIndex((s) => s.ev === this.active);
    this.flyTo(this.segments[mod(i + dir, this.segments.length)].ev);
  }

  private fly(from: number, to: number, dur: number) {
    this.idle = 0;
    this.glide = 0;
    if (calm.matches) { this.cur = this.target = to; return; }
    this.cur = from;
    this.flight = { from, to, t: 0, dur };
  }

  async start() {
    // ждём снимки вступления, чтобы пролёт начался уже с ними
    const wait = this.photos.filter((s) => s.d < 4).map((s) => this.load(s));
    await Promise.race([Promise.all(wait), new Promise((r) => setTimeout(r, 3500))]);
    this.fly(-TITLE_AT - 22, -TITLE_AT, 2600);
  }

  resume() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  pause() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  // ---------- кадр ----------

  private async load(s: PhotoSlot) {
    if (s.state !== 'idle') return;
    s.state = 'loading';
    try {
      // цвета фото шейдер выводит как есть, поэтому пространство у текстуры не указываем
      s.mesh.material.uniforms.uMap.value = await this.loader.loadAsync(media(s.src.s));
      s.state = 'done';
    } catch {
      // файл не загрузился: слот остаётся пустым
    }
  }

  private unload(s: PhotoSlot) {
    (s.mesh.material.uniforms.uMap.value as THREE.Texture).dispose();
    s.mesh.material.uniforms.uMap.value = null;
    s.state = 'idle';
    s.ready = 0;
  }

  private pick(): PhotoSlot | null {
    if (Math.abs(this.pointer.x) > 1 || Math.abs(this.pointer.y) > 1) return null;
    this.ray.setFromCamera(this.pointer, this.camera);
    const live = this.photos.filter((s) => s.mesh.visible && s.mesh.material.uniforms.uAlpha.value > 0.35);
    const hit = this.ray.intersectObjects(live.map((s) => s.mesh), false)[0];
    return (hit && live.find((s) => s.mesh === hit.object)) ?? null;
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.narrow = clamp(w / h / 1.45, 0.3, 1.15);
  }

  private move(dt: number, real: number) {
    const before = this.cur;
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + real / f.dur);
      const k = f.t < 0.5 ? 8 * f.t ** 4 : 1 - (-2 * f.t + 2) ** 4 / 2;
      this.cur = this.target = f.from + (f.to - f.from) * k;
      if (f.t === 1) this.flight = null;
    } else {
      if (Math.abs(this.glide) > 0.05) {
        this.target += this.glide * dt;
        this.glide *= Math.exp(-dt * 1.9);
        this.idle = 0;
      } else this.glide = 0;
      this.idle += dt;
      if (this.idle > 3 && !calm.matches) this.target += dt * 0.35; // медленный дрейф, пока никто не крутит
      this.cur += (this.target - this.cur) * (1 - Math.exp(-dt * (calm.matches ? 30 : this.dragging || this.glide ? 16 : 5)));
    }
    this.vel += ((this.cur - before) / dt - this.vel) * (1 - Math.exp(-dt * 9));
  }

  private frame = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const real = now - this.last; // пролёт идёт по реальному времени, даже если кадры редкие
    const dt = clamp(real / 1000, 0.001, 0.05);
    this.last = now;
    this.move(dt, real);

    const inside = Math.abs(this.pointer.x) <= 1 && !calm.matches;
    const ease = 1 - Math.exp(-dt * 4);
    this.look.x += ((inside ? this.pointer.x : 0) - this.look.x) * ease;
    this.look.y += ((inside ? this.pointer.y : 0) - this.look.y) * ease;
    this.camera.position.set(this.look.x * 0.55, this.look.y * 0.35, 0);
    this.camera.rotation.set(this.look.y * 0.02, -this.look.x * 0.035, calm.matches ? 0 : -clamp(this.vel * 0.0012, -0.05, 0.05));

    const bend = calm.matches ? 0 : clamp(this.vel * 0.06, -1.6, 1.6);
    const rushing = Math.abs(this.vel) > 45;
    // на узком экране снимки идут над и под названием, а не по бокам
    const tall = this.narrow < 0.7;
    const size = Math.max(this.narrow, 0.6);
    const relOf = (d: number) => mod(d - this.cur + 2, this.total) - 2;

    for (const s of this.photos) {
      const rel = relOf(s.d);
      if (s.state === 'idle' && !rushing && rel < FAR_OUT + 10) void this.load(s);
      else if (s.state === 'done' && rel > FAR_OUT + 20 && rel < this.total - 14) this.unload(s);
      s.mesh.visible = rel > 0.2 && rel < FAR_OUT && s.state === 'done';
      if (!s.mesh.visible) continue;
      s.ready = Math.min(1, s.ready + dt * 2.5);
      s.hover += ((s === this.hovered ? 1 : 0) - s.hover) * (1 - Math.exp(-dt * 10));
      const u = s.mesh.material.uniforms;
      u.uAlpha.value = (1 - smooth(FAR_IN, FAR_OUT, rel)) * s.ready * smooth(0.3, 1.6, rel);
      u.uBend.value = bend;
      u.uHover.value = s.hover;
      if (tall) s.mesh.position.set(s.x * 0.2, Math.sign(s.y) * 1.9 + s.y * 1.3, -rel);
      else s.mesh.position.set(s.x * this.narrow, s.y, -rel);
      s.mesh.rotation.y = -s.x * 0.07 * (1 - s.hover);
      s.mesh.scale.set(s.w * size, s.h * size, 1);
    }

    const fit = Math.min(1, this.narrow * 1.12);
    for (const s of this.titles) {
      const rel = relOf(s.d);
      s.mesh.visible = rel > 0.2 && rel < 19;
      s.mesh.material.opacity = (1 - smooth(10, 19, rel)) * smooth(2.2, 4.5, rel);
      s.mesh.position.z = -rel;
      s.mesh.scale.set(s.w * fit, s.h * fit, 1);
    }

    this.hovered = this.flight ? null : this.pick();
    this.canvas.style.cursor = this.hovered ? 'pointer' : '';
    this.paint();
    this.renderer.render(this.scene, this.camera);
  };

  /** Фон плавно перетекает из цвета одного события в цвет следующего. */
  private paint() {
    const at = mod(this.cur + FOCUS + 8, this.total) - 8;
    const i = Math.max(0, this.segments.findIndex((s) => at >= s.start && at < s.end));
    const seg = this.segments[i];
    const next = this.segments[(i + 1) % this.segments.length];
    const turn = mod(next.hue - seg.hue + 180, 360) - 180;
    const hue = seg.hue + turn * smooth(seg.end - 6, seg.end, at);
    document.documentElement.style.setProperty('--hue', hue.toFixed(1));
    if (seg.ev !== this.active) {
      this.active = seg.ev;
      this.onSegment(seg.ev);
    }
  }
}
