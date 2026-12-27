import { COMMON, type Hall, type Photo, about, calm, count, el, kin, longDate, media, whenShort } from './data';
import type { Frame, Gallery } from './gallery';
import { musicButton } from './music';

const go = (hash: string) => { location.hash = hash; };
const SLOW = 'cubic-bezier(.65,0,.15,1)';
// страницы открываются аркой, как проход в соседний зал
const ARCH = 'inset(24% 36% 0% 36% round 50vw 50vw 0 0)', FULL = 'inset(0% 0% 0% 0% round 0 0 0 0)';
const OUT = 'cubic-bezier(.2,.9,.2,1)';
const SMALL = 720; // длинная сторона миниатюры, как в scripts/media.mjs
const RHYTHM = [1, 2, 3, 2, 1, 3, 2, 3]; // сколько снимков в ряду: крупный план чередуется с мелкими

const ICONS = {
  prev: 'M15 4l-8 8 8 8',
  next: 'M9 4l8 8-8 8',
  close: 'M5 5l14 14M19 5L5 19',
  save: 'M12 3v12M6 10l6 6 6-6M4 20h16',
  flip: 'M4 9h13l-4-4M20 15H7l4 4',
  play: 'M7 4l13 8-13 8z',
  stop: 'M6 6h12v12H6z',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  mute: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM3 3l18 18',
  down: 'M4 8l8 8 8-8',
  sound: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11',
  moon: 'M20 14A8.5 8.5 0 0 1 10 4a8.5 8.5 0 1 0 10 10z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
};
export function icon(name: keyof typeof ICONS) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** Раскладывает снимки по рядам. Одинокий последний снимок становится крупным планом. */
function rows<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0, k = 0; i < list.length; k++) {
    const n = RHYTHM[k % RHYTHM.length];
    out.push(list.slice(i, i + n));
    i += n;
  }
  return out;
}

/** Слова выезжают из-под строки по очереди. */
function words(text: string): Node[] {
  return text.split(/\s+/).flatMap((w, i) => {
    const inner = el('span', { textContent: w });
    inner.style.setProperty('--i', String(i));
    const word = el('span', { className: 'word' }, inner);
    return i ? [document.createTextNode(' '), word] : [word];
  });
}

export class Pages {
  gallery: Gallery | null = null; // появится, когда загрузится трёхмерная часть
  private header = document.querySelector<HTMLElement>('#top')!;
  private index = document.querySelector<HTMLElement>('#halls')!;
  private album = document.querySelector<HTMLElement>('#album')!;
  private box = document.querySelector<HTMLDialogElement>('#box')!;
  private img = el('img', { className: 'shot', draggable: false });
  private back = el('div', { className: 'back' });
  private card = el('div', { className: 'card' }, el('div', { className: 'turn' },
    el('div', { className: 'front' }, this.img), this.back));
  private counter = el('p', { className: 'box-count' });
  private film = el('div', { className: 'film' });
  private save = el('a', { className: 'btn' }, icon('save'), el('span', { textContent: 'Скачать' }));
  private flip = el('button', { type: 'button', className: 'btn' }, icon('flip'), el('span', { textContent: 'Перевернуть' }));
  private indexScroll = 0;
  private byId: Map<string, Hall>;
  private shown: Hall | null = null; // альбом, который сейчас собран
  private viewed: Hall | null = null; // чьи снимки листают
  private onWall = false; // фото открыли со стены, а не из альбома
  private current = -1;
  private closing = false;
  private watcher: IntersectionObserver;

  constructor(private halls: Hall[], private solid: boolean) {
    this.byId = new Map(halls.map((h) => [h.id, h]));
    this.watcher = new IntersectionObserver((list) => {
      let i = 0;
      for (const e of list) {
        if (!e.isIntersecting) continue;
        (e.target as HTMLElement).style.setProperty('--i', String(i++));
        e.target.classList.add('in');
        e.target.querySelector('img')!.loading = 'eager';
        this.watcher.unobserve(e.target);
      }
      // на телефоне листают быстро: снимки загружаются и проявляются за пару экранов до края
    }, { root: this.album, rootMargin: matchMedia('(pointer: coarse)').matches ? '0px 0px 200%' : '0px' });
    this.buildIndex();
    this.bindBox();
    // читают вниз: шапка уходит, потянули назад: возвращается
    for (const page of [this.index, this.album]) {
      let was = 0;
      page.addEventListener('scroll', () => {
        const y = page.scrollTop;
        if (Math.abs(y - was) < 6) return;
        this.header.classList.toggle('away', y > was && y > 80);
        was = y;
      }, { passive: true });
    }
  }

  /** Показывает страницу по адресу. true, если она закрывает галерею. */
  route(): boolean {
    const [, page, id, n] = location.hash.split('/');
    const hall = page === 'e' || page === 'h' ? this.byId.get(id) : undefined;
    const album = page === 'e' ? hall : undefined;
    const list = page === 'halls' || page === 'events'; // events: старые ссылки
    // закрытый альбом собираем заново, чтобы снимки снова легли на страницы
    if (album && (this.shown !== album || this.album.hidden)) this.buildAlbum(album);
    this.toggle(this.index, list);
    this.toggle(this.album, !!album);
    if (!n) this.header.classList.remove('away');
    const i = Number(n) - 1;
    if (hall?.photos[i]) this.openBox(hall, i, page === 'h');
    else this.closeBox();
    document.title = hall ? `${hall.label} · AITUSA Memories` : 'AITUSA Memories';
    return list || !!album;
  }

  private toggle(node: HTMLElement, on: boolean) {
    const isOn = !node.hidden && !node.dataset.leaving;
    if (isOn === on) return;
    node.getAnimations().forEach((a) => a.cancel());
    const shut = { clipPath: ARCH, opacity: 0 }, open = { clipPath: FULL, opacity: 1 };
    if (on) {
      delete node.dataset.leaving;
      node.hidden = false;
      node.inert = false;
      node.scrollTop = node === this.index ? this.indexScroll : 0;
      node.focus({ preventScroll: true });
      if (!calm.matches) node.animate([shut, open], { duration: 900, easing: SLOW });
      return;
    }
    if (node === this.index) this.indexScroll = node.scrollTop; // «назад» вернёт на то же место
    node.inert = true;
    if (calm.matches) { node.hidden = true; return; }
    node.dataset.leaving = '1';
    node.animate([open, shut], { duration: 600, easing: SLOW, fill: 'forwards' })
      .finished.then(() => { node.hidden = true; delete node.dataset.leaving; }, () => {});
  }

  // ---------- все залы ----------

  /** Браузер сам берёт лёгкий или крупный файл под размер экрана. */
  private picture(p: Photo, width: number) {
    const img = el('img', { alt: '', loading: 'lazy', decoding: 'async', sizes: `${width}px` });
    img.srcset = `${media(p.s)} ${Math.round(SMALL * Math.min(1, p.w / p.h))}w, ${media(p.l)} ${p.w}w`;
    img.src = media(p.s);
    return img;
  }

  /** Вход в зал: арка, за которой виден снимок. */
  private door(h: Hall) {
    // на обложке общий снимок: такой уже отобран для общего зала
    const best = this.byId.get(COMMON)?.photos.map((q) => q.s) ?? [];
    const p = (h.date && h.photos.find((q) => best.includes(q.s))) || h.photos[Math.min(1, h.photos.length - 1)];
    const a = el('a', { className: 'door', href: `#/e/${h.id}` },
      el('span', { className: 'arch' }, el('span', {}, this.picture(p, Math.round(430 * (p.w / p.h))))),
      el('strong', { textContent: h.title }),
      el('span', { className: 'note', textContent: about(h) }));
    a.style.setProperty('--wall', h.wall);
    return a;
  }

  private buildIndex() {
    const years = [...new Set(this.halls.map((h) => h.year).filter(Boolean))];
    const parts = years.map((y) => {
      const list = this.halls.filter((h) => h.year === y);
      return el('section', { className: 'year', ariaLabel: `${y} год` },
        el('div', { className: 'year-name' }, el('h3', { textContent: y }), el('p', { className: 'note', textContent: count(list.length, 'событие', 'события', 'событий') })),
        el('div', { className: 'doors' }, ...list.map((h) => this.door(h))));
    });
    const title = el('div', {}, el('h2', { textContent: 'Все залы' }));
    if (years.length > 1) {
      title.append(el('nav', { className: 'years', ariaLabel: 'Годы' }, ...years.map((y, i) => {
        const b = el('button', { type: 'button', textContent: y });
        b.addEventListener('click', () => parts[i].scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }));
        return b;
      })));
    }
    const common = this.halls.find((h) => !h.date);
    this.index.append(el('div', { className: 'halls-head' }, title, ...(common ? [this.door(common)] : [])), ...parts);
  }

  // ---------- альбом ----------

  /** Переход к тому же мероприятию в другие годы. */
  private otherYears(h: Hall): Node[] {
    const all = kin(this.halls, h);
    if (all.length < 2) return [];
    return [el('nav', { className: 'years', ariaLabel: 'Это мероприятие по годам' }, ...all.map((x) => {
      const a = el('a', { href: `#/e/${x.id}`, textContent: whenShort(x, all) });
      if (x === h) a.ariaCurrent = 'page';
      return a;
    }))];
  }

  private buildAlbum(h: Hall) {
    this.shown = h;
    this.watcher.disconnect();
    this.album.style.setProperty('--wall', h.wall);
    this.album.setAttribute('aria-label', h.label);

    const grid = el('div', { className: 'grid' });
    let i = 0;
    for (const row of rows(h.photos)) {
      const line = el('div', { className: `row row-${row.length}` });
      for (const p of row) {
        const img = el('img', { loading: i ? 'lazy' : 'eager', decoding: 'async', width: p.w, height: p.h, alt: `${h.label}, фото ${i + 1}` });
        img.sizes = row.length === 1 ? '(max-width: 700px) 100vw, 60vw' : `(max-width: 700px) 100vw, ${Math.round(80 / row.length)}vw`;
        img.srcset = `${media(p.s)} ${Math.round(SMALL * Math.min(1, p.w / p.h))}w, ${media(p.l)} ${p.w}w`;
        img.src = media(p.s);
        const a = el('a', { className: 'cell', href: `#/e/${h.id}/${i + 1}` }, img);
        a.style.setProperty('--r', (p.w / p.h).toFixed(4));
        line.append(a);
        this.watcher.observe(a);
        i++;
      }
      grid.append(line);
    }

    const parts: Node[] = [el('div', { className: 'album-head' }, el('h2', {}, ...words(h.title)), this.facts(h), ...this.otherYears(h)), grid];
    const next = this.halls[(this.halls.indexOf(h) + 1) % this.halls.length];
    if (next !== h) parts.push(el('div', { className: 'next' }, el('h3', { textContent: 'Следующий зал' }), this.door(next)));
    this.album.replaceChildren(...parts);
    this.album.scrollTop = 0;
  }

  private facts(h: Hall) {
    const share = el('button', { type: 'button', className: 'btn', textContent: 'Поделиться' });
    share.addEventListener('click', async () => {
      const url = `${location.href.split('#')[0]}#/e/${h.id}`;
      try {
        if (navigator.share) { await navigator.share({ title: h.label, url }); return; }
        await navigator.clipboard.writeText(url);
        share.textContent = 'Ссылка скопирована';
      } catch (err) {
        if ((err as DOMException).name === 'AbortError') return; // передумали делиться
        share.textContent = 'Не удалось скопировать';
      }
      setTimeout(() => { share.textContent = 'Поделиться'; }, 2000);
    });
    share.ariaLive = 'polite';
    const facts = el('div', { className: 'facts' }, el('p', { textContent: about(h) }));
    if (this.solid) facts.append(el('a', { className: 'btn', href: `#/h/${h.id}`, textContent: 'Смотреть на стене' }));
    facts.append(share);
    return facts;
  }

  // ---------- просмотр фото ----------

  private bindBox() {
    const button = (name: keyof typeof ICONS, text: string, fn: () => void, wide = false) => {
      const n = el('button', { type: 'button', className: `btn ${wide ? '' : 'btn-icon'}`, ariaLabel: text }, icon(name));
      if (wide) n.append(el('span', { textContent: text }));
      n.addEventListener('click', fn);
      return n;
    };
    const stage = el('div', { className: 'stage' }, this.card);
    this.flip.addEventListener('click', () => this.turn(!this.card.classList.contains('turned')));
    const next = button('next', 'Следующее фото', () => this.move(1));
    next.autofocus = true;
    this.box.append(
      el('div', { className: 'box-top' }, this.counter, ...musicButton(), this.flip, this.save, button('close', 'Закрыть', () => this.leave(), true)),
      stage,
      el('div', { className: 'box-bar' }, button('prev', 'Предыдущее фото', () => this.move(-1)), this.film, next));
    addEventListener('keydown', (e) => {
      if (!this.box.open || this.closing) return;
      if (e.key === 'Escape') this.leave();
      if (e.key === 'ArrowRight') this.move(1);
      if (e.key === 'ArrowLeft') this.move(-1);
    });

    let from: { x: number; y: number } | null = null;
    stage.addEventListener('pointerdown', (e) => {
      from = { x: e.clientX, y: e.clientY };
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', (e) => {
      if (!from) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      this.card.style.translate = Math.abs(dx) > Math.abs(dy) ? `${dx}px 0` : `0 ${Math.max(0, dy)}px`;
    });
    stage.addEventListener('pointercancel', () => { from = null; this.card.style.translate = ''; });
    stage.addEventListener('pointerup', (e) => {
      if (!from) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      from = null;
      this.card.style.translate = '';
      if (dy > 90 && dy > Math.abs(dx)) this.leave();
      else if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) this.move(dx < 0 ? 1 : -1);
      else if (Math.hypot(dx, dy) < 6) {
        const r = this.card.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.leave();
      }
    });
  }

  private leave() { if (this.viewed) go(this.onWall ? '/' : `/e/${this.viewed.id}`); }

  /** На обороте, как на старой карточке, подписано, что это за снимок. */
  private turn(on: boolean) {
    this.card.classList.toggle('turned', on);
    this.flip.ariaPressed = String(on);
  }

  private inscribe(h: Hall, i: number) {
    const p = h.photos[i];
    // снимок из общего зала подписан событием, с которого он пришёл
    const from = this.halls.find((x) => x.date && x.photos.some((q) => q.s === p.s)) ?? h;
    this.back.replaceChildren(
      el('p', { className: 'back-title', textContent: from.title }),
      el('p', { textContent: from.date ? longDate(from.date) : '' }),
      el('p', { className: 'imprint', textContent: `AITUSA Memories. ${h.label}, снимок ${i + 1} из ${h.photos.length}` }));
  }

  private move(by: number) {
    if (!this.viewed) return;
    const n = this.viewed.photos.length;
    this.jump((this.current + by + n) % n);
  }

  private jump(i: number) {
    if (!this.viewed || this.closing) return;
    // листание не засоряет историю: «назад» в браузере сразу вернёт туда, откуда открыли
    history.replaceState(null, '', `#/${this.onWall ? 'h' : 'e'}/${this.viewed.id}/${i + 1}`);
    this.route();
  }

  private thumb(i: number) {
    return this.onWall ? null : this.album.querySelectorAll<HTMLElement>('.cell')[i];
  }

  private openBox(e: Hall, i: number, onWall: boolean) {
    const fresh = !this.box.open || this.closing;
    if (!fresh && this.current === i && this.viewed === e) return;
    this.viewed = e;
    this.onWall = onWall;
    if (onWall) this.gallery?.follow(e.id, i);
    this.turn(false);
    this.inscribe(e, i);
    const was = this.current;
    const n = e.photos.length;
    this.current = i;
    this.closing = false;
    this.box.classList.remove('closing');
    const p = e.photos[i];
    this.card.style.setProperty('--r', String(p.w / p.h));
    this.img.style.backgroundImage = `url("${media(p.s)}")`; // пока грузится большое, видно маленькое
    this.img.src = media(p.l);
    this.img.alt = `${e.label}, фото ${i + 1}`;
    this.counter.textContent = `${i + 1} из ${n}`;
    this.box.style.setProperty('--wall', e.wall);
    this.save.href = media(p.l);
    this.save.download = p.l;
    for (const j of [i + 1, i - 1 + n]) new Image().src = media(e.photos[j % n].l);
    // не showModal: он накрыл бы и плеер с музыкой
    if (!this.box.open) this.box.show();
    this.hush(true);
    this.markFilm(e, i, fresh);
    this.card.getAnimations().forEach((a) => a.cancel());
    if (calm.matches) return;
    if (fresh) this.card.animate([this.fromThumb(i), { transform: 'none' }], { duration: 760, easing: OUT });
    else {
      const dir = (i - was + n) % n <= n / 2 ? 1 : -1;
      this.card.animate([{ transform: `translateX(${dir * 9}vw)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 520, easing: OUT });
    }
  }

  /** Лента миниатюр: видно, где мы, и можно перейти к любому снимку. */
  private markFilm(e: Hall, i: number, fresh: boolean) {
    if (this.film.dataset.id !== e.id) {
      this.film.dataset.id = e.id;
      this.film.replaceChildren(...e.photos.map((p, j) => {
        const b = el('button', { type: 'button', ariaLabel: `Фото ${j + 1}` },
          el('img', { src: media(p.s), alt: '', loading: 'lazy', decoding: 'async', draggable: false }));
        b.addEventListener('click', () => this.jump(j));
        return b;
      }));
    }
    [...this.film.children].forEach((b, j) => { b.ariaCurrent = j === i ? 'true' : null; });
    const b = this.film.children[i] as HTMLElement;
    this.film.scrollTo({
      left: b.offsetLeft - (this.film.clientWidth - b.offsetWidth) / 2,
      behavior: fresh || calm.matches ? 'instant' : 'smooth',
    });
  }

  /** Положение, из которого фото вырастает: его рама на стене или миниатюра в альбоме. */
  private fromThumb(i: number): Keyframe {
    const a: Frame | null | undefined = this.onWall ? this.gallery?.frame(this.viewed!.id, i) : this.thumb(i)?.getBoundingClientRect();
    const b = this.card.getBoundingClientRect();
    if (!a?.width || !b.width || a.y + a.height < 0 || a.y > innerHeight) return { transform: 'scale(.8)' };
    const x = a.x + a.width / 2 - b.x - b.width / 2;
    const y = a.y + a.height / 2 - b.y - b.height / 2;
    return { transform: `translate(${x}px, ${y}px) scale(${a.width / b.width})` };
  }

  /** Пока открыто фото, до страницы под ним не добраться ни клавишей, ни скринридером. */
  private hush(on: boolean) {
    for (const n of [this.header, this.index, this.album]) n.inert = on || !!n.dataset.leaving;
    document.querySelector<HTMLElement>('#home')!.inert = on || !this.index.hidden || !this.album.hidden;
  }

  private closeBox() {
    if (!this.box.open || this.closing) return;
    const t = this.thumb(this.current);
    if (!this.onWall) t?.scrollIntoView({ block: 'nearest' });
    this.turn(false);
    const done = () => {
      if (!this.closing) return; // за время анимации успели открыть другое фото
      this.closing = false;
      this.box.classList.remove('closing');
      this.hush(false);
      this.box.close();
      t?.focus({ preventScroll: true });
    };
    this.closing = true;
    if (calm.matches) return done();
    this.box.classList.add('closing');
    this.card.animate([{ transform: 'none' }, this.fromThumb(this.current)], { duration: 460, easing: SLOW, fill: 'forwards' })
      .finished.then(done, () => {});
  }
}
