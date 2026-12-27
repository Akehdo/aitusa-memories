// Общая часть: превращает список событий с файлами в webp + manifest.json
import { mkdir, readFile, readdir, rm, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'media');
const SMALL = 720;
const LARGE = 1920;

const exists = (p) => stat(p).then(() => true, () => false);

const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

function hueChroma(R, G, B) {
  const r = lin(R), g = lin(G), b = lin(B);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360, Math.hypot(a, bb)];
}

const BINS = 18;

async function addHues(file, bins) {
  const { data } = await sharp(file).resize(32, 32, { fit: 'fill' }).removeAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const [h, c] = hueChroma(data[i], data[i + 1], data[i + 2]);
    // квадрат насыщенности: важны яркие пятна, а не серые стены
    bins[Math.floor((h / 360) * BINS) % BINS] += c * c;
  }
}

const hueGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/** Цвет события берётся из его фото, но у соседних событий он не должен совпадать. */
function pickHue(bins, prev) {
  const ranked = bins.map((w, i) => [w, ((i + 0.5) * 360) / BINS]).sort((a, b) => b[0] - a[0]);
  const top = ranked[0][0];
  if (!top) return prev === null ? 250 : (prev + 70) % 360;
  const fit = ranked.find(([w, h]) => w > top * 0.08 && (prev === null || hueGap(h, prev) >= 45));
  return Math.round(fit ? fit[1] : (prev + 70) % 360);
}

export const readManifest = () =>
  readFile(path.join(OUT, 'manifest.json'), 'utf8').then(JSON.parse, () => ({ events: [] }));

/**
 * @param {{id:string,title:string,date:string,source:string,files?:{name:string,src:string,asShot?:boolean}[],photos?:object[],hue?:number}[]} events
 * У событий с photos снимки уже обработаны прошлым импортом, они переносятся как есть.
 * @param {{name:string,src:string}[]} commonFiles фото без события, они висят только в общем зале
 * @param {string[]} picks имена снимков событий, которые нужно повесить ещё и в общий зал
 */
export async function buildMedia(events, commonFiles = [], picks = []) {
  events = [...events].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
  await mkdir(OUT, { recursive: true });
  const keep = new Set(['manifest.json']);
  const result = [];
  let prevHue = null;

  const convert = async (files, bins) => {
    const photos = [];
    for (const { name, src, asShot } of files) {
      const s = `${name}-s.webp`;
      const l = `${name}-l.webp`;
      try {
        // asShot: камера ошиблась с меткой поворота, берём кадр как есть.
        // rotate() применяет ориентацию из EXIF; сами метаданные (включая GPS) sharp не сохраняет
        if (!(await exists(path.join(OUT, l))))
          await (asShot ? sharp(src) : sharp(src).rotate()).resize(LARGE, LARGE, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82 }).toFile(path.join(OUT, l));
        if (!(await exists(path.join(OUT, s))))
          await sharp(path.join(OUT, l)).resize(SMALL, SMALL, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 74 }).toFile(path.join(OUT, s));
        const { width, height } = await sharp(path.join(OUT, l)).metadata();
        if (bins) await addHues(path.join(OUT, s), bins);
        keep.add(s).add(l);
        photos.push({ s, l, w: width, h: height });
      } catch (e) {
        console.warn(`  пропускаю ${src}: ${e.message}`);
      }
    }
    return photos;
  };

  for (const ev of events) {
    if (ev.photos) {
      for (const p of ev.photos) keep.add(p.s).add(p.l);
      prevHue = ev.hue;
      result.push(ev);
      console.log(`  ${ev.date}  ${ev.title}: ${ev.photos.length} фото (без изменений)`);
      continue;
    }
    const bins = new Array(BINS).fill(0);
    const photos = await convert(ev.files, bins);
    if (!photos.length) continue;
    prevHue = pickHue(bins, prevHue);
    result.push({ id: ev.id, title: ev.title, date: ev.date, source: ev.source, hue: prevHue, photos });
    console.log(`  ${ev.date}  ${ev.title}: ${photos.length} фото`);
  }

  const byName = new Map(result.flatMap((e) => e.photos).map((p) => [p.s.replace(/-s\.webp$/, ''), p]));
  for (const n of picks) if (!byName.has(n)) console.warn(`  для общего зала нет снимка ${n}`);
  const common = [...picks.map((n) => byName.get(n)).filter(Boolean), ...(await convert(commonFiles))];
  if (common.length) console.log(`  Общий зал: ${common.length} фото`);

  // убираем то, чего больше нет в манифесте (скрытые и удалённые фото)
  for (const f of await readdir(OUT)) if (!keep.has(f)) await rm(path.join(OUT, f));
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({ events: result, common }));
  return result;
}
