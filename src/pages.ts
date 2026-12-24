import { type Event, type Manifest, calm, el, eventsCount, ground, longDate, media } from './data';

const go = (hash: string) => { location.hash = hash; };
const SHUT = 'cubic-bezier(.76,0,.18,1)';
const OUT = 'cubic-bezier(.2,.9,.2,1)';
const SMALL = 720; // длинная сторона миниатюры, как в scripts/media.mjs
const RHYTHM = [1, 2, 3, 2, 1, 3, 2, 3]; // сколько снимков в ряду: крупный план чередуется с мелкими

const ICONS = {
  prev: 'M15 4l-8 8 8 8',
  next: 'M9 4l8 8-8 8',
  close: 'M5 5l14 14M19 5L5 19',
  save: 'M12 3v12M6 10l6 6 6-6M4 20h16',
};
function icon(name: keyof typeof ICONS) {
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
export function words(text: string): Node[] {
  return text.split(/\s+/).flatMap((w, i) => {
    const inner = el('span', { textContent: w });
    inner.style.setProperty('--i', String(i));
    const word = el('span', { className: 'word' }, inner);
    return i ? [document.createTextNode(' '), word] : [word];
  });
}

export class Pages {
  private index = document.querySelector<HTMLElement>('#index')!;
  private event = document.querySelector<HTMLElement>('#event')!;
  private box = document.querySelector<HTMLDialogElement>('#box')!;
  private img = el('img', { className: 'shot', draggable: false });
  private count = el('p', { className: 'box-count' });
  private film = el('div', { className: 'film' });
  private save = el('a', { className: 'btn' }, icon('save'), el('span', { textContent: 'Скачать' }));
  private indexScroll = 0;
  private byId: Map<string, Event>;
  private shown: Event | null = null;
  private current = -1;
  private closing = false;
  private watcher: IntersectionObserver;

  constructor(private m: Manifest) {
    this.byId = new Map(m.events.map((e) => [e.id, e]));
    this.watcher = new IntersectionObserver((list) => {
      let i = 0;
      for (const e of list) {
        if (!e.isIntersecting) continue;
        (e.target as HTMLElement).style.setProperty('--i', String(i++));
        e.target.classList.add('in');
        this.watcher.unobserve(e.target);
      }
    }, { rootMargin: '0px' });
    this.buildIndex();
    this.bindBox();
  }

  /** Показывает страницу по адресу. true, если она закрывает тоннель. */
  route(): boolean {
    const [, page, id, n] = location.hash.split('/');
    const ev = page === 'e' ? this.byId.get(id) : undefined;
    // закрытую страницу собираем заново, чтобы анимация появления сыграла снова
    if (ev && (this.shown !== ev || this.event.hidden)) this.buildEvent(ev);
    this.toggle(this.index, page === 'events');
    this.toggle(this.event, !!ev);
    const i = Number(n) - 1;
    if (ev?.photos[i]) this.openBox(ev, i);
    else this.closeBox();
    document.title = ev ? `${ev.title} · AITUSA Memories` : 'AITUSA Memories';
    return page === 'events' || !!ev;
  }

  private toggle(node: HTMLElement, on: boolean) {
    const isOn = !node.hidden && !node.dataset.leaving;
    if (isOn === on) return;
    node.getAnimations().forEach((a) => a.cancel());
    if (on) {
      delete node.dataset.leaving;
      node.hidden = false;
      node.inert = false;
      node.scrollTop = node === this.index ? this.indexScroll : 0;
      node.focus({ preventScroll: true });
      if (!calm.matches) node.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0)' }], { duration: 700, easing: SHUT });
      return;
    }
    if (node === this.index) this.indexScroll = node.scrollTop; // «назад» вернёт на то же место
    node.inert = true;
    if (calm.matches) { node.hidden = true; return; }
    node.dataset.leaving = '1';
    node.animate([{ clipPath: 'inset(0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 550, easing: SHUT, fill: 'forwards' })
      .finished.then(() => { node.hidden = true; delete node.dataset.leaving; }, () => {});
  }

  // ---------- список событий ----------

  /** Событие во всю ширину: название на своём цвете и лента снимков под ним. */
  private band(e: Event, note = '') {
    const strip = el('span', { className: 'strip', ariaHidden: 'true' });
    for (const p of e.photos.slice(0, 9)) {
      strip.append(el('img', { src: media(p.s), alt: '', width: p.w, height: p.h, loading: 'lazy', decoding: 'async' }));
    }
    const a = el('a', { className: 'band', href: `#/e/${e.id}` },
      el('span', { className: 'band-head' },
        el('span', { className: 'band-name' },
          ...(note ? [el('span', { className: 'band-note', textContent: note })] : []),
          el('strong', { className: 'band-title', textContent: e.title })),
        el('span', { className: 'band-side' },
          el('span', { textContent: longDate(e.date) }),
          el('span', { className: 'btn btn-fill', textContent: `Смотреть ${e.photos.length} фото` }))),
      strip);
    a.style.background = ground(e.hue);
    return a;
  }

  private buildIndex() {
    const total = this.m.events.reduce((a, e) => a + e.photos.length, 0);
    this.index.append(
      el('h2', { className: 'sr', textContent: 'Все события' }),
      el('ol', { className: 'bands' }, ...this.m.events.map((e) => el('li', {}, this.band(e)))),
      el('p', { className: 'total', textContent: `${eventsCount(this.m.events.length)}, ${total} фото` }));
  }

  // ---------- страница события ----------

  private buildEvent(e: Event) {
    this.shown = e;
    this.watcher.disconnect();
    this.event.style.setProperty('--hue', String(e.hue));
    this.event.setAttribute('aria-label', e.title);

    const grid = el('div', { className: 'grid' });
    let i = 0;
    for (const row of rows(e.photos)) {
      const line = el('div', { className: `row row-${row.length}` });
      if (!i) line.append(this.facts(e));
      for (const p of row) {
        const img = el('img', { loading: i ? 'lazy' : 'eager', decoding: 'async', width: p.w, height: p.h, alt: `${e.title}, фото ${i + 1}` });
        img.sizes = row.length === 1 ? '(max-width: 700px) 100vw, 70vw' : `(max-width: 700px) 100vw, ${Math.round(100 / row.length)}vw`;
        img.srcset = `${media(p.s)} ${Math.round(SMALL * Math.min(1, p.w / p.h))}w, ${media(p.l)} ${p.w}w`;
        img.src = media(p.s);
        const a = el('a', { className: 'cell', href: `#/e/${e.id}/${i + 1}` }, img);
        a.style.setProperty('--r', (p.w / p.h).toFixed(4));
        line.append(a);
        this.watcher.observe(a);
        i++;
      }
      grid.append(line);
    }

    const parts: Node[] = [el('h2', { className: 'event-title' }, ...words(e.title)), grid];
    const all = this.m.events;
    const next = all[(all.indexOf(e) + 1) % all.length];
    if (next !== e) parts.push(this.band(next, 'Следующее событие'));
    this.event.replaceChildren(...parts);
    this.event.scrollTop = 0;
  }

  private facts(e: Event) {
    const share = el('button', { type: 'button', className: 'btn', textContent: 'Поделиться' });
    share.addEventListener('click', async () => {
      const url = `${location.href.split('#')[0]}#/e/${e.id}`;
      try {
        if (navigator.share) { await navigator.share({ title: e.title, url }); return; }
        await navigator.clipboard.writeText(url);
        share.textContent = 'Ссылка скопирована';
      } catch (err) {
        if ((err as DOMException).name === 'AbortError') return; // передумали делиться
        share.textContent = 'Не удалось скопировать';
      }
      setTimeout(() => { share.textContent = 'Поделиться'; }, 2000);
    });
    share.ariaLive = 'polite';
    return el('div', { className: 'facts' },
      el('p', { textContent: longDate(e.date) }), el('p', { textContent: `${e.photos.length} фото` }), share);
  }

  // ---------- просмотр фото ----------

  private bindBox() {
    const button = (name: keyof typeof ICONS, text: string, fn: () => void, wide = false) => {
      const n = el('button', { type: 'button', className: `btn ${wide ? '' : 'btn-icon'}`, ariaLabel: text }, icon(name));
      if (wide) n.append(el('span', { textContent: text }));
      n.addEventListener('click', fn);
      return n;
    };
    const stage = el('div', { className: 'stage' }, this.img);
    const next = button('next', 'Следующее фото', () => this.move(1));
    next.autofocus = true;
    this.box.append(
      el('div', { className: 'box-top' }, this.count, this.save, button('close', 'Закрыть', () => this.leave(), true)),
      stage,
      el('div', { className: 'box-bar' }, button('prev', 'Предыдущее фото', () => this.move(-1)), this.film, next));
    this.box.addEventListener('cancel', (e) => { e.preventDefault(); this.leave(); });
    this.box.addEventListener('keydown', (e) => {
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
      this.img.style.translate = Math.abs(dx) > Math.abs(dy) ? `${dx}px 0` : `0 ${Math.max(0, dy)}px`;
    });
    stage.addEventListener('pointercancel', () => { from = null; this.img.style.translate = ''; });
    stage.addEventListener('pointerup', (e) => {
      if (!from) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      from = null;
      this.img.style.translate = '';
      if (dy > 90 && dy > Math.abs(dx)) this.leave();
      else if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) this.move(dx < 0 ? 1 : -1);
      else if (Math.hypot(dx, dy) < 6) {
        const r = this.img.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.leave();
      }
    });
  }

  private leave() { if (this.shown) go(`/e/${this.shown.id}`); }

  private move(by: number) {
    if (!this.shown) return;
    const n = this.shown.photos.length;
    this.jump((this.current + by + n) % n);
  }

  private jump(i: number) {
    if (!this.shown || this.closing) return;
    // листание не засоряет историю: «назад» в браузере сразу вернёт к событию
    history.replaceState(null, '', `#/e/${this.shown.id}/${i + 1}`);
    this.route();
  }

  private thumb(i: number) {
    return this.event.querySelectorAll<HTMLElement>('.cell')[i];
  }

  private openBox(e: Event, i: number) {
    const fresh = !this.box.open || this.closing;
    if (!fresh && this.current === i) return;
    const was = this.current;
    const n = e.photos.length;
    this.current = i;
    this.closing = false;
    this.box.classList.remove('closing');
    const p = e.photos[i];
    this.img.style.setProperty('--r', String(p.w / p.h));
    this.img.style.backgroundImage = `url("${media(p.s)}")`; // пока грузится большое, видно маленькое
    this.img.src = media(p.l);
    this.img.alt = `${e.title}, фото ${i + 1}`;
    this.count.textContent = `${i + 1} из ${n}`;
    this.box.style.setProperty('--lit', ground(e.hue));
    this.save.href = media(p.l);
    this.save.download = p.l;
    for (const j of [i + 1, i - 1 + n]) new Image().src = media(e.photos[j % n].l);
    if (!this.box.open) this.box.showModal();
    this.markFilm(e, i, fresh);
    this.img.getAnimations().forEach((a) => a.cancel());
    if (calm.matches) return;
    if (fresh) this.img.animate([this.fromThumb(i), { transform: 'none' }], { duration: 520, easing: OUT });
    else {
      const dir = (i - was + n) % n <= n / 2 ? 1 : -1;
      this.img.animate([{ transform: `translateX(${dir * 45}vw) rotate(${dir * 5}deg)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 420, easing: OUT });
    }
  }

  /** Лента миниатюр: видно, где мы, и можно перейти к любому снимку. */
  private markFilm(e: Event, i: number, fresh: boolean) {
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

  /** Положение, из которого фото вырастает: его же миниатюра в сетке. */
  private fromThumb(i: number): Keyframe {
    const a = this.thumb(i)?.getBoundingClientRect();
    const b = this.img.getBoundingClientRect();
    if (!a?.width || !b.width || a.bottom < 0 || a.top > innerHeight) return { transform: 'scale(.8)' };
    const x = a.x + a.width / 2 - b.x - b.width / 2;
    const y = a.y + a.height / 2 - b.y - b.height / 2;
    return { transform: `translate(${x}px, ${y}px) scale(${a.width / b.width})` };
  }

  private closeBox() {
    if (!this.box.open || this.closing) return;
    const t = this.thumb(this.current);
    t?.scrollIntoView({ block: 'nearest' });
    const done = () => {
      if (!this.closing) return; // за время анимации успели открыть другое фото
      this.closing = false;
      this.box.classList.remove('closing');
      this.box.close();
      t?.focus({ preventScroll: true });
    };
    this.closing = true;
    if (calm.matches) return done();
    this.box.classList.add('closing');
    this.img.animate([{ transform: 'none' }, this.fromThumb(this.current)], { duration: 320, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' })
      .finished.then(done, () => {});
  }
}
