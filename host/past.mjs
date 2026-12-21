// The past. A twin of the universe replays any stretch of history from the nearest snapshot while the present goes on undisturbed,
// and records the rows of the Cloth it wove there. A little way back it goes by those rows alone, undoing pick after pick.
import { Cosmos, isScreen, HAND } from './cosmos.mjs';
import { Recorder, Watcher } from './record.mjs';
import { SYS, INBOX, STACK_BASE, STACK_END } from './isa.mjs';
import { step } from './interp.mjs';
export const width = f => ((f & 6) === 6 || !(f & 14) ? 8 : f & 2 ? 1 : f & 4 ? 2 : 4); // bytes written, from the flags of a row
export class Past {
  constructor(cosmos, code) {
    this.c = cosmos;
    this.code = code;
    this.twin = null;
    this.where = null;
    this.kept = null;
    this.searching = false;
  }
  // the twin, made when it is first needed: a second 256 MB, sharing all snapshots and events with the first
  open() {
    if (this.twin) return this.twin;
    if (!this.noRoom)
      try {
        this.twin = new Cosmos();
      } catch {
        this.noRoom = 'For that a second universe is needed beside this one, and this browser has no room for it.';
      }
    if (this.noRoom) throw new Error(this.noRoom);
    const c = this.c,
      t = this.twin;
    t.base = c.base;
    t.baseT = c.baseT;
    t.packed = c.packed;
    t.held = new Array(65536).fill(null);
    t.branches = c.branches;
    t.cur = c.cur;
    t.at = -1;
    t.m.cards.fill(0);
    t.restore(c.cur, -1);
    if (this.code) t.m.adopt(t.m.scanned(), new WebAssembly.Instance(this.code, t.m.imports));
    this.rec = new Recorder(t.m);
    return t;
  }
  // is there a second universe, or can there be one? If not, `noRoom` says so in words
  ready() {
    try {
      this.open();
    } catch (e) {
      if (!this.noRoom) throw e;
    }
    return !this.noRoom;
  }
  // everything about the threads known so far has changed: begin again when asked
  forget() {
    if (this.twin) {
      const t = this.twin;
      this.leave();
      this.kept = null;
      t.branches = this.c.branches;
      t.cur = this.c.cur;
      t.at = -1;
      for (let p = 0; p < 65536; p++) if (t.m.cards[p]) t.held[p] = undefined;
    }
    this.searching = false;
  }
  // the event during which pick T happened: its index in the list, or -1. The one going on now counts as far as it has come
  event(T) {
    const e = this.c.cur.events;
    let lo = 0,
      hi = e.length - 1;
    if (T < this.c.baseT || !e.length) return -1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (e[m].T0 !== undefined && e[m].T0 <= T) lo = m;
      else hi = m - 1;
    }
    return T < (e[lo].T1 ?? this.c.m.T) ? lo : -1;
  }
  get end() {
    const e = this.c.cur.events;
    for (let i = e.length - 1; i >= 0; i--) if (e[i].T1 !== undefined) return e[i].T1;
    return this.c.baseT;
  }
  // leave whatever the twin is doing
  leave() {
    const t = this.twin;
    this.where = null;
    this.rec.part = null;
    if (t.running) {
      t.running = null;
      t.at = -1;
      for (let p = 0; p < 65536; p++) if (t.m.cards[p]) t.held[p] = undefined;
    }
  }
  enter(b, k) {
    const t = this.twin;
    t.begin(b.events[k]);
    t.running = b.events[k];
    this.where = { b, k };
  }
  // bring the twin to `slack` picks or less before T (never beyond), into the middle of that event. false if T is not on record
  approach(T, slack = 6000, again = false) {
    const k = this.event(T);
    if (k < 0) return false;
    const t = this.open(),
      b = this.c.cur,
      w = this.where,
      here = w && w.b === b && w.k === k;
    if (here && t.m.T > T) this.unweave(T);
    if (!here || t.m.T > T || (this.rec.part && T - t.m.T > slack)) {
      this.leave();
      t.seek(k, b);
      this.enter(b, k);
    }
    while (T - t.m.T > slack) {
      const n = t.m.T;
      if (t.m.runLoose(Math.min(T - t.m.T - slack + 200, 5e7), true) === 'halt' || t.m.T === n) break;
    }
    return t.m.T <= T || (!again && this.approach(T, slack + 1e6, true)); // should it have gone too far after all, once more with more care
  }
  // Undo picks, the last one first, by nothing but their rows, until the instruction that made pick T has not begun. Possible as far as the
  // rows recorded last reach; otherwise nothing happens.
  unweave(T) {
    const K = this.kept,
      w = this.where,
      m = this.twin.m;
    if (!K || !w || K.b !== w.b || K.k !== w.k || T < K.T || m.T > K.T + K.n || m.T <= T) return false;
    const a = this.rec.rows;
    T = this.begun(T, a.subarray(8 * (T - K.T), 8 * (T - K.T) + 8));
    if (T < K.T) return false;
    let o = 8 * (m.T - 1 - K.T);
    const last = 8 * (T - K.T),
      { u8, u32, dv } = m;
    for (; o >= last; o -= 8) {
      const f = a[o + 3] >>> 28;
      if (!(f & 1)) continue;
      const q = a[o + 4],
        n = width(f);
      if (n === 1) u8[q] = a[o + 6];
      else if (n === 2) dv.setUint16(q, a[o + 6], true);
      else if (q & 3) {
        dv.setUint32(q, a[o + 6], true);
        if (n === 8) dv.setUint32(q + 4, a[o + 7], true);
      } else {
        u32[q >> 2] = a[o + 6];
        if (n === 8) u32[(q >> 2) + 1] = a[o + 7];
      }
    }
    m.pc = a[last];
    m.fp = a[last + 1];
    m.T = T;
    this.rec.part = null;
    return true;
  }
  // the next recorded stretch: { T, n, rows } from where the twin stands, about n picks; goes on into following events
  take(n) {
    const t = this.twin,
      w = this.where;
    for (;;) {
      const T = t.m.T,
        k = this.rec.record(n);
      this.kept = { b: w.b, k: w.k, T, n: k };
      if (k) return { T, n: k, rows: this.rec.rows };
      w.k++;
      const ev = w.b.events[w.k];
      if (!ev || ev.T1 === undefined) {
        this.leave();
        return null;
      }
      t.at = w.k;
      t.begin(ev);
      t.running = ev;
    }
  }
  // exact rows for picks T .. T + n - 1 as a fresh array (shorter at the end of history)
  rows(T, n) {
    if (!this.approach(T)) return null;
    const out = new Uint32Array(8 * n);
    let got = 0;
    while (got < n) {
      const r = this.take(Math.max(T + got - this.twin.m.T, 0) + n - got);
      if (!r) break;
      const skip = T + got - r.T;
      if (skip < 0) break;
      const k = Math.min(r.n - skip, n - got);
      if (k > 0) {
        out.set(r.rows.subarray(8 * skip, 8 * (skip + k)), 8 * got);
        got += k;
      }
    }
    return got === n ? out : out.slice(0, 8 * got);
  }
  // An instruction may take several picks; its phase, kept in the row, says which of them a row is. The pick at which it began:
  begun(T, row) {
    const ph = row[3] & 0xfffffff,
      op = row[2] & 255;
    return T - (op === 0x8d ? (ph ? 1 : 0) : ph & 1 ? (ph === 5 ? 2 : 1) : ph >> 1);
  }
  // the twin stands exactly before pick T (which must begin an instruction)
  exactly(T) {
    if (!this.approach(T)) return null;
    const m = this.twin.m;
    if (this.rec.part) while (m.T < T && this.take(1)) {}
    m.runTo(T);
    return m;
  }
  // the twin stands behind the instruction that made pick T, whose row this is; that one instruction is done by the plain interpreter
  after(T, row) {
    const m = this.exactly(this.begun(T, row));
    if (m) step(m);
    return m;
  }

  // ---- who wrote it?
  // the last row before pick T, among those recorded last, that wrote to any of the n bytes at addr
  scan(b, addr, n, T) {
    const K = this.kept;
    if (!K || K.b !== b || T <= K.T || T > K.T + K.n) return null;
    const a = this.rec.rows;
    for (let i = T - 1 - K.T, o = 8 * i; i >= 0; i--, o -= 8) {
      const f = a[o + 3] >>> 28;
      if (!(f & 1)) continue;
      const q = a[o + 4];
      if (q < addr + n && q + width(f) > addr) return { T: K.T + i, k: K.k, row: a.slice(o, o + 8) };
    }
    return null;
  }
  // record picks from .. to and look among them
  sweep(b, addr, n, from, to) {
    let best = null;
    if (!this.approach(from)) return null;
    while (this.twin.m.T < to) {
      const r = this.take(Math.min(to - this.twin.m.T, 1e6));
      if (!r || r.T >= to) break;
      best = this.scan(b, addr, n, Math.min(to, r.T + r.n)) || best;
    }
    return best;
  }
  // what an event brings into memory before its first pick: its numbers, its text, the size of the window
  brought(e, addr, n) {
    const at = (a, z) => addr < z && addr + n > a;
    if (e.k === HAND) return at(e.a[0], e.a[0] + 1);
    return (
      at(SYS.EV, SYS.EVLEN + 8)
      || (!!e.s && at(INBOX, INBOX + e.s.length))
      || (e.k === 16 && at(SYS.W, SYS.SCALE + 8))
      || at(STACK_BASE, STACK_BASE + 8)
    );
  }
  // go on with the event the twin is in up to pick `end`, and note every stretch in which the place was written. This goes at almost full speed
  spot(addr, n, end, out, k) {
    const m = this.twin.m,
      W = this.eye || (this.eye = new Watcher(m)),
      stack = addr >= STACK_BASE && addr < STACK_END,
      p0 = addr >>> 12,
      p1 = (addr + n - 1) >>> 12,
      cards = m.cards;
    let all = null;
    W.on(addr, n);
    while (m.T < end) {
      const a = m.T;
      if (end - a < 30000) {
        out.push([a, end, k]);
        break;
      } // too short to be run without passing the end
      if (stack) {
        if (!all) all = cards.slice();
        cards.fill(0);
      } // slots of frames are not watched: here it must do to know whether the page was written
      const r = W.run(Math.min(end - a, 1e6)),
        hit = stack ? cards[p0] | cards[p1] : r.seen;
      if (stack) for (let p = 0; p < 65536; p++) all[p] |= cards[p];
      if (hit) out.push([a, Math.min(m.T, end), k]);
      if (r.end === 'halt') break;
      if (m.T === a) {
        out.push([a, end, k]);
        break;
      }
    }
    if (all) cards.set(all);
  }
  // The last pick before T that wrote to any of the n bytes at addr: { T, k, row }; or { T, k, outside: true } if it came into the universe
  // with event k; or null if it is older than history. Yields often, with the event it has come to.
  *search(addr, n, T) {
    const b = this.c.cur,
      ev = b.events,
      near = this.scan(b, addr, n, T);
    if (near) return near;
    let k = this.event(T - 1);
    const K = this.kept,
      screen = isScreen(addr >>> 12) || isScreen((addr + n - 1) >>> 12),
      bit = (s, a) => (s.touched[a >>> 15] >> ((a >>> 12) & 7)) & 1;
    if (K && K.b === b && T > K.T && T <= K.T + K.n) {
      T = K.T;
      k = K.k;
    } // not in what is at hand; go on before that
    for (let first = true; k >= 0; first = false) {
      // the event at hand by itself; then from snapshot to snapshot
      const t = this.open(),
        m = t.m,
        marks = [];
      let from = k,
        i = b.snaps.length - 1;
      if (!first) {
        while (i >= 0 && b.snaps[i].at > k) i--;
        from = i < 0 ? 0 : b.snaps[i].at;
        const next = b.snaps[i + 1];
        if (next && !screen && !bit(next, addr) && !bit(next, addr + n - 1)) {
          k = from - 1;
          continue;
        }
      }
      if (first) {
        if (!this.approach(ev[k].T0, 0)) return null;
      } else {
        this.leave();
        if (screen || i < 0) t.seek(from, b);
        else t.restore(b, i);
      }
      for (let j = from, t0 = performance.now(); j <= k; j++) {
        if (!first) this.enter(b, j);
        if (this.brought(ev[j], addr, n)) marks.push([ev[j].T0, -1, j]);
        this.spot(addr, n, Math.min(T, ev[j].T1 ?? this.c.m.T), marks, j);
        if (j < k) {
          while (m.runLoose(1e9) !== 'halt') {}
          t.running = null;
          t.at = j + 1;
          this.where = null;
        }
        if (performance.now() - t0 > 12) {
          yield j;
          t0 = performance.now();
        } // the last picks of an event were only noted, not made: the next one must find what they leave behind
      }
      while (marks.length) {
        const [a, z, j] = marks.pop();
        if (z < 0) return { T: a, k: j, outside: true };
        const hit = this.sweep(b, addr, n, a, z);
        if (hit) return hit;
        yield j;
      }
      T = ev[from].T0;
      k = from - 1;
      yield k;
    }
    return null;
  }
  // the same, all at once
  writer(addr, n, T) {
    const g = this.search(addr, n, T);
    for (;;) {
      const r = g.next();
      if (r.done) return r.value;
    }
  }
}
