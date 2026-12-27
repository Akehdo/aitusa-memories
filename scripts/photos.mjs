// npm run photos                                   события из папок images/ и общий зал из images/общие
// npm run photos -- "C:\\путь\\к\\ChatExport" [--gap 10]   то же и экспорт Telegram
import { readFile, readdir, writeFile, stat, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { ROOT, buildMedia, readManifest } from './media.mjs';

const args = process.argv.slice(2);
let gapHours = 10;
const gi = args.indexOf('--gap');
if (gi >= 0) gapHours = Number(args.splice(gi, 2)[1]);
if (!(gapHours > 0)) fail('После --gap укажите число часов');
const dir = args[0];

function fail(text) {
  console.error(text);
  process.exit(1);
}

// content/events.json правится руками; импорт только добавляет новые события
const editsPath = path.join(ROOT, 'content', 'events.json');
const edits = JSON.parse(await readFile(editsPath, 'utf8').catch((e) => {
  if (e.code === 'ENOENT') return '{}';
  throw e;
}));

function makeEvent({ id, date, title, source, files }) {
  const e = (edits[id] ??= { title, hidden: false, exclude: [] });
  return { id, date, source, title: e.title, hidden: e.hidden, files: files.filter((f) => !e.exclude?.includes(f.name)).map((f) => ({ ...f, asShot: e.asShot?.includes(f.name) })) };
}

/** Мероприятие повторяется каждый год: берём название, которое ему уже дали в прошлый раз. */
const lastTitle = (slugName) =>
  edits[Object.keys(edits).filter((id) => id.slice(11) === slugName && !/^\d+$/.test(slugName)).sort().at(-1)]?.title;

const plain = (t) => (Array.isArray(t) ? t.map((x) => (typeof x === 'string' ? x : x.text)).join('') : t || '');
const capital = (s) => s[0].toUpperCase() + s.slice(1);

// ---------- папки images/<название>_ММ_ДД_ГГГГ ----------

// адреса страниц и файлов только латиницей: кириллица в ссылках превращается в %D0%BF…
const LATIN = Object.fromEntries(
  'а:a б:b в:v г:g д:d е:e ё:e ж:zh з:z и:i й:y к:k л:l м:m н:n о:o п:p р:r с:s т:t у:u ф:f х:kh ц:ts ч:ch ш:sh щ:sch ъ: ы:y ь: э:e ю:yu я:ya ә:a ғ:g қ:q ң:n ө:o ұ:u ү:u һ:h і:i'
    .split(' ').map((p) => p.split(':')),
);
const slug = (s) =>
  s.normalize('NFC').toLowerCase().replace(/[^a-z0-9]/g, (c) => LATIN[c] ?? '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'x';

const imagesIn = async (folder, id) =>
  (await readdir(folder))
    .filter((f) => /\.(jpe?g|png|webp|avif|tiff?)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((f) => ({ name: `${id}-${slug(path.parse(f).name)}`, src: path.join(folder, f) }));

const COMMON = ['общие', 'common'];
const commonFiles = [];

async function fromFolders() {
  const root = path.join(ROOT, 'images');
  const dirs = (await readdir(root, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory());
  const events = [];
  for (const { name } of dirs) {
    if (COMMON.includes(name.normalize('NFC').toLowerCase())) {
      const skip = edits.common?.exclude ?? [];
      commonFiles.push(...(await imagesIn(path.join(root, name), 'common')).filter((f) => !skip.includes(f.name)));
      continue;
    }
    const m = name.match(/^(.+?)_(\d{2})_(\d{2})_(\d{4})$/);
    const date = m && `${m[4]}-${m[2]}-${m[3]}`;
    if (!m || Number.isNaN(Date.parse(date))) {
      console.warn(`  пропускаю images/${name}: нужно имя вида nazvanie_ММ_ДД_ГГГГ`);
      continue;
    }
    const id = `${date}-${slug(m[1])}`;
    const files = await imagesIn(path.join(root, name), id);
    events.push(makeEvent({ id, date, source: 'folder', title: lastTitle(slug(m[1])) ?? capital(m[1].normalize('NFC').replace(/[-_]+/g, ' ')), files }));
  }
  return events;
}

// ---------- экспорт Telegram Desktop (JSON) ----------

const dateTitle = (d) =>
  new Date(`${d}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');

function guessTitle(group) {
  for (const { text } of group) {
    const line = text.split('\n').map((l) => l.replace(/https?:\S+|[@#]/g, '').replace(/_/g, ' ').trim()).find(Boolean);
    if (!line) continue;
    const short = line.length > 48 ? `${line.slice(0, 47).replace(/\s+\S*$/, '')}…` : line;
    return short[0].toUpperCase() + short.slice(1);
  }
  return dateTitle(group[0].date);
}

async function fromTelegram() {
  let chat;
  try {
    chat = JSON.parse(await readFile(path.join(dir, 'result.json'), 'utf8'));
  } catch (e) {
    fail(`Не удалось прочитать result.json в «${dir}». В Telegram Desktop выберите формат экспорта JSON.\n${e.message}`);
  }
  const shots = [];
  for (const m of chat.messages ?? []) {
    const rel = m.photo ?? (m.mime_type?.startsWith('image/') && m.media_type !== 'sticker' ? m.file : null);
    if (!rel) continue;
    const src = path.join(dir, rel);
    if (!(await stat(src).then((s) => s.isFile(), () => false))) continue; // «File not included»
    shots.push({
      src,
      time: Number(m.date_unixtime) * 1000,
      date: m.date.slice(0, 10),
      text: plain(m.text).trim(),
      name: `${m.date.slice(0, 10)}-${createHash('sha1').update(`${m.id}`).digest('hex').slice(0, 8)}`,
    });
  }
  if (!shots.length) {
    fail('В экспорте нет фотографий. Проверьте, что при экспорте отмечены «Фотографии».');
  }
  shots.sort((a, b) => a.time - b.time);

  // Новое событие начинается, если в группе несколько часов не было фотографий
  const groups = [];
  for (const s of shots) {
    const g = groups.at(-1);
    if (g && s.time - g.at(-1).time < gapHours * 3600e3) g.push(s);
    else groups.push([s]);
  }

  const used = {};
  return groups.map((g) => {
    const date = g[0].date;
    const n = (used[date] = (used[date] ?? 0) + 1);
    return makeEvent({ id: n > 1 ? `${date}-${n}` : date, date, source: 'telegram', title: guessTitle(g), files: g });
  });
}

// ---------- сборка ----------

// без экспорта события из Telegram остаются такими, какими их сделал прошлый импорт
const telegram = dir
  ? await fromTelegram()
  : (await readManifest()).events.filter((e) => e.source === 'telegram')
      .map((e) => ({ ...e, title: edits[e.id]?.title ?? e.title, hidden: edits[e.id]?.hidden }));
const events = [...(await fromFolders()), ...telegram].filter((e) => !e.hidden);
if (!events.length) fail('Фотографий не нашлось: положите папку в images/ или укажите экспорт Telegram.');

// снимки событий, отмеченные в events.json как общие
const picks = events.flatMap((e) => edits[e.id]?.common ?? []);
const done = await buildMedia(events, commonFiles, picks);
await mkdir(path.dirname(editsPath), { recursive: true });
await writeFile(editsPath, JSON.stringify(edits, null, 2) + '\n');
console.log(`Готово, событий на сайте: ${done.length}. Названия правятся в content/events.json, после правки запустите импорт снова.`);
