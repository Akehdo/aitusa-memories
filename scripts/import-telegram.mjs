// npm run photos -- "C:\путь\к\ChatExport_2026-12-20"  [--gap 10]
import { readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { ROOT, buildMedia } from './media.mjs';

const args = process.argv.slice(2);
let gapHours = 10;
const gi = args.indexOf('--gap');
if (gi >= 0) gapHours = Number(args.splice(gi, 2)[1]);
const dir = args[0];
if (!dir || !(gapHours > 0)) {
  console.error('Укажите папку экспорта: npm run photos -- "C:\\...\\ChatExport_2026-12-20" [--gap часы]');
  process.exit(1);
}

let chat;
try {
  chat = JSON.parse(await readFile(path.join(dir, 'result.json'), 'utf8'));
} catch (e) {
  console.error(`Не удалось прочитать result.json в «${dir}». В Telegram Desktop выберите формат экспорта JSON.\n${e.message}`);
  process.exit(1);
}

const plain = (t) => (Array.isArray(t) ? t.map((x) => (typeof x === 'string' ? x : x.text)).join('') : t || '');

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
  console.error('В экспорте нет фотографий. Проверьте, что при экспорте отмечены «Фотографии».');
  process.exit(1);
}
shots.sort((a, b) => a.time - b.time);

// Новое событие начинается, если в группе несколько часов не было фотографий
const groups = [];
for (const s of shots) {
  const g = groups.at(-1);
  if (g && s.time - g.at(-1).time < gapHours * 3600e3) g.push(s);
  else groups.push([s]);
}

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

// content/events.json правится руками; импорт только добавляет новые события
const editsPath = path.join(ROOT, 'content', 'events.json');
const raw = await readFile(editsPath, 'utf8').catch((e) => {
  if (e.code === 'ENOENT') return '{}';
  throw e;
});
const edits = JSON.parse(raw);

const used = {};
const events = groups.map((g) => {
  const date = g[0].date;
  const n = (used[date] = (used[date] ?? 0) + 1);
  const id = n > 1 ? `${date}-${n}` : date;
  const e = (edits[id] ??= { title: guessTitle(g), hidden: false, exclude: [] });
  return {
    id, date, title: e.title, hidden: e.hidden,
    files: g.filter((s) => !e.exclude?.includes(s.name)).map(({ name, src }) => ({ name, src })),
  };
});

console.log(`Фото: ${shots.length}, событий: ${events.length}`);
const done = await buildMedia(events.filter((e) => !e.hidden).reverse());
await mkdir(path.dirname(editsPath), { recursive: true });
await writeFile(editsPath, JSON.stringify(edits, null, 2) + '\n');
console.log(`Готово: ${done.length} событий на сайте. Названия можно поправить в content/events.json и запустить импорт снова.`);
