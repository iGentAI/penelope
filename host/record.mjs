// Recording the Cloth: running the machine while writing down the row of every pick, exactly the rows the Loom weaves.
// A row is eight 32-bit words: PC, FP, instruction, phase | kind << 28, address, 0, old value (low, high).
import { SYS, H_PC, H_FP, H_FUEL, H_WHY, H_LIM, H_SEEN, H_WA, H_WN, ROWS, ROW_CAP, GUARD, CARDS } from './isa.mjs';
import { step } from './interp.mjs';
import { compileUnit } from './jit.mjs';
import { Cache } from './machine.mjs';
export { ROWS, ROW_CAP };
export class Recorder {
  constructor(m) {
    this.m = m;
    this.cache = new Cache(m, (fp, fuel) => this.miss(fp, fuel));
    this.entries = this.cache.entries;
    this.imports = { h: { ...m.imports.h, call: this.cache.call, tab: this.cache.table } };
    this.rows = new Uint32Array(m.mem.buffer, ROWS, 2 ** 23);
    this.ms = 0;
    this.compiles = 0;
    this.part = null; // a long instruction that is only half done
  }
  compile(pc) {
    return this.cache.find(pc, () => {
      const t = performance.now(),
        f = new WebAssembly.Instance(new WebAssembly.Module(compileUnit(this.m, [pc], false, true)), this.imports)
          .exports['0'];
      this.compiles++;
      this.ms += performance.now() - t;
      return f;
    });
  }
  miss(fp, fuel) {
    const u = this.m.u32,
      ret = u[fp >> 2],
      w = this.m.i32[(ret - 4) >> 2],
      target = (w & 255) === 0x89 ? u[(u[(fp + 8) >> 2] + 8) >> 2] : w;
    return (this.entries.get(target) || this.compile(target))(fp, fuel);
  }
  // Run about n picks from where the machine stands (at least n unless it halts or the buffer is full), at most ROW_CAP. Returns how many
  // rows were written.
  record(n) {
    const m = this.m,
      { i32, u32 } = m;
    let left = ROW_CAP;
    const stop = ROW_CAP - Math.min(n, ROW_CAP - 4096);
    this.halted = false;
    this.at = m.T;
    while (left > stop) {
      const pc = m.pc,
        fp = m.fp,
        want = left - stop;
      if (want > 400 && !this.part) {
        // the translated code stops when the next stretch does not fit in what is left of the buffer
        const f = this.entries.get(pc) || this.compile(pc),
          back = u32[fp >> 2],
          k = u32[(fp >> 2) + 1];
        i32[H_LIM >> 2] = fp < GUARD && fp + 98304 > GUARD ? GUARD : fp + 98304;
        i32[H_FUEL >> 2] = left;
        const r = f(fp, left);
        if (r >= 0) {
          m.T += left - r;
          left = r;
          m.pc = back;
          m.fp = fp - 8 * k;
          continue;
        }
        const now = i32[H_FUEL >> 2];
        m.T += left - now;
        left = now;
        m.pc = i32[H_PC >> 2];
        m.fp = i32[H_FP >> 2];
        const why = i32[H_WHY >> 2];
        if (why === 1) {
          this.halted = true;
          break;
        }
        if (why === 0) break;
        if (why === 3 && (m.fp >= GUARD || m.fp + 8 * ((u32[m.pc >> 2] >> 8) & 255) < GUARD)) continue;
      }
      const c = this.step(8 * (ROW_CAP - left));
      if (!c) {
        this.halted = true;
        break;
      }
      left -= c;
    }
    return ROW_CAP - left;
  }
  put(o, pc, fp, w, ph, flags, addr, lo, hi) {
    const r = this.rows;
    r[o] = pc;
    r[o + 1] = fp;
    r[o + 2] = w;
    r[o + 3] = ph | (flags << 28);
    r[o + 4] = addr;
    r[o + 5] = 0;
    r[o + 6] = lo;
    r[o + 7] = hi;
  }
  // one instruction by the interpreter, with its rows from word o on; returns the number of picks
  step(o) {
    const m = this.m,
      pc = m.pc,
      fp = m.fp,
      w = m.i32[pc >> 2],
      op = w & 255,
      dv = m.dv;
    if (op === 0) return 0;
    if (op === 0x91 || op === 0x92) return this.long(o, pc, fp, w);
    const T0 = m.T,
      n0 = o;
    let last = 0;
    const n8 = { 1: 3, 2: 5, 4: 9, 8: 1 },
      writes = [];
    m.log = (p, f, ad, n) => {
      writes.push([
        ad,
        n,
        n === 8
          ? dv.getUint32(ad, true)
          : n === 4
            ? dv.getUint32(ad, true)
            : n === 2
              ? dv.getUint16(ad, true)
              : m.u8[ad],
        n === 8 ? dv.getUint32(ad + 4, true) : 0,
      ]);
    };
    const h = m.u32[SYS.HANDLER >> 2];
    step(m);
    m.log = null;
    const c = m.T - T0;
    const ph =
      c === 1 ? [0] : op === 0x8d ? [0, h] : c === 2 ? [0, 1] : writes[0][0] === 0x02f80010 ? [0, 3, 5] : [0, 2, 4];
    for (let k = 0; k < c; k++) {
      const q = writes[k];
      if (q) this.put(o + 8 * k, pc, fp, w, ph[k], n8[q[1]], q[0], q[2], q[3]);
      else this.put(o + 8 * k, pc, fp, w, ph[k], 0, 0, 0, 0);
    }
    return c;
  }
  cards(a, n) {
    const c = this.m.u8;
    for (let p = a >>> 12; p <= (a + n - 1) >>> 12; p++) c[CARDS + p] = 1;
  }
  // The long instructions word by word, as the Loom does them. One that does not fit into what is left of the buffer is interrupted:
  // `part` says how far it has got, and the next call goes on with it. Meanwhile the machine stands in the middle of an instruction.
  long(o, pc, fp, w) {
    const m = this.m,
      { u32, u8, dv } = m,
      P = this.part || (this.part = this.plan(fp, w)),
      i0 = P.i,
      room = 2 ** 20 - 1 - (o >> 3),
      end = Math.min(P.N, i0 + room);
    let i = i0;
    if (P.copy)
      for (; i < end; i++, o += 8) {
        const at = P.back ? P.n - 8 * (i + 1) : 8 * i,
          a = P.dst + at,
          lo = dv.getUint32(P.src + at, true),
          hi = dv.getUint32(P.src + at + 4, true);
        this.put(o, pc, fp, w, 2 * i, 7, a, dv.getUint32(a, true), dv.getUint32(a + 4, true));
        dv.setUint32(a, lo, true);
        dv.setUint32(a + 4, hi, true);
      }
    else
      for (let q = (P.dst >>> 2) + 2 * i; i < end; i++, q += 2, o += 8) {
        this.put(o, pc, fp, w, 2 * i, 7, 4 * q, u32[q], u32[q + 1]);
        u32[q] = P.v;
        u32[q + 1] = P.v;
      }
    if (i < P.N) {
      P.i = i;
      m.T += i - i0;
      return i - i0;
    }
    if (P.copy) {
      const r = P.n & 7,
        at = P.back ? 0 : 8 * P.N,
        a = P.dst + at;
      if (r) {
        this.put(o, pc, fp, w, 2 * i, 7, a, dv.getUint32(a, true), dv.getUint32(a + 4, true));
        for (let k = 0; k < r; k++) u8[a + k] = u8[P.src + at + k];
      } else this.put(o, pc, fp, w, 2 * i, 0, 0, 0, 0);
    } else if (P.n & 1) {
      const q = (P.dst >>> 2) + 2 * i;
      this.put(o, pc, fp, w, 2 * i, 9, 4 * q, u32[q], 0);
      u32[q] = P.v;
    } else this.put(o, pc, fp, w, 2 * i, 0, 0, 0, 0);
    this.part = null;
    m.pc = pc + 4;
    m.T += i - i0 + 1;
    return i - i0 + 1;
  }
  plan(fp, w) {
    const u = this.m.u32,
      slot = i => u[(fp >> 2) + 2 * i],
      dst = slot((w >> 8) & 255),
      x = slot((w >> 16) & 255),
      n = slot(w >>> 24),
      copy = (w & 255) === 0x91;
    if (n) this.cards(dst, copy ? n : 4 * n);
    return copy ? { copy, dst, src: x, n, N: n >>> 3, back: x < dst, i: 0 } : { copy, dst, v: x, n, N: n >>> 1, i: 0 };
  }
}

// Running at nearly full speed with an eye on one place in memory (outside the stack, whose slots are not written one by one).
export class Watcher {
  constructor(m) {
    const w = (this.w = Object.create(m)),
      own = (k, v) => Object.defineProperty(w, k, { value: v, writable: true });
    for (const k of ['pc', 'fp', 'T'])
      Object.defineProperty(w, k, {
        get: () => m[k],
        set: v => {
          m[k] = v;
        },
      });
    this.m = m;
    const c = new Cache(m, (fp, fuel) => w.miss(fp, fuel));
    own('entries', c.entries);
    own('imports', { h: { ...m.imports.h, call: c.call, tab: c.table } });
    own('stats', { compiles: 0, bytes: 0, ms: 0, interp: 0 });
    own('compile', pc =>
      c.find(pc, () => {
        const t = performance.now(),
          f = new WebAssembly.Instance(new WebAssembly.Module(compileUnit(m, [pc], false, false, true)), w.imports)
            .exports['0'];
        w.stats.compiles++;
        w.stats.ms += performance.now() - t;
        return f;
      }),
    );
    own('log', (pc, fp, a, n) => {
      if (a < this.addr + this.n && a + n > this.addr) m.u32[H_SEEN >> 2] = 1;
    }); // what the interpreter does in between
  }
  on(addr, n) {
    this.addr = addr;
    this.n = n;
    this.m.u32[H_WA >> 2] = addr;
    this.m.u32[H_WN >> 2] = n;
  }
  // run on for at most `fuel` picks; { how it ended, whether the place was written }
  run(fuel) {
    this.m.u32[H_SEEN >> 2] = 0;
    const end = this.w.runLoose(fuel, true);
    return { end, seen: this.m.u32[H_SEEN >> 2] !== 0 };
  }
}
