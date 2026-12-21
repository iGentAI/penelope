// Inside a moment. The lens goes into a page, from the letter down to the light. This goes into time. A visit consists of moments, and a
// moment of some millions of picks. Here they lie side by side in the order in which they were made, and one below the other as one
// function called the next; and one can go in, down to the single pick with its instruction and its line, and from there to the light.
// Above them hangs the page. Whoever points at a function sees what it has painted, and whoever points at the page sees who has painted it
// there. It can also be painted once more, as slowly as one likes.
// Nothing of it has been kept: the twin weaves the moment once more, and the rows of the Cloth say all there is to say.
import { NAME, SCREEN, SYS, disasm } from './isa.mjs';
import { Painting } from './painting.mjs';
import { width } from './past.mjs';
import { KIND } from './why.mjs';

const C = {
  ink: '#e9e2d3',
  soft: '#a9a192',
  faint: '#6c6860',
  gold: '#e5b34f',
  madder: '#e27d60',
  indigo: '#86a9e6',
  line: 'rgba(233,226,211,.16)',
  verd: '#8fc7ae',
  dark: '#14161f',
};
const N = x => Math.round(x).toLocaleString('en'),
  FINE = 5000; // when so many picks or fewer fill the window, each of them is shown
const share = x =>
  x >= 0.0995 ? `${(100 * x).toFixed(0)} %` : x >= 0.00095 ? `${(100 * x).toFixed(1)} %` : 'less than 0.1 %';
// instructions by what they are about: reckoning, memory, jumping, calling
const tone = op =>
  op >= 0x88 && op <= 0x8d
    ? '#b5553d'
    : op >= 0x80
      ? '#8a6aa6'
      : op >= 0x60
        ? '#4d8f74'
        : op >= 0x40 && op < 0x60
          ? '#5b7fc0'
          : '#b08a3a';

// The calls of a moment, in the order in which they began. `after`: the first one that began when this one, and all it had called, was over
class Calls {
  constructor(most) {
    this.n = 0;
    this.most = most;
    this.top = -1; // the one that is at work
    this.least = 64; // calls shorter than this are left out when there are too many
    this.left = 0;
    this.grow(1 << 14);
  }
  grow(room) {
    for (const [name, Kind] of [
      ['start', Uint32Array],
      ['stop', Uint32Array],
      ['after', Uint32Array],
      ['parent', Int32Array],
      ['pc', Uint32Array], // where it begins
      ['from', Uint32Array], // where it was called
      ['frame', Uint32Array],
      ['depth', Uint16Array],
    ]) {
      const a = new Kind(room);
      if (this[name]) a.set(this[name]);
      this[name] = a;
    }
    this.room = room;
  }
  begin(T, pc, from, frame) {
    if (this.n === this.room) this.grow(2 * this.room);
    const i = this.n++,
      p = this.top;
    this.start[i] = T;
    this.pc[i] = pc;
    this.from[i] = from;
    this.frame[i] = frame;
    this.parent[i] = p;
    this.depth[i] = p < 0 ? 0 : this.depth[p] + 1;
    this.top = i;
  }
  end(T) {
    const i = this.top;
    this.stop[i] = T;
    this.after[i] = this.n;
    this.top = this.parent[i];
    if (this.n > this.most && i === this.n - 1 && T - this.start[i] < this.least) {
      this.n--;
      this.left++;
    } else if (this.n > 2 * this.most) {
      this.least *= 4;
      this.most *= 1.25;
    }
  }
}

export class Inside {
  constructor(app) {
    this.app = app;
    this.open = false;
    this.most = 1.5e6; // so many calls are kept; if there are more, the shortest are left out
    this.clear();
  }
  clear() {
    this.m = this.job = this.fine = this.hot = this.sel = this.failed = this.film = this.shown = this.table = null;
    this.time = null; // where the film was held: so long the page is as it was then
    this.part = 0;
    this.a = this.b = this.ga = this.gb = this.top = this.gtop = 0; // from where to where it is seen, in picks; the first level that is seen; and where all that is going
  }
  show() {
    const { app } = this,
      c = app.cosmos,
      ev = c.cur.events,
      lived = e => e.T1 > e.T0 && e.k !== 24;
    app.why.close();
    app.trial.close();
    app.hud.note = null;
    // in the present: the last thing that somebody has done, if it is not long ago; otherwise the last thing that has happened
    let k = c.at - 1;
    if (app.live) {
      let i = k;
      while (i >= 0 && i > k - 120 && !(lived(ev[i]) && ![18, 20, 22].includes(ev[i].k))) i--;
      if (i < 0 || i <= k - 120) for (i = k; i > 0 && !lived(ev[i]);) i--;
      k = i;
    }
    this.open = true;
    this.begin(k);
    app.hud.want = 1;
    app.hud.dirty = true;
  }
  close() {
    if (!this.open) return;
    this.give();
    this.open = false;
    this.clear();
    this.app.lens.room = null;
    this.app.afterMoment(); // what can be seen is the present again
    this.app.hud.dirty = true;
    if (this.app.live) this.app.hud.want = 0;
  }
  // the twin is let go
  give() {
    if (this.job) this.app.past.searching = false;
    this.job = null;
  }
  begin(k) {
    this.give();
    this.clear();
    this.k = k;
    this.branch = this.app.cosmos.cur;
    const e = this.branch.events[k];
    if (!e) this.failed = 'Before this nothing has happened.';
    else if (!this.app.past.ready()) this.failed = this.app.past.noRoom;
    else if (e.T1 === undefined) this.failed = 'This moment is not over yet.';
    else if (e.T1 === e.T0)
      this.failed = 'No pick was made in it. Somebody outside has turned a vane, and that was all.';
    else this.job = this.weave(k);
    this.app.hud.dirty = true;
  }
  // The moment is woven once more, and every change of the frame noted
  *weave(k) {
    const P = this.app.past,
      { T0, T1 } = this.app.cosmos.cur.events[k],
      K = new Calls(this.most),
      F = new Painting(this.app.cosmos.maxBytes < 2e8 ? 2e6 : 4e6);
    if (!P.approach(T0, 0)) throw new Error('it is not on record');
    const { m } = P.twin,
      w = Math.min(2048, m.u32[SYS.W >> 2]),
      h = Math.min(1536, m.u32[SYS.H >> 2]),
      low = SCREEN + 16384 * h;
    let fp = -1,
      last = 0;
    while (m.T < T1) {
      const r = P.take(Math.min(T1 - m.T, 2.5e5));
      if (!r) break;
      const q = r.rows;
      for (let i = 0, o = 0; i < r.n; i++, o += 8) {
        const f = q[o + 1];
        if (f !== fp) {
          const T = r.T + i - T0;
          while (K.top >= 0 && K.frame[K.top] > f) K.end(T);
          if (K.top < 0 || K.frame[K.top] < f) K.begin(T, q[o], last, f);
          fp = f;
        }
        last = q[o];
        const a = q[o + 4];
        if (a >= SCREEN && a < low && ((a >> 2) & 4095) < w && q[o + 3] >>> 28)
          F.note(r.T + i - T0, a - SCREEN, width(q[o + 3] >>> 28), q[o + 6], q[o + 7]);
      }
      yield (m.T - T0) / (T1 - T0);
    }
    F.begin(m.u8.slice(SCREEN, low), w, h);
    const picks = T1 - T0;
    while (K.top >= 0) K.end(picks);
    // how much every call did itself, and who did most
    const own = new Float64Array(K.n),
      S = this.app.why.names(m),
      known = new Map(),
      who = pc => {
        let q = known.get(pc);
        if (!q) {
          const f = S.fn(pc),
            c = f ? S.dye(f) : [70, 70, 80];
          known.set(
            pc,
            (q = {
              name: f ? `${f.mod}.${f.name}` : `0x${pc.toString(16)}`,
              to: f && f.name !== 'fn' ? `src:${f.mod}#${f.name}` : f ? `src:${f.mod}` : null,
              css: `rgb(${c.map(Math.round).join()})`,
              word: c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1 > 105 ? C.dark : C.ink,
              sum: 0,
              n: 0,
              pc,
            }),
          );
        }
        return q;
      };
    for (let i = K.n - 1; i >= 0; i--) {
      const d = K.stop[i] - K.start[i];
      own[i] += d;
      if (K.parent[i] >= 0) own[K.parent[i]] -= d;
    }
    for (let i = 0; i < K.n; i++) {
      const q = who(K.pc[i]);
      q.sum += own[i];
      q.n++;
    }
    // the first levels only hand on what they were given: it begins where the ways part
    let trunk = 0;
    for (let i = 0; ;) {
      let big = -1;
      for (let c = i + 1; c < K.after[i]; c = K.after[c])
        if (big < 0 || K.stop[c] - K.start[c] > K.stop[big] - K.start[big]) big = c;
      if (big < 0 || K.stop[big] - K.start[big] < 0.75 * picks) break;
      i = big;
      trunk = K.depth[i];
    }
    const seen = new Map(),
      where = pc => {
        if (!seen.has(pc)) seen.set(pc, S.where(pc));
        return seen.get(pc);
      };
    return {
      k,
      T0,
      picks,
      K,
      F,
      own,
      who,
      where,
      trunk,
      most: [...known.values()].sort((a, b) => b.sum - a.sum).slice(0, 40),
    };
  }
  work(ms = 13) {
    if (!this.open) return;
    const { app } = this,
      c = app.cosmos,
      P = app.past;
    // in the past it is always the moment after which time stands still
    if (
      !app.live
      && !app.replay
      && !c.running
      && !app.hud.scrub
      && !app.hud.film
      && (this.k !== c.at - 1 || this.branch !== c.cur)
    )
      this.begin(c.at - 1);
    if (this.branch !== c.cur) return this.close();
    if (this.job) {
      const end = performance.now() + ms;
      let r;
      P.searching = true;
      try {
        do r = this.job.next();
        while (!r.done && performance.now() < end);
      } catch (e) {
        console.error('inside a moment:', e.stack || e.message);
        this.failed = `It could not be woven again: ${e.message}.`;
        this.give();
      }
      app.hud.dirty = true;
      if (this.failed) return;
      if (!r.done) return void (this.part = r.value);
      this.give();
      this.m = r.value;
      this.gb = this.b = this.m.picks;
      this.gtop = this.top = Math.max(0, this.m.trunk - 1);
      this.tell(`Moment ${N(this.k + 1)}: ${N(this.m.picks)} picks. ${this.summary()}`);
      return;
    }
    // close up every single pick is wanted
    const M = this.m,
      F = this.fine,
      a = Math.max(0, Math.floor(this.ga)),
      b = M ? Math.min(M.picks, Math.ceil(this.gb)) : 0;
    if (M && b - a <= FINE && !P.searching && !(F && F.a <= a && F.b >= b)) {
      const from = Math.max(0, a - FINE / 2),
        rows = P.rows(M.T0 + from, Math.min(M.picks, b + FINE / 2) - from);
      this.fine = rows && { a: from, b: from + rows.length / 8, rows };
      app.hud.dirty = true;
    }
  }
  animate(dt) {
    if (!this.open) return;
    this.picture(dt);
    if (!this.m) return;
    const f = 1 - Math.exp(-dt / 70),
      near =
        Math.abs(this.ga - this.a) + Math.abs(this.gb - this.b) < (this.gb - this.ga) * 0.002
        && Math.abs(this.gtop - this.top) < 0.02;
    if (near) {
      if (this.a !== this.ga || this.b !== this.gb || this.top !== this.gtop) this.app.hud.dirty = true;
      this.a = this.ga;
      this.b = this.gb;
      this.top = this.gtop;
      return;
    }
    this.a += (this.ga - this.a) * f;
    this.b += (this.gb - this.b) * f;
    this.top += (this.gtop - this.top) * f;
    this.app.hud.dirty = true;
  }
  tell(s) {
    if (this.app.news) this.app.news.textContent = s;
  }
  summary() {
    const M = this.m,
      l = M.most
        .slice(0, 5)
        .filter(q => q.sum > 0.03 * M.picks)
        .map(q => `${q.name} (${share(q.sum / M.picks)})`);
    return l.length
      ? `Most of it was done by ${l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' : ''}${l.at(-1)}.`
      : '';
  }

  // ---- the page above it
  // As it is after the moment, or as it was when the call that is meant was over. What that call has painted stands out from the rest.
  picture(dt) {
    const { lens, hud } = this.app,
      { k } = this.app,
      M = this.m;
    if (!lens.atHome()) {
      // somebody has gone from here to the Cloth, or to the light: out there the page is as it is now
      if (this.shown === null) return;
      this.hold();
      this.app.afterMoment();
      return;
    }
    const W = hud.c.width,
      h = this.layout(k, W, hud.c.height).y,
      f = Math.min(1, (0.95 * h) / Math.max(1, M ? M.F.h : lens.sh)),
      wide = W - f * (M ? M.F.w : lens.sw) > 330 * k;
    lens.room = { h, left: wide ? 16 * k : -1 };
    if (!M) return;
    const { F, K } = M,
      R = this.film;
    if (R) {
      if (this.shown === null) F.mark.fill(0);
      R.t = Math.min(R.to, R.t + R.pace * dt);
      F.go(R.t, true);
      lens.show(F.paint(2), F.w, F.h);
      this.shown = 'a film';
      hud.dirty = true;
      if (R.t >= R.to && ++R.over > 16) this.hold();
      return;
    }
    const q = this.hot || (this.time === null ? this.sel : null);
    let at = this.time ?? M.picks,
      from = -1,
      upto = 0;
    if (q && q.i !== undefined) {
      from = K.start[q.i];
      upto = K.stop[q.i];
      at = q.page ? M.picks : upto;
    } else if (q && q.T !== undefined) {
      from = Math.min(q.T, (this.row(q.T) || q).T);
      at = upto = q.T + 1;
    } else if (q) at = M.picks;
    const key = `${at},${from},${upto},${q && q.f}`;
    if (key === this.shown) return;
    F.go(at);
    let lit = from >= 0;
    if (lit) F.light(from, upto);
    else if (q) {
      this.paintedBy(q.f);
      lit = true;
    }
    F.paint(lit ? 1 : 0);
    if (lit && !F.box) F.paint(0); // it has painted nothing
    lens.show(F.out, F.w, F.h);
    this.shown = key;
    hud.dirty = true;
  }
  // marks what one function has painted, in all its calls
  paintedBy(pc) {
    const { F, K } = this.m;
    F.mark.fill(0);
    for (let j = 0, next = 0, i = -1; j < F.p; j++) {
      const t = F.T[j];
      while (next < K.n && K.start[next] <= t) i = next++;
      while (i > 0 && K.stop[i] <= t) i = K.parent[i];
      F.touch(j, K.pc[i] === pc ? 1 : 0);
    }
  }
  // so much of the moment as fills the window is lived once more, before everybody's eyes, in some nine seconds
  run() {
    const M = this.m;
    if (!M) return;
    const t = this.time !== null && this.time >= this.ga && this.time < this.gb - 1 ? this.time : this.ga;
    this.hot = this.time = null;
    M.F.go(t);
    this.shown = null;
    this.film = { t, to: this.gb, pace: (this.gb - this.ga) / 9000, over: 0 };
    this.app.hud.dirty = true;
  }
  hold() {
    const R = this.film;
    if (!R) return;
    this.film = this.shown = null;
    this.time = Math.round(R.t) < this.m.picks ? Math.round(R.t) : null;
    this.sel = this.time === null ? null : { i: this.find(this.time), at: this.began(this.time) };
    this.app.hud.dirty = true;
  }
  // where the instruction began that was at work in pick T: it may have been at it for a while
  began(T) {
    const P = this.app.past,
      { T0 } = this.m,
      q = P.searching ? null : P.rows(T0 + T, 1);
    return q && q.length ? P.begun(T0 + T, q) - T0 : T;
  }

  // ---- finding
  // the innermost call at pick T, or the one on level `d`
  find(T, d = Infinity) {
    const { K } = this.m;
    let i = 0;
    while (K.depth[i] < d) {
      let c = i + 1;
      const end = K.after[i];
      while (c < end && K.stop[c] <= T) c = K.after[c];
      if (c >= end || K.start[c] > T) break;
      i = c;
    }
    return i;
  }
  layout(k, W, H) {
    const hud = this.app.hud,
      foot = hud.open > 0.01 ? hud.ribbon().y : H,
      h = Math.min(foot - 120 * k, Math.max(280 * k, foot * 0.5)),
      head = (hud.tight ? 128 : 84) * k;
    return { y: foot - h, h, foot, chart: foot - h + head, rh: 17 * k, z: W / Math.max(1, this.b - this.a) };
  }
  over(x, y) {
    const { hud, lens, k } = this.app;
    if (!this.open || !lens.atHome()) return false;
    return y < this.layout(k, hud.c.width, hud.c.height).foot;
  }
  // what lies at a place of the window: { i } a call, or { T } a pick, or { f } a function in the table; on the page the call that painted it
  at(x, y) {
    const M = this.m,
      { hud, k } = this.app,
      l = this.layout(k, hud.c.width, hud.c.height),
      t = this.table;
    if (!M || y < 0) return null;
    if (t && x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.rh * t.list.length)
      return { f: t.list[Math.floor((y - t.y) / t.rh)].pc };
    if (y < l.y) {
      const q = this.app.lens.seat(),
        dx = Math.floor((x - q.x) / q.f),
        dy = Math.floor((y - q.y) / q.f),
        T = dx >= 0 && dy >= 0 && dx < M.F.w && dy < M.F.h ? M.F.who(dx, dy) : -1;
      return T < 0 ? null : { i: this.find(T), page: true, at: T };
    }
    if (y < l.chart) return null;
    const T = Math.floor(this.a + x / l.z),
      d = Math.floor((y - l.chart) / l.rh + this.top);
    if (T < 0 || T >= M.picks || d < 0) return null;
    const i = this.find(T, d),
      e = M.K.depth[i];
    if (e === d) return { i };
    return e === d - 1 && this.fine && T >= this.fine.a && T < this.fine.b && this.b - this.a <= FINE ? { T } : null;
  }
  // the row of a pick, and the pick at which its instruction began
  row(T) {
    const F = this.fine;
    if (!F || T < F.a || T >= F.b) return null;
    const at = T => F.rows.subarray(8 * (T - F.a), 8 * (T - F.a) + 8);
    let q = at(T);
    const first = this.app.past.begun(T, q);
    if (first >= F.a) q = at(first);
    return { T: first, pc: q[0], fp: q[1], op: q[2] & 255 };
  }

  // ---- hands
  zoomAt(x, f) {
    const M = this.m;
    if (!M) return;
    const W = this.app.hud.c.width,
      w = Math.min(M.picks, Math.max(6, (this.gb - this.ga) * f)),
      T = this.ga + (x / W) * (this.gb - this.ga);
    this.ga = Math.max(0, Math.min(M.picks - w, T - (x / W) * w));
    this.gb = this.ga + w;
    this.app.hud.dirty = true;
  }
  // from: where the hand that pulls was put down. Whoever puts it on the page moves nothing
  pan(dx, dy, now = false, from = Infinity) {
    const M = this.m,
      { hud, k } = this.app;
    if (!M || from < this.layout(k, hud.c.width, hud.c.height).y) return;
    const w = this.gb - this.ga,
      deep = M.K.depth.subarray(0, M.K.n).reduce((a, b) => (a > b ? a : b), 0);
    this.ga = Math.max(0, Math.min(M.picks - w, this.ga - (dx / hud.c.width) * w));
    this.gb = this.ga + w;
    this.gtop = Math.max(0, Math.min(deep, this.gtop - dy / (17 * k)));
    if (now) {
      this.a = this.ga;
      this.b = this.gb;
      this.top = this.gtop;
    }
    hud.dirty = true;
  }
  wheel(x, y, dx, dy) {
    if (!this.over(x, y)) return false;
    if (Math.abs(dx) > Math.abs(dy)) this.pan(-dx, 0);
    else this.zoomAt(x, Math.exp(Math.max(-200, Math.min(200, dy)) * 0.004));
    return true;
  }
  hover(x, y) {
    if (this.film) return null;
    const h = this.at(x, y),
      o = this.hot;
    if (!h !== !o || (h && ['i', 'T', 'f', 'page', 'at'].some(q => h[q] !== o[q]))) {
      this.hot = h;
      this.app.hud.dirty = true;
    }
    return h;
  }
  press(x, y) {
    this.hold();
    const h = this.at(x, y);
    if (!h) return;
    if (h.page) h.at = this.began(h.at);
    this.choose(h);
    this.close_up(h);
  }
  choose(h) {
    this.sel = h;
    this.time = null;
    const w = this.words(h);
    this.tell(`${w.name}. ${w.facts}. ${w.where}`);
    this.app.hud.dirty = true;
  }
  // so near that it fills the window; a pick: so that its instruction can be read
  close_up(h) {
    const M = this.m,
      { hud, k } = this.app;
    if (h.f !== undefined) return;
    if (h.T !== undefined) {
      const w = Math.max(6, hud.c.width / (150 * k));
      if (this.gb - this.ga > w) {
        this.ga = Math.max(0, Math.min(M.picks - w, h.T + 0.5 - w / 2));
        this.gb = this.ga + w;
      }
      this.gtop = Math.max(0, M.K.depth[this.find(h.T)] - 3);
      hud.dirty = true;
      return;
    }
    const a = M.K.start[h.i],
      b = M.K.stop[h.i],
      w = Math.min(M.picks, Math.max(6, (b - a) * 1.04));
    this.ga = Math.max(0, Math.min(M.picks - w, (a + b - w) / 2));
    this.gb = this.ga + w;
    this.gtop = Math.max(0, M.K.depth[h.i] - 2);
    hud.dirty = true;
  }
  whole() {
    if (!this.m) return;
    this.ga = 0;
    this.gb = this.m.picks;
    this.gtop = Math.max(0, this.m.trunk - 1);
    this.sel = this.time = null;
    this.app.hud.dirty = true;
  }
  key(e) {
    if (!this.open || !this.app.lens.atHome() || e.altKey || e.ctrlKey || e.metaKey) return false;
    if (e.key === 'Escape') {
      this.close();
      return true;
    }
    const M = this.m,
      s = this.sel;
    if (e.key === ' ') {
      if (this.film) this.hold();
      else this.run();
      return true;
    }
    if (e.key === 'ArrowDown' && M && (!s || s.i === undefined)) {
      this.hold();
      this.choose({ i: this.find(M.picks / 2, M.trunk) });
      return true;
    }
    // the present waits: what is written now would only be read later. (But the arrows lead from moment to moment as long as nothing is chosen)
    if (!M || !s || s.i === undefined) return !/^(Arrow|F\d|Shift|Control|Alt|Meta)/.test(e.key);
    this.hold();
    const { K } = M,
      p = K.parent[s.i];
    let to = -1;
    if (e.key === 'ArrowUp') to = p;
    else if (e.key === 'ArrowDown') {
      for (let c = s.i + 1; c < K.after[s.i]; c = K.after[c])
        if (to < 0 || K.stop[c] - K.start[c] > K.stop[to] - K.start[to]) to = c;
    } else if (e.key === 'ArrowRight') to = p >= 0 && K.after[s.i] < K.after[p] ? K.after[s.i] : -1;
    else if (e.key === 'ArrowLeft') {
      if (p >= 0) for (let c = p + 1; c < s.i; c = K.after[c]) to = c;
    } else return !/^(F\d|Shift|Control|Alt|Meta)/.test(e.key);
    if (to >= 0) {
      this.choose({ i: to });
      this.close_up(this.sel);
    }
    return true;
  }

  // ---- words
  words(h) {
    const M = this.m,
      line = (w, s) => (w ? `${s} ${w.name}, line ${w.line}:   ${w.text.trim()}` : ''),
      B = M.F.box,
      dots =
        !B || this.time !== null || this.film
          ? ''
          : B.n === 1
            ? '; it has painted one dot'
            : `; it has painted ${N(B.n)} dots`;
    if (h.f !== undefined) {
      const q = M.who(h.f);
      return {
        name: q.name,
        facts: `${q.n === 1 ? 'one call' : `${N(q.n)} calls`}, ${N(q.sum)} picks of its own, ${share(q.sum / M.picks)} of the moment${dots}`,
        where: '',
        to: q.to,
      };
    }
    if (h.T !== undefined) {
      const r = this.row(h.T);
      if (!r) return { name: `pick ${N(M.T0 + h.T)}`, facts: '', where: '' };
      return {
        name: disasm(this.app.past.twin.m.i32, r.pc),
        facts: `pick ${N(M.T0 + r.T)}`,
        where: line(M.where(r.pc), 'in'),
        mono: true,
      };
    }
    const { K, own } = M,
      d = K.stop[h.i] - K.start[h.i],
      q = M.who(K.pc[h.i]);
    return {
      name: q.name,
      facts: `${h.page ? `this dot is from pick ${N(M.T0 + h.at)}; ` : ''}${N(d)} pick${d === 1 ? '' : 's'}, ${share(d / M.picks)} of the moment${own[h.i] < d ? `; ${N(own[h.i])} of them its own` : ''}${dots}`,
      where: h.i ? line(M.where(K.from[h.i]), 'called in') : 'With this everything begins.',
      to: q.to,
    };
  }
  // its program is opened in the present, for in the past that would begin a new thread
  program(to) {
    const { app } = this,
      go = () => app.push({ k: 32, s: new TextEncoder().encode(to) }),
      c = app.cosmos;
    this.close();
    if (app.live) go();
    else
      app.look(c.cur.events.length, c.cur, () => {
        app.alive();
        go();
      });
  }
  draw(hud, x, k, W, H) {
    if (!this.open || !this.app.lens.atHome()) return;
    const l = this.layout(k, W, H),
      M = this.m,
      e = this.branch.events[this.k],
      { tight } = hud,
      L = 16 * k;
    x.fillStyle = 'rgb(14,16,23)';
    x.fillRect(0, l.y, W, l.h);
    x.fillStyle = C.line;
    x.fillRect(0, l.y, W, k);
    hud.zone(0, l.y, W, l.h, null);
    const link = (s, px, py, f, col = C.madder) => {
      const w = hud.width(s, 13.5 * k);
      hud.text(s, px, py, 13.5 * k, col);
      hud.zone(px - 5 * k, py - 16 * k, w + 10 * k, 23 * k, f);
      return px + w + 18 * k;
    };
    // what can be done, on the right (or, where there is little room, below)
    const whole = M && this.gb - this.ga > 0.999 * M.picks,
      acts = [
        [this.film ? 'hold' : 'watch it happen', () => (this.film ? this.hold() : this.run()), !!M],
        ['before', () => this.app.hud.go(this.k), this.k > 0],
        ['after', () => this.app.hud.go(this.k + 2), this.k + 1 < this.branch.events.length],
        ['all of it', () => this.whole(), M && !whole],
        ['close', () => this.close(), true],
      ].filter(a => a[2]),
      wide = acts.reduce((n, a) => n + hud.width(a[0], 13.5 * k) + 18 * k, -18 * k);
    let ax = tight ? L : W - L - wide;
    const ay = l.y + (tight ? 44 : 24) * k;
    for (const [s, f] of acts) ax = link(s, ax, ay, f);
    const room = tight ? W - 2 * L : W - 3 * L - wide,
      title = `Inside moment ${N(this.k + 1)} of ${N(this.branch.events.length)}`,
      tx = hud.text(title, L, l.y + 24 * k, 17 * k, C.ink, 'light') + 12 * k,
      what = e
        ? `${KIND[e.k] || 'something happened'}${e.flag ? ` (${e.flag})` : ''}${M ? `: ${N(M.picks)} picks, ${N(M.K.n + M.K.left)} calls` : ''}`
        : '';
    hud.text(hud.fit(what, 13.5 * k, L + room - tx), tx, l.y + 24 * k, 13.5 * k, C.soft);
    const y1 = l.y + (tight ? 68 : 48) * k,
      y2 = y1 + 19 * k;
    if (this.failed || !M) {
      hud.text(
        hud.fit(this.failed || `It is woven once more ... ${Math.round(100 * this.part)} %`, 14 * k, W - 2 * L),
        L,
        y1,
        14 * k,
        this.failed ? C.soft : C.gold,
      );
      return;
    }
    // the thing that is pointed at, or was chosen; if there is none, who has done most
    const R = this.film;
    let h = this.hot || this.sel;
    if (R) {
      // whoever is at work just now, if there is enough of him to be seen
      let i = this.find(Math.min(M.picks - 1, R.t));
      while (M.K.parent[i] >= 0 && (M.K.stop[i] - M.K.start[i]) * l.z < 24 * k) i = M.K.parent[i];
      h = { i };
    }
    this.beside(hud, x, k, W, l, h);
    if (h) {
      const w = this.words(h),
        T = M.T0 + (h.T !== undefined ? (this.row(h.T) || h).T : (h.at ?? M.K.start[h.i])),
        same = !R && this.sel && ['i', 'T', 'f'].every(q => h[q] === this.sel[q]),
        n =
          hud.text(
            hud.fit(w.name, 14 * k, W * 0.45, w.mono ? 'mono' : 'text'),
            L,
            y1,
            14 * k,
            C.gold,
            w.mono ? 'mono' : 'text',
          )
          + 12 * k;
      let q = n;
      if (same) {
        if (w.to) q = link('its program', q, y1, () => this.program(w.to), C.indigo);
        if (h.f === undefined) {
          q = link('in the Cloth', q, y1, () => this.app.toCloth(T), C.indigo);
          q = link('watch light do it', q, y1, () => this.app.toLight(this.k, T), C.indigo);
        }
      }
      if (!tight) hud.text(hud.fit(w.facts, 13 * k, W - L - q), q, y1, 13 * k, C.soft);
      else hud.text(hud.fit(w.facts, 12.5 * k, W - 2 * L), L, y2, 12.5 * k, C.soft);
      hud.text(hud.fit(w.where, 12 * k, W - 2 * L, 'mono'), L, y2 + (tight ? 18 * k : 0), 12 * k, C.verd, 'mono');
    } else {
      hud.text(
        hud.fit(
          this.table
            ? 'All that the machine did in this moment, from left to right. Below each function lie those that it called.'
            : this.summary(),
          13.5 * k,
          W - 2 * L,
        ),
        L,
        y1,
        13.5 * k,
        C.soft,
      );
      hud.text(
        hud.fit(
          tight
            ? 'Press one of them, or the page: who has painted what?'
            : 'Point at one of them, and what it has painted stands out; point at the page, and you see who has painted it. Turn the wheel, or press, to go in: at the end every single pick is there.',
          13 * k,
          W - 2 * L,
        ),
        L,
        y2,
        13 * k,
        C.faint,
      );
    }
    // ---- the calls
    x.save();
    x.beginPath();
    x.rect(0, l.chart - 3 * k, W, l.foot - l.chart + 3 * k);
    x.clip();
    const { K } = M,
      { a, b } = this,
      { z, rh } = l,
      of = (this.hot || this.sel || {}).f,
      Y = d => l.chart + (d - this.top) * rh,
      lastX = new Int32Array(1024).fill(-1),
      deepest = Math.min(1023, Math.ceil(this.top + (l.foot - l.chart) / rh)),
      g = z > 0.02 ? Math.min(1, k) : 0,
      box = (xa, xb, y, css, word, name, mark) => {
        const from = Math.max(-2, xa),
          to = Math.min(W + 2, xb),
          w = to - from;
        x.fillStyle = css;
        x.fillRect(from, y, Math.max(1, w - g), rh - k);
        if (mark) {
          x.strokeStyle = mark;
          x.lineWidth = 1.5 * k;
          x.strokeRect(from + 0.75 * k, y + 0.75 * k, Math.max(1, w - g - 1.5 * k), rh - 2.5 * k);
        }
        if (w > 26 * k) {
          const s = hud.fit(name, 11.5 * k, w - 8 * k);
          if (s !== '...') hud.text(s, Math.max(0, from) + 4 * k, y + rh - 5 * k, 11.5 * k, word);
        }
      };
    for (let i = 0; i < K.n;) {
      const s = K.start[i],
        t = K.stop[i],
        d = K.depth[i];
      if (t <= a || s >= b || d > deepest) {
        i = K.after[i];
        continue;
      }
      const xa = (s - a) * z,
        xb = (t - a) * z;
      if (xb - xa < 1) {
        // narrower than a dot: only the first one in every dot is painted, and nothing of what it called
        const p = Math.floor(xa);
        if (lastX[d] !== p && d >= this.top - 1) {
          x.fillStyle = K.pc[i] === of ? '#fff6da' : M.who(K.pc[i]).css;
          x.fillRect(p, Y(d), 1, rh - k);
        }
        lastX[d] = p;
        i = K.after[i];
        continue;
      }
      if (d >= this.top - 1) {
        const q = M.who(K.pc[i]);
        box(
          xa,
          xb,
          Y(d),
          q.css,
          q.word,
          q.name,
          (this.sel && this.sel.i === i) || K.pc[i] === of ? '#fff6da' : this.hot && this.hot.i === i ? C.gold : null,
        );
      }
      i++;
    }
    // ---- the picks
    const F = this.fine;
    if (F && b - a <= FINE) {
      let fp = -1,
        d = 0;
      for (let T = Math.max(F.a, Math.floor(a)), end = Math.min(F.b, Math.ceil(b)); T < end;) {
        const o = 8 * (T - F.a),
          op = F.rows[o + 2] & 255;
        if (F.rows[o + 1] !== fp) {
          fp = F.rows[o + 1];
          d = K.depth[this.find(T)] + 1;
        }
        let n = 1; // an instruction that takes several picks is one thing
        while (
          T + n < end
          && F.rows[o + 8 * n] === F.rows[o]
          && F.rows[o + 8 * n + 3] & 0xfffffff
          && F.rows[o + 8 * n + 1] === fp
        )
          n++;
        const xa = (T - a) * z,
          w = n * z,
          on = s => s && s.T !== undefined && s.T >= T && s.T < T + n;
        box(
          xa,
          xa + w,
          Y(d),
          tone(op),
          C.ink,
          w > 118 * k ? disasm(this.app.past.twin.m.i32, F.rows[o]) : NAME[op] || '?',
          on(this.sel) ? '#fff6da' : on(this.hot) ? C.gold : null,
        );
        T += n;
      }
    }
    // the time at which the page is seen, or at which the dot was painted that is pointed at
    const now = R
      ? R.t
      : this.hot && this.hot.page
        ? this.hot.at
        : (this.time ?? (this.sel && this.sel.page ? this.sel.at : -1));
    if (now >= a && now <= b) {
      x.fillStyle = C.gold;
      x.fillRect((now - a) * z - 0.75 * k, l.chart, 1.5 * k, l.foot - l.chart);
    }
    x.restore();
    // a ruler: from where to where one looks
    x.fillStyle = C.line;
    x.fillRect(0, l.chart - 5 * k, W, 2 * k);
    x.fillStyle = C.gold;
    x.fillRect((a / M.picks) * W, l.chart - 5 * k, Math.max(3 * k, ((b - a) / M.picks) * W), 2 * k);
  }
  // Beside the page: who has done most, or, if somebody is meant, who had called whom. And on the page a frame around what he has painted
  beside(hud, x, k, W, l, h) {
    const M = this.m,
      { K, F } = M,
      q = this.app.lens.seat(),
      B = h && this.time === null && !this.film ? F.box : null,
      X = q.x + F.w * q.f + 26 * k,
      w = W - X - 16 * k;
    this.table = null;
    if (B) {
      const e = 3 * k;
      x.strokeStyle = C.gold;
      x.lineWidth = 1.4 * k;
      x.strokeRect(q.x + B.x * q.f - e, q.y + B.y * q.f - e, B.w * q.f + 2 * e, B.h * q.f + 2 * e);
    }
    if (w < 230 * k) return;
    if (!h || h.f !== undefined) {
      const rh = 19 * k,
        y = q.y + 22 * k,
        list = M.most.filter(f => f.sum > 0).slice(0, Math.max(0, Math.floor((l.y - y - 6 * k) / rh))),
        x1 = X + Math.min(190 * k, 0.5 * w),
        x2 = X + w - 62 * k;
      hud.text('Who has done most', X, q.y + 11 * k, 14 * k, C.faint);
      list.forEach((f, i) => {
        const Y = y + rh * i,
          on = (this.hot && this.hot.f === f.pc) || (this.sel && this.sel.f === f.pc);
        if (on) {
          x.fillStyle = 'rgba(233,226,211,.09)';
          x.fillRect(X - 6 * k, Y, w + 6 * k, rh);
        }
        x.fillStyle = f.css;
        x.fillRect(X, Y + 5 * k, 9 * k, 9 * k);
        x.fillRect(x1, Y + 6 * k, Math.max(k, ((x2 - x1) * f.sum) / M.most[0].sum), 7 * k);
        hud.text(hud.fit(f.name, 13 * k, x1 - X - 20 * k), X + 15 * k, Y + 14 * k, 13 * k, on ? C.gold : C.ink);
        hud.text(share(f.sum / M.picks).replace('less than', '<'), X + w, Y + 14 * k, 12.5 * k, C.soft, 'text', 1);
      });
      this.table = { x: X - 6 * k, y, w: w + 6 * k, rh, list };
      return;
    }
    const rh = 17 * k,
      i0 = h.i !== undefined ? h.i : this.find(h.T),
      x1 = X + Math.min(215 * k, 0.5 * w);
    hud.text(h.page ? 'Who has painted this' : 'Who had called it', X, q.y + 11 * k, 14 * k, C.faint);
    for (let i = i0, j = 0, y = q.y + 34 * k; i >= 0 && y < l.y - 4 * k; i = K.parent[i], j++, y += rh) {
      const f = M.who(K.pc[i]),
        c = i ? M.where(K.from[i]) : null,
        own = i;
      x.fillStyle = f.css;
      x.fillRect(X, y - 9 * k, 9 * k, 9 * k);
      const e = hud.text(hud.fit(f.name, 13 * k, x1 - X - 20 * k), X + 15 * k, y, 13 * k, j ? C.ink : C.gold);
      if (h === this.sel && j)
        hud.zone(X, y - 13 * k, e - X, rh, () => {
          this.choose({ i: own });
          this.close_up(this.sel);
        });
      if (c && w > 380 * k)
        hud.text(
          hud.fit(`${c.line}  ${c.text.trim()}`, 11.5 * k, X + w - x1, 'mono'),
          x1,
          y,
          11.5 * k,
          j ? C.soft : C.verd,
          'mono',
        );
    }
  }
}
