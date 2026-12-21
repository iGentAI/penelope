// "Why?" Ask any place of memory, most often a dot of the screen, who made it what it is. The answer is read from the Cloth: the last
// row that wrote there, the function and the line at work, who had called it with which values. And then the way the value itself has
// come: from hand to hand through memory, back to the number in a program, the touch of a visitor, or the beginning of history.
import { NAME, FMT, SCALE, disasm } from './isa.mjs';
import { Symbols } from './symbols.mjs';
const dec = new TextDecoder();
export const KIND = {
  16: 'the window took its size',
  17: 'a key was pressed',
  18: 'the pointer moved',
  19: 'the pointer was pressed',
  20: 'the pointer was released',
  21: 'the wheel turned',
  22: 'a moment of time passed',
  23: 'text was pasted',
  24: 'the collector tidied up',
  30: 'a page of text arrived',
  32: 'a link was followed',
  40: 'a vane was turned by hand',
  1: 'a program arrived',
};
const YOU = {
  16: 'the size of your window',
  17: 'you pressed a key',
  18: 'you moved the pointer',
  19: 'you pressed the pointer',
  20: 'you let the pointer go',
  21: 'you turned the wheel',
  22: 'the time outside',
  23: 'the text you pasted',
  32: 'the link you followed',
  40: 'you turned a vane with your own hand',
};
const C = {
  ink: '#e9e2d3',
  soft: '#a9a192',
  faint: '#6c6860',
  gold: '#e5b34f',
  madder: '#e27d60',
  indigo: '#86a9e6',
  line: 'rgba(233,226,211,.16)',
  verd: '#8fc7ae',
};

// The places an instruction takes its result from; m stands before it. `main`: the value is handed on from there as it is.
// `way`: only says where in memory to read or write.
export function sources(m, w, fp, ph) {
  const op = w & 255,
    d = (w >> 8) & 255,
    a = (w >> 16) & 255,
    b = w >>> 24,
    slot = (i, more) => ({ addr: fp + 8 * i, n: 8, slot: i, ...more }),
    lo = i => m.u32[(fp + 8 * i) >> 2],
    mem = (addr, n) => ({ addr: addr >>> 0, n, main: true }),
    way = (...s) => s.map(i => slot(i, { way: true })),
    f = FMT[op];
  if (op === 0x01 || op === 0x8a) return [slot(a, { main: true })]; // MOV, RET
  if (f === 'm')
    return op < 0x65 ? [mem(lo(a) + b * SCALE[op], SCALE[op]), ...way(a)] : [slot(d, { main: true }), ...way(a)];
  if (op >= 0x69 && op <= 0x6b) return [mem(lo(a) + lo(b) * SCALE[op], SCALE[op]), ...way(a, b)];
  if ((op >= 0x6c && op <= 0x6e) || op === 0x71 || op === 0x73) return [slot(d, { main: true }), ...way(a, b)];
  if (op === 0x70) return [mem(lo(a) + 8 + 8 * lo(b), 8), ...way(a, b)];
  if (op === 0x72) return [mem(lo(a) + 8 + lo(b), 1), ...way(a, b)];
  if (op === 0x74) return [mem(lo(a) + 4, 4), ...way(a)];
  if (op === 0x75) return [mem(lo(a), 1), ...way(a)];
  if (op === 0x91) {
    const i = ph >> 1,
      n = lo(b),
      dst = lo(d),
      src = lo(a),
      back = src < dst;
    return [mem(src + (back ? Math.max(0, n - 8 * (i + 1)) : 8 * i), 8), ...way(a, d)];
  }
  if (op === 0x92) return [slot(a, { main: true }), ...way(d, b)];
  if (f === 'dab') return a === b ? [slot(a)] : [slot(a), slot(b)];
  if (f === 'da' || f === 'dai' || (f === 'dau' && op !== 0x90)) return [slot(a)];
  return []; // the rest: numbers from the program, new things, links
}

export class Why {
  constructor(app) {
    this.app = app;
    this.stack = [];
    this.top = 0;
    this.max = 0;
  }
  get open() {
    return this.stack.length > 0;
  }
  close() {
    this.stack.length = 0;
    this.job = null;
    this.pending = null;
    this.app.past.searching = false;
    this.app.hud.dirty = true;
  }
  now() {
    const c = this.app.cosmos,
      e = c.cur.events[c.at - 1];
    return c.running ? c.m.T : e && e.T1 ? e.T1 : c.m.T;
  }
  ask(addr, n, title, T = this.now(), more = {}) {
    this.app.trial.close();
    this.app.inside.close();
    this.pending = { addr, n, title, T, ...more, at: null };
    this.job = null;
    this.app.hud.dirty = true;
  } // looked up after the next picture, so that "asking" can be seen
  // a little work in every frame, while the present goes on
  work(ms = 14) {
    const q = this.pending,
      P = this.app.past,
      t0 = performance.now();
    if (!q && !this.job) return;
    if (q && !q.shown) {
      q.shown = true;
      this.app.hud.dirty = true;
      return;
    }
    P.searching = true;
    if (q) {
      if (!q.job) {
        q.began = t0;
        q.b = P.c.cur;
        q.job = this.answer(q);
      }
      if (q.b !== P.c.cur) {
        this.pending = null;
        P.searching = false;
        return;
      }
    }
    const g = q ? q.job : this.job;
    let r;
    try {
      do r = g.next();
      while (!r.done && performance.now() - t0 < ms);
    } catch (e) {
      if (!P.noRoom) console.error('while asking why:', e.stack || e.message);
      r = { done: true, value: null };
      if (q)
        this.stack.push({ ...q, failed: P.noRoom || `Something went wrong while it was looked for: ${e.message}.` });
    }
    if (q) {
      q.at = r.done ? null : r.value;
      if (r.done) {
        this.pending = null;
        const E = r.value;
        if (E) {
          E.ms = performance.now() - q.began;
          this.stack.push(E);
          this.top = 0;
          if (E.frames) {
            E.trail = [];
            this.job = this.follow(E);
          }
        }
      }
    } else if (r.done) this.job = null;
    if (!this.pending && !this.job) P.searching = false;
    this.app.hud.dirty = true;
  }
  *answer(q) {
    const w = q.row ? { T: q.T, k: q.k, row: q.row } : yield* this.app.past.search(q.addr, q.n, q.T);
    if (!w) return { ...q, none: true };
    if (w.outside) return { ...q, outside: this.app.past.c.cur.events[w.k], event: w.k };
    return this.explain(q, w);
  }
  names(m) {
    const S = this.syms && this.syms.m === m ? this.syms : (this.syms = new Symbols(m));
    S.refresh();
    return S;
  }
  // everything there is to say about the pick that wrote it
  explain(q, w) {
    const P = this.app.past,
      T0 = P.begun(w.T, w.row),
      k = P.event(T0),
      ev = P.c.cur.events[k],
      m = P.exactly(T0),
      S = this.names(m),
      frames = [];
    let pc = m.pc,
      fp = m.fp;
    for (let i = 0; i < 60; i++) {
      const at = S.where(pc),
        fr = { pc, fp, at };
      if (at) {
        fr.vars = [...S.vars(at.f, pc)]
          .filter(([n]) => n && !n.startsWith('_'))
          .map(([name, s]) => ({ name, addr: fp + 8 * s, slot: s, value: this.value(m, fp + 8 * s) }));
        fr.around = this.around(S, at);
      }
      frames.push(fr);
      const link = m.u32[fp >> 2],
        d = m.u32[(fp >> 2) + 1];
      if (link < 0x10000 || !d || fp - 8 * d < 0x2a00000) break;
      fp -= 8 * d;
      pc = link - 4;
    }
    return {
      ...q,
      T: w.T,
      T0,
      before: q.T,
      row: w.row,
      event: k,
      what: KIND[ev.k] || 'something happened',
      key: ev.k === 17 && ev.s ? dec.decode(ev.s) : '',
      frames,
      open: 0,
      code: disasm(m.i32, frames[0].pc),
    };
  }

  // ---- the way of a value
  // one stop on it: what the pick did that wrote the value, and from where it had it. The twin stands before that pick
  stop(T0, row) {
    const m = this.app.past.exactly(T0),
      S = this.names(m),
      pc = m.pc,
      fp = m.fp,
      w = m.i32[pc >> 2],
      at = S.where(pc),
      called = new Map(at ? [...S.vars(at.f, pc)].map(([n, s]) => [s, n]) : []);
    const from = sources(m, w, fp, row[3] & 0xfffffff).map(s => ({
      ...s,
      T: T0,
      name: s.slot === undefined ? '' : called.get(s.slot) || '',
      value: s.n === 8 ? this.value(m, s.addr) : String(s.n === 4 ? m.u32[s.addr >> 2] : m.u8[s.addr]),
      raw: s.n === 1 ? m.u8[s.addr] : m.u32[s.addr >> 2],
    }));
    return {
      T0,
      row,
      at,
      code: NAME[w & 255],
      from,
      main: from.find(s => s.main),
      rest: from.filter(s => !s.way && !s.main),
    };
  }
  // what a result was reckoned from, seen as the program sees it: values without a name are taken apart further
  *parts(list) {
    const P = this.app.past,
      out = [],
      todo = list.slice(),
      seen = new Set();
    let n = 0;
    while (todo.length) {
      todo.sort((a, b) => a.T - b.T);
      const s = todo.pop(),
        key = s.addr + ':' + s.name;
      if (seen.has(s.addr + ':' + s.T)) continue;
      seen.add(s.addr + ':' + s.T);
      if (s.name || s.slot === undefined || ++n > 40) {
        if (!out.some(o => o.addr + ':' + o.name === key)) out.push(s);
        continue;
      }
      const w = yield* P.search(s.addr, s.n, s.T);
      if (!w || w.outside) {
        out.push(s);
        continue;
      }
      const p = this.stop(P.begun(w.T, w.row), w.row);
      if (p.main) todo.push(p.main);
      else todo.push(...p.rest);
      yield w.k;
    }
    return out;
  }
  *follow(E) {
    const P = this.app.past,
      trail = E.trail;
    let T = E.T0,
      row = E.row;
    const met = new Set();
    for (let i = 0; i < 48; i++) {
      const s = this.stop(T, row);
      s.T = T;
      s.k = P.event(T);
      trail.push(s);
      let next = s.main;
      this.app.hud.dirty = true;
      yield s.k;
      if (!next) {
        if (!s.rest.length) {
          s.end =
            s.code === 'NEW'
              ? 'Here something new was made.'
              : s.code === 'CALL' || s.code === 'CALLC'
                ? 'It is the way back from a call.'
                : 'It is a number that stands in the program.';
          return;
        }
        const ps = yield* this.parts(s.rest);
        if (ps.length !== 1) {
          s.end = ps.length ? 'It was reckoned from' : 'It was reckoned from numbers in the program.';
          s.links = ps;
          return;
        }
        next = ps[0];
        s.alone = next.name;
      }
      const key = next.addr + ':' + next.T;
      if (met.has(key)) return;
      met.add(key);
      s.via = next;
      const w = yield* P.search(next.addr, next.n, next.T);
      if (!w) {
        s.end = 'It has been there since before you came.';
        s.links = s.from.filter(x => x.way && x.name);
        s.why = 'Why there? Because of';
        return;
      }
      if (w.outside) {
        const e = P.c.cur.events[w.k];
        s.end = `It came from outside: ${YOU[e.k] || KIND[e.k] || 'something happened'}${e.k === 17 && e.s && dec.decode(e.s).trim() ? ` (${dec.decode(e.s)})` : ''}, in moment ${(w.k + 1).toLocaleString('en')}.`;
        return;
      }
      T = P.begun(w.T, w.row);
      row = w.row;
    }
    trail[trail.length - 1].end = 'And so on.';
  }
  around(S, at) {
    const s = S.source(at.f.mod);
    if (!s) return [];
    const out = [],
      text = dec.decode(s).split('\n');
    for (let l = Math.max(1, at.line - 2); l <= Math.min(text.length, at.line + 2); l++) out.push([l, text[l - 1]]);
    return out;
  }
  // a word as something readable. Types are gone at this depth, so this is a guess from its looks
  value(m, a) {
    const lo = m.u32[a >> 2],
      hi = m.u32[(a >> 2) + 1];
    if (hi === 0x7eed0000 && lo < 0x10000000) {
      const kind = m.u8[lo + 1],
        tag = m.u8[lo],
        n = m.u32[(lo >> 2) + 1];
      if (kind === 1) {
        const s = dec.decode(m.u8.slice(lo + 8, lo + 8 + Math.min(n, 60)));
        return JSON.stringify(s) + (n > 60 ? '...' : '');
      }
      if (tag === 250) {
        const S = this.syms,
          f = S && S.fn(m.u32[(lo + 8) >> 2]);
        return f ? `fn ${f.mod}.${f.name}` : 'fn';
      }
      if (kind === 2) return `${n} numbers`;
      if (n > 24) return `an array of ${n}`;
      return `{ ${Array.from({ length: Math.min(n, 4) }, (_, i) => this.brief(m, lo + 8 + 8 * i)).join(', ')}${n > 4 ? ', ...' : ''} }`;
    }
    return this.brief(m, a);
  }
  brief(m, a) {
    const lo = m.u32[a >> 2],
      hi = m.u32[(a >> 2) + 1];
    if (hi === 0x7eed0000 && lo < 0x10000000)
      return m.u8[lo + 1] === 1
        ? JSON.stringify(dec.decode(m.u8.slice(lo + 8, lo + 8 + Math.min(m.u32[(lo >> 2) + 1], 18))))
        : '{...}';
    const e = (hi >>> 20) & 2047;
    if (e > 900 && e < 1150) {
      const f = m.f64[a >> 3];
      return String(Math.abs(f - Math.round(f * 1000) / 1000) < 1e-9 ? Math.round(f * 1000) / 1000 : +f.toPrecision(8));
    }
    return String(m.i64[a >> 3]);
  }
  // if something that has to do with a dot of the screen looks like a colour, it is shown as one
  colour(E, s) {
    if (!E.dot || !s || s.n === 1) return null;
    const v = s.raw >>> 0;
    if (s.n === 4 || v >>> 24 === 255) return [v & 255, (v >> 8) & 255, (v >> 16) & 255];
    return v > 0xffff && v < 0x1000000 && /^\d+$/.test(s.value) ? [(v >> 16) & 255, (v >> 8) & 255, v & 255] : null;
  }

  // ---- the panel
  layout(k, W) {
    const w = Math.min(540 * k, W * 0.92);
    return { x: W - w, w };
  }
  draw(hud, x, k, W, H) {
    if (!this.open && !this.pending) return;
    const { x: X, w } = this.layout(k, W),
      pad = 16 * k;
    x.save();
    x.fillStyle = 'rgb(14,16,23)';
    x.fillRect(X, 0, w, H);
    x.fillStyle = C.line;
    x.fillRect(X, 0, k, H);
    hud.zone(X, 0, w, H, null);
    x.beginPath();
    x.rect(X, 0, w, H);
    x.clip();
    let y = 26 * k - this.top;
    const L = X + pad,
      R = X + w - pad;
    const line = (s, size, col, face = 'text', dy = 1.45, dx = 0) => {
        hud.text(this.fit(hud, s, size * k, face, R - L - dx * k), L + dx * k, y, size * k, col, face);
        y += size * dy * k;
      },
      link = (s, px, py, size, f, col = C.indigo, face = 'text') => {
        const tw = hud.width(s, size * k, face);
        hud.text(s, px, py, size * k, col, face);
        if (py > 0 && py < H) hud.zone(px - 3 * k, py - size * k, tw + 6 * k, size * 1.4 * k, f);
        return px + tw;
      },
      rule = () => {
        y += 3 * k;
        x.fillStyle = C.line;
        x.fillRect(L, y - 9 * k, R - L, k);
        y += 9 * k;
      };
    {
      link('close', R - hud.width('close', 13 * k), y, 13, () => this.close(), C.madder);
      if (this.stack.length > 1 && !this.pending)
        link(
          'back',
          R - hud.width('close', 13 * k) - 50 * k,
          y,
          13,
          () => {
            this.stack.pop();
            this.top = 0;
            this.job = null;
            const E = this.stack[this.stack.length - 1];
            if (E.trail && !E.trail.some(s => s.end)) {
              E.trail = [];
              this.job = this.follow(E);
            }
            hud.dirty = true;
          },
          C.madder,
        );
    }
    if (this.pending) {
      hud.text(
        this.pending.at === null
          ? 'Asking the Cloth ...'
          : `Asking the Cloth ... moment ${(this.pending.at + 1).toLocaleString('en')}`,
        L,
        y,
        16 * k,
        C.gold,
        'light',
      );
      x.restore();
      return;
    }
    const E = this.stack[this.stack.length - 1];
    {
      let q = hud.text(
        this.fit(hud, `Why ${E.title}?`, 19 * k, 'light', R - L - 120 * k),
        L,
        y,
        19 * k,
        C.ink,
        'light',
      );
      if (E.dot) {
        x.fillStyle = `rgb(${E.dot.join()})`;
        x.fillRect(q + 8 * k, y - 13 * k, 14 * k, 14 * k);
        x.strokeStyle = C.faint;
        x.lineWidth = k * 0.7;
        x.strokeRect(q + 8 * k, y - 13 * k, 14 * k, 14 * k);
      }
    }
    y += 28 * k;
    if (E.failed) {
      for (const l of hud.lines(E.failed, 14 * k, R - L)) line(l, 14, C.soft);
      x.restore();
      return;
    }
    if (E.none) {
      line('Nothing in the history you have lived through wrote it. It was', 14, C.soft);
      line('there when this universe was handed to you.', 14, C.soft);
      x.restore();
      return;
    }
    if (E.outside) {
      const e = E.outside;
      line(
        `It came from outside, with moment ${(E.event + 1).toLocaleString('en')}: ${YOU[e.k] || KIND[e.k] || 'something happened'}.`,
        14,
        C.soft,
      );
      line('Nothing in here is the reason for it.', 14, C.soft);
      x.restore();
      return;
    }
    line(
      `Because of pick ${E.T.toLocaleString('en')}, in moment ${(E.event + 1).toLocaleString('en')}: ${E.what}${E.key.trim() ? ` (${E.key})` : ''}.`,
      14,
      C.soft,
    );
    line(E.code, 13, C.gold, 'mono');
    y += 2 * k;
    {
      let q = L;
      q =
        link('the writer before', q, y, 13, () =>
          this.ask(E.addr, E.n, E.title + ', before that', E.T0, { dot: E.dot && null }),
        )
        + 18 * k;
      q = link('see it in the Cloth', q, y, 13, () => this.app.toCloth(E.T)) + 18 * k;
      link('watch light do it', q, y, 13, () => this.app.toLight(E.event, E.T0));
      y += 14 * k;
    }
    rule();
    y += 5 * k;
    // the way it came
    if (E.trail && E.trail.length) {
      hud.text('The way it came', L, y, 14.5 * k, C.ink);
      if (this.job && !E.trail.some(s => s.end))
        hud.text('...', L + hud.width('The way it came ', 14.5 * k), y, 14.5 * k, C.gold);
      y += 20 * k;
      const x0 = L + 5 * k;
      let y0 = y - 4 * k;
      let last = '';
      E.trail.forEach((s, i) => {
        const nm = s.at ? `${s.at.name}` : '?',
          src = s.via || s.main,
          col = this.colour(E, src);
        x.fillStyle = C.line;
        if (i) x.fillRect(x0 - 0.5 * k, y0, k, y - 4 * k - y0);
        y0 = y - 4 * k;
        x.fillStyle = i ? C.gold : C.madder;
        x.beginPath();
        x.arc(x0, y - 4 * k, 2.6 * k, 0, 7);
        x.fill();
        const a = link(
          nm === last ? `line ${s.at ? s.at.line : ''}` : nm,
          L + 16 * k,
          y,
          13,
          () =>
            this.ask(E.addr, E.n, src && src.name ? `is ${src.name} ${src.value.slice(0, 24)}` : 'this', s.T, {
              row: s.row,
              k: s.k,
              dot: E.dot,
              step: true,
            }),
          i ? C.indigo : C.ink,
        );
        if (nm !== last && s.at) hud.text(`line ${s.at.line}`, a + 8 * k, y, 12 * k, C.faint);
        last = nm;
        let r = R;
        if (src) {
          const v = this.fit(
            hud,
            `${src.name ? src.name + ' = ' : ''}${col ? '#' + col.map(c => c.toString(16).padStart(2, '0')).join('') : src.value}`,
            12 * k,
            'mono',
            190 * k,
          );
          hud.text(v, R, y, 12 * k, C.verd, 'mono', 1);
          r = R - hud.width(v, 12 * k, 'mono');
          if (col) {
            x.fillStyle = `rgb(${col.join()})`;
            x.fillRect(r - 16 * k, y - 9.5 * k, 10 * k, 10 * k);
            x.strokeStyle = C.faint;
            x.lineWidth = k * 0.6;
            x.strokeRect(r - 16 * k, y - 9.5 * k, 10 * k, 10 * k);
          }
        }
        y += 16 * k;
        if (s.at) {
          const t = s.at.text,
            lead = t.length - t.trimStart().length,
            c0 = Math.max(lead, s.at.col - 26);
          hud.text(
            this.fit(hud, t.slice(c0), 11.5 * k, 'mono', R - L - 18 * k),
            L + 16 * k,
            y,
            11.5 * k,
            C.soft,
            'mono',
          );
          y += 19 * k;
        }
        if (s.end) {
          y += 2 * k;
          hud.text(s.end, L + 16 * k, y, 13 * k, C.gold);
          y += 18 * k;
          if (s.links && s.links.length) {
            if (s.why) {
              hud.text(s.why, L + 16 * k, y, 13 * k, C.soft);
              y += 18 * k;
            }
            for (const p of s.links.slice(0, 9)) {
              const nm =
                  p.name
                  || (p.slot === undefined ? `what stood at 0x${p.addr.toString(16)}` : 'a value without a name'),
                e = link(
                  nm,
                  L + 26 * k,
                  y,
                  13,
                  () => this.ask(p.addr, p.n, `is ${nm} ${p.value.slice(0, 24)}`, p.T, { dot: E.dot, step: true }),
                  C.indigo,
                  p.name ? 'mono' : 'text',
                ),
                c = this.colour(E, p);
              hud.text(
                this.fit(
                  hud,
                  `= ${c ? '#' + c.map(q => q.toString(16).padStart(2, '0')).join('') : p.value}`,
                  12.5 * k,
                  'mono',
                  R - e - 30 * k,
                ),
                e + 8 * k,
                y,
                12.5 * k,
                C.verd,
                'mono',
              );
              if (c) {
                x.fillStyle = `rgb(${c.join()})`;
                x.fillRect(L + 12 * k, y - 9.5 * k, 10 * k, 10 * k);
              }
              y += 18 * k;
            }
          }
        }
      });
      y += 2 * k;
      rule();
      y += 5 * k;
    }
    hud.text('What was going on', L, y, 14.5 * k, C.ink);
    y += 18 * k;
    E.frames.forEach((f, i) => {
      const on = i === E.open,
        nm = f.at ? f.at.name : '0x' + f.pc.toString(16);
      y += 6 * k;
      if (on) {
        x.fillStyle = 'rgba(233,226,211,.05)';
        const hh = (24 + (f.around ? f.around.length * 17 : 0) + (f.vars ? f.vars.length * 18 : 0) + 14) * k;
        x.fillRect(L - 8 * k, y - 16 * k, R - L + 16 * k, hh);
      }
      link(
        `${i ? 'called by ' : ''}${nm}`,
        L,
        y,
        14,
        () => {
          E.open = on ? -1 : i;
          hud.dirty = true;
        },
        on ? C.ink : C.soft,
      );
      if (f.at) hud.text(`line ${f.at.line}`, R, y, 12.5 * k, C.faint, 'text', 1);
      y += 18 * k;
      if (!on) return;
      if (f.around)
        for (const [n, s] of f.around) {
          const here = n === f.at.line;
          hud.text(String(n), L + 26 * k, y, 11.5 * k, C.faint, 'mono', 1);
          hud.text(
            this.fit(hud, s, 12 * k, 'mono', R - L - 36 * k, here ? Math.max(0, f.at.col - 24) : 0),
            L + 34 * k,
            y,
            12 * k,
            here ? C.gold : C.faint,
            'mono',
          );
          y += 17 * k;
        }
      y += 4 * k;
      if (f.vars)
        for (const v of f.vars) {
          const a = link(
            v.name,
            L + 10 * k,
            y,
            13,
            () => this.ask(v.addr, 8, `is ${v.name} ${v.value.slice(0, 24)}`, E.T0, { dot: E.dot }),
            C.indigo,
            'mono',
          );
          hud.text(this.fit(hud, `= ${v.value}`, 13 * k, 'mono', R - a - 8 * k), a + 8 * k, y, 13 * k, C.verd, 'mono');
          y += 18 * k;
        }
      y += 4 * k;
    });
    y += 10 * k;
    line(`Found in ${E.ms.toFixed(0)} ms. Click a name to ask where its value came from.`, 12, C.faint);
    this.max = Math.max(0, y + this.top - H + 20 * k);
    x.restore();
  }
  fit(hud, s, size, face, w, from = 0) {
    if (from) s = '...' + s.slice(from);
    if (hud.width(s, size, face) <= w) return s;
    let lo = 0,
      hi = s.length;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (hud.width(s.slice(0, m) + '...', size, face) <= w) lo = m;
      else hi = m - 1;
    }
    return s.slice(0, lo) + '...';
  }
  wheel(px, d, k, W) {
    if (!this.open || px < this.layout(k, W).x) return false;
    this.top = Math.max(0, Math.min(this.max, this.top + d));
    this.app.hud.dirty = true;
    return true;
  }
}
