import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Точка профиля: [отступ наружу, выступ к зрителю] в метрах. */
export type Point = [number, number];
/** Полоса профиля сглажена внутри себя, а на стыке с соседней остаётся острая грань. */
export type Strip = Point[];

/** Кривая между двумя точками: выкружка (изгиб внутрь) или вал (изгиб наружу). */
export function curve(a: Point, bend: Point, b: Point, n = 6): Strip {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, s = 1 - t;
    return [s * s * a[0] + 2 * s * t * bend[0] + t * t * b[0], s * s * a[1] + 2 * s * t * bend[1] + t * t * b[1]];
  });
}

export const scale = (strips: Strip[], k: number, depth = k): Strip[] => strips.map((s) => s.map(([o, d]) => [o * k, d * depth]));

interface Carve { step: number; depth: number; cuts: number }

/**
 * Протягивает профиль вдоль контура, как лепщик тянет шаблон по гипсу. Углы сходятся «в ус».
 * Контур обходим против часовой стрелки, глубина растёт к зрителю (+z).
 * carve нарезает поперечный узор: ложки на багете.
 */
export function sweep(path: THREE.Vector2[], closed: boolean, strips: Strip[], carve?: Carve): THREE.BufferGeometry {
  const n = path.length;
  const count = closed ? n : n - 1;
  const dir = Array.from({ length: count }, (_, i) => path[(i + 1) % n].clone().sub(path[i]).normalize());
  const out = (d: THREE.Vector2) => new THREE.Vector2(d.y, -d.x);
  const miter = path.map((_, i) => {
    const before = closed ? dir[(i - 1 + count) % count] : dir[Math.max(0, i - 1)];
    const after = closed ? dir[i % count] : dir[Math.min(count - 1, i)];
    const a = out(before), b = out(after);
    return a.clone().add(b).divideScalar(1 + a.dot(b));
  });
  const pos: number[] = [], index: number[] = [];
  for (let i = 0; i < count; i++) {
    const p = path[i], q = path[(i + 1) % n], mp = miter[i], mq = miter[(i + 1) % n];
    const len = p.distanceTo(q);
    const waves = carve ? Math.max(1, Math.round(len / carve.step)) : 1;
    const steps = carve ? waves * carve.cuts : 1;
    for (const strip of strips) {
      const base = pos.length / 3;
      for (let t = 0; t <= steps; t++) {
        const k = t / steps;
        const dent = carve ? carve.depth * (1 - Math.abs(Math.sin(Math.PI * k * waves))) : 0;
        strip.forEach(([o, d], j) => {
          // узор глубже в середине полосы и сходит на нет у её краёв
          const cut = dent * Math.sin((Math.PI * j) / (strip.length - 1));
          pos.push(p.x + mp.x * o + (q.x + mq.x * o - p.x - mp.x * o) * k, p.y + mp.y * o + (q.y + mq.y * o - p.y - mp.y * o) * k, d - cut);
        });
      }
      const w = strip.length;
      for (let t = 0; t < steps; t++) for (let j = 0; j < w - 1; j++) {
        const a = base + t * w + j;
        index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Контур прямоугольника с центром в (cx, cy). */
export const rect = (cx: number, cy: number, w: number, h: number) => [
  new THREE.Vector2(cx - w / 2, cy - h / 2), new THREE.Vector2(cx + w / 2, cy - h / 2),
  new THREE.Vector2(cx + w / 2, cy + h / 2), new THREE.Vector2(cx - w / 2, cy + h / 2),
];

/** Контур арки от правого подножия через верх к левому. */
export function arch(cx: number, w: number, spring: number, foot = 0, n = 44) {
  const r = w / 2;
  const pts = [new THREE.Vector2(cx + r, foot)];
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n;
    pts.push(new THREE.Vector2(cx + Math.cos(a) * r, spring + Math.sin(a) * r));
  }
  pts.push(new THREE.Vector2(cx - r, foot));
  return pts;
}

export const hole = (pts: THREE.Vector2[]) => { const p = new THREE.Path(); p.setFromPoints(pts); return p; };

export function box(w: number, h: number, d: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

/** Складывает геометрию в одну: один материал рисуется за один вызов. */
export function merge(list: THREE.BufferGeometry[], keep: string[] = ['position', 'normal']) {
  const ready = list.map((g) => {
    const f = g.index ? g : g.clone().setIndex([...Array(g.attributes.position.count).keys()]);
    for (const name of Object.keys(f.attributes)) if (!keep.includes(name)) f.deleteAttribute(name);
    return f;
  });
  const g = mergeGeometries(ready, false)!;
  list.forEach((x) => x.dispose());
  return g;
}

// ---------- профили ----------

/** Парадный багет: ложчатый вал между полочками. Единица ширины. */
export const GILT: { plain: Strip[]; carved: Strip[] } = {
  plain: [
    [[0, 0.12], [0, 0.3]], [[0, 0.3], [0.05, 0.33], [0.09, 0.3]],
    curve([0.09, 0.3], [0.34, 0.26], [0.42, 0.6], 8),
    [[0.42, 0.6], [0.47, 0.6]],
    [[0.86, 0.56], [0.93, 0.56]], curve([0.93, 0.56], [1, 0.5], [1, 0.3], 4), [[1, 0.3], [1, 0]],
  ],
  carved: [curve([0.47, 0.6], [0.66, 1.16], [0.86, 0.56], 8)],
};
/** Строгая рама: тёмное дерево с золотым кантом у снимка. */
export const EBONY: { gold: Strip[]; wood: Strip[] } = {
  gold: [[[0, 0.1], [0, 0.4]], curve([0, 0.4], [0.07, 0.5], [0.16, 0.38], 4)],
  wood: [curve([0.16, 0.38], [0.42, 0.4], [0.56, 0.72], 6), [[0.56, 0.72], [0.84, 0.78]], curve([0.84, 0.78], [1, 0.76], [1, 0.5], 5), [[1, 0.5], [1, 0]]],
};
/** Филёнка стены: мягкий валик и золочёная нитка внутри. */
export const PANEL: { paint: Strip[]; gold: Strip[] } = {
  gold: [curve([0, 0], [0.012, 0.022], [0.024, 0.004], 4)],
  paint: [curve([0.03, 0], [0.032, 0.03], [0.05, 0.03], 4), curve([0.05, 0.03], [0.07, 0.026], [0.078, 0.012], 4), [[0.078, 0.012], [0.092, 0.012], [0.095, 0]]],
};
/** Наличник двери и окна. */
export const CASING: Strip[] = [
  [[0, -0.02], [0, 0.03]], [[0, 0.03], [0.05, 0.035]], curve([0.05, 0.035], [0.06, 0.075], [0.11, 0.06], 5), [[0.11, 0.06], [0.17, 0.062]],
  curve([0.17, 0.062], [0.19, 0.12], [0.24, 0.1], 5), [[0.24, 0.1], [0.24, 0]],
];
