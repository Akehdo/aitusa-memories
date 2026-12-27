import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { type HtmlTagDescriptor, type Plugin, defineConfig } from 'vite';

const MANIFEST = 'public/media/manifest.json';
const MUSIC = 'public/music';
const FONTS = /(forum-(cyrillic|latin)-400|ysabeau-(cyrillic|latin)-wght)-normal-[^/]*\.woff2$/;

/**
 * Чтобы браузер не узнавал о файлах по цепочке, страница сразу несёт список фото
 * и просит шрифты, трёхмерную часть и первые снимки одновременно.
 */
function headstart(): Plugin {
  return {
    name: 'headstart',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        if (!existsSync(MANIFEST)) return [];
        const text = readFileSync(MANIFEST, 'utf8');
        const m = JSON.parse(text) as { events: { photos: { s: string }[] }[]; common?: { s: string }[] };
        const tags: HtmlTagDescriptor[] = [
          { tag: 'script', attrs: { type: 'application/json', id: 'manifest' }, children: text.replace(/</g, '\\u003c'), injectTo: 'body' },
        ];
        const songs = existsSync(MUSIC) ? readdirSync(MUSIC).filter((f) => /\.(mp3|m4a|ogg|opus)$/i.test(f)) : [];
        if (songs.length) tags.push({ tag: 'script', attrs: { type: 'application/json', id: 'music' }, children: JSON.stringify(songs).replace(/</g, '\\u003c'), injectTo: 'body' });
        if (!ctx.bundle) return tags;
        const files = Object.values(ctx.bundle);
        for (const f of files.filter((x) => FONTS.test(x.fileName))) {
          tags.push({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `./${f.fileName}`, crossorigin: '' }, injectTo: 'head' });
        }
        // альбому по прямой ссылке ни 3D, ни снимки со стены не нужны
        const gallery = files.find((x) => x.type === 'chunk' && x.isDynamicEntry && x.name === 'gallery');
        const first = (m.common?.length ? m.common : m.events[0]?.photos ?? []).slice(0, 5).map((p) => `./media/${p.s}`);
        tags.push({
          tag: 'script',
          children: `if(location.hash.length<3){const a=(r,h,t)=>{const l=document.createElement('link');l.rel=r;l.href=h;l.crossOrigin='';if(t)l.as=t;document.head.append(l)};`
            + `${gallery ? `a('modulepreload','./${gallery.fileName}');` : ''}${JSON.stringify(first)}.forEach(u=>a('preload',u,'fetch'))}`,
          injectTo: 'head',
        });
        return tags;
      },
    },
  };
}

// относительные пути: сайт работает и в корне домена, и в подпапке GitHub Pages
export default defineConfig({ base: './', plugins: [headstart()], build: { chunkSizeWarningLimit: 700 } });
