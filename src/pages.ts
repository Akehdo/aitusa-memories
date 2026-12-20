import { type Event, type Manifest, calm, el, eventsCount, ground, longDate, media } from './data';

const go = (hash: string) => { location.hash = hash; };
const SHUT = 'cubic-bezier(.76,0,.18,1)';
const OUT = 'cubic-bezier(.2,.9,.2,1)';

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
  private save = el('a', { className: 'btn', textContent: 'Скачать' });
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
      node.scrollTop = 0;
      node.focus({ preventScroll: true });
      if (!calm.matches) node.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0)' }], { duration: 700, easing: SHUT });
      return;
    }
    node.inert = true;
    if (calm.matches) { node.hidden = true; return; }
    node.dataset.leaving = '1';
    node.animate([{ clipPath: 'inset(0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 550, easing: SHUT, fill: 'forwards' })
      .finished.then(() => { node.hidden = true; delete node.dataset.leaving; }, () => {});
  }

  // ---------- список событий ----------

  private buildIndex() {
    const peek = el('img', { className: 'peek', alt: '' });
    const list = el('ol', { className: 'rows' });
    for (const e of this.m.events) {
      const a = el('a', { href: `#/e/${e.id}` },
        el('span', { className: 'row-title', textContent: e.title }),
        el('span', { className: 'row-meta', textContent: `${longDate(e.date)}, ${e.photos.length} фото` }));
      a.style.setProperty('--hue', String(e.hue));
      a.addEventListener('pointerenter', (ev) => {
        if (ev.pointerType !== 'mouse') return;
        peek.src = media(e.photos[0].s);
        peek.classList.add('on');
      });
      a.addEventListener('pointerleave', () => peek.classList.remove('on'));
      list.append(el('li', {}, a));
    }
    list.addEventListener('pointermove', (e) => {
      peek.style.translate = `${Math.min(e.clientX + 28, innerWidth - 340)}px ${Math.min(e.clientY - 110, innerHeight - 260)}px`;
    });
    const total = this.m.events.reduce((a, e) => a + e.photos.length, 0);
    this.index.append(
      el('header', { className: 'sheet-top' },
        el('p', { textContent: `${eventsCount(this.m.events.length)}, ${total} фото` }),
        el('a', { className: 'btn', href: '#/', textContent: 'В тоннель' })),
      list, peek);
  }

  // ---------- страница события ----------

  private buildEvent(e: Event) {
    this.shown = e;
    this.watcher.disconnect();
    this.event.style.setProperty('--hue', String(e.hue));
    this.event.setAttribute('aria-label', e.title);

    const grid = el('ul', { className: 'grid' });
    e.photos.forEach((p, i) => {
      const img = el('img', { loading: 'lazy', decoding: 'async', width: p.w, height: p.h, alt: `${e.title}, фото ${i + 1}`, src: media(p.s) });
      const li = el('li', {}, el('a', { href: `#/e/${e.id}/${i + 1}` }, img));
      li.style.setProperty('--r', (p.w / p.h).toFixed(4));
      grid.append(li);
      this.watcher.observe(li);
    });

    const parts: Node[] = [
      el('header', { className: 'sheet-top' },
        el('p', { textContent: `${longDate(e.date)}, ${e.photos.length} фото` }),
        el('a', { className: 'btn', href: '#/', textContent: 'В тоннель' })),
      el('h2', { className: 'event-title' }, ...words(e.title)),
      grid,
    ];
    const all = this.m.events;
    const next = all[(all.indexOf(e) + 1) % all.length];
    if (next !== e) {
      const a = el('a', { className: 'next', href: `#/e/${next.id}` },
        el('span', { textContent: 'Следующее событие' }),
        el('strong', { textContent: next.title }));
      a.style.background = ground(next.hue);
      parts.push(a);
    }
    this.event.replaceChildren(...parts);
    this.event.scrollTop = 0;
  }

  // ---------- просмотр фото ----------

  private bindBox() {
    const button = (text: string, fn: () => void, cls = '') => {
      const n = el('button', { type: 'button', className: `btn ${cls}`, textContent: text });
      n.addEventListener('click', fn);
      return n;
    };
    const stage = el('div', { className: 'stage' }, this.img);
    this.box.append(stage, el('div', { className: 'box-bar' }, this.count,
      button('Назад', () => this.move(-1)), button('Вперёд', () => this.move(1)), this.save,
      button('Закрыть', () => this.leave(), 'btn-fill')));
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
    if (!this.shown || this.closing) return;
    const n = this.shown.photos.length;
    // листание не засоряет историю: «назад» в браузере сразу вернёт к событию
    history.replaceState(null, '', `#/e/${this.shown.id}/${((this.current + by + n) % n) + 1}`);
    this.route();
  }

  private thumb(i: number) {
    return this.event.querySelectorAll<HTMLElement>('.grid a')[i];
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
    this.save.href = media(p.l);
    this.save.download = p.l;
    for (const j of [i + 1, i - 1 + n]) new Image().src = media(e.photos[j % n].l);
    if (!this.box.open) this.box.showModal();
    this.img.getAnimations().forEach((a) => a.cancel());
    if (calm.matches) return;
    if (fresh) this.img.animate([this.fromThumb(i), { transform: 'none' }], { duration: 520, easing: OUT });
    else {
      const dir = (i - was + n) % n <= n / 2 ? 1 : -1;
      this.img.animate([{ transform: `translateX(${dir * 45}vw) rotate(${dir * 5}deg)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 420, easing: OUT });
    }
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
