import * as THREE from 'three';
import type { Hall } from './data';
import { CASING, EBONY, GILT, PANEL, type Strip, arch, box, curve, hole, merge, rect, scale, sweep } from './shapes';
import { halo, lettering, silk, softShadow, versailles } from './textures';

export const BACK = -5; // стена с картинами
export const FRONT = 3.2; // стена с окнами, она за спиной у зрителя
const TOP = 5.1; // потолок
const DOOR = 2.3; // ширина арки
const SPRING = 2.75; // высота, с которой начинается дуга арки
export const WALL = 0.5; // толщина стены между залами
const DADO = 0.8;
export const SUN = new THREE.Vector3(0.42, -0.3, -1).normalize();

export interface Hung { hall: number; index: number; x: number; y: number; w: number; h: number; b: number; ebony: boolean }
interface Sign { x: number; y: number; w: number; title: string; note: string; big: number }
export interface Room { x0: number; x1: number; wall: string; sign: Sign; panels: { x: number; w: number }[]; hall: Hall | null }
export interface Plan { rooms: Room[]; pictures: Hung[]; end: number; panelTop: number }

// ---------- развеска ----------

/** Снимки висят симметрично: крупный по центру, по бокам пары. На телефоне только пары друг над другом. */
export function hang(halls: Hall[], tall: boolean, intro: { title: string; note: string }, notes: string[]): Plan {
  const rooms: Room[] = [], pictures: Hung[] = [];
  const mid = tall ? 2.52 : 2.32, span = tall ? 2.95 : 2.16;
  const edge = tall ? 1.35 : 1.7, gap = tall ? 0.42 : 0.62;
  const signW = tall ? 2.2 : 3.3;
  let x = 0;
  halls.forEach((hall, hi) => {
    const x0 = x;
    x += edge + (tall ? 0.75 : 0.5);
    const sign: Sign = {
      x: x + signW / 2, y: tall ? 2.7 : 2.36, w: signW, big: tall ? 0.42 : 0.58,
      title: hi ? hall.title : intro.title, note: hi ? notes[hi] : intro.note,
    };
    x += signW + gap;
    const panels: Room['panels'] = [];
    const size = (i: number, h: number, w: number) => {
      const r = hall.photos[i].w / hall.photos[i].h;
      const b = h > 1.6 ? 0.17 : 0.105;
      const inner = Math.min(h - b * 2, (w - b * 2) / r);
      return { w: inner * r + b * 2, h: inner + b * 2, b };
    };
    const put = (i: number, cx: number, cy: number, s: { w: number; h: number; b: number }, ebony: boolean) =>
      pictures.push({ hall: hi, index: i, x: cx, y: cy, ...s, ebony });
    const pair = (i: number) => {
      const lane = (span - 0.14) / 2, wide = tall ? 2.16 : 1.7;
      const a = size(i, lane, wide), b = size(i + 1, lane, wide);
      const w = Math.max(a.w, b.w);
      put(i, x + w / 2, mid + (lane + 0.14) / 2, a, i % 4 < 2);
      put(i + 1, x + w / 2, mid - (lane + 0.14) / 2, b, i % 4 < 2);
      panels.push({ x: x + w / 2, w: w + (tall ? 0.3 : 0.44) });
      x += w + gap;
    };
    const single = (i: number) => {
      const s = size(i, tall ? 2.1 : span, tall ? 2.2 : 3.2);
      put(i, x + s.w / 2, mid, s, false);
      panels.push({ x: x + s.w / 2, w: s.w + (tall ? 0.3 : 0.5) });
      x += s.w + gap;
    };
    const n = hall.photos.length;
    for (let i = 0; i < n;) {
      const left = n - i;
      if (tall) { if (left >= 2) { pair(i); i += 2; } else { single(i); i++; } }
      else if (left >= 5) { pair(i); single(i + 2); pair(i + 3); i += 5; if (left > 5) { single(i); i++; } }
      else if (left === 4) { pair(i); pair(i + 2); i += 4; }
      else if (left === 3) { single(i); pair(i + 1); i += 3; }
      else { single(i); i++; }
    }
    x += edge - gap + (tall ? 0.7 : 0.5);
    rooms.push({ x0, x1: x, wall: hall.wall, sign, panels, hall });
    x += WALL;
  });
  // последняя комната ждёт следующего события
  const x0 = x;
  const w = tall ? 2.2 : 3.4;
  const c = x0 + edge + 1 + w / 2;
  rooms.push({
    x0, x1: c + w / 2 + edge + 1.6, wall: '#453f33', hall: null, panels: [],
    sign: { x: c, y: tall ? 2.6 : 2.36, w, big: tall ? 0.34 : 0.44, title: 'Здесь будет следующий зал', note: 'Он откроется после нового события' },
  });
  return { rooms, pictures, end: c, panelTop: tall ? 4.25 : 3.72 };
}

// ---------- материалы ----------

const photoVert = /* glsl */ `
  varying vec2 vUv; varying vec3 vPos;
  void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const photoFrag = /* glsl */ `
  uniform sampler2D uMap; uniform float uReady, uLit, uNight; uniform vec3 uCandle;
  varying vec2 vUv; varying vec3 vPos;
  void main() {
    vec3 c = mix(vec3(.16, .13, .1), texture2D(uMap, vec2(vUv.x, 1. - vUv.y)).rgb, uReady);
    // тень от рамы по верхнему и левому краю: снимок лежит в глубине багета
    vec2 e = smoothstep(vec2(0.), vec2(.05, .06), vec2(vUv.x, 1. - vUv.y));
    vec3 day = c * mix(.3, 1.04, uLit) * mix(.55, 1., e.x * e.y);
    vec3 d = vPos - uCandle;
    vec3 night = c * (vec3(1.5, .98, .56) * 1.15 / (1. + dot(d, d) * 2.6) + vec3(.012, .016, .03));
    vec3 col = mix(day, night, uNight);
    // отблеск высоких окон на стекле: скользит по снимку, когда зритель идёт мимо
    vec3 r = reflect(normalize(vPos - cameraPosition), vec3(0., 0., 1.));
    vec3 h = vPos + r * ((${FRONT.toFixed(2)} - vPos.z) / max(r.z, .05));
    float win = smoothstep(.42, .3, abs(fract(h.x / 3.1) - .5)) * smoothstep(.2, .8, h.y) * smoothstep(4.4, 3.8, h.y);
    col += vec3(1., .95, .86) * win * (.004 + .3 * pow(1. - max(r.z, 0.), 3.)) * (1. - uNight);
    gl_FragColor = vec4(col, 1.);
    #include <colorspace_fragment>
  }`;

export type PhotoMaterial = THREE.ShaderMaterial;
export type PhotoMesh = THREE.Mesh<THREE.PlaneGeometry, PhotoMaterial>;
/** Построенный зал: own хранит то, что принадлежит только ему и уходит вместе с ним. */
interface Raised { node: THREE.Group; x0: number; x1: number; own: { dispose(): void }[]; inks: THREE.MeshBasicMaterial[] }
const CHUNK = 12; // рамы одного зала собраны кусками по столько метров: лишние отсекаются

/** Свет по объёму комнаты: к углам, полу и потолку стены темнеют. */
function shade(g: THREE.BufferGeometry, x0: number, x1: number) {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  const ramp = (d: number, w: number, low: number) => low + (1 - low) * Math.min(1, Math.max(0, d / w)) ** 0.6;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const v = ramp(y, 1.5, 0.55) * ramp(TOP - y, 1.7, 0.5) * ramp(Math.min(x - x0, x1 - x) + 0.05, 1.8, 0.62);
    c.fill(v, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export class Palace {
  scene = new THREE.Scene();
  leaves: THREE.Group[] = [];
  shared = { uNight: { value: 0 }, uCandle: { value: new THREE.Vector3(0, 1.7, BACK + 0.8) } };
  mirror = { uMirror: { value: null as THREE.Texture | null }, uMirrorMat: { value: new THREE.Matrix4() }, uShine: { value: 1 } };
  floor!: THREE.Mesh;
  private sun = new THREE.DirectionalLight('#ffdcae', 7.5);
  private fill = new THREE.DirectionalLight('#fff1dc', 1.15);
  private bounce = new THREE.HemisphereLight('#2e2a24', '#ffe2ba', 1.5); // свет, отражённый от паркета на потолок
  private candle = new THREE.PointLight('#ff9d4a', 0, 9, 1.7);
  private flame: THREE.Sprite;
  private outside = new THREE.MeshBasicMaterial({ color: '#fff' });
  private glow: THREE.MeshBasicMaterial;
  private shafts: THREE.MeshBasicMaterial;
  private lustre: THREE.PointsMaterial;
  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private raised = new Map<number, Raised>();
  private kit: { gold: THREE.MeshStandardMaterial; ivory: THREE.Material; ebony: THREE.Material; mount: THREE.Material; shadow: THREE.Material; crystal: THREE.Material; cloth: ReturnType<typeof silk> };
  /** Светлая дымка в дальней арке, пока зал за ней не построен. */
  private haze = new THREE.Mesh(new THREE.PlaneGeometry(DOOR + 0.6, SPRING + DOOR).rotateY(-Math.PI / 2).translate(0, (SPRING + DOOR) / 2, 0), new THREE.MeshBasicMaterial());
  private disc = halo();

  constructor(private plan: Plan, renderer: THREE.WebGLRenderer, private light: boolean) {
    const { scene } = this;
    scene.background = new THREE.Color('#0d0b09');
    this.environment(renderer);

    const gold = new THREE.MeshStandardMaterial({ color: '#d0a75c', metalness: 1, roughness: 0.34 });
    const ivory = new THREE.MeshStandardMaterial({ color: '#d8cfbd', roughness: 0.62 });
    const ebony = new THREE.MeshStandardMaterial({ color: '#110b09', roughness: 0.32, metalness: 0.1 });
    const mount = new THREE.MeshStandardMaterial({ color: '#e6dfd0', roughness: 0.9 });
    const shadow = new THREE.MeshBasicMaterial({ color: '#000', alphaMap: softShadow(), transparent: true, opacity: 0.62, depthWrite: false });
    this.glow = new THREE.MeshBasicMaterial({ map: this.disc, color: '#ffdfae', transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending });
    this.shafts = new THREE.MeshBasicMaterial({ color: '#ffe3b8', transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexColors: true });
    const cloth = silk();
    const crystal = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.04, metalness: 0.55, transparent: true, opacity: 0.8, envMapIntensity: 2.4, flatShading: true });

    const total = plan.rooms.at(-1)!.x1;
    this.buildFloor(total);
    this.buildVestibule(gold, ivory);

    this.kit = { gold, ivory, ebony, mount, shadow, crystal, cloth };
    this.lustre = new THREE.PointsMaterial({ map: this.disc, color: '#ffd591', size: 0.34, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    scene.add(this.haze);

    // ---------- свет ----------
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(light ? 1024 : 2048, light ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -10, right: light ? 22 : 34, top: 7, bottom: -7, near: 0.5, far: 30 });
    this.sun.shadow.bias = light ? -0.003 : -0.0018;
    this.sun.shadow.normalBias = light ? 0.06 : 0.035;
    this.sun.shadow.radius = 3;
    this.fill.position.set(-3, 6, 7);
    scene.add(this.sun, this.sun.target, this.fill, this.bounce, this.candle);

    this.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.disc, color: '#ffb45e', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(this.flame);
    this.dust = this.motes();
    scene.add(this.dust);
  }

  has(i: number) { return this.raised.has(i); }
  get built() { return [...this.raised.keys()].filter((i) => i >= 0); }

  /** Строит зал небольшими шагами, чтобы не задерживать кадры. Возвращает снимки в порядке развески. */
  *raise(i: number): Generator<void, PhotoMesh[]> {
    const { plan, kit, light } = this;
    const room = plan.rooms[i];
    const node = new THREE.Group();
    const own: Raised['own'] = [], inks: Raised['inks'] = [], photos: PhotoMesh[] = [];
    const add = (list: THREE.BufferGeometry[], m: THREE.Material, cast = true, lit = false) => {
      if (!list.length) return;
      const flat = m === kit.shadow || m === this.glow;
      const g = merge(list, flat ? ['position', 'normal', 'uv'] : undefined);
      const mesh = new THREE.Mesh(lit ? shade(g, room.x0, room.x1) : g, m);
      mesh.castShadow = cast;
      mesh.receiveShadow = !flat;
      node.add(mesh);
    };
    const golds: THREE.BufferGeometry[] = [], ivories: THREE.BufferGeometry[] = [], paints: THREE.BufferGeometry[] = [];
    const paint = new THREE.MeshStandardMaterial({ color: room.wall, roughness: 0.58, vertexColors: true });
    const fabric = new THREE.MeshStandardMaterial({ color: new THREE.Color(room.wall).multiplyScalar(0.92), roughness: 0.8, map: kit.cloth.map, roughnessMap: kit.cloth.rough, vertexColors: true, metalness: 0.12 });
    own.push(paint, fabric);

    this.walls(room, plan.panelTop, paints, ivories, golds, node, fabric);
    yield;
    this.windows(room, paints, ivories, node);
    yield;
    this.partition(room, i === plan.rooms.length - 1, paints, ivories, golds);
    yield;
    const flames = this.chandelier((room.x0 + room.x1) / 2, golds, ivories, kit.crystal, node);
    node.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(flames, 3)), this.lustre));
    this.sign(room.sign, node, own, inks);
    yield;
    for (const [list, m, lit] of [[paints, paint, true], [ivories, kit.ivory, false], [golds, kit.gold, false]] as const) {
      add(list, m, true, lit);
      yield;
    }

    // снимки с одной камеры дают одинаковые рамы: лепим раму один раз, остальные копируем
    const moulds = new Map<string, THREE.BufferGeometry>();
    const mine = plan.pictures.filter((p) => plan.rooms[p.hall] === room);
    for (let from = 0; from < mine.length;) {
      const gilt: THREE.BufferGeometry[] = [], woods: THREE.BufferGeometry[] = [], mounts: THREE.BufferGeometry[] = [], shades: THREE.BufferGeometry[] = [], lamps: THREE.BufferGeometry[] = [];
      const start = mine[from].x;
      for (; from < mine.length && mine[from].x < start + CHUNK; from++) {
        const p = mine[from];
        const ow = p.w - p.b * 2, oh = p.h - p.b * 2;
        const at = (g: THREE.BufferGeometry, z = 0.03) => g.translate(p.x, p.y, BACK + z);
        const pull = (name: string, s: Strip[], carved = false) => {
          const key = `${name} ${ow.toFixed(3)} ${oh.toFixed(3)} ${p.b}`;
          let g = moulds.get(key);
          if (!g) moulds.set(key, g = sweep(rect(0, 0, ow, oh), true, scale(s, p.b, p.b * 0.85), carved ? { step: p.b * 0.3, depth: p.b * 0.24, cuts: light ? 2 : 4 } : undefined));
          return at(g.clone());
        };
        let inset = 0;
        if (p.ebony) {
          gilt.push(pull('edge', EBONY.gold));
          woods.push(pull('wood', EBONY.wood));
          inset = 0.05;
          mounts.push(at(new THREE.PlaneGeometry(ow, oh), 0.035));
        } else gilt.push(pull('plain', GILT.plain), pull('carved', GILT.carved, true));
        shades.push(at(new THREE.PlaneGeometry(p.w * 1.5, p.h * 1.5).translate(0.05, -0.13, 0), 0.012));
        lamps.push(at(new THREE.PlaneGeometry(p.w * 2, p.h * 1.9).translate(0, p.h * 0.18, 0), 0.016));
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ow - inset * 2, oh - inset * 2), new THREE.ShaderMaterial({
          vertexShader: photoVert, fragmentShader: photoFrag, toneMapped: false,
          uniforms: { uMap: { value: null }, uReady: { value: 0 }, uLit: { value: 0 }, ...this.shared },
        }));
        mesh.position.set(p.x, p.y, BACK + 0.042);
        node.add(mesh);
        own.push(mesh.material);
        photos.push(mesh);
        yield;
      }
      add(gilt, kit.gold);
      yield;
      add(woods, kit.ebony);
      add(mounts, kit.mount, false);
      add(shades, kit.shadow, false);
      add(lamps, this.glow, false);
      yield;
    }
    for (const g of moulds.values()) g.dispose();
    this.scene.add(node);
    this.raised.set(i, { node, x0: room.x0, x1: room.x1, own, inks });
    return photos;
  }

  /** Разбирает зал, от которого ушли далеко: память не растёт вместе с числом событий. */
  raze(i: number) {
    const r = this.raised.get(i);
    if (!r) return;
    this.raised.delete(i);
    this.scene.remove(r.node);
    r.node.traverse((o) => {
      (o as THREE.Mesh).geometry?.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    r.own.forEach((x) => x.dispose());
  }

  /** Отражения в золоте и лаке: тёплая комната с рядом светлых окон. */
  private environment(renderer: THREE.WebGLRenderer) {
    const s = new THREE.Scene();
    const flat = (c: string, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
    s.add(new THREE.Mesh(new THREE.BoxGeometry(18, 6, 9), new THREE.MeshBasicMaterial({ color: '#5a4c3c', side: THREE.BackSide })));
    const top = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), flat('#e8dcc6', 0.85));
    top.position.y = 2.95;
    top.rotation.x = Math.PI / 2;
    const low = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), flat('#5b3a20', 0.8));
    low.position.y = -2.95;
    low.rotation.x = Math.PI / 2;
    s.add(top, low);
    for (let i = -2; i <= 2; i++) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 4), flat('#fff4e2', 9));
      w.position.set(i * 3.2, 0.3, 4.4);
      s.add(w);
    }
    const gen = new THREE.PMREMGenerator(renderer);
    this.scene.environment = gen.fromScene(s, 0.02).texture;
    gen.dispose();
  }

  // ---------- строительство ----------

  private buildFloor(total: number) {
    const map = versailles();
    const L = total + 16;
    const g = new THREE.PlaneGeometry(L, FRONT - BACK).rotateX(-Math.PI / 2).translate(L / 2 - 14, 0, (FRONT + BACK) / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 1.17, (p.getZ(i) - BACK) / 1.17);
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.5, color: '#c9b9a6', envMapIntensity: 0.45 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.mirror);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uMirrorMat; varying vec4 vMirror; varying vec3 vSpot;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvSpot = (modelMatrix * vec4(transformed, 1.)).xyz; vMirror = uMirrorMat * vec4(vSpot, 1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMirror; uniform float uShine; varying vec4 vMirror; varying vec3 vSpot;')
        .replace('#include <opaque_fragment>', `
          // лакированный паркет: отражение размыто и сильнее всего у горизонта
          vec2 m = vMirror.xy / vMirror.w;
          float grain = diffuseColor.r;
          m += (grain - .3) * .012;
          vec3 seen = vec3(0.);
          for (int i = -2; i <= 2; i++) seen += texture2D(uMirror, m + vec2(float(i) * .0022, float(i * i) * .0016), 1.6).rgb;
          float facing = clamp(dot(normalize(cameraPosition - vSpot), vec3(0., 1., 0.)), 0., 1.);
          outgoingLight *= smoothstep(-.4, .9, min(vSpot.z - ${BACK.toFixed(1)}, ${FRONT.toFixed(1)} - vSpot.z));
          outgoingLight += seen / 5. * mix(.62, .1, smoothstep(0., .75, facing)) * (.7 + grain * .6) * uShine;
          #include <opaque_fragment>`);
    };
    this.floor = new THREE.Mesh(g, m);
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
  }

  private toBack = (g: THREE.BufferGeometry) => g.translate(0, 0, BACK);
  private toFront = (g: THREE.BufferGeometry) => g.rotateY(Math.PI).translate(0, 0, FRONT);
  /** Стена поперёк анфилады: side = 1 смотрит вперёд по ходу, -1 навстречу зрителю. */
  private across = (g: THREE.BufferGeometry, x: number, side: 1 | -1) => g.rotateY((side * Math.PI) / 2).translate(x, 0, 0);

  private cornice(a: number, b: number) {
    const p: Strip[] = [
      [[0, 0.42], [0.05, 0.42]], curve([0.05, 0.42], [0.09, 0.4], [0.1, 0.33], 5), [[0.1, 0.33], [0.13, 0.33]],
      curve([0.13, 0.33], [0.15, 0.13], [0.34, 0.12], 8), [[0.34, 0.12], [0.36, 0.15], [0.41, 0.15], [0.43, 0.1]],
      [[0.43, 0.1], [0.56, 0.08]], curve([0.56, 0.08], [0.6, 0.07], [0.62, 0], 4),
    ];
    return sweep([new THREE.Vector2(a, TOP), new THREE.Vector2(b, TOP)], false, p);
  }
  private railing(a: number, b: number) {
    const line = (y: number, s: Strip[]) => sweep([new THREE.Vector2(a, y), new THREE.Vector2(b, y)], false, s);
    return [
      line(DADO + 0.05, [[[0, 0], [0, 0.05]], curve([0, 0.05], [0.03, 0.06], [0.04, 0.03], 4), [[0.04, 0.03], [0.07, 0.03], [0.075, 0]]]),
      line(0.2, [curve([0, 0], [0.01, 0.03], [0.05, 0.035], 4), [[0.05, 0.035], [0.2, 0.035]]]),
    ];
  }
  private gilding(a: number, b: number) {
    return sweep([new THREE.Vector2(a, TOP - 0.64), new THREE.Vector2(b, TOP - 0.64)], false, [curve([0, 0], [0.012, 0.04], [0.028, 0], 5)]);
  }

  private walls(room: Room, top: number, paints: THREE.BufferGeometry[], ivories: THREE.BufferGeometry[], golds: THREE.BufferGeometry[], node: THREE.Group, fabric: THREE.Material) {
    const { x0, x1 } = room;
    const L = x1 - x0, cx = (x0 + x1) / 2;
    paints.push(this.toBack(new THREE.PlaneGeometry(L, TOP, Math.ceil(L / 0.45), 14).translate(cx, TOP / 2, 0)));
    paints.push(...this.railing(x0, x1).map(this.toBack), ...this.railing(-x1, -x0).map(this.toFront));
    ivories.push(this.toBack(this.cornice(x0, x1)), this.toFront(this.cornice(-x1, -x0)));
    golds.push(this.toBack(this.gilding(x0, x1)), this.toFront(this.gilding(-x1, -x0)));
    ivories.push(new THREE.PlaneGeometry(L, FRONT - BACK).rotateX(Math.PI / 2).translate(cx, TOP, (FRONT + BACK) / 2));
    // плафон: тяга по потолку
    const field = sweep(rect(0, 0, L - 2.4, FRONT - BACK - 2.4), true, scale(PANEL.paint, 1.9));
    const thread = sweep(rect(0, 0, L - 2.4, FRONT - BACK - 2.4), true, scale(PANEL.gold, 1.6));
    for (const [g, list] of [[field, ivories], [thread, golds]] as const) list.push(g.rotateX(Math.PI / 2).translate(cx, TOP - 0.002, (FRONT + BACK) / 2));

    // филёнки: шёлк под картинами, гладкие поля под ними
    const low = DADO + 0.14;
    const cloths: THREE.BufferGeometry[] = [];
    const all = [{ x: room.sign.x, w: room.sign.w + 0.36 }, ...room.panels];
    for (const p of all) {
      const path = rect(p.x, (low + top) / 2, p.w, top - low);
      paints.push(this.toBack(sweep(path, true, PANEL.paint)));
      golds.push(this.toBack(sweep(path, true, PANEL.gold)));
      const c = new THREE.PlaneGeometry(p.w, top - low, Math.ceil(p.w / 0.4), 8).translate(p.x, (low + top) / 2, 0.003);
      const pos = c.attributes.position, uv = c.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - p.x) / 0.46 + 0.5, pos.getY(i) / 0.92);
      cloths.push(this.toBack(c));
      const base = rect(p.x, 0.48, p.w, 0.34);
      paints.push(this.toBack(sweep(base, true, scale(PANEL.paint, 0.7))));
      golds.push(this.toBack(sweep(base, true, scale(PANEL.gold, 0.7))));
    }
    const mesh = new THREE.Mesh(shade(merge(cloths, ['position', 'normal', 'uv']), x0, x1), fabric);
    mesh.receiveShadow = true;
    node.add(mesh);
  }

  private windows(room: Room, paints: THREE.BufferGeometry[], ivories: THREE.BufferGeometry[], node: THREE.Group) {
    const { x0, x1 } = room;
    const L = x1 - x0, n = Math.max(1, Math.round((L - 1.4) / 3.1)), step = L / n;
    const w = 1.55, sill = 0.28, spring = 3.35;
    const s = new THREE.Shape([[-x1, -0.4], [-x0, -0.4], [-x0, TOP], [-x1, TOP]].map(([a, b]) => new THREE.Vector2(a, b)));
    const panes: THREE.BufferGeometry[] = [], rays: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + step * (i + 0.5);
      const ring = arch(-x, w, spring, sill);
      s.holes.push(hole(ring));
      ivories.push(this.toFront(sweep(ring, false, CASING)));
      ivories.push(box(w + 0.4, 0.07, 0.2, x, sill - 0.03, FRONT - 0.06));
      ivories.push(box(0.06, spring + w / 2 - sill, 0.05, x, (spring + w / 2 + sill) / 2, FRONT + 0.03));
      for (const y of [1.05, 1.82, 2.59, 3.35]) ivories.push(box(w, y > 3 ? 0.07 : 0.035, 0.05, x, y, FRONT + 0.03));
      for (const o of [-w / 4, w / 4]) ivories.push(box(0.025, spring - sill, 0.04, x + o, (spring + sill) / 2, FRONT + 0.03));
      panes.push(new THREE.PlaneGeometry(step + 0.1, 4.8).rotateY(Math.PI).translate(x, 2.2, FRONT + 0.34));
      // столбы света в воздухе
      for (const o of [-0.55, 0, 0.55]) {
        const far = 7.4, g = new THREE.BufferGeometry();
        const d = SUN.clone().multiplyScalar(far / -SUN.z);
        const v = [[x + o, sill, FRONT], [x + o, spring + 0.6, FRONT], [x + o + d.x, sill + d.y, FRONT + d.z], [x + o + d.x, spring + 0.6 + d.y, FRONT + d.z]];
        g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute([0.5, 0.5, 0.5, 1, 1, 1, 0, 0, 0, 0, 0, 0], 3));
        g.setIndex([0, 1, 2, 1, 3, 2]);
        rays.push(g);
      }
    }
    paints.push(this.toFront(new THREE.ShapeGeometry(s, 16)));
    const sky = new THREE.Mesh(merge(panes), this.outside);
    const beam = new THREE.Mesh(merge(rays, ['position', 'color']), this.shafts);
    node.add(sky, beam);
  }

  private opening(x: number, side: 1 | -1, ivories: THREE.BufferGeometry[], golds: THREE.BufferGeometry[], paints: THREE.BufferGeometry[]) {
    const [a, b] = side > 0 ? [-FRONT, -BACK] : [BACK, FRONT];
    const s = new THREE.Shape([[a, 0], [b, 0], [b, TOP], [a, TOP]].map(([u, v]) => new THREE.Vector2(u, v)));
    const ring = arch(0, DOOR, SPRING);
    s.holes.push(hole(ring));
    paints.push(this.across(new THREE.ShapeGeometry(s, 20), x, side));
    ivories.push(this.across(sweep(ring, false, scale(CASING, 1.15)), x, side));
    golds.push(this.across(sweep(arch(0, DOOR + 0.6, SPRING), false, scale(PANEL.gold, 1.4)), x, side));
    ivories.push(this.across(this.cornice(a, b), x, side));
    golds.push(this.across(this.gilding(a, b), x, side));
    for (const [u, v] of [[a, -DOOR / 2 - 0.28], [DOOR / 2 + 0.28, b]]) {
      paints.push(...this.railing(u, v).map((g) => this.across(g, x, side)));
      if (v - u < 1.6) continue;
      const mid = (u + v) / 2, w = v - u - 0.8;
      for (const [cy, h] of [[(DADO + 0.14 + 3.72) / 2, 3.72 - DADO - 0.14], [0.48, 0.34]]) {
        paints.push(this.across(sweep(rect(mid, cy, w, h), true, PANEL.paint), x, side));
        golds.push(this.across(sweep(rect(mid, cy, w, h), true, PANEL.gold), x, side));
      }
    }
  }

  /** Стена в следующий зал: арка с наличником, у последней комнаты глухая. */
  private partition(room: Room, last: boolean, paints: THREE.BufferGeometry[], ivories: THREE.BufferGeometry[], golds: THREE.BufferGeometry[]) {
    this.opening(room.x0, 1, ivories, golds, paints);
    if (last) {
      paints.push(new THREE.PlaneGeometry(FRONT - BACK, TOP).rotateY(-Math.PI / 2).translate(room.x1, TOP / 2, (FRONT + BACK) / 2));
      ivories.push(this.across(this.cornice(BACK, FRONT), room.x1, -1));
      return;
    }
    this.opening(room.x1, -1, ivories, golds, paints);
    ivories.push(this.jamb(room.x1, WALL));
  }

  /** Толща стены внутри арки. */
  private jamb(x: number, depth: number) {
    const ring = arch(0, DOOR, SPRING);
    const pos: number[] = [], idx: number[] = [];
    ring.forEach((p, i) => {
      pos.push(x, p.y, p.x, x + depth, p.y, p.x);
      if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** Тёмная прихожая и белые с золотом двери, за которыми начинается анфилада. */
  private buildVestibule(gold: THREE.Material, ivory: THREE.Material) {
    const node = new THREE.Group();
    this.raised.set(-1, { node, x0: -14, x1: 0, own: [], inks: [] });
    this.scene.add(node);
    const paints: THREE.BufferGeometry[] = [], ivories: THREE.BufferGeometry[] = [], golds: THREE.BufferGeometry[] = [];
    this.opening(-WALL, -1, ivories, golds, paints);
    ivories.push(this.jamb(-WALL, WALL));
    const mid = -7.25, L = 13.5;
    paints.push(this.toBack(new THREE.PlaneGeometry(L, TOP).translate(mid, TOP / 2, 0)), this.toFront(new THREE.PlaneGeometry(L, TOP).translate(-mid, TOP / 2, 0)));
    paints.push(new THREE.PlaneGeometry(L, FRONT - BACK).rotateX(Math.PI / 2).translate(mid, TOP, (FRONT + BACK) / 2));
    ivories.push(this.toBack(this.cornice(-14, -WALL)), this.toFront(this.cornice(WALL, 14)));
    const dark = new THREE.MeshStandardMaterial({ color: '#262b27', roughness: 0.6, emissive: '#0b0d0b' });
    for (const [list, m] of [[paints, dark], [ivories, ivory], [golds, gold]] as const) {
      const mesh = new THREE.Mesh(merge(list), m);
      mesh.castShadow = true;
      node.add(mesh);
    }
    const r = DOOR / 2;
    for (const s of [1, -1]) {
      const half = new THREE.Shape();
      half.moveTo(0.004, 0.01);
      half.lineTo(r, 0.01);
      half.lineTo(r, SPRING);
      for (let i = 1; i <= 22; i++) half.lineTo(Math.max(0.004, Math.cos((Math.PI / 2) * (i / 22)) * r), SPRING + Math.sin((Math.PI / 2) * (i / 22)) * r);
      const slab: THREE.BufferGeometry = new THREE.ExtrudeGeometry(half, { depth: 0.06, bevelEnabled: false }).translate(0, 0, -0.06);
      const parts = [slab], lines: THREE.BufferGeometry[] = [];
      for (const [cy, h] of [[0.62, 0.78], [1.98, 1.5]]) {
        parts.push(sweep(rect(r / 2, cy, r - 0.42, h), true, scale(PANEL.paint, 1.25)));
        lines.push(sweep(rect(r / 2, cy, r - 0.42, h), true, scale(PANEL.gold, 1.3)));
      }
      const crown = [new THREE.Vector2(0.2, SPRING + 0.12), new THREE.Vector2(r - 0.22, SPRING + 0.12)];
      for (let i = 1; i <= 20; i++) { const a = 0.13 + (Math.PI / 2 - 0.36) * (i / 20); crown.push(new THREE.Vector2(Math.cos(a) * (r - 0.2), SPRING + Math.sin(a) * (r - 0.2))); }
      lines.push(sweep(crown, true, scale(PANEL.gold, 1.3)));
      lines.push(new THREE.SphereGeometry(0.035, 16, 12).translate(0.09, 1.12, 0.05), new THREE.CylinderGeometry(0.03, 0.03, 0.22, 12).translate(0.09, 1.12, 0.012));
      // петля в начале координат створки, поэтому поворот сразу правильный
      const leaf = new THREE.Group();
      for (const [list, m] of [[parts, ivory], [lines, gold]] as const) {
        const g = merge(list);
        if (s < 0) { g.scale(-1, 1, 1); const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, t); } }
        g.rotateY(-Math.PI / 2).translate(0, 0, -s * r);
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = true;
        leaf.add(mesh);
      }
      leaf.position.set(-WALL + 0.14, 0, s * r);
      node.add(leaf);
      this.leaves.push(leaf);
    }
  }

  private chandelier(x: number, golds: THREE.BufferGeometry[], ivories: THREE.BufferGeometry[], crystal: THREE.Material, node: THREE.Group) {
    const y = 3.62, arms = 10, R = 0.62, flames: number[] = [];
    const put = (g: THREE.BufferGeometry) => g.translate(x, y, 0);
    golds.push(put(new THREE.LatheGeometry([[0, -0.3], [0.05, -0.26], [0.02, -0.2], [0.09, -0.1], [0.04, 0], [0.03, 0.2], [0.08, 0.3], [0.03, 0.42], [0.012, 0.5], [0.012, TOP - y]].map(([a, b]) => new THREE.Vector2(a, b)), 16)));
    const drops: THREE.Matrix4[] = [];
    const drop = (px: number, py: number, pz: number, k: number) => drops.push(new THREE.Matrix4().compose(
      new THREE.Vector3(x + px, y + py, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), px * 40 + pz * 17), new THREE.Vector3(k, k * 1.7, k)));
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * Math.PI * 2, b = ((i + 1) / arms) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const line = new THREE.CatmullRomCurve3([[0.05, -0.08], [0.25, -0.2], [0.5, -0.16], [R, 0], [R, 0.05]].map(([r, h]) => new THREE.Vector3(c * r, h, s * r)));
      golds.push(put(new THREE.TubeGeometry(line, 14, 0.011, 6)), put(new THREE.CylinderGeometry(0.045, 0.02, 0.03, 12).translate(c * R, 0.06, s * R)));
      ivories.push(put(new THREE.CylinderGeometry(0.014, 0.016, 0.17, 8).translate(c * R, 0.155, s * R)));
      flames.push(x + c * R, y + 0.28, s * R);
      // гирлянды: между рожками провисают, к штоку поднимаются
      for (let k = 0; k <= 7; k++) {
        const t = k / 7, m = a + (b - a) * t, sag = 0.13 * Math.sin(Math.PI * t);
        drop(Math.cos(m) * R, 0.03 - sag, Math.sin(m) * R, 0.017 + 0.008 * Math.sin(Math.PI * t));
      }
      for (let k = 1; k <= 8; k++) {
        const t = k / 9, r = R * (1 - t) + 0.05 * t;
        drop(c * r, 0.04 + 0.42 * t - 0.16 * Math.sin(Math.PI * t), s * r, 0.015);
      }
      drop(c * R, -0.12, s * R, 0.03);
      drop(c * 0.3, -0.3, s * 0.3, 0.026);
    }
    drop(0, -0.4, 0, 0.05);
    const mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), crystal, drops.length);
    drops.forEach((d, i) => mesh.setMatrixAt(i, d));
    mesh.computeBoundingSphere();
    node.add(mesh);
    return flames;
  }

  private sign(s: Sign, node: THREE.Group, own: Raised['own'], inks: Raised['inks']) {
    const t = lettering(s.title, s.note, s.w - 0.1, s.big);
    const gap = 0.16, all = t.title.h + gap + t.note.h;
    const leaf = this.kit.gold.clone();
    Object.assign(leaf, { alphaMap: t.title.map, transparent: true, roughness: 0.42, color: new THREE.Color('#ecc983'), envMapIntensity: 1.5, depthWrite: false });
    const ink = new THREE.MeshBasicMaterial({ color: '#efe6d3', alphaMap: t.note.map, transparent: true, depthWrite: false, toneMapped: false });
    const a = new THREE.Mesh(new THREE.PlaneGeometry(t.title.w, t.title.h), leaf);
    a.position.set(s.x, s.y + all / 2 - t.title.h / 2, BACK + 0.02);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(t.note.w, t.note.h), ink);
    b.position.set(s.x, s.y - all / 2 + t.note.h / 2, BACK + 0.02);
    node.add(a, b);
    inks.push(ink);
    own.push(leaf, ink, t.title.map, t.note.map);
  }
  private cast = '';

  private motes() {
    const n = this.light ? 90 : 220, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([Math.random(), Math.random(), Math.random()], i * 3);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uX: { value: 0 }, uAlpha: { value: 1 } },
      vertexShader: /* glsl */ `uniform float uTime, uX; varying float vA;
        void main() {
          vec3 p = fract(position + vec3(uTime * .006, uTime * -.004, uTime * .003) + sin(uTime * .2 + position.yzx * 40.) * .01);
          vec3 w = vec3((p.x - .5) * 12., p.y * 4., -4.6 + p.z * 5.4);
          w.x = uX + mod(w.x - uX + 6., 12.) - 6.;
          vec4 v = viewMatrix * vec4(w, 1.);
          vA = (.4 + .6 * sin(uTime * .7 + position.x * 90.)) * smoothstep(.6, 1.6, -v.z);
          gl_PointSize = min(5., 13. / -v.z) * (.5 + position.z);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `uniform float uAlpha; varying float vA;
        void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(1., .9, .7, smoothstep(.5, 0., d) * vA * .5 * uAlpha); }`,
    });
    const pts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), m);
    pts.frustumCulled = false;
    return pts;
  }

  // ---------- каждый кадр ----------

  /** Двери: 0 закрыты, 1 распахнуты внутрь зала. */
  doors(k: number) {
    this.leaves[0].rotation.y = -k * 1.55;
    this.leaves[1].rotation.y = k * 1.55;
  }

  /** Возвращает true, если тени надо пересчитать. */
  update(x: number, time: number, night: number, reach: number, along: number) {
    // область теней смещена вперёд, туда, куда смотрит зритель; тень едет за зрителем шагами: иначе её край дрожит
    const at = Math.round((x + 1.5) * 2) / 2;
    this.sun.target.position.set(at, 1.4, -1);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, -14);
    const day = 1 - night;
    this.sun.intensity = 7.5 * day ** 2 + 0.55 * night;
    this.sun.color.set('#ffdcae').lerp(moon, night);
    this.fill.intensity = 1.15 * day ** 2 + 0.03 * night;
    this.bounce.intensity = 1.5 * day ** 2;
    this.scene.environmentIntensity = 0.85 * day ** 2 + 0.03;
    this.outside.color.setRGB(3.4 * day + 0.05, 3.1 * day + 0.09, 2.7 * day + 0.2);
    this.glow.opacity = 0.2 * day;
    // вдоль анфилады лучи накладываются друг на друга, поэтому каждый слабее
    this.shafts.opacity = (0.05 * day + 0.006) * (1 - 0.9 * along);
    this.lustre.opacity = day;
    for (const r of this.raised.values()) for (const ink of r.inks) ink.opacity = 0.12 + 0.88 * day;
    this.haze.material.color.setRGB(0.62 * day + 0.01, 0.54 * day + 0.01, 0.42 * day + 0.015);
    const wave = 1 + Math.sin(time * 11) * 0.05 + Math.sin(time * 17.3) * 0.04 + Math.sin(time * 5.1) * 0.05;
    this.candle.position.copy(this.shared.uCandle.value);
    this.candle.intensity = 7.5 * night * wave;
    this.flame.position.copy(this.candle.position);
    this.flame.material.opacity = night * 0.9;
    this.flame.scale.setScalar(0.42 * wave);
    this.shared.uNight.value = night;
    this.dust.material.uniforms.uTime.value = time;
    this.dust.material.uniforms.uX.value = x;
    this.dust.material.uniforms.uAlpha.value = day;
    let edge = -1;
    for (const [i, g] of this.raised) {
      g.node.visible = g.x1 > x - reach && g.x0 < x + (along > 0 ? 85 : reach);
      edge = Math.max(edge, i);
    }
    this.haze.visible = edge >= 0 && edge < this.plan.rooms.length - 1;
    if (this.haze.visible) this.haze.position.x = this.plan.rooms[edge].x1 + WALL; // сквозь арки видно далеко
    const state = `${at} ${this.leaves[0].rotation.y} ${[...this.raised].filter(([, g]) => g.node.visible).map(([i]) => i)}`;
    const changed = state !== this.cast;
    this.cast = state;
    return changed;
  }
}

const moon = new THREE.Color('#7fa0e0');
