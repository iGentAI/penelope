// The Cosmos: a machine together with its complete history.
//
// Everything that ever enters the universe is an event; between events it waits. The past is therefore
// a list of events, and any state can be computed again exactly. Snapshots only make that faster: they
// hold the 4 KB pages that changed, taken after the collector has tidied (freed memory is zero).
import { Machine } from './machine.mjs';
import { SYS, INBOX, SCREEN, CARDS, STACK_BASE, CODE_BASE } from './isa.mjs';
import { step } from './interp.mjs';

const PAGES = 65536;
// the visible half of the screen is drawn anew by every event, so it is never stored
export const isScreen = p => p >= 0x1000 && p < 0x2800 && (p & 3) < 2;
export const HAND = 40; // the kind of event in which somebody outside turns a vane: a = [address of the byte, number of the bit]
const draws = e => e.k >= 16 && e.k !== 24 && e.k !== 30 && e.k !== HAND;
// An event has begun, or ended, at pick T. If that is already on record it must be the same pick: whoever lives a moment again lives it as it was.
export const strays = { n: 0 };
const note = (ev, key, T) => {
  if (ev[key] === undefined) ev[key] = T;
  else if (ev[key] !== T && strays.n++ < 5)
    console.error(`the past has strayed: an event of kind ${ev.k} has ${key} ${ev[key]} on record, and now it is ${T}`);
};

export class Cosmos {
  constructor(opts = {}) {
    this.m = new Machine({ sys: opts.sys });
    this.base = new Map(); // page -> bytes at the beginning of the recorded history
    this.baseT = 0;
    this.branches = [];
    this.cur = null; // current branch
    this.at = 0; // number of events of the current branch already lived
    this.running = null; // the event being lived, if it takes long
    this.clean = null; // the snapshot since which the marks on pages count
    this.maxSnaps = 300;
    this.maxBytes = 4e8;
  }
  // ---- images
  load(bytes) {
    const h = new Uint32Array(bytes.buffer, bytes.byteOffset, 3),
      n = h[0],
      T = new Float64Array(new Uint32Array([h[1], h[2]]).buffer)[0];
    const nums = new Uint32Array(bytes.buffer, bytes.byteOffset + 12, n),
      start = 4 * (n + 4),
      m = this.m;
    for (let i = 0; i < n; i++) {
      const pg = bytes.subarray(start + 4096 * i, start + 4096 * (i + 1));
      m.u8.set(pg, nums[i] << 12);
      this.base.set(nums[i], pg);
    }
    m.T = T;
    this.baseT = T;
    this.packed = m.u32[0x60 >> 2];
    m.cards.fill(0); // packed: the end of the programs it came with
    this.held = new Array(PAGES).fill(null);
    for (const [p, x] of this.base) this.held[p] = x;
    this.cur = { id: 0, parent: null, fork: 0, events: [], snaps: [], name: 'the first thread' };
    this.branches = [this.cur];
    this.at = 0;
  }
  // ---- living
  // event: { k: kind, a: [numbers], s: Uint8Array | null }
  begin(ev) {
    const m = this.m;
    if (ev.k === HAND) {
      // nothing is run; the vane points to the other side now, that is all
      const [a, b] = ev.a;
      m.u8[a] ^= 1 << b;
      m.cards[a >> 12] = 1;
      m.pc = 0x20;
      m.fp = STACK_BASE;
      note(ev, 'T0', m.T);
      if (a >= CODE_BASE && a < this.packed) m.tampered();
      else if (a < INBOX) m.cut();
      return;
    }
    m.i64[SYS.EV >> 3] = BigInt(ev.k);
    for (let i = 0; i < 8; i++) m.i64[(SYS.EV + 8 + 8 * i) >> 3] = BigInt(Math.round(ev.a[i] || 0));
    m.i64[SYS.EVLEN >> 3] = BigInt(ev.s ? ev.s.length : 0);
    if (ev.s) {
      m.u8.set(ev.s, INBOX);
      for (let p = INBOX >> 12; p <= (INBOX + ev.s.length) >> 12; p++) m.cards[p] = 1;
    }
    if (ev.k === 16) {
      m.i64[SYS.W >> 3] = BigInt(ev.a[0]);
      m.i64[SYS.H >> 3] = BigInt(ev.a[1]);
      m.i64[SYS.SCALE >> 3] = BigInt(ev.a[2]);
    }
    m.cards[0] = 1;
    m.start(m.u32[SYS.EVENT >> 2]);
    note(ev, 'T0', m.T);
  }
  // Let a new event happen now. If the present is not the end of the branch, a new branch begins here.
  // Runs for at most `ms`; returns true when the universe waits again.
  happen(ev, ms = Infinity) {
    if (this.at < this.cur.events.length) this.fork();
    this.cur.events.push(ev);
    this.begin(ev);
    this.running = ev;
    return this.resume(ms);
  }
  resume(ms = Infinity) {
    if (!this.running) return true;
    const end = performance.now() + ms;
    do {
      if (this.m.runLoose(ms === Infinity ? 1e9 : 4e6) === 'halt') {
        note(this.running, 'T1', this.m.T);
        this.running = null;
        this.at++;
        return true;
      }
    } while (performance.now() < end);
    return false;
  }
  fork() {
    const b = {
      id: this.branches.length,
      parent: this.cur,
      fork: this.at,
      events: this.cur.events.slice(0, this.at),
      snaps: this.cur.snaps.filter(s => s.at <= this.at),
      name: '',
    };
    this.branches.push(b);
    this.cur = b;
  }
  // ---- snapshots
  snap() {
    const m = this.m,
      b = this.cur;
    let idx = b.snaps.length;
    while (idx > 0 && b.snaps[idx - 1].at > this.at) idx--;
    const last = b.snaps[idx - 1] || null;
    if (last && last.at === this.at) return last;
    const ref = last === this.clean ? this.held : this.table(b, idx - 1); // what every page held at the snapshot before
    const pages = new Map(),
      touched = new Uint8Array(PAGES >> 3); // touched: also pages that look the same again; whoever asks for the writer of a word need not look where nobody was
    for (let p = 0; p < PAGES; p++)
      if (m.cards[p] && !isScreen(p)) {
        touched[p >> 3] |= 1 << (p & 7);
        const w = m.i32.subarray(p << 10, (p + 1) << 10);
        let nz = false;
        for (let i = 0; i < 1024; i++)
          if (w[i]) {
            nz = true;
            break;
          }
        const old = ref[p];
        if (!nz && !old) continue; // the collector touches everything it marks; keep only real changes
        if (nz && old) {
          const v = this.words(old);
          let same = true;
          for (let i = 0; i < 1024; i++)
            if (w[i] !== v[i]) {
              same = false;
              break;
            }
          if (same) continue;
        }
        if (nz) pages.set(p, m.u8.slice(p << 12, (p + 1) << 12));
        else pages.set(p, null);
      }
    const next = b.snaps[idx];
    if (next) for (const p of pages.keys()) if (!next.pages.has(p)) next.pages.set(p, ref[p]); // made between two others: what the later one took for granted must be said now
    for (let p = 0; p < PAGES; p++)
      if (!isScreen(p)) {
        if (m.cards[p]) this.held[p] = pages.has(p) ? pages.get(p) : ref[p];
        m.cards[p] = 0;
      }
    const s = {
      at: this.at,
      T: m.T,
      pages,
      touched,
      prev: last || null,
      bytes: [...pages.values()].reduce((n, x) => n + (x ? 4096 : 0), 0),
    };
    b.snaps.splice(idx, 0, s);
    this.clean = s;
    this.thin(b);
    return s;
  }
  words(b) {
    return b.byteOffset & 3 ? new Int32Array(b.slice().buffer) : new Int32Array(b.buffer, b.byteOffset, 1024);
  }
  // merge neighbouring snapshots, keeping recent ones close together and old ones far apart
  thin(b) {
    let bytes = 0;
    for (const s of b.snaps) bytes += s.bytes;
    while (b.snaps.length > 3 && (b.snaps.length > this.maxSnaps || bytes > this.maxBytes)) {
      let best = 1,
        score = Infinity;
      const n = b.snaps.length,
        end = b.snaps[n - 1].at;
      for (let i = 1; i < n - 2; i++) {
        const gap = b.snaps[i + 1].at - b.snaps[i - 1].at,
          sc = gap / (end - b.snaps[i].at + 30);
        if (sc < score) {
          score = sc;
          best = i;
        }
      }
      const a = b.snaps[best],
        c = b.snaps[best + 1],
        pages = new Map(a.pages);
      for (const [p, x] of c.pages) pages.set(p, x); // a's pages fold into c
      const size = 4096 * [...pages.values()].reduce((n, x) => n + (x ? 1 : 0), 0);
      bytes += size - a.bytes - c.bytes;
      b.snaps[best + 1] = {
        ...c,
        pages,
        bytes: size,
        touched: c.touched.map((x, i) => x | a.touched[i]),
        prev: b.snaps[best - 1],
      };
      if (best + 2 < n) b.snaps[best + 2] = { ...b.snaps[best + 2], prev: b.snaps[best + 1] };
      b.snaps.splice(best, 1);
    }
  }
  // The page table of snapshot number i of branch b (-1 = the beginning): page -> content, null = zeros.
  table(b, i) {
    const t = new Array(PAGES).fill(null);
    for (const [p, x] of this.base) t[p] = x;
    for (let j = 0; j <= i; j++) for (const [p, x] of b.snaps[j].pages) t[p] = x;
    return t;
  }
  // Put memory into the state of a snapshot. `held[p]` is the stored content page p had when it was last
  // clean, so only pages that are dirty or hold something else are written.
  restore(b, i) {
    const m = this.m,
      t = this.table(b, i),
      held = this.held;
    for (let p = 0; p < PAGES; p++) {
      if (!m.cards[p] && held[p] === t[p]) continue;
      if (i >= 0 && isScreen(p)) continue; // the next event draws it
      if (t[p]) m.u8.set(t[p], p << 12);
      else m.i32.fill(0, p << 10, (p + 1) << 10);
      held[p] = t[p];
    }
    // screen pages keep their mark, so that going to the very beginning restores them
    for (let p = 0; p < PAGES; p++) m.cards[p] = i >= 0 && isScreen(p) ? 1 : 0;
    this.clean = i < 0 ? null : b.snaps[i];
    this.cur = b;
    this.at = i < 0 ? 0 : b.snaps[i].at;
    m.T = i < 0 ? this.baseT : b.snaps[i].T;
    m.pc = 0x20;
    m.fp = STACK_BASE;
    this.running = null;
    m.cut();
    for (let p = CODE_BASE >> 12, end = (this.packed - 1) >> 12; p <= end; p++) {
      const x = t[p],
        y = this.base.get(p);
      if (x === y) continue;
      const v = new DataView(x.buffer, x.byteOffset),
        w = new DataView(y.buffer, y.byteOffset),
        n = Math.min(4096, this.packed - (p << 12));
      let i = 0;
      while (i < n && v.getUint8(i) === w.getUint8(i)) i++;
      if (i < n) {
        m.tampered();
        break;
      }
    } // a hand has been in the programs
  }
  // Go to the moment after event number n of branch b (n = 0: the beginning). Exact.
  seek(n, b = this.cur) {
    n = Math.max(0, Math.min(n, b.events.length));
    const i = this.before(n, b),
      from = i < 0 ? 0 : b.snaps[i].at;
    // moving forward along the branch we are on needs no restoring
    if (this.cur === b && !this.running && this.at === n) return;
    if (!(this.cur === b && !this.running && this.at < n && this.at >= from)) this.restore(b, i);
    while (this.at < n) this.live(b.events[this.at]);
  }
  // the last snapshot from which the screen will be drawn again on the way to n
  before(n, b) {
    while (n > 0 && !draws(b.events[n - 1])) n--;
    let i = -1;
    while (i + 1 < b.snaps.length && b.snaps[i + 1].at < Math.max(n, 1)) i++;
    return i;
  }
  // how many picks would have to be made again to be there; nobody knows that of a thread from elsewhere before it has been woven here
  cost(n, b = this.cur) {
    const e = b.events[n - 1];
    if (e && e.T1 === undefined && e !== this.running && !(b === this.cur && this.at === n)) return Infinity;
    const i = this.before(n, b),
      from = i < 0 ? 0 : b.snaps[i].at,
      T = k => (k ? (b.events[k - 1].T1 ?? this.m.T) : this.baseT);
    return T(n) - T(this.cur === b && !this.running && this.at <= n && this.at >= from ? this.at : from);
  }
  // picks since the last snapshot
  get unsaved() {
    const S = this.cur.snaps;
    let i = S.length - 1;
    while (i >= 0 && S[i].at > this.at) i--;
    return this.m.T - (i < 0 ? this.baseT : S[i].T);
  }
  live(ev) {
    this.begin(ev);
    while (this.m.runLoose(1e9) !== 'halt') {}
    note(ev, 'T1', this.m.T);
    this.at++;
  }
  // ---- inside a moment
  // Go to an exact pick inside event number n (1-based), leaving the machine in the middle of it.
  inside(n, T) {
    const b = this.cur,
      ev = b.events[n - 1];
    this.seek(n - 1);
    this.begin(ev);
    this.m.runTo(Math.min(T, ev.T1));
    this.running = ev;
    this.probe = n;
  }
}
