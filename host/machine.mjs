// The machine: memory, registers, and the driver that alternates between translated code and the
// reference interpreter so that execution can stop at any exact pick.
import { MEM_SIZE, SYS, H_PC, H_FP, H_FUEL, H_WHY, H_LIM, CARDS, CODE_BASE, STACK_BASE, GUARD, PAGES } from './isa.mjs';
import { step } from './interp.mjs';
import { compileUnit, fillModule, hubModule } from './jit.mjs';

export const CODE_TOP = 0x60,
  NEXT_ID = 0x70; // system cells: first free code address, number of the next function
const DEPTH = 98304; // bytes of the universe's stack one descent may use before the host's own stack is unwound
const MARGIN = 20000; // acyclic code never runs longer than this between fuel checks

// Translated code, kept by address. When time goes back, or another thread of history is taken up, or a dream comes true, other
// programs may stand at the same places. Then every translation is compared with the words it was made from: it stays if they are
// still there, and is put aside otherwise, to be used again should they come back.
export class Cache {
  constructor(m, miss) {
    this.m = m;
    this.entries = new Map();
    this.stamps = new Map();
    this.ids = new Map();
    this.aside = new Map();
    this.table = new WebAssembly.Table({ element: 'anyfunc', initial: 65536 });
    this.stub = m.wrap(miss);
    this.high = 0;
    for (let i = 0; i < 65536; i++) this.table.set(i, this.stub);
    this.call = new WebAssembly.Instance(new WebAssembly.Module(hubModule()), { h: { tab: this.table } }).exports.call;
    m.caches.push(this);
  }
  // the words of the function around pc, as a number
  stamp(pc) {
    const u = this.m.u32,
      f = this.m.entryOf(pc) >> 2,
      n = u[f - 1] & 0xffffff;
    let a = 0x811c9dc5,
      b = n;
    for (let i = f - 2; i < f + n; i++) {
      const w = u[i];
      a = Math.imul(a ^ w, 0x01000193);
      b = Math.imul(((b << 7) | (b >>> 25)) + w, 0x9e3779b1) ^ (w >>> 11);
    }
    return (a >>> 0) * 1048576 + (b >>> 12);
  }
  put(pc, f, stamp = 0) {
    this.entries.set(pc, f);
    if (stamp) this.stamps.set(pc, stamp);
    if (pc !== 0x20 && this.m.entryOf(pc) === pc) {
      const id = this.m.u32[(pc >> 2) - 2];
      this.table.set(id, f);
      this.ids.set(pc, id);
      if (id > this.high) this.high = id;
    }
    return f;
  }
  // the translation for pc: one put aside if it fits, or a new one from `make`
  find(pc, make) {
    const s = pc < CODE_BASE ? 0 : this.stamp(pc),
      old = this.aside.get(pc);
    if (old) for (const [t, f] of old) if (t === s) return this.put(pc, f, s);
    return this.put(pc, make(pc), s);
  }
  cut(top) {
    for (const [pc, f] of this.entries) {
      const s = this.stamps.get(pc),
        id = this.ids.get(pc);
      if (pc < top && (!s || this.stamp(pc) === s)) continue; // without a stamp: a program the universe was packed with; those are never overwritten
      this.entries.delete(pc);
      this.stamps.delete(pc);
      if (id !== undefined) {
        this.ids.delete(pc);
        if (this.table.get(id) === f) this.table.set(id, this.stub);
      }
      if (!s) continue;
      let l = this.aside.get(pc);
      if (!l) this.aside.set(pc, (l = []));
      if (!l.some(x => x[0] === s)) {
        l.push([s, f]);
        if (l.length > 6) l.shift();
      }
    }
    const next = this.m.u32[NEXT_ID >> 2];
    for (let i = next; i <= this.high; i++) this.table.set(i, this.stub);
    if (this.high >= next) this.high = next - 1;
  }
  // forget what was made from the programs the universe was packed with
  dropPacked() {
    for (const [pc, f] of this.entries)
      if (pc >= CODE_BASE && !this.stamps.has(pc)) {
        this.entries.delete(pc);
        const id = this.ids.get(pc);
        this.ids.delete(pc);
        if (id !== undefined && this.table.get(id) === f) this.table.set(id, this.stub);
      }
  }
  clear() {
    this.entries.clear();
    this.stamps.clear();
    this.ids.clear();
    this.aside.clear();
    for (let i = 0; i < 65536; i++) this.table.set(i, this.stub);
    this.high = 0;
  }
}

export class Machine {
  constructor(opts = {}) {
    this.mem = new WebAssembly.Memory({ initial: PAGES, maximum: PAGES });
    const b = this.mem.buffer;
    this.u8 = new Uint8Array(b);
    this.i32 = new Int32Array(b);
    this.u32 = new Uint32Array(b);
    this.i64 = new BigInt64Array(b);
    this.f64 = new Float64Array(b);
    this.dv = new DataView(b);
    this.cards = this.u8.subarray(CARDS, CARDS + 65536);
    this.pc = 0;
    this.fp = STACK_BASE;
    this.T = 0;
    this.sys = opts.sys || (() => {});
    this.funcs = [];
    this.funcTop = 0;
    this.caches = []; // everybody who keeps something by code address
    const fill = new WebAssembly.Instance(new WebAssembly.Module(fillModule()), { h: { mem: this.mem } }).exports.fill;
    this.cache = new Cache(this, (fp, fuel) => this.miss(fp, fuel));
    this.entries = this.cache.entries; // pc -> translated function (function entries and continuations)
    this.imports = {
      h: {
        nop: () => {},
        sys: (n, v) => this.told(n, v),
        fill,
        call: this.cache.call,
        mem: this.mem,
        tab: this.cache.table,
      },
    };
    this.stats = { compiles: 0, bytes: 0, ms: 0, interp: 0 };
  }
  // what a program says to the world outside. 2 is for the machine itself: programs have been replaced by others
  told(n, v) {
    if (n === 2) this.cut();
    else this.sys(n, v);
  }
  // a JS function as a table element of type (i32,i32)->i32
  wrap(f) {
    const b = [
      0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 7, 1, 0x60, 2, 0x7f, 0x7f, 1, 0x7f, 2, 7, 1, 1, 0x65, 1, 0x66, 0, 0, 7, 5, 1,
      1, 0x66, 0, 0,
    ];
    return new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(b)), { e: { f } }).exports.f;
  }
  // ---- code directory: functions are laid out one after another with a two-word header
  scan() {
    const top = this.u32[CODE_TOP >> 2];
    if (top < this.funcTop) {
      this.funcs = [];
      this.funcTop = 0;
    }
    let p = this.funcTop || CODE_BASE;
    while (p < top) {
      this.funcs.push(p + 8);
      p += (8 + 4 * (this.u32[(p >> 2) + 1] & 0xffffff) + 7) & ~7;
    }
    this.funcTop = p;
  }
  scanned() {
    this.scan();
    return this.funcs.slice();
  }
  entryOf(pc) {
    if (this.u32[CODE_TOP >> 2] !== this.funcTop) this.scan();
    const f = this.funcs;
    let lo = 0,
      hi = f.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (f[mid] <= pc) lo = mid;
      else hi = mid - 1;
    }
    return f[lo];
  }
  frameTop(pc) {
    return this.u8[this.entryOf(pc) - 1];
  }

  // A word in one of the programs that the universe was packed with has been changed by hand. They were translated all together and call
  // each other directly, so none of these translations is of use any more; each is made again when it is called.
  tampered() {
    for (const c of this.caches) if (c.dropPacked) c.dropPacked();
    this.cut();
  }
  // memory has been put into another state: other programs may stand there now
  cut() {
    this.funcs = [];
    this.funcTop = 0;
    const top = this.u32[CODE_TOP >> 2];
    for (const c of this.caches) c.cut(top);
  }
  install(pcs, bytes) {
    this.adopt(pcs, new WebAssembly.Instance(new WebAssembly.Module(bytes), this.imports));
  }
  adopt(pcs, inst) {
    pcs.forEach((pc, i) => this.cache.put(pc, inst.exports[String(i)]));
  }
  compile(pc) {
    if (pc !== 0x20 && (pc < CODE_BASE || pc >= this.u32[CODE_TOP >> 2] || pc & 3))
      throw new Error(`wild jump to 0x${pc.toString(16)}`);
    return this.cache.find(pc, () => {
      const t = performance.now(),
        bytes = compileUnit(this, [pc]),
        f = new WebAssembly.Instance(new WebAssembly.Module(bytes), this.imports).exports['0'];
      this.stats.compiles++;
      this.stats.bytes += bytes.length;
      this.stats.ms += performance.now() - t;
      return f;
    });
  }
  // translate every function present now, as one module (fast direct calls)
  async compileAll() {
    this.scan();
    const t = performance.now(),
      pcs = this.funcs.slice(),
      bytes = compileUnit(this, pcs, true);
    const mod = await WebAssembly.compile(bytes);
    this.adopt(pcs, await WebAssembly.instantiate(mod, this.imports));
    this.stats.bytes += bytes.length;
    this.stats.ms += performance.now() - t;
    return bytes.length;
  }
  compileAllSync() {
    this.scan();
    const pcs = this.funcs.slice(),
      bytes = compileUnit(this, pcs, true);
    this.install(pcs, bytes);
    return bytes.length;
  }
  invalidate() {
    this.cache.clear();
    this.funcs = [];
    this.funcTop = 0;
  }
  // called through the table for a function not yet translated: find out which one from the return link
  miss(fp, fuel) {
    const ret = this.u32[fp >> 2],
      w = this.i32[(ret - 4) >> 2];
    const target = (w & 255) === 0x89 ? this.u32[(this.u32[(fp + 8) >> 2] + 8) >> 2] : w;
    return (this.entries.get(target) || this.compile(target))(fp, fuel);
  }

  // what the instruction at pc costs, if it is one of those that go on for long
  length(pc) {
    const w = this.i32[pc >> 2],
      op = w & 255;
    return op === 0x91 || op === 0x92 ? 1 + (this.u32[(this.fp >> 2) + 2 * (w >>> 24)] >>> (op === 0x91 ? 3 : 1)) : 1;
  }
  // Run about `fuel` picks: at most a few hundred more, usually less. A long instruction that does not fit is left to the next call;
  // if it is the very first one it is done all the same, unless `strict`. Returns 'halt', 'fuel'.
  runLoose(fuel, strict = false) {
    const { i32, u32 } = this,
      T0 = this.T;
    let left = fuel;
    while (left > 0) {
      const pc = this.pc,
        fp = this.fp,
        f = this.entries.get(pc) || this.compile(pc);
      const back = u32[fp >> 2],
        k = u32[(fp >> 2) + 1];
      i32[H_LIM >> 2] = fp < GUARD && fp + DEPTH > GUARD ? GUARD : fp + DEPTH;
      const r = f(fp, left);
      if (r >= 0) {
        this.T += left - r;
        left = r;
        this.pc = back;
        this.fp = fp - 8 * k;
        continue;
      }
      const now = i32[H_FUEL >> 2];
      this.T += left - now;
      left = now;
      this.pc = i32[H_PC >> 2];
      this.fp = i32[H_FP >> 2];
      const why = i32[H_WHY >> 2];
      if (why === 1) return 'halt';
      if (why === 0) return 'fuel'; // the next block does not fit in what is left
      if ((why === 3 && this.fp + 8 * ((u32[this.pc >> 2] >> 8) & 255) < GUARD) || (why === 3 && this.fp >= GUARD))
        continue; // only the host's stack was deep
      if (why === 2 || why === 3) {
        const t = this.T;
        if (this.length(this.pc) > Math.max(left, 1) && (strict || t > T0)) return 'fuel';
        this.stats.interp++;
        if (!step(this)) return 'halt';
        left -= this.T - t;
      }
    }
    return 'fuel';
  }
  // Run until exactly T = target (or HALT).
  runTo(target) {
    while (this.T < target) {
      const n = target - this.T;
      if (n > 2 * MARGIN) {
        const t = this.T;
        if (this.runLoose(Math.min(n - MARGIN, 1e9), true) === 'halt') return 'halt';
        if (this.T > t) continue;
      }
      if (!step(this)) return 'halt';
    }
    return 'fuel';
  }
  // run until HALT, in slices; `slice` picks at a time with a callback between them
  run(limit = Infinity) {
    if (limit !== Infinity) return this.runTo(this.T + limit);
    while (this.runLoose(1e9) !== 'halt') {}
    return 'halt';
  }
  // begin a call of a function with a clean stack; HALT is at CODE_BASE's reserved word
  start(entry, args = []) {
    this.fp = STACK_BASE;
    this.i64[STACK_BASE >> 3] = BigInt(0x20); // return into the HALT word at 0x20
    args.forEach((v, i) => {
      this.i64[(STACK_BASE >> 3) + 2 + i] = BigInt(v);
    });
    this.cards[STACK_BASE >> 12] = 1;
    this.pc = entry;
  }
}
