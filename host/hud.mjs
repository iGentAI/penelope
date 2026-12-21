// The head-up display: the ribbon of time at the bottom, what the lens is looking at, and small labels.
// It is written with glyphs that the universe itself drew when it was built (an atlas of its typeface).
import { HOME, planeToAddr } from './lens.mjs';
import { CELLS, SPEEDS } from './matter.mjs';
import { CLOTH_X, SHED } from '../loom/world.mjs';
import { NAME } from './isa.mjs';
import { HAND } from './cosmos.mjs';
import * as Keep from './keep.mjs';
import { Tour } from './tour.mjs';
import { Hands } from './hands.mjs';

const C = {
  ink: '#e9e2d3',
  soft: '#a9a192',
  faint: '#6c6860',
  gold: '#e5b34f',
  madder: '#e27d60',
  indigo: '#86a9e6',
  panel: 'rgba(16,18,26,.86)',
  line: 'rgba(233,226,211,.16)',
};
export let atlas = null;
export const setAtlas = a => {
  atlas = a;
};
const noticed = k => k >= 16 && k !== 24 && k !== 30 && k !== HAND; // events after which the page is painted anew

export class Hud {
  constructor(canvas, app) {
    this.c = canvas;
    this.x = canvas.getContext('2d');
    this.app = app;
    this.dirty = true;
    this.open = 0;
    this.want = 0;
    this.hot = null;
    this.zones = [];
    this.speed = 0;
    this.night = 0;
    this.tint = new Map();
    this.shared = new Map();
    this.note = null;
    this.exact = null;
    this.film = null;
    this.tour = new Tour(app);
    this.hands = new Hands(this);
  }
  get k() {
    return this.app.k;
  }
  // ---- text in the universe's own hand
  glyphs(face, color) {
    const key = face + color;
    let g = this.tint.get(key);
    if (g) return g;
    const a = atlas.faces[face],
      cv = document.createElement('canvas');
    cv.width = a.w;
    cv.height = a.h;
    const x = cv.getContext('2d');
    x.drawImage(a.img, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = color;
    x.fillRect(0, 0, a.w, a.h);
    this.tint.set(key, cv);
    return cv;
  }
  width(s, size, face = 'text') {
    if (!atlas) return s.length * size * 0.5;
    const a = atlas.faces[face],
      z = size / a.size;
    let w = 0;
    for (const ch of s) {
      const g = a.map[ch] || a.map['?'];
      w += g[4] * z;
    }
    return w;
  }
  text(s, x, y, size, color = C.ink, face = 'text', align = 0) {
    const c = this.x;
    if (!atlas) {
      c.fillStyle = color;
      c.font = `${size}px sans-serif`;
      c.textAlign = align === 1 ? 'right' : align === 2 ? 'center' : 'left';
      c.fillText(s, x, y);
      return x + this.width(s, size, face);
    }
    const a = atlas.faces[face],
      z = size / a.size,
      img = this.glyphs(face, color);
    if (align) {
      const w = this.width(s, size, face);
      x -= align === 1 ? w : w / 2;
    }
    for (const ch of s) {
      const g = a.map[ch] || a.map['?'];
      if (g[2]) c.drawImage(img, g[0], g[1], g[2], g[3], x + g[5] * z, y + g[6] * z, g[2] * z, g[3] * z);
      x += g[4] * z;
    }
    return x;
  }
  // ---- geometry of the ribbon
  // the thread of now lies at the bottom; the others, as far as they went their own way, above it, all to one scale
  common(a, b) {
    const key = a.id < b.id ? `${a.id},${b.id}` : `${b.id},${a.id}`;
    let n = this.shared.get(key);
    if (n !== undefined) return n;
    const x = a.events,
      y = b.events;
    let lo = 0,
      hi = Math.min(x.length, y.length);
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (x[m - 1] === y[m - 1]) lo = m;
      else hi = m - 1;
    }
    if (lo < x.length && lo < y.length) this.shared.set(key, lo);
    return lo;
  }
  others() {
    const c = this.app.cosmos;
    return c.branches.length < 2
      ? []
      : c.branches
          .filter(b => b !== c.cur && b.events.length > this.common(b, c.cur))
          .slice(-7)
          .reverse();
  }
  ribbon() {
    const k = this.k,
      H = this.c.height,
      rows = this.others(),
      cmd = this.commands(),
      own = 11 * rows.length + 21 * (cmd.rows - 1),
      h = (62 + own) * k * this.open,
      span = Math.max(1, this.app.cosmos.cur.events.length, ...rows.map(b => b.events.length));
    return { x: 24 * k, y: H - h, w: this.c.width - 48 * k, h, bar: H - h + (38 + own) * k, rows, span, cmd };
  }
  get tight() {
    return this.c.width < 640 * this.k;
  } // a window as narrow as that of a telephone
  // buttons one after the other, in as many rows as they need: each gets its place `x`, its width `w` and its `row`
  wrap(list, room, pad, gap) {
    const k = this.k;
    let x = 0,
      row = 0;
    for (const b of list) {
      b.w = this.width(b.s, 13 * k) + pad * k;
      if (x && x + b.w > room) {
        x = 0;
        row++;
      }
      b.x = x;
      b.row = row;
      x += b.w + (gap + (b.after || 0)) * k;
    }
    list.rows = row + 1;
    list.end = x;
    return list;
  }
  // what can be pressed on the ribbon
  commands() {
    const a = this.app,
      c = a.cosmos,
      L = [
        {
          s: '← unweave',
          f: () => {
            this.speed = this.speed < 0 ? this.speed * 2 : -1;
          },
          on: this.speed < 0,
        },
        {
          s: 'hold',
          f: () => {
            this.speed = 0;
            if (a.live) this.go(c.cur.events.length - 1);
          },
          on: !this.speed && !a.live,
        },
        {
          s: 'weave →',
          f: () => {
            this.speed = this.speed > 0 ? this.speed * 2 : 1;
          },
          on: this.speed > 0,
        },
      ];
    if (!a.live) L.push({ s: 'return to now', f: () => this.now() });
    L[L.length - 1].after = this.tight ? 0 : 14;
    if (a.lens.atHome())
      L.push({
        s: 'ask why',
        f: () => {
          a.asking = !a.asking;
          a.inside.close();
          this.dirty = true;
          if (a.asking) this.say('Now press any dot.', 5000);
        },
        on: a.asking,
      });
    L.push(
      { s: 'look inside', f: () => (a.inside.open ? a.inside.close() : a.inside.show()), on: a.inside.open },
      { s: 'keep as a file', f: () => a.asFile() },
      { s: 'as a link', f: () => a.asLink() },
      { s: 'as a picture', f: () => a.keepPicture() },
      { s: 'take up ...', f: () => this.shelf() },
    );
    return this.wrap(L, this.c.width - 48 * this.k, 14, 2);
  }
  // so much at the lower edge of the window is covered by words while one looks at matter
  low() {
    return this.tour.on ? this.tour.low() : this.covered || 0;
  }
  fit(s, size, w, face = 'text') {
    if (this.width(s, size, face) <= w) return s;
    let lo = 0,
      hi = s.length;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.width(s.slice(0, m) + '...', size, face) <= w) lo = m;
      else hi = m - 1;
    }
    return s.slice(0, lo) + '...';
  }
  // words broken into lines that fit into a width
  lines(s, size, w, face = 'text') {
    const out = [];
    let line = '';
    for (const q of s.split(' ')) {
      if (line && this.width(line + ' ' + q, size, face) > w) {
        out.push(line);
        line = '';
      }
      line = line ? line + ' ' + q : q;
    }
    if (line) out.push(line);
    return out;
  }
  eventAt(px, b = this.app.cosmos.cur) {
    const r = this.ribbon();
    return Math.min(b.events.length, Math.round(Math.max(0, Math.min(1, (px - r.x) / r.w)) * r.span));
  }
  zone(x, y, w, h, f, tip) {
    this.zones.push({ x, y, w, h, f, tip });
  }
  hit(x, y) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) return z;
    }
    return null;
  }
  // A finger that lies on one of the panels at the right may want to press something there, or to move what stands there: that is only
  // known when it is lifted, or has moved. (e is there only for the mouse)
  sheet(x) {
    const a = this.app,
      W = this.c.width;
    return [a.why, a.trial].find(p => p.open && a.lens.atHome() && x >= p.layout(this.k, W).x) || null;
  }
  down(x, y, e = null) {
    this.px = x;
    const z = this.hit(x, y);
    if (this.app.inside.over(x, y) && !(z && z.f)) {
      this.inner = { x, y, x0: x, y0: y, moved: false };
      return true;
    }
    if (z) {
      this.pressed = z;
      const s = e ? null : this.sheet(x);
      if (s) this.held = { s, y, x0: x, y0: y, z };
      else if (z.f) z.f();
      return true;
    }
    const r = this.ribbon();
    if (this.open > 0.5 && y > r.y) {
      if (y > r.bar - 16 * this.k) {
        this.scrub = true;
        this.speed = 0;
        this.move(x, y);
      }
      return true;
    }
    if (this.note && !this.note.stay) {
      this.note = null;
      this.dirty = true;
    }
    return false;
  }
  // While the thread is pulled, a moment that is far from any snapshot is not worked out at once: a near one is shown, and the right
  // one as soon as the hand rests.
  move(x, y) {
    const i = this.inner;
    if (i) {
      if (Math.hypot(x - i.x0, y - i.y0) > 6 * this.k) i.moved = true;
      if (i.moved) this.app.inside.pan(x - i.x, y - i.y, true, i.y0);
      i.x = x;
      i.y = y;
      return;
    }
    const q = this.held;
    if (q) {
      if (q.z && Math.hypot(x - q.x0, y - q.y0) > 9 * this.k) q.z = null;
      if (!q.z) q.s.wheel(q.x0, q.y - y, this.k, this.c.width);
      q.y = y;
      return;
    }
    if (this.scrub) {
      const n = this.eventAt(x),
        now = performance.now(),
        c = this.app.cosmos;
      this.target = n;
      this.dirty = true;
      if (now - (this.lastScrub || 0) > 30) {
        this.lastScrub = now;
        this.exact = null;
        if (c.cost(n) < 7e7) this.go(n);
        else {
          const i = c.before(n, c.cur),
            m = Math.min(n, (i < 0 ? 0 : c.cur.snaps[i].at) + 1);
          if (m !== c.at) this.go(m);
          this.exact = { n, at: now };
        }
      }
    }
  }
  up() {
    const i = this.inner;
    if (i) {
      this.inner = null;
      if (!i.moved) this.app.inside.press(i.x0, i.y0);
      return;
    }
    const q = this.held;
    if (q) {
      this.held = null;
      if (q.z && q.z.f) q.z.f();
      this.pressed = null;
      return;
    }
    if (this.scrub) {
      this.scrub = false;
      this.exact = null;
      if (this.target !== undefined) this.go(this.target);
    }
    this.pressed = null;
  }
  // over to another thread, at the place that was pressed
  cross(b) {
    const r = this.ribbon(),
      end = r.x + (b.events.length / r.span) * r.w,
      n =
        this.px > end - 7 * this.k
          ? b.events.length
          : Math.max(this.common(b, this.app.cosmos.cur), this.eventAt(this.px, b));
    this.speed = 0;
    this.app.look(n, b, () => {
      if (n === b.events.length) this.app.alive();
      this.dirty = true;
    });
    this.night = 1;
    this.dirty = true;
  }
  go(n) {
    this.cutFilm();
    if (this.note && this.note.greets) this.note = null; // who has found the thread of time knows his way
    const c = this.app.cosmos,
      was = c.at;
    if (n === c.cur.events.length && !this.scrub)
      this.app.look(n, c.cur, () => {
        this.app.alive();
        this.dirty = true;
      });
    else this.app.look(n);
    this.night = n < was ? 1 : this.night;
    this.dirty = true;
  }
  hover(x, y) {
    const z = this.hit(x, y),
      I = this.app.inside;
    if (I.over(x, y)) {
      const h = I.hover(x, z && z.f ? -1 : y);
      this.app.gl.style.cursor = (z && z.f) || h ? 'pointer' : 'grab';
      return true;
    }
    if (I.hot) {
      I.hot = null;
      this.dirty = true;
    }
    if (z !== this.hot) {
      this.hot = z;
      this.dirty = true;
    }
    const near = !this.tour.on && (y > this.c.height - 10 * this.k || (this.open > 0.5 && y > this.ribbon().y));
    this.near = near;
    if (near || I.open) this.want = 1;
    else if (this.app.live && !this.speed && !this.pinned && !this.shown && !(this.note && this.note.shelf))
      this.want = 0;
    this.app.gl.style.cursor = z ? 'pointer' : this.app.asking ? 'help' : this.app.gl.style.cursor;
    return !!z || (this.open > 0.5 && y > this.ribbon().y);
  }
  wheel(x, y, d) {
    if (this.open > 0.5 && y > this.ribbon().y) {
      const c = this.app.cosmos;
      this.speed = 0;
      this.go(
        Math.max(0, Math.min(c.cur.events.length, c.at + Math.sign(d) * Math.max(1, Math.round(Math.abs(d) / 30)))),
      );
      return true;
    }
    return false;
  }
  key(e) {
    if (this.tour.on && this.tour.key(e)) return true;
    if (e.key === 'Escape' && (this.app.stuck || (this.note && this.note.long))) {
      this.note = null;
      this.app.takeBack();
      return true;
    }
    if (
      e.key === 'Escape'
      && this.note
      && this.note.greets
      && (this.app.why.open || this.app.trial.open || this.app.inside.open)
    ) {
      this.note = null; // it is the panel that is meant
      this.dirty = true;
    }
    if (e.key === 'Escape' && (this.app.asking || this.note)) {
      const home = this.app.lens.atHome();
      this.app.asking = false;
      this.note = null;
      this.dirty = true;
      this.app.afterMoment();
      if (home) return true;
    }
    if (this.app.why.open && e.key === 'Escape') {
      this.app.why.close();
      return true;
    }
    if (this.app.trial.open && this.app.lens.atHome()) {
      if (e.key === 'Escape') {
        this.app.trial.close();
        return true;
      }
      if (e.key === 'Enter' && !this.app.trial.job) {
        this.app.trial.all();
        return true;
      }
    }
    if (this.app.inside.key(e)) return true;
    if (this.film && e.key === 'Escape') {
      this.cutFilm();
      return true;
    }
    const c = this.app.cosmos;
    if (e.altKey && (e.key === ',' || e.key === '≤')) {
      this.speed = this.speed < 0 ? this.speed * 2 : -1;
      this.want = 1;
      return true;
    }
    if (e.altKey && (e.key === '.' || e.key === '≥')) {
      this.speed = this.speed > 0 ? this.speed * 2 : 1;
      this.want = 1;
      return true;
    }
    if (!this.app.live && this.app.lens.atHome()) {
      if (e.key === 'ArrowLeft') {
        this.go(Math.max(0, c.at - 1));
        return true;
      }
      if (e.key === 'ArrowRight') {
        this.go(Math.min(c.cur.events.length, c.at + 1));
        return true;
      }
      if (e.key === 'Escape') {
        this.now();
        return true;
      }
    }
    return false;
  }
  // the moment before which n of the things had not happened yet that a page notices
  before(n) {
    const c = this.app.cosmos,
      ev = c.cur.events;
    let i = c.at;
    while (i > 0 && (n > 0 || !noticed(ev[i - 1].k))) if (noticed(ev[--i].k)) n--;
    return i;
  }
  now() {
    this.speed = 0;
    this.go(this.app.cosmos.cur.events.length);
    this.want = 0;
  }
  // ---- a visit, shown as it went: every moment at its time; only long pauses are made short
  watch(b, was) {
    const due = [0];
    for (let i = 1; i < b.events.length; i++)
      due.push(due[i - 1] + Math.max(0, Math.min(1300, b.events[i].w - b.events[i - 1].w)));
    this.film = { b, was, due, t: 0, pace: 1 };
    this.speed = 0;
    this.want = 1;
    this.filmNote();
  }
  filmNote() {
    const F = this.film,
      pace = p => () => {
        F.pace = p;
        this.filmNote();
      };
    this.dirty = true;
    this.note = {
      film: true,
      stay: true,
      text: ['This is a visit, as it went. Press anywhere on the page, and from there on it is yours.'],
      lines: [
        {
          text: '',
          acts: [
            F.pace ? ['hold', pace(0)] : ['go on', pace(1)],
            [F.pace > 1 ? `${F.pace} times as fast` : 'faster', pace(F.pace >= 8 ? 1 : Math.max(1, F.pace) * 2)],
            [
              'to its end',
              () => {
                const b = F.b;
                this.cutFilm();
                this.app.look(b.events.length, b, () => {
                  this.app.live = true;
                  this.app.sized();
                  this.ended(F);
                });
              },
            ],
            ['leave it', () => this.leave(F)],
          ],
        },
      ],
    };
  }
  cutFilm() {
    if (!this.film) return;
    this.film = null;
    if (this.note && this.note.film) this.note = null;
    this.dirty = true;
  }
  leave(F) {
    this.cutFilm();
    this.note = null;
    this.want = 0;
    this.app.look(F.was.events.length, F.was, () => {
      this.app.live = true;
      this.app.sized();
    });
  }
  ended(F) {
    this.note = {
      stay: true,
      text: ['Here it ended. What happens from now on is yours.'],
      lines: [
        {
          text: '',
          acts: [
            [
              'stay here',
              () => {
                this.note = null;
                this.want = 0;
                this.dirty = true;
              },
            ],
            ['back to where you were', () => this.leave(F)],
          ],
        },
      ],
    };
    this.dirty = true;
  }
  roll(dt) {
    const F = this.film,
      a = this.app,
      c = a.cosmos,
      ev = F.b.events;
    if (a.live || c.cur !== F.b || a.replay) return this.cutFilm(); // somebody has taken it into his own hands
    F.t += dt * F.pace;
    const end = performance.now() + 12;
    let moved = false;
    while (F.pace && performance.now() < end) {
      if (!c.running) {
        if (c.at >= ev.length || F.due[c.at] > F.t) break;
        c.begin(ev[c.at]);
        c.running = ev[c.at];
      }
      if (c.resume(Math.max(1, end - performance.now()))) {
        moved = true;
        a.requests(true);
      }
    }
    if (c.at < ev.length && F.due[c.at] < F.t) F.t = F.due[c.at];
    /* it takes longer here: then the clock has to wait */ if (moved) {
      if (!c.running && c.unsaved > 4e8) c.snap();
      if (!c.running) a.afterMoment();
    }
    if (c.at >= ev.length && !c.running) {
      this.cutFilm();
      a.live = true;
      a.sized();
      this.ended(F);
    }
  }
  // whose hand it was: in the past, and in a visit, the pointer is shown where it was, and a ring when it pressed something
  drawHand(x, k) {
    const I = this.app.inside,
      c = this.app.cosmos,
      ev = c.cur.events,
      at = I.open ? I.k + 1 : c.at,
      now = ev[at - 1];
    let p = null,
      q = null;
    for (let i = at - 1, stop = Math.max(0, i - 3000); i >= stop && !(p && q); i--) {
      const e = ev[i];
      if (!p && e.k >= 18 && e.k <= 21) p = e;
      if (!q && (e.k === 19 || e.k === 20)) q = e;
    }
    if (!p) return;
    const S = this.app.lens.seat(),
      X = S.x + (p.a[0] || 0) * S.f,
      Y = S.y + (p.a[1] || 0) * S.f;
    if (q) {
      const age = q.k === 19 ? 0 : Math.min(1, Math.max(0, (now.w - q.w) / 420));
      if (age < 1) {
        x.strokeStyle = `rgba(226,125,96,${(0.9 * (1 - age)).toFixed(2)})`;
        x.lineWidth = 2.4 * k;
        x.beginPath();
        x.arc(X, Y, (9 + 10 * age) * k, 0, 7);
        x.stroke();
      }
    }
    x.beginPath();
    [
      [0, 0],
      [0, 17],
      [4, 13.4],
      [6.8, 19.6],
      [9.5, 18.4],
      [6.8, 12.4],
      [12.2, 12.2],
    ].forEach(([a, b], i) => (i ? x.lineTo(X + a * k, Y + b * k) : x.moveTo(X, Y)));
    x.closePath();
    x.fillStyle = C.madder;
    x.fill();
    x.strokeStyle = 'rgba(20,22,31,.85)';
    x.lineWidth = 1.1 * k;
    x.stroke();
  }
  // the ribbon shows itself, because something on it is new
  show(ms) {
    this.shown = performance.now() + ms;
    this.want = 1;
    this.dirty = true;
  }
  // pressed among the matter: if it is a vane that holds a bit, it is turned over
  under(x, y) {
    const L = this.app.lens,
      p = L.toPlane(x, y);
    return L.cam.s > CELLS * 4 && L.matter.world
      ? L.matter.world.describe(Math.floor(p.x * CELLS), Math.floor(p.y * CELLS))
      : null;
  }
  pick(x, y) {
    const d = this.under(x, y);
    if (d && d.kind === 'bit') this.app.turnVane(d.addr, d.bit);
    this.dirty = true;
  }
  // ---- threads that were kept: notes in the lower left corner
  say(text, ms = 9000) {
    this.note = { text: [text], until: performance.now() + ms };
    this.dirty = true;
  }
  offer(s) {
    const take = () => {
      const t = document.createElement('textarea');
      t.value = s;
      t.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0';
      document.body.appendChild(t);
      t.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {}
      t.remove();
      if (ok) this.note = null;
      else this.say('This browser does not let it be copied.');
      this.dirty = true;
    };
    this.note = {
      stay: true,
      text: ['Your browser did not want this to be put on the clipboard unasked.'],
      lines: [
        {
          text: s.length > 60 ? s.slice(0, 60) + ' ...' : s.replace(/\n/g, ' '),
          acts: [
            ['copy it', take],
            [
              'never mind',
              () => {
                this.note = null;
                this.dirty = true;
              },
            ],
          ],
        },
      ],
    };
    this.dirty = true;
  }
  dropped(name, bytes) {
    this.app.takeUp(bytes);
  }
  age(t) {
    const d = new Date(t),
      n = new Date(),
      hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`,
      days = Math.round(
        (new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate()))
          / 864e5,
      );
    return days === 0
      ? `today, ${hm}`
      : days === 1
        ? `yesterday, ${hm}`
        : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}, ${hm}`;
  }
  line(t) {
    return {
      text: `${this.age(t.when)}  ·  ${t.moments.toLocaleString('en')} moments`,
      acts: [
        [
          'take it up',
          async () => {
            this.note = null;
            const v = await Keep.get(t.key);
            if (v) this.app.takeUp(v.bytes, t.key);
          },
        ],
        [
          'let it go',
          async () => {
            await Keep.drop(t.key);
            this.note = null;
            this.dirty = true;
            if (this.note === null) this.shelf();
          },
        ],
      ],
    };
  }
  // somebody who has been here before is asked whether to go on
  async greet() {
    try {
      const l = (await Keep.list()).filter(t => t.stamp === this.app.stamp).slice(0, 1);
      if (l.length) {
        this.note = {
          greets: true,
          text: ['You have been here before.'],
          lines: l.map(t => this.line(t)),
          until: performance.now() + 25000,
        };
        this.dirty = true;
        return;
      }
    } catch {
      this.app.noShelf = true;
    }
    try {
      if (localStorage.getItem('penelope')) return;
      localStorage.setItem('penelope', 'has been here');
    } catch {}
    if (location.hash.length > 1) return;
    setTimeout(() => {
      const a = this.app;
      if (this.note || this.tour.on || this.film || !a.lens.atHome() || !a.lens.gl) return;
      if (!a.live || a.why.open || a.trial.open || a.inside.open) return; // who has already found something need not be asked
      this.note = {
        greets: true,
        text: ['Is this your first time here?'],
        lines: [
          {
            text: 'It goes a long way down.',
            acts: [
              [
                'show me',
                () => {
                  this.note = null;
                  this.tour.start();
                },
              ],
              [
                'no, thank you',
                () => {
                  this.note = null;
                  this.dirty = true;
                },
              ],
            ],
          },
        ],
        until: performance.now() + 30000,
      };
      this.dirty = true;
    }, 2500);
  }
  async shelf() {
    let l = [];
    try {
      l = (await Keep.list()).filter(t => t.stamp === this.app.stamp && t.key !== this.app.key);
    } catch {}
    const file = () => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = '.thread';
      i.onchange = async () => {
        const f = i.files[0];
        if (f) this.app.takeUp(new Uint8Array(await f.arrayBuffer()));
      };
      i.click();
      this.note = null;
      this.dirty = true;
    };
    const V = this.app.visits || [];
    this.note = {
      shelf: true,
      stay: true,
      text: [l.length ? 'Threads that were spun here and kept:' : 'Nothing else was kept in this browser.'],
      lines: [
        ...l.map(t => this.line(t)),
        ...V.map(v => ({
          text: `A visit that came with it: ${v.title}`,
          acts: [
            [
              'watch it',
              () => {
                this.note = null;
                this.app.named(v.name);
              },
            ],
          ],
        })),
        { text: 'A thread that was saved as a file', acts: [['open it', file]] },
        {
          text: '',
          acts: [
            [
              'never mind',
              () => {
                this.note = null;
                this.dirty = true;
              },
            ],
          ],
        },
      ],
    };
    this.dirty = true;
  }
  drawNote(x, k, W, H) {
    // what does not fit beside the rest goes into a line of its own
    const N = this.note,
      r = this.ribbon(),
      size = 14 * k,
      most = Math.min(W - 52 * k, 900 * k),
      rows = [];
    let wide = 0;
    for (const q of [...N.text.map(t => ({ text: t, head: true })), ...(N.lines || [])]) {
      let row = [],
        at = 0;
      const put = (s, gap, f) => {
        const w = this.width(s, size);
        if (at && at + w > most) {
          rows.push(row);
          row = [];
          at = 0;
        }
        row.push([s, at, w, f, q.head]);
        at += w + gap * k;
        wide = Math.max(wide, at - gap * k);
      };
      let line = '';
      for (const s of q.text ? q.text.split(' ') : []) {
        if (line && this.width(line + ' ' + s, size) > most) {
          put(line, 18);
          line = '';
        }
        line = line ? line + ' ' + s : s;
      }
      if (line) put(line, 18);
      for (const [s, f] of q.acts || []) put(s, 16, f);
      if (row.length) rows.push(row);
    }
    const w = wide + 28 * k,
      h = (rows.length * 24 + 16) * k,
      X = 12 * k,
      Y = Math.min(H, this.open > 0.01 ? r.y : H) - h - 12 * k;
    x.fillStyle = 'rgb(20,22,31)';
    x.fillRect(X, Y, w, h);
    x.fillStyle = C.madder;
    x.fillRect(X, Y, 2 * k, h);
    this.zone(X, Y, w, h, null);
    rows.forEach((row, i) => {
      const y = Y + (24 * i + 25) * k;
      for (const [s, at, sw, f, head] of row) {
        const tx = X + 16 * k + at;
        this.text(s, tx, y, size, f ? C.indigo : head ? C.ink : C.soft);
        if (f) this.zone(tx - 5 * k, y - 17 * k, sw + 10 * k, 23 * k, f);
      }
    });
  }
  goPlace(name) {
    if (name.startsWith('visit-')) return this.app.named(name.slice(6));
    if (name === 'trial' || name.startsWith('trial-')) {
      // (one of its parts may be asked for by its name, and begins at once)
      const T = this.app.trial,
        q = T.item(name.slice(6));
      T.show();
      if (q) {
        T.wanted = q;
        T.one(q);
      }
      return;
    }
    if (name === 'inside') return this.app.inside.show();
    const L = this.app.lens,
      M = L.matter;
    if (!L.gl) {
      if (name !== 'home') L.told();
      return;
    }
    if (name === 'descent') return this.tour.start();
    if (this.tour.on) this.tour.end(false);
    M.follow = false;
    if (name === 'home') return L.flyHome();
    M.build();
    const at = (x, y, z, ms = 5200, then) => L.fly(x / CELLS, y / CELLS, z * CELLS, ms, then),
      w = M.world;
    if (name === 'law') at((HOME.x + 176) * CELLS + 20.5, (HOME.y + 108) * CELLS + 41.5, 26, 7000);
    else if (name === 'pixel') at((HOME.x + 176.5) * CELLS, (HOME.y + 108.5) * CELLS, 2.2, 6000);
    else if (name === 'loom') {
      L.loom.attach(w);
      const V = L.loom,
        s = (L.c.width * 0.6) / V.w,
        p = V.parts.find(q => q.name === 'float add') || V.parts[3];
      L.fly(V.x0 + V.w * 0.5 - (L.c.width * 0.06) / s, p.y0 + (L.c.height * 0.32) / s, s, 7000);
    } else if (name === 'light') {
      M.follow = true;
      at(M.pos[0], M.pos[1], 16, 4200);
    } else if (name === 'forks') at(w.forks.sx, w.forks.sy, 14, 6500);
    else if (name === 'cloth') {
      const e = this.app.cosmos.cur.events,
        q = e
          .slice()
          .reverse()
          .find(v => v.k !== 24 && v.T1);
      L.fly(CLOTH_X / CELLS + Math.floor((q ? q.T0 : this.app.cosmos.m.T) / SHED) * 8 - 3000, SHED / 2, 0.16, 6500);
    }
  }
  // running time by itself, backwards or forwards
  animate(dt) {
    const now = performance.now();
    this.tour.animate(dt);
    if (this.film) this.roll(dt);
    if (this.exact && now - this.exact.at > 140) {
      const n = this.exact.n;
      this.exact = null;
      this.go(n);
    }
    // (whoever has gone down to the light has found the way, and does not need to be greeted any more)
    if (this.note && ((this.note.until && now > this.note.until) || (this.note.greets && !this.app.lens.atHome()))) {
      this.note = null;
      this.dirty = true;
    }
    if (this.shown && now > this.shown) {
      this.shown = 0;
      if (!this.near && this.app.live && !this.speed && !this.pinned) this.want = 0;
    }
    const c0 = this.app.cosmos,
      run = this.app.live ? c0.running : null;
    if (run !== this.run) {
      this.run = run;
      this.runs = now;
      if (this.note && this.note.long) {
        this.note = null;
        this.dirty = true;
      }
    } else if (run && now - this.runs > 2500 && !this.app.stuck) {
      this.note = {
        long: true,
        stay: true,
        text: [
          `This moment is a long one: ${Math.round((c0.m.T - run.T0) / 1e6).toLocaleString('en')} million picks so far.`,
        ],
        lines: [
          {
            text: 'It can be taken back while it is still going on.',
            acts: [['take it back', () => this.app.takeBack()]],
          },
        ],
      };
      this.dirty = true;
    }
    const a = 1 - Math.exp(-dt / 90);
    if (Math.abs(this.want - this.open) > 0.002) {
      this.open += (this.want - this.open) * a;
      this.dirty = true;
    }
    if (this.speed) {
      this.carry = (this.carry || 0) + this.speed * dt * 0.06;
      const n = Math.trunc(this.carry);
      if (n && !this.app.replay) {
        this.carry -= n;
        const c = this.app.cosmos,
          to = Math.max(0, Math.min(c.cur.events.length, c.at + n));
        this.go(to);
        if (to === 0 || to === c.cur.events.length) {
          this.speed = 0;
          if (to) this.now();
        }
      }
    }
    const back = this.speed < 0 || (this.scrub && this.target < (this.prevTarget ?? this.target)) ? 1 : 0;
    this.prevTarget = this.target;
    const nt = this.app.inside.open ? 0 : back ? 1 : this.app.live || this.film ? 0 : 0.55;
    this.night += (nt - this.night) * a;
    this.app.lens.night = this.night < 0.01 ? 0 : this.night;
  }
  draw() {
    const L = this.app.lens,
      home = L.atHome();
    if (!this.dirty && home) return;
    this.dirty = false;
    this.covers = false;
    if (home || L.cam.s < 1.6 * CELLS) this.covered = 0;
    const x = this.x,
      k = this.k,
      W = this.c.width,
      H = this.c.height,
      c = this.app.cosmos;
    x.clearRect(0, 0, W, H);
    this.zones = [];
    if (home && (!this.app.live || this.app.inside.open) && !this.tour.on) this.drawHand(x, k);
    if (this.open > 0.01) this.drawRibbon(x, k, W, H, c);
    if (!home) this.drawPlace(x, k, W, H, L);
    if (this.tour.on) this.tour.draw(this, x, k, W, H);
    this.app.inside.draw(this, x, k, W, H);
    if (this.note) this.drawNote(x, k, W, H);
    this.app.why.draw(this, x, k, W, H);
    this.app.trial.draw(this, x, k, W, H);
  }
  drawRibbon(x, k, W, H, c) {
    const r = this.ribbon(),
      ev = c.cur.events,
      n = r.span,
      X = i => r.x + (i / n) * r.w,
      R = this.app.replay;
    x.globalAlpha = Math.min(1, this.open * 1.2);
    x.fillStyle = C.panel;
    x.fillRect(0, r.y, W, r.h);
    x.fillStyle = C.line;
    x.fillRect(0, r.y, W, k);
    // the other threads: each leaves this one where their ways part
    r.rows.forEach((b, j) => {
      const f = this.common(b, c.cur),
        y = r.bar - (24 + 11 * j) * k,
        a = X(f),
        e = Math.max(a + 9 * k, X(b.events.length)),
        hot = this.hot && this.hot.tip === b;
      x.strokeStyle = hot ? C.gold : 'rgba(134,169,230,.6)';
      x.lineWidth = (hot ? 2 : 1.3) * k;
      x.beginPath();
      x.moveTo(a, r.bar + 2 * k);
      x.quadraticCurveTo(a, y, a + 7 * k, y);
      x.lineTo(e, y);
      x.stroke();
      x.fillStyle = x.strokeStyle;
      x.beginPath();
      x.arc(e, y, 2.6 * k, 0, 7);
      x.fill();
      this.zone(a, y - 5.5 * k, e - a + 5 * k, 11 * k, () => this.cross(b), b);
    });
    // each moment is a thread; its height is how much work it was
    const step = Math.max(1, Math.floor(n / r.w));
    for (let i = 0; i < ev.length; i += step) {
      const e = ev[i];
      if (!e || !e.T1) continue;
      const h = Math.min(16, 1.2 * Math.log2(1 + (e.T1 - e.T0) / 50000)) * k;
      if (e.k === HAND) {
        x.fillStyle = C.madder;
        x.fillRect(X(i), r.bar - 9 * k, Math.max(1.5 * k, r.w / n), 9 * k);
        continue;
      }
      x.fillStyle =
        e.k === 22 || e.k === 24
          ? 'rgba(169,161,146,.35)'
          : e.k === 18
            ? 'rgba(134,169,230,.45)'
            : 'rgba(229,179,79,.9)';
      x.fillRect(X(i), r.bar - h, Math.max(1, r.w / n - 0.3), h);
    }
    x.fillStyle = C.faint;
    x.fillRect(r.x, r.bar + 2 * k, X(ev.length) - r.x, k);
    // flags that a world has put there; whoever presses one is back at that moment
    {
      let right = 1e9;
      for (let i = ev.length - 1; i >= 0; i--) {
        const f = ev[i].flag;
        if (!f) continue;
        const a = X(i + 1),
          w = this.width(f, 12.5 * k),
          tx = Math.min(a + 11 * k, r.x + r.w - w);
        x.fillStyle = C.gold;
        x.fillRect(a - 0.5 * k, r.bar - 2 * k, k, 21 * k);
        if (tx + w > right - 10 * k) continue;
        right = Math.min(tx, a);
        x.beginPath();
        x.moveTo(a, r.bar + 8 * k);
        x.lineTo(a + 8 * k, r.bar + 12 * k);
        x.lineTo(a, r.bar + 16 * k);
        x.fill();
        this.text(f, tx, r.bar + 17 * k, 12.5 * k, C.gold);
        this.zone(a - 3 * k, r.bar + 5 * k, tx + w - a + 6 * k, 17 * k, () => {
          this.speed = 0;
          this.go(i + 1);
        });
      }
    }
    const at = R ? R.n : this.exact ? this.exact.n : c.at,
      px = X(at);
    if (R) {
      x.fillStyle = C.gold;
      x.fillRect(X(c.at) - k, r.bar - 14 * k, 2 * k, 18 * k);
    }
    x.fillStyle = C.madder;
    x.fillRect(px - k, r.bar - 20 * k, 2 * k, 26 * k);
    x.beginPath();
    x.arc(px, r.bar + 2.5 * k, 5 * k, 0, 7);
    x.fill();
    const T = c.m.T,
      L = r.cmd;
    for (const b of L) {
      const a = r.x + b.x,
        y = r.y + (15 + 21 * b.row) * k;
      if (b.on) {
        x.fillStyle = 'rgba(226,125,96,.25)';
        x.fillRect(a - 2 * k, y - 12 * k, b.w, 17 * k);
      }
      this.text(b.s, a + 5 * k, y, 13 * k, b.on ? C.madder : C.ink);
      this.zone(a - 2 * k, y - 13 * k, b.w, 19 * k, b.f);
    }
    const long = R
        ? `weaving again: moment ${c.at.toLocaleString('en')} of ${R.n.toLocaleString('en')}`
        : `moment ${at.toLocaleString('en')} of ${ev.length.toLocaleString('en')}   ·   pick ${T.toLocaleString('en')}${c.branches.length > 1 ? `   ·   thread ${c.cur.id + 1} of ${c.branches.length}` : ''}`,
      room = W - 2 * r.x - L.end - 12 * k,
      words = [long, `${(R ? c.at : at).toLocaleString('en')} of ${(R ? R.n : ev.length).toLocaleString('en')}`].find(
        s => this.width(s, 13 * k) < room,
      );
    if (words) this.text(words, W - r.x, r.y + (15 + 21 * (L.rows - 1)) * k, 13 * k, R ? C.gold : C.soft, 'text', 1);
    x.globalAlpha = 1;
  }
  // the names of the Loom's registers along its upper edge, and of the parts of the work down its left side
  drawLoomWords(x, k, W, H, L, V, h) {
    const s = L.cam.s,
      X = v => (v - L.cam.x) * s,
      Y = v => (v - L.cam.y) * s,
      x0 = X(V.x0),
      w = V.w * s;
    if (s > 1.4 * CELLS || w < 60 * k || x0 > W || x0 + w < 0) return;
    const top = Math.max(h, Y(0));
    if (w > 420 * k) {
      x.fillStyle = C.panel;
      x.fillRect(x0, top, w, 20 * k);
      let free = -1e9;
      for (const r of V.regs) {
        const a = x0 + (r.from / V.n) * w,
          b = x0 + (r.to / V.n) * w,
          n = r.name === 'services' ? '' : r.name,
          tw = this.width(n, 11.5 * k);
        x.fillStyle = C.line;
        x.fillRect(a, top, k * 0.7, 20 * k);
        if (tw + 4 * k < b - a && a >= free - 1) {
          this.text(n, (a + b) / 2, top + 14 * k, 11.5 * k, C.soft, 'text', 2);
          free = b;
        }
      }
    }
    let last = -1e9;
    for (const p of V.parts) {
      const a = Y(p.y0),
        b = Y(p.y1);
      if (b < top || a > H - 20 * k || b - a < 1.2 * k) continue;
      const y = Math.max(top + 34 * k, a + 14 * k);
      if (y > b && b - a > 14 * k) continue;
      if (y - last < 15 * k || !p.name) continue;
      last = y;
      this.text(p.name, x0 - 10 * k, y, 13 * k, C.soft, 'text', 1);
      if (a > top) {
        x.fillStyle = 'rgba(233,226,211,.22)';
        x.fillRect(x0 - 8 * k, a, w + 8 * k, Math.max(1, k * 0.6));
      }
    }
  }
  // The tree of forks, drawn at whatever scale fits: every fork as a line between its two children. The path that is awake shines.
  drawForks(x, k, W, H, L, M) {
    const s = L.cam.s,
      F = M.world.forks,
      X = c => (c / CELLS - L.cam.x) * s,
      Y = c => (c / CELLS - L.cam.y) * s,
      fade = Math.min(1, Math.max(0, (Math.log2(s) - 1.5) / 3));
    if (fade <= 0 && !F.path.length) return;
    x.lineCap = 'butt';
    for (const list of [F.memory, F.cloth])
      for (const T of list) {
        const px = (T.px / CELLS) * s,
          py = (T.py / CELLS) * s,
          D = T.h ? (T.kind === 'x' ? px : py) / 4 : 0;
        if (!T.h || Math.min(px, py) < 26 * k || D > 6 * Math.max(W, H)) continue;
        const i0 = Math.max(0, Math.floor((-X(T.cx) - px / 2) / px)),
          i1 = Math.min(T.nx - 1, Math.ceil((W - X(T.cx) + px / 2) / px)),
          j0 = Math.max(0, Math.floor((-Y(T.cy) - py / 2) / py)),
          j1 = Math.min(T.ny - 1, Math.ceil((H - Y(T.cy) + py / 2) / py));
        if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) continue;
        const near = Math.min(1, Math.max(0, (200 * k - Math.min(px, py)) / (120 * k) + 1));
        x.strokeStyle = `rgba(150,176,226,${(0.34 * fade * Math.max(0.35, near) * (s > 1.6 * CELLS ? Math.max(0, 1 - (s / CELLS - 1.6) / 2) : 1)).toFixed(3)})`;
        x.lineWidth = Math.min(3 * k, Math.max(0.7 * k, Math.sqrt(D) * 0.12));
        x.beginPath();
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const cx = X(T.cx + i * T.px),
              cy = Y(T.cy + j * T.py);
            if (T.kind === 'x') {
              x.moveTo(cx - D, cy);
              x.lineTo(cx + D, cy);
            } else {
              x.moveTo(cx, cy - D);
              x.lineTo(cx, cy + D);
            }
          }
        x.stroke();
      }
    if (F.path.length && s < 3 * CELLS) {
      const c = v => Math.max(-1e4, Math.min(1e4, v)),
        w = M.world.rect;
      x.strokeStyle = 'rgba(255,206,110,.9)';
      x.lineWidth = 1.6 * k;
      x.beginPath();
      x.moveTo(c(X(w.x1)), c(Y(F.sy - 60)));
      x.lineTo(c(X(F.sx)), c(Y(F.sy - 60)));
      for (let n = 0; n < F.path.length; n++) {
        const T = F.layer(n),
          [i, j] = T.awake;
        x.lineTo(c(X(T.cx + i * T.px)), c(Y(T.cy + j * T.py)));
      }
      const e = F.leaf();
      if (e) x.lineTo(c(X((e.cloth ? CLOTH_X : 0) + e.c * 40 + 20)), c(Y(e.r * 80 + 41)));
      x.stroke();
    }
  }
  // what is to be said about the work of the light: how far it is, and what the judge says when a pick has been done, or undone
  judgement(M, tight) {
    const N = x => x.toLocaleString('en'),
      J = M.verdict,
      good = '#8fc7ae',
      back = M.back;
    if (M.rush) {
      const p = Math.round(100 * M.part);
      return [
        tight
          ? `at work: ${p} %`
          : `The light is at work${back ? ', backwards' : ''}: about ${p} % of this pick is ${back ? 'undone' : 'done'}. Where it only goes round and round it is taken to the end at once, and all of it is counted.`,
        C.gold,
      ];
    }
    if (!J)
      return M.edge && back
        ? [M.edge, C.madder]
        : this.app.past.noRoom && M.unjudged
          ? [
              'Nobody can compare it with what the quick machine did: there is no room for a second universe here.',
              C.soft,
            ]
          : null;
    if (J.ok && J.begun)
      return [
        tight
          ? '\u2713 at the border of the pick, all is as it should be'
          : `\u2713 What it had ${J.back ? 'begun' : 'taken back'} of pick ${N(J.T)} is ${J.back ? 'taken back' : 'done again'}. It stands at the ${J.back ? 'beginning' : 'end'} of it, and everything is as it has to be there.`,
        good,
      ];
    if (J.ok && J.back)
      return [
        tight
          ? '\u2713 unwoven: all is as it was before'
          : J.waits
            ? '\u2713 The row that was woven while the machine waited is gone again.'
            : `\u2713 Pick ${N(J.T)}, ${J.op}, has been unwoven by light. Its row is gone from the Cloth, and registers and memory are as they were before it.`,
        good,
      ];
    if (J.ok)
      return [
        tight
          ? J.waits
            ? '\u2713 it waits, and nothing has changed'
            : '\u2713 the quick machine did the same'
          : `\u2713 Pick ${N(J.T)} was done by light: ${N(J.met)} encounters, ${N(J.ticks)} ticks. `
            + (J.waits
              ? 'The machine waits for you, and that is all it did: a row was woven, and nothing has changed.'
              : 'The quick machine did the same: all 256 bits of the row, the registers, and memory.'),
        good,
      ];
    return [
      `\u2717 Light and the quick machine do not agree about pick ${N(J.T)}: ${J.bad} bits of the row ${J.back ? 'are left' : 'differ'}, registers ${J.regs ? 'the same' : 'not'}, aids ${J.clean ? 'put back' : 'left lying about'}, memory ${J.memory ? 'the same' : 'not'}.`,
      C.madder,
    ];
  }
  // the photon, the way it came, and words for what is under the pointer and what the light is doing
  drawMatter(x, k, W, H, L, M, z, p, h) {
    const X = c => (c / CELLS - L.cam.x) * L.cam.s,
      Y = c => (c / CELLS - L.cam.y) * L.cam.s,
      [LX, LY] = M.pos,
      li = M.light,
      tr = M.trail,
      c = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    x.lineCap = 'round';
    let q = [LX, LY];
    for (let i = tr.length - 1, n = 0; i >= 0 && n < 240; i--, n++) {
      const a = tr[i],
        ax = X(a[0] + 0.5),
        ay = Y(a[1] + 0.5),
        bx = X(q[0] + 0.5),
        by = Y(q[1] + 0.5);
      q = a;
      if (
        (ax < -50 && bx < -50)
        || (ay < -50 && by < -50)
        || (ax > W + 50 && bx > W + 50)
        || (ay > H + 50 && by > H + 50)
      )
        continue;
      x.strokeStyle = `rgba(255,214,120,${(0.6 * (1 - n / 240) ** 2).toFixed(3)})`;
      x.lineWidth = Math.max(1.2 * k, z * 0.11);
      x.beginPath();
      x.moveTo(c(ax, -99, W + 99), c(ay, -99, H + 99));
      x.lineTo(c(bx, -99, W + 99), c(by, -99, H + 99));
      x.stroke();
    }
    const lx = X(LX + 0.5),
      ly = Y(LY + 0.5),
      on = lx > -40 && ly > h && lx < W + 40 && ly < H + 40;
    if (on) {
      const r = Math.max(5 * k, z * 0.55),
        g = x.createRadialGradient(lx, ly, 0, lx, ly, r * 2.4);
      g.addColorStop(0, 'rgba(255,250,232,1)');
      g.addColorStop(0.18, 'rgba(255,226,150,.95)');
      g.addColorStop(1, 'rgba(255,190,80,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(lx, ly, r * 2.4, 0, 7);
      x.fill();
    }
    const cell = this.app.ptr ? [Math.floor(p.x * CELLS), Math.floor(p.y * CELLS)] : null;
    if (cell && z > 5) {
      x.strokeStyle = 'rgba(229,179,79,.8)';
      x.lineWidth = k;
      x.strokeRect(X(cell[0]) + 0.5, Y(cell[1]) + 0.5, z, z);
    }
    if (this.tour.on) return;
    const S = M.story(),
      rate = SPEEDS[M.gear],
      top = M.gear === SPEEDS.length - 1,
      tight = this.tight,
      B = this.wrap(
        [
          {
            s: M.follow ? 'following the light' : on ? 'follow the light' : 'go to the light',
            f: () => {
              M.follow = !M.follow;
              if (M.follow && !on) L.fly((LX + 0.5) / CELLS, (LY + 0.5) / CELLS, Math.max(L.cam.s, 9 * CELLS), 1600);
            },
            on: M.follow,
          },
          {
            s: M.paused ? 'go on' : 'hold',
            f: () => {
              M.paused = !M.paused;
            },
            on: M.paused,
          },
          { s: 'slower', f: () => M.shift(-1) },
          { s: 'faster', f: () => M.shift(1) },
          {
            s: 'what it holds',
            f: () => {
              M.hands = !M.hands;
            },
            on: M.hands,
          },
          { s: M.back ? 'turn it round again' : 'put a mirror in front of it', f: () => M.turn(), on: M.back },
          ...(M.rush
            ? [
                {
                  s: 'stop here',
                  f: () => {
                    M.rush = null;
                  },
                  on: true,
                },
              ]
            : [
                {
                  s: 'to the next step',
                  f: () => {
                    const F = M.world.F,
                      way = M.back ? -1 : 1,
                      b0 = M.world.section(M.light.stack.length ? M.light.stack[0].op : M.light.f.op);
                    M.skip(b => {
                      const n = b + way;
                      return !M.light.stack.length && n >= 0 && n < F.main && M.world.section(n) !== b0;
                    });
                  },
                },
                { s: M.back ? 'to the pick before' : 'to the next pick', f: () => M.toEnd() },
              ]),
        ],
        W - 24 * k,
        16,
        5,
      );
    const judged = this.judgement(M, tight);
    const bh = (this.covered = (25 * B.rows + (tight ? 92 : 57) + (judged ? 21 : 0)) * k),
      by = H - bh,
      y2 = by + (21 + 25 * B.rows) * k,
      room = W - 32 * k;
    x.fillStyle = C.panel;
    x.fillRect(0, by, W, bh);
    x.fillStyle = C.line;
    x.fillRect(0, by, W, k);
    this.zone(0, by, W, bh, null);
    // at full speed, and for a moment afterwards: not where it is, but what it has in its hands
    {
      const a = M.rush || M.hands ? 1 : Math.min(1, 1 - (performance.now() - M.rested - 3600) / 700);
      if (a > 0) this.hands.draw(x, k, W, h, by, L, M, a);
      this.covers = a >= 1;
    } // covers: nothing behind it has to be painted
    for (const b of B) {
      const a = 12 * k + b.x,
        y = by + (22 + 25 * b.row) * k;
      x.fillStyle = b.on ? 'rgba(226,125,96,.25)' : 'rgba(233,226,211,.07)';
      x.fillRect(a, y - 15 * k, b.w, 21 * k);
      this.text(b.s, a + 8 * k, y, 13 * k, b.on ? C.madder : C.ink);
      this.zone(a, y - 15 * k, b.w, 21 * k, b.f);
    }
    const facts = `pick ${S.pick.toLocaleString('en')}   \u00b7   ${li.ticks.toLocaleString('en')} ticks, ${li.met.toLocaleString('en')} encounters here`,
      pace = top
        ? 'as fast as this browser can, loops taken in one step'
        : `${rate.toLocaleString('en')} encounters a second`,
      y3 = y2 + 22 * k,
      wf = tight ? 0 : this.width(facts, 13 * k) + 24 * k,
      wp = tight ? 0 : this.width(pace, 13 * k) + 24 * k;
    this.text(
      this.fit(
        M.err
          ? 'the light is lost: ' + M.err
          : `${S.op ? S.op + '  ·  ' : ''}${S.section}${S.inner ? '  ·  ' + S.inner : ''}:  ${S.does}${M.back ? '   (backwards)' : ''}`,
        13.5 * k,
        room - wf,
      ),
      16 * k,
      y2,
      13.5 * k,
      M.err ? C.madder : C.gold,
    );
    if (cell && this.app.ptr.y < by) {
      const d = M.world.describe(cell[0], cell[1]);
      this.text(
        this.fit(
          `under the pointer: ${d.text}${d.loop ? `   \u00b7   ${d.loop}` : ''}${d.kind === 'bit' ? `   \u00b7   press to turn it over` : ''}`,
          13 * k,
          room - wp,
        ),
        16 * k,
        y3,
        13 * k,
        d.kind === 'bit' ? C.ink : C.soft,
      );
      if (!this.app.drag && z > 5) this.app.gl.style.cursor = d.kind === 'bit' ? 'pointer' : 'grab';
    }
    if (judged) this.text(this.fit(judged[0], 13 * k, room), 16 * k, H - 11 * k, 13 * k, judged[1]);
    if (tight) {
      this.text(this.fit(facts, 12 * k, room), 16 * k, y3 + 19 * k, 12 * k, C.soft);
      this.text(pace, 16 * k, y3 + 36 * k, 12 * k, C.soft);
    } else {
      this.text(facts, W - 16 * k, y2, 13 * k, C.soft, 'text', 1);
      this.text(pace, W - 16 * k, y3, 13 * k, C.soft, 'text', 1);
    }
  }
  // what a row of the Cloth says
  drawClothWords(x, k, W, L, p, tx, h, s) {
    const c = this.app.cosmos,
      q = Math.floor(p.x - CLOTH_X / CELLS),
      T = Math.floor(q / 8) * SHED + Math.floor(p.y),
      f = q % 8,
      end = this.app.past.end;
    let say = `the Cloth, pick ${T.toLocaleString('en')}`;
    tx = this.text(say, tx, 20 * k, 14 * k, C.gold) + 14 * k;
    if (T < c.baseT) say = 'woven while this universe was being built, before you came: not kept';
    else if (T >= end) say = 'not woven yet';
    else if (this.app.past.noRoom)
      say = 'to be seen it has to be woven again, in a second universe, and this browser has no room for one';
    else {
      const r = L.cloth.row(T);
      if (!r) say = '...';
      else {
        const at = this.app.symbols.where(r[0]);
        say = `${at ? `${at.name}, line ${at.line}` : '0x' + r[0].toString(16)}   ${NAME[r[2] & 255] || '?'}   ${['where the machine was', 'its frame', 'the instruction', 'phase and size', 'the address written', 'nothing', 'what was there before, low half', 'what was there before, high half'][f]}: ${r[f].toString(16).padStart(8, '0')}`;
      }
    }
    const w = this.width('return to the page', 14 * k) + 24 * k;
    if (this.tight) {
      x.fillStyle = C.panel;
      x.fillRect(0, h, W, 22 * k);
      this.text(this.fit(say, 12 * k, W - 32 * k), 16 * k, h + 12 * k, 12 * k, C.soft);
    } else this.text(this.fit(say, 13 * k, W - tx - w), tx, 20 * k, 13 * k, C.soft);
    this.text('return to the page', W - 14 * k, 20 * k, 14 * k, C.madder, 'text', 1);
    this.zone(W - w, 0, w, h, () => L.flyHome());
    this.dirty = true;
    const M = L.matter,
      z = s / CELLS;
    if (M.world) this.drawForks(x, k, W, this.c.height, L, M);
    if (z > 1.6 && M.world) this.drawMatter(x, k, W, this.c.height, L, M, z, p, h);
  }
  drawPlace(x, k, W, H, L) {
    const s = L.cam.s,
      p = this.app.ptr ? L.toPlane(this.app.ptr.x, this.app.ptr.y) : { x: 0, y: 0 },
      a = planeToAddr(Math.floor(p.x), Math.floor(p.y)),
      m = this.app.cosmos.m;
    if (this.tour.on) {
      const M = L.matter,
        z = s / CELLS;
      if (L.loom.world) this.drawLoomWords(x, k, W, H, L, L.loom, 0);
      if (M.world) {
        this.drawForks(x, k, W, H, L, M);
        if (z > 1.6) this.drawMatter(x, k, W, H, L, M, z, p, 0);
      }
      return;
    }
    x.fillStyle = C.panel;
    const h = 30 * k,
      tight = this.tight;
    x.fillRect(0, 0, W, h);
    let tx = 16 * k;
    if (!tight) {
      this.text('Penelope', 16 * k, 20 * k, 15 * k, C.ink, 'light');
      tx = 96 * k;
    }
    const inCloth = p.x >= CLOTH_X / CELLS && p.y >= 0 && p.y < SHED;
    if (inCloth) return this.drawClothWords(x, k, W, L, p, tx, h, s);
    const V = L.loom,
      inLoom = V.world && p.x >= V.x0 && p.x < V.x0 + V.w && p.y >= 0 && p.y < V.h;
    const region = inLoom
      ? 'the Loom'
      : a < 0
        ? 'the void'
        : a < 0x10000
          ? 'system page'
          : a < 0xc00000
            ? 'code'
            : a < 0x1000000
              ? 'inbox'
              : a < 0x2800000
                ? ((a >> 2) & 4095) < L.sw && (a >> 14) - 1024 < L.sh
                  ? 'the screen'
                  : 'spare surface'
                : a < 0x2a00000
                  ? 'static data'
                  : a < 0x3000000
                    ? 'stack'
                    : 'heap';
    tx = this.text(`${region}`, tx, 20 * k, 14 * k, C.gold) + 14 * k;
    if (a >= 0 && !tight)
      this.text(
        `0x${a.toString(16).padStart(8, '0')} = ${m.u32[a >> 2].toString(16).padStart(8, '0')}`,
        tx,
        20 * k,
        13 * k,
        C.soft,
        'mono',
      );
    const w = this.width('return to the page', 14 * k) + 24 * k;
    this.text('return to the page', W - 14 * k, 20 * k, 14 * k, C.madder, 'text', 1);
    this.zone(W - w, 0, w, h, () => L.flyHome());
    if (!tight)
      this.text(
        s > CELLS
          ? `1 cell = ${(s / CELLS).toFixed(1)} dots`
          : s >= 1
            ? `1 pixel = ${s < 10 ? s.toFixed(1) : Math.round(s)} dots`
            : `1 : ${(1 / s).toFixed(1)}`,
        W - w - 10 * k,
        20 * k,
        13 * k,
        C.soft,
        'text',
        1,
      );
    if (inLoom && s <= CELLS * 1.6 && !tight)
      this.text(
        L.matter.world.describe(Math.floor(p.x * CELLS), Math.floor(p.y * CELLS)).text,
        tx,
        20 * k,
        13 * k,
        C.soft,
      );
    if (V.world) this.drawLoomWords(x, k, W, H, L, V, h);
    const M = L.matter,
      z = s / CELLS;
    if (M.world) {
      x.save();
      x.beginPath();
      x.rect(0, h, W, H - h - (z > 1.6 ? this.covered || 82 * k : 0));
      x.clip();
      this.drawForks(x, k, W, H, L, M);
      x.restore();
    }
    if (z > 1.6 && M.world) this.drawMatter(x, k, W, H, L, M, z, p, h);
    else if (this.app.ptr && a >= 0 && s > 6) {
      const q = { x: (Math.floor(p.x) - L.cam.x) * s, y: (Math.floor(p.y) - L.cam.y) * s };
      x.strokeStyle = C.gold;
      x.lineWidth = Math.max(1, k);
      x.strokeRect(q.x + 0.5, q.y + 0.5, s - 1, s - 1);
    }
    this.dirty = true;
  }
}
