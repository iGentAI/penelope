// The JIT: translates Loom code to WebAssembly.
//
// Contract: whenever control leaves translated code (a call, a return, running out of fuel, a trap) the
// universe's memory is bit-for-bit what the reference interpreter would have produced. Frame slots live
// in WASM locals in between; a dataflow analysis decides which are dirty (memory stale) and which are
// valid. Any PC can be an entry: resuming in the middle of a function just compiles "the rest of the
// function from here". Translated functions have the type (fp:i32, fuel:i32) -> fuel, negative = left early,
// with PC/FP/FUEL/WHY in the host scratch area.
import {
  FMT,
  SCALE,
  ilen,
  cost,
  SYS,
  CARDS,
  H_PC,
  H_FP,
  H_FUEL,
  H_WHY,
  H_LIM,
  H_SEEN,
  H_WA,
  H_WN,
  HOST_BASE,
  ROWS,
  ROW_CAP,
  PAGES,
} from './isa.mjs';

class Buf {
  constructor(n = 1024) {
    this.b = new Uint8Array(n);
    this.n = 0;
  }
  need(k) {
    if (this.n + k > this.b.length) {
      const c = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
      c.set(this.b.subarray(0, this.n));
      this.b = c;
    }
  }
  u8(...xs) {
    this.need(xs.length);
    for (const x of xs) this.b[this.n++] = x;
  }
  u(v) {
    this.need(5);
    v >>>= 0;
    while (v >= 128) {
      this.b[this.n++] = (v & 127) | 128;
      v >>>= 7;
    }
    this.b[this.n++] = v;
  }
  s(v) {
    this.need(5);
    v |= 0;
    for (;;) {
      const c = v & 127;
      v >>= 7;
      if ((v === 0 && !(c & 64)) || (v === -1 && c & 64)) {
        this.b[this.n++] = c;
        return;
      }
      this.b[this.n++] = c | 128;
    }
  }
  s64(lo, hi) {
    // signed LEB of a 64-bit value given as two int32 halves
    this.need(10);
    lo |= 0;
    hi |= 0;
    for (;;) {
      const c = lo & 127;
      lo = (lo >>> 7) | (hi << 25);
      hi >>= 7;
      if ((lo === 0 && hi === 0 && !(c & 64)) || (lo === -1 && hi === -1 && c & 64)) {
        this.b[this.n++] = c;
        return;
      }
      this.b[this.n++] = c | 128;
    }
  }
  bytes(o) {
    const a = o.b.subarray(0, o.n);
    this.need(a.length);
    this.b.set(a, this.n);
    this.n += a.length;
  }
  str(s) {
    this.u(s.length);
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i));
  }
  out() {
    return this.b.slice(0, this.n);
  }
}

const I32 = 0x7f,
  I64 = 0x7e,
  F64 = 0x7c,
  VOID = 0x40;
const FP = 0,
  FUEL = 1,
  TPC = 2,
  TREM = 3,
  T0 = 4,
  T1 = 5,
  NI32 = 4; // i32 locals; then i64 temps; then slots
const BINOP = {
  0x10: 0x7c,
  0x11: 0x7d,
  0x12: 0x7e,
  0x15: 0x83,
  0x16: 0x84,
  0x17: 0x85,
  0x18: 0x86,
  0x19: 0x88,
  0x1a: 0x87,
};
const CMP = { 0x1c: 0x51, 0x1d: 0x52, 0x1e: 0x53, 0x1f: 0x57, 0x20: 0x54 };
const CMPI = { 0x2e: 0x51, 0x2f: 0x52, 0x30: 0x53, 0x31: 0x57, 0x32: 0x55, 0x33: 0x59 };
const FBIN = { 0x40: 0xa0, 0x41: 0xa1, 0x42: 0xa2, 0x43: 0xa3 };
const FCMP = { 0x44: 0x61, 0x45: 0x63, 0x46: 0x65 };
const FUN = { 0x50: 0x9a, 0x51: 0x99, 0x52: 0x9f, 0x53: 0x9c, 0x54: 0x9b, 0x55: 0x9d, 0x56: 0x9e };
const LOADS = {
  0x60: [0x31, 0],
  0x61: [0x33, 0],
  0x62: [0x35, 0],
  0x63: [0x34, 0],
  0x64: [0x29, 0],
  0x69: [0x31, 0],
  0x6a: [0x35, 0],
  0x6b: [0x29, 0],
};
const STORES = { 0x65: 0x3c, 0x66: 0x3d, 0x67: 0x3e, 0x68: 0x37, 0x6c: 0x3c, 0x6d: 0x3e, 0x6e: 0x37 };

// uses/defs of one instruction, as slot lists; float operands marked separately for local typing
function operands(w) {
  const op = w & 255,
    d = (w >> 8) & 255,
    a = (w >> 16) & 255,
    b = w >>> 24;
  switch (FMT[op]) {
    case '':
      return [[], []];
    case 'd':
      return [[d], []];
    case 'a':
      return [[a], []];
    case 'da':
      return [[a], [d]];
    case 'db':
    case 'di':
    case 'dl':
    case 'dq':
    case 'new':
      return [[], [d]];
    case 'dab':
      if ((op >= 0x6c && op <= 0x6e) || op === 0x71 || op === 0x73 || op === 0x91 || op === 0x92)
        return [[a, b, d], []];
      return [[a, b], [d]];
    case 'dai':
      return [[a], [d]];
    case 'dau':
      if (op === 0x90) return [[a], []];
      return [[a], [d]];
    case 'm':
      return op >= 0x65 ? [[a, d], []] : [[a], [d]];
    case 'dj16':
      return op === 0x8b ? [[], []] : [[d], []];
    case 'sw':
      return [[d], []];
    case 'callc':
      return [[a], []];
    default:
      return [[], []];
  }
}
const isFloatDef = op => (op >= 0x40 && op <= 0x43) || op === 0x47 || op === 0x48 || (op >= 0x50 && op <= 0x57);
const isFloatUse = op => (op >= 0x40 && op <= 0x48) || (op >= 0x50 && op <= 0x56) || op === 0x58;
const isNeutral = op =>
  op === 0x01 || op === 0x04 || op === 0x64 || op === 0x68 || op === 0x6b || op === 0x6e || op === 0x70 || op === 0x71;

class Fn {
  constructor(m, pc, direct, bulk, rec, watch) {
    this.rec = rec;
    this.watch = watch;
    this.m = m;
    this.bulk = bulk;
    this.pc0 = pc;
    this.direct = direct;
    this.i32 = m.i32;
  }

  decode() {
    const { i32 } = this,
      starts = new Set([this.pc0]),
      work = [this.pc0],
      seen = new Set();
    // first pass: discover instructions and leaders
    const insAt = new Map();
    while (work.length) {
      let pc = work.pop();
      while (!seen.has(pc)) {
        seen.add(pc);
        const w = i32[pc >> 2],
          op = w & 255,
          next = pc + ilen(i32, pc);
        insAt.set(pc, next);
        const jump = t => {
          starts.add(t);
          work.push(t);
        };
        if (op === 0x80) {
          jump(next + 4 * (w >> 8));
          break;
        }
        if (op === 0x81 || op === 0x82) {
          jump(next + 4 * (w >> 16));
          starts.add(next);
          pc = next;
          continue;
        }
        if (op === 0x87) {
          const n = w >>> 16;
          for (let i = 0; i < n; i++) jump(next + 4 * i32[(pc >> 2) + 1 + i]);
          jump(next);
          break;
        }
        if (op === 0x8a || op === 0x00 || op === 0x8d) break;
        if (this.rec && (op === 0x88 || op === 0x89)) starts.add(next); // when recording, a block ends at a call: what follows is charged after it
        pc = next;
      }
    }
    this.blocks = [];
    this.index = new Map();
    const order = [...starts].sort((x, y) => x - y);
    for (const s of order) {
      this.index.set(s, this.blocks.length);
      this.blocks.push({ pc: s, ins: [], succ: [], fuel: 0 });
    }
    for (const B of this.blocks) {
      let pc = B.pc;
      for (;;) {
        const w = i32[pc >> 2],
          op = w & 255,
          next = insAt.get(pc);
        B.ins.push(pc);
        B.fuel += cost(op);
        if (op === 0x80) {
          B.succ = [this.index.get(next + 4 * (w >> 8))];
          break;
        }
        if (op === 0x81 || op === 0x82) {
          B.succ = [this.index.get(next + 4 * (w >> 16)), this.index.get(next)];
          break;
        }
        if (op === 0x87) {
          const n = w >>> 16;
          B.succ = [];
          for (let i = 0; i < n; i++) B.succ.push(this.index.get(next + 4 * i32[(pc >> 2) + 1 + i]));
          B.succ.push(this.index.get(next));
          break;
        }
        if (op === 0x8a || op === 0x00 || op === 0x8d) break;
        if (this.index.has(next)) {
          B.succ = [this.index.get(next)];
          break;
        }
        pc = next;
      }
    }
  }

  analyse() {
    const N = this.blocks.length,
      B = this.blocks,
      root = this.index.get(this.pc0);
    // reverse postorder
    const state = new Uint8Array(N),
      post = [];
    const st = [[root, 0]];
    state[root] = 1;
    while (st.length) {
      const t = st[st.length - 1];
      if (t[1] < B[t[0]].succ.length) {
        const s = B[t[0]].succ[t[1]++];
        if (!state[s]) {
          state[s] = 1;
          st.push([s, 0]);
        }
      } else {
        post.push(t[0]);
        st.pop();
      }
    }
    const rpo = post.reverse(),
      num = new Int32Array(N).fill(-1);
    rpo.forEach((b, i) => (num[b] = i));
    this.rpo = rpo;
    this.num = num;
    const preds = Array.from({ length: N }, () => []);
    for (const b of rpo) for (const s of B[b].succ) preds[s].push(b);
    // dominators (Cooper, Harvey, Kennedy)
    const idom = new Int32Array(N).fill(-1);
    idom[root] = root;
    for (let ch = true; ch;) {
      ch = false;
      for (const b of rpo) {
        if (b === root) continue;
        let nd = -1;
        for (const p of preds[b])
          if (idom[p] >= 0) {
            if (nd < 0) nd = p;
            else {
              let x = p,
                y = nd;
              while (x !== y) {
                while (num[x] > num[y]) x = idom[x];
                while (num[y] > num[x]) y = idom[y];
              }
              nd = x;
            }
          }
        if (idom[b] !== nd) {
          idom[b] = nd;
          ch = true;
        }
      }
    }
    const dominates = (a, b) => {
      while (num[b] > num[a]) b = idom[b];
      return a === b;
    };
    this.kids = Array.from({ length: N }, () => []);
    for (const b of rpo) if (b !== root) this.kids[idom[b]].push(b);
    this.isLoop = new Uint8Array(N);
    this.isMerge = new Uint8Array(N);
    this.reducible = true;
    const fwd = new Int32Array(N);
    for (const b of rpo)
      for (const s of B[b].succ) {
        if (num[s] <= num[b]) {
          this.isLoop[s] = 1;
          if (!dominates(s, b)) this.reducible = false;
        } else fwd[s]++;
      }
    for (const b of rpo) {
      if (fwd[b] >= 2) this.isMerge[b] = 1;
      if (B[b].succ.length > 2 || (this.i32[B[b].ins[B[b].ins.length - 1] >> 2] & 255) === 0x87)
        for (const s of B[b].succ) if (num[s] > num[b]) this.isMerge[s] = 1;
    }
    this.root = root;
    // per-block liveness and may-dirty analysis on slot sets (bitsets of 256)
    const W = 8,
      use = new Uint32Array(N * W),
      def = new Uint32Array(N * W),
      gen = new Uint32Array(N * W),
      kill = new Uint32Array(N * W);
    const bit = (a, b, s) => {
      a[b * W + (s >> 5)] |= 1 << (s & 31);
    };
    const has = (a, b, s) => (a[b * W + (s >> 5)] >>> (s & 31)) & 1;
    const seen = new Set();
    this.fscore = new Int32Array(256);
    for (const b of rpo) {
      for (const pc of B[b].ins) {
        const w = this.i32[pc >> 2],
          op = w & 255,
          [us, ds] = operands(w),
          d = (w >> 8) & 255;
        for (const u of us) {
          seen.add(u);
          if (!has(def, b, u)) bit(use, b, u);
          if (!isNeutral(op)) this.fscore[u] += isFloatUse(op) ? 1 : -1;
        }
        if (op === 0x76 || op === 0x88 || op === 0x89 || op === 0x05)
          for (let i = 0; i < W; i++) {
            kill[b * W + i] = 0xffffffff;
            gen[b * W + i] = 0;
          } // everything is flushed
        if (op === 0x88 || op === 0x89) for (let s = d; s < 256; s++) bit(def, b, s);
        if (op === 0x8b) {
          bit(def, b, d);
          bit(def, b, d + 1);
          for (const s of [d, d + 1]) {
            gen[b * W + (s >> 5)] &= ~(1 << (s & 31));
            bit(kill, b, s);
          }
        }
        for (const x of ds) {
          seen.add(x);
          bit(def, b, x);
          bit(gen, b, x);
          if (!isNeutral(op)) this.fscore[x] += isFloatDef(op) ? 1 : -1;
        }
      }
    }
    // NEW flushes only when it leaves; it does not clean the fast path: undo that approximation
    const live = new Uint32Array(N * W),
      dirty = new Uint32Array(N * W),
      dout = new Uint32Array(N * W);
    for (let ch = true; ch;) {
      ch = false;
      for (let k = rpo.length - 1; k >= 0; k--) {
        const b = rpo[k];
        for (let i = 0; i < W; i++) {
          let o = 0;
          for (const s of B[b].succ) o |= live[s * W + i];
          const v = (use[b * W + i] | (o & ~def[b * W + i])) >>> 0;
          if (v !== live[b * W + i]) {
            live[b * W + i] = v;
            ch = true;
          }
        }
      }
    }
    // may-dirty: recompute transfer precisely (calls clean everything, NEW does not)
    gen.fill(0);
    kill.fill(0);
    for (const b of rpo)
      for (const pc of B[b].ins) {
        const w = this.i32[pc >> 2],
          op = w & 255,
          d = (w >> 8) & 255,
          [, ds] = operands(w);
        if (op === 0x88 || op === 0x89 || op === 0x05)
          for (let i = 0; i < W; i++) {
            kill[b * W + i] = 0xffffffff;
            gen[b * W + i] = 0;
          }
        if (op === 0x8b)
          for (const s of [d, d + 1]) {
            gen[b * W + (s >> 5)] &= ~(1 << (s & 31));
            bit(kill, b, s);
          }
        for (const x of ds) bit(gen, b, x);
      }
    for (let ch = true; ch;) {
      ch = false;
      for (const b of rpo)
        for (let i = 0; i < W; i++) {
          let v = 0;
          for (const p of preds[b]) v |= dout[p * W + i];
          v >>>= 0;
          const o = ((v & ~kill[b * W + i]) | gen[b * W + i]) >>> 0;
          if (v !== dirty[b * W + i] || o !== dout[b * W + i]) {
            dirty[b * W + i] = v;
            dout[b * W + i] = o;
            ch = true;
          }
        }
    }
    this.slots = [...seen].sort((a, b) => a - b);
    this.need = Array.from({ length: N }, () => null);
    this.dirtyIn = Array.from({ length: N }, () => null);
    for (const b of rpo) {
      this.need[b] = this.slots.filter(s => has(live, b, s) || has(dirty, b, s));
      this.dirtyIn[b] = this.slots.filter(s => has(dirty, b, s));
    }
  }

  // ---- code generation
  gen() {
    this.decode();
    this.analyse();
    const c = (this.c = new Buf(4096));
    this.isF = new Uint8Array(256);
    for (const s of this.slots) this.isF[s] = this.fscore[s] > 0 ? 1 : 0;
    this.loc = new Int32Array(256).fill(-1);
    const is = this.slots.filter(s => !this.isF[s]),
      fs = this.slots.filter(s => this.isF[s]);
    let mul = false;
    for (const b of this.rpo) for (const pc of this.blocks[b].ins) if ((this.i32[pc >> 2] & 255) === 0x1b) mul = true;
    this.t64 = 2 + NI32;
    const nt = mul ? 7 : 1;
    let n = this.t64 + nt;
    for (const s of is) this.loc[s] = n++;
    for (const s of fs) this.loc[s] = n++;
    this.tf = n++;
    if (this.rec) {
      this.rp = n++;
      this.fh = n++;
    }
    this.V = new Uint8Array(256);
    this.D = new Uint8Array(256);
    this.Q = new Uint8Array(256);
    this.bails = new Map();
    this.labels = [];
    this.fresh = new Map();
    this.marked = new Set();
    const body = c;
    if (this.rec) {
      c.u8(0x20);
      c.u(FP);
      c.u8(0xad, 0x42, 32, 0x86, 0x21);
      c.u(this.fh);
    }
    // stack pages touched by this frame
    this.markAddr(() => {
      c.u8(0x20);
      c.u(FP);
    }, 0);
    const top = this.m.frameTop(this.pc0) * 8 + 64;
    this.markAddr(() => {
      c.u8(0x20);
      c.u(FP);
    }, top);
    // make the entry block's requirements true
    const root = this.root;
    if (this.reducible) {
      this.edgeLoads(root, true);
      this.tree(root);
    } else this.dispatch();
    c.u8(0x00); // unreachable
    const out = new Buf(body.n + 512);
    out.u(this.rec ? 5 : 3);
    out.u(NI32);
    out.u8(I32);
    out.u(nt + is.length);
    out.u8(I64);
    out.u(fs.length + 1);
    out.u8(F64);
    if (this.rec) {
      out.u(1);
      out.u8(I32);
      out.u(1);
      out.u8(I64);
    }
    const ks = [...this.bails.entries()];
    for (let i = 0; i <= ks.length; i++) out.u8(0x02, VOID);
    out.bytes(body);
    out.u8(0x0b);
    // innermost label: a callee left early; add our remaining cost and leave too
    out.u8(0x41);
    out.s(H_FUEL);
    out.u8(0x41);
    out.s(H_FUEL);
    out.u8(0x28, 2, 0, 0x20);
    out.u(TREM);
    out.u8(0x6a, 0x36, 2, 0, 0x41);
    out.s(-1);
    out.u8(0x0f);
    for (const [key] of ks) {
      out.u8(0x0b);
      for (const s of key ? key.split(',').map(Number) : []) {
        out.u8(0x20);
        out.u(FP);
        out.u8(0x20);
        out.u(this.loc[s]);
        out.u8(this.isF[s] ? 0x39 : 0x37, 3);
        out.u(8 * s);
      }
      const st = (addr, f) => {
        out.u8(0x41);
        out.s(addr);
        f();
        out.u8(0x36, 2, 0);
      };
      st(H_PC, () => {
        out.u8(0x20);
        out.u(TPC);
        out.u8(0x41);
        out.s(-4);
        out.u8(0x71);
      });
      st(H_FP, () => {
        out.u8(0x20);
        out.u(FP);
      });
      st(H_FUEL, () => {
        out.u8(0x20);
        out.u(FUEL);
        out.u8(0x20);
        out.u(TREM);
        out.u8(0x6a);
      });
      st(H_WHY, () => {
        out.u8(0x20);
        out.u(TPC);
        out.u8(0x41);
        out.s(3);
        out.u8(0x71);
      });
      out.u8(0x41);
      out.s(-1);
      out.u8(0x0f);
    }
    out.u8(0x0b);
    return out;
  }
  // leave the function: flush dirty slots, remember pc|why and unspent fuel
  bail(pc, why, rem) {
    const Q = this.Q.slice();
    this.tidyAll(this.slots.filter(s => this.D[s]));
    this.Q = Q;
    /* tidied only on this way out */ const c = this.c,
      key = this.slots.filter(s => this.D[s]).join(',');
    if (!this.bails.has(key)) this.bails.set(key, this.bails.size + 1);
    c.u8(0x41);
    c.s(pc | why);
    c.u8(0x21);
    c.u(TPC);
    c.u8(0x41);
    c.s(rem);
    c.u8(0x21);
    c.u(TREM);
    c.u8(0x0c);
    c.u(this.labels.length + this.bails.get(key));
  }
  load(s) {
    const c = this.c;
    c.u8(0x20);
    c.u(FP);
    c.u8(this.isF[s] ? 0x2b : 0x29, 3);
    c.u(8 * s);
  }
  // Arithmetic may leave a NaN whose bits depend on the processor. Such a local is marked in Q and made the one true NaN before
  // anything could look at its bits: when it goes to memory, is read as an integer, is negated, or leaves the block.
  tidyNaN(s) {
    if (!this.Q[s]) return;
    const c = this.c,
      g = () => {
        c.u8(0x20);
        c.u(this.loc[s]);
      };
    g();
    c.u8(0x44, 0, 0, 0, 0, 0, 0, 0xf8, 0x7f);
    g();
    g();
    c.u8(0x61, 0x1b, 0x21);
    c.u(this.loc[s]);
    this.Q[s] = 0;
  }
  tidyAll(ss) {
    for (const s of ss) this.tidyNaN(s);
  }
  get(s, f = 0) {
    if (!f) this.tidyNaN(s);
    const c = this.c;
    if (this.V[s]) {
      c.u8(0x20);
      c.u(this.loc[s]);
    } else {
      this.load(s);
      c.u8(0x22);
      c.u(this.loc[s]);
      this.V[s] = 1;
    }
    if (this.isF[s] !== f) c.u8(f ? 0xbf : 0xbd);
  }
  // odd: the value on the stack may be a NaN with the wrong bits
  set(s, f = 0, odd = 0) {
    const c = this.c;
    if (odd && !this.isF[s]) {
      c.u8(0x22);
      c.u(this.tf);
      c.u8(0x44, 0, 0, 0, 0, 0, 0, 0xf8, 0x7f, 0x20);
      c.u(this.tf);
      c.u8(0x20);
      c.u(this.tf);
      c.u8(0x61, 0x1b);
    }
    this.Q[s] = odd && this.isF[s] ? 1 : 0;
    if (this.isF[s] !== f) c.u8(f ? 0xbd : 0xbf);
    c.u8(0x21);
    c.u(this.loc[s]);
    this.V[s] = 1;
    this.D[s] = 1;
    this.fresh.delete(s);
    if (this.marked.size) for (const k of this.marked) if (k >> 8 === s) this.marked.delete(k);
  }
  flush() {
    const c = this.c;
    for (const s of this.slots)
      if (this.D[s]) {
        this.tidyNaN(s);
        c.u8(0x20);
        c.u(FP);
        c.u8(0x20);
        c.u(this.loc[s]);
        c.u8(this.isF[s] ? 0x39 : 0x37, 3);
        c.u(8 * s);
        this.D[s] = 0;
      }
  }
  markAddr(push, off) {
    const c = this.c;
    push();
    if (off) {
      c.u8(0x41);
      c.s(off);
      c.u8(0x6a);
    }
    c.u8(0x41, 12, 0x76, 0x41, 1, 0x3a, 0);
    c.u(CARDS);
  }
  markT0(off) {
    this.markAddr(() => {
      this.c.u8(0x20);
      this.c.u(T0);
    }, off);
  }
  // ---- watching: were any of the n bytes just written at (what `push` pushes) + off among the watched ones?
  peek(a) {
    const c = this.c;
    c.u8(0x41);
    c.s(a);
    c.u8(0x28, 2, 0);
  }
  seen(test) {
    const c = this.c;
    c.u8(0x41);
    c.s(H_SEEN);
    this.peek(H_SEEN);
    test();
    c.u8(0x72, 0x36, 2, 0);
  }
  watched(push, off, n) {
    if (!this.watch) return;
    const c = this.c;
    this.seen(() => {
      push();
      c.u8(0x41);
      c.s(off + n - 1);
      c.u8(0x6a);
      this.peek(H_WA);
      c.u8(0x6b);
      this.peek(H_WN);
      c.u8(0x41);
      c.s(n - 1);
      c.u8(0x6a, 0x49);
    });
  }
  watchedT0(off, n) {
    this.watched(
      () => {
        this.c.u8(0x20);
        this.c.u(T0);
      },
      off,
      n,
    );
  }
  watchedCell(addr) {
    this.watched(
      () => {
        this.c.u8(0x41, 0);
      },
      addr,
      8,
    );
  }
  watchedRange(sh) {
    if (!this.watch) return;
    const c = this.c;
    this.seen(() => {
      c.u8(0x20);
      c.u(T0);
      this.peek(H_WA);
      this.peek(H_WN);
      c.u8(0x6a, 0x49, 0x20);
      c.u(T0);
      c.u8(0x20);
      c.u(T1);
      c.u8(0x41, sh, 0x74, 0x6a);
      this.peek(H_WA);
      c.u8(0x4b, 0x71);
    });
  } // T1 << sh bytes from T0 on
  // load slots a successor expects in locals
  edgeLoads(b, entry) {
    for (const s of this.need[b])
      if (!this.V[s]) {
        this.load(s);
        this.c.u8(0x21);
        this.c.u(this.loc[s]);
        this.V[s] = 1;
      }
    if (entry) this.V.fill(0);
  }
  prepare(b) {
    this.V.fill(0);
    this.D.fill(0);
    this.Q.fill(0);
    this.fresh.clear();
    this.marked.clear();
    for (const s of this.need[b]) this.V[s] = 1;
    for (const s of this.dirtyIn[b]) this.D[s] = 1;
  }

  tree(x) {
    const merges = this.kids[x].filter(k => this.isMerge[k]).sort((a, b) => this.num[b] - this.num[a]);
    const c = this.c;
    if (this.isLoop[x]) {
      c.u8(0x03, VOID);
      this.labels.push([x, 1]);
      this.within(x, merges, 0);
      this.labels.pop();
      c.u8(0x0b);
    } else this.within(x, merges, 0);
  }
  within(x, ms, i) {
    const c = this.c;
    if (i < ms.length) {
      c.u8(0x02, VOID);
      this.labels.push([ms[i], 0]);
      this.within(x, ms, i + 1);
      this.labels.pop();
      c.u8(0x0b);
      this.tree(ms[i]);
      return;
    }
    this.prepare(x);
    this.block(x);
  }
  depth(y, loop) {
    for (let i = this.labels.length - 1; i >= 0; i--)
      if (this.labels[i][0] === y && this.labels[i][1] === loop) return this.labels.length - 1 - i;
    throw new Error('jit: label');
  }
  branch(x, y) {
    this.tidyAll(this.slots);
    if (this.disp) {
      this.c.u8(0x41);
      this.c.s(this.num[y]);
      this.c.u8(0x21);
      this.c.u(T1);
      this.c.u8(0x0c);
      this.c.u(this.labels.length - 1);
      return;
    }
    if (this.num[y] <= this.num[x]) {
      this.c.u8(0x0c);
      this.c.u(this.depth(y, 1));
    } else if (this.isMerge[y]) {
      this.c.u8(0x0c);
      this.c.u(this.depth(y, 0));
    } else {
      const V = this.V.slice(),
        D = this.D.slice(),
        Q = this.Q.slice();
      this.tree(y);
      this.V = V;
      this.D = D;
      this.Q = Q;
    }
  }
  // irreducible control flow (only possible when resuming in odd places): a loop around a jump table
  dispatch() {
    this.disp = true;
    const c = this.c,
      n = this.rpo.length;
    for (const b of this.rpo) {
      this.isLoop[b] = 1;
    }
    this.V.fill(0);
    this.D.fill(0);
    this.edgeLoads(this.root, true);
    c.u8(0x41);
    c.s(0);
    c.u8(0x21);
    c.u(T1);
    c.u8(0x03, VOID);
    this.labels.push([-1, 1]);
    for (let i = 0; i < n; i++) {
      c.u8(0x02, VOID);
      this.labels.push([-2, 0]);
    }
    c.u8(0x20);
    c.u(T1);
    c.u8(0x0e);
    c.u(n - 1);
    for (let i = 0; i < n; i++) c.u(i);
    for (let i = 0; i < n; i++) {
      c.u8(0x0b);
      this.labels.pop();
      this.prepare(this.rpo[i]);
      this.block(this.rpo[i]);
    }
    this.labels.pop();
    c.u8(0x0b);
  }

  block(x) {
    const B = this.blocks[x],
      c = this.c,
      i32 = this.i32;
    c.u8(0x20);
    c.u(FUEL);
    c.u8(0x41);
    c.s(B.fuel);
    c.u8(0x6b);
    if (this.isLoop[x] || x === this.root) {
      c.u8(0x22);
      c.u(FUEL);
      c.u8(0x41, 0, 0x48, 0x04, VOID);
      this.labels.push([-3, 0]);
      this.bail(B.pc, 0, B.fuel);
      this.labels.pop();
      c.u8(0x0b);
    } else {
      c.u8(0x21);
      c.u(FUEL);
    }
    let rem = B.fuel;
    if (this.rec) {
      c.u8(0x41);
      c.s(ROWS + 32 * (ROW_CAP - B.fuel));
      c.u8(0x20);
      c.u(FUEL);
      c.u8(0x41, 5, 0x74, 0x6b, 0x21);
      c.u(this.rp);
    } // rows of this block begin here
    for (const pc of B.ins) {
      const w = i32[pc >> 2];
      this.ins(x, pc, w, w & 255, (w >> 8) & 255, (w >> 16) & 255, w >>> 24, w >> 24, rem);
      rem -= cost(w & 255);
    }
    const last = i32[B.ins[B.ins.length - 1] >> 2] & 255;
    if (
      last !== 0x80
      && last !== 0x81
      && last !== 0x82
      && last !== 0x87
      && last !== 0x8a
      && last !== 0
      && last !== 0x8d
    ) {
      this.edgeLoads(B.succ[0]);
      this.branch(x, B.succ[0]);
    }
  }
  i64c(v) {
    this.c.u8(0x42);
    this.c.s64(v | 0, v < 0 ? -1 : 0);
  }
  ext() {
    this.c.u8(0xad);
  }
  trapIf(pc, rem) {
    const c = this.c;
    c.u8(0x04, VOID);
    this.labels.push([-3, 0]);
    this.bail(pc, 2, rem);
    this.labels.pop();
    c.u8(0x0b);
  }
  afterCall(k, rem) {
    const c = this.c;
    c.u8(0x22);
    c.u(FUEL);
    c.u8(0x41, 0, 0x48, 0x04, VOID, 0x41);
    c.s(rem);
    c.u8(0x21);
    c.u(TREM);
    c.u8(0x0c);
    c.u(this.labels.length + 1);
    c.u8(0x0b);
    for (let s = k; s < 256; s++) {
      this.V[s] = 0;
      this.D[s] = 0;
    }
    for (const s of [...this.fresh.keys()]) if (s >= k) this.fresh.delete(s);
    if (this.marked.size) for (const q of this.marked) if (q >> 8 >= k) this.marked.delete(q);
  }

  // ---- recording: the row of the Cloth for the pick about to happen. addr and old push 64-bit values
  row(off, pc, w, ph, flags, addr, old) {
    const c = this.c,
      P = () => {
        c.u8(0x20);
        c.u(this.rp);
      },
      st = k => {
        c.u8(0x37, 3);
        c.u(off + k);
      };
    P();
    c.u8(0x42);
    c.s64(pc, 0);
    c.u8(0x20);
    c.u(this.fh);
    c.u8(0x84);
    st(0);
    P();
    c.u8(0x42);
    c.s64(w | 0, ph | (flags << 28) | 0);
    st(8);
    P();
    if (addr) addr();
    else c.u8(0x42, 0);
    st(16);
    P();
    if (old) old();
    else c.u8(0x42, 0);
    st(24);
  }
  slotAt(s) {
    const c = this.c;
    c.u8(0x20);
    c.u(FP);
    c.u8(0x41);
    c.s(8 * s);
    c.u8(0x6a, 0xad);
  }
  slotOld(s) {
    const c = this.c;
    if (this.V[s]) {
      this.tidyNaN(s);
      c.u8(0x20);
      c.u(this.loc[s]);
      if (this.isF[s]) c.u8(0xbd);
    } else {
      c.u8(0x20);
      c.u(FP);
      c.u8(0x29, 3);
      c.u(8 * s);
    }
  }
  cellOld(addr) {
    this.c.u8(0x41);
    this.c.s(addr);
    this.c.u8(0x29, 3, 0);
  }
  log(pc, w, op, d, a, b, off) {
    const c = this.c,
      f = FMT[op],
      L = (ph, fl, ad, old, k = 0) => this.row(off + 32 * k, pc, w, ph, fl, ad, old),
      wide = { 1: 3, 2: 5, 4: 9, 8: 1 };
    if (op === 0 || op === 0x8d || op === 0x91 || op === 0x92 || op === 0x71 || op === 0x73 || op === 0x76) return; // stops, is done outside, or is recorded after its check
    if (STORES[op]) {
      const n = SCALE[op],
        ad = () => {
          this.get(a);
          c.u8(0xa7);
          if (op >= 0x6c) {
            this.get(b);
            c.u8(0xa7);
            const sh = op === 0x6c ? 0 : op === 0x6d ? 2 : 3;
            if (sh) c.u8(0x41, sh, 0x74);
            c.u8(0x6a);
          } else {
            c.u8(0x41);
            c.s(b * n);
            c.u8(0x6a);
          }
        };
      L(
        0,
        wide[n],
        () => {
          ad();
          c.u8(0xad);
        },
        () => {
          ad();
          c.u8({ 1: 0x31, 2: 0x33, 4: 0x35, 8: 0x29 }[n], 0, 0);
        },
      );
      return;
    }
    if (op === 0x88 || op === 0x89) {
      this.flush();
      L(
        0,
        1,
        () => this.slotAt(d),
        () => {
          c.u8(0x20);
          c.u(FP);
          c.u8(0x29, 3);
          c.u(8 * d);
        },
      );
      return;
    }
    if (op === 0x8a) {
      this.flush();
      L(
        0,
        1,
        () => this.slotAt(0),
        () => {
          c.u8(0x20);
          c.u(FP);
          c.u8(0x29, 3, 0);
        },
      );
      return;
    }
    if (op === 0x8b) {
      L(
        0,
        1,
        () => this.slotAt(d),
        () => this.slotOld(d),
      );
      L(
        2,
        1,
        () => this.slotAt(d + 1),
        () => this.slotOld(d + 1),
        1,
      );
      L(
        4,
        1,
        () => {
          c.u8(0x42);
          c.s64(SYS.HANDLER, 0);
        },
        () => this.cellOld(SYS.HANDLER),
        2,
      );
      return;
    }
    if (op === 0x8c) {
      L(
        0,
        1,
        () => {
          c.u8(0x42);
          c.s64(SYS.HANDLER, 0);
        },
        () => this.cellOld(SYS.HANDLER),
      );
      return;
    }
    if (operands(w)[1].length)
      L(
        0,
        1,
        () => this.slotAt(d),
        () => this.slotOld(d),
      );
    else L(0, 0);
  }

  ins(x, pc, w, op, d, a, b, sb, rem) {
    const off = this.rec ? 32 * (this.blocks[x].fuel - rem) : 0;
    if (this.rec) this.log(pc, w, op, d, a, b, off);
    const c = this.c,
      i32 = this.i32,
      B = this.blocks[x],
      next = pc + ilen(i32, pc);
    const g = s => this.get(s),
      gf = s => this.get(s, 1);
    if (BINOP[op]) {
      g(a);
      g(b);
      c.u8(BINOP[op]);
      this.set(d);
      return;
    }
    if (CMP[op]) {
      g(a);
      g(b);
      c.u8(CMP[op]);
      this.ext();
      this.set(d);
      return;
    }
    if (CMPI[op]) {
      g(a);
      this.i64c(sb);
      c.u8(CMPI[op]);
      this.ext();
      this.set(d);
      return;
    }
    if (FBIN[op]) {
      gf(a);
      gf(b);
      c.u8(FBIN[op]);
      this.set(d, 1, 1);
      return;
    }
    if (FCMP[op]) {
      gf(a);
      gf(b);
      c.u8(FCMP[op]);
      this.ext();
      this.set(d);
      return;
    }
    if (FUN[op]) {
      const bitwise = op === 0x50 || op === 0x51;
      if (bitwise) this.tidyNaN(a);
      gf(a);
      c.u8(FUN[op]);
      this.set(d, 1, bitwise ? 0 : 1);
      return;
    }
    if (LOADS[op]) {
      const f = (op === 0x64 || op === 0x6b) && this.isF[d];
      g(a);
      c.u8(0xa7);
      if (op >= 0x69) {
        g(b);
        c.u8(0xa7);
        const sh = op === 0x69 ? 0 : op === 0x6a ? 2 : 3;
        if (sh) c.u8(0x41, sh, 0x74);
        c.u8(0x6a);
      }
      c.u8(f ? 0x2b : LOADS[op][0], 0);
      c.u(op >= 0x69 ? 0 : b * SCALE[op]);
      this.set(d, f ? 1 : 0);
      return;
    }
    if (STORES[op]) {
      const f = (op === 0x68 || op === 0x6e) && this.isF[d];
      this.tidyNaN(d);
      g(a);
      c.u8(0xa7);
      if (op >= 0x6c) {
        g(b);
        c.u8(0xa7);
        const sh = op === 0x6c ? 0 : op === 0x6d ? 2 : 3;
        if (sh) c.u8(0x41, sh, 0x74);
        c.u8(0x6a);
      }
      c.u8(0x22);
      c.u(T0);
      this.get(d, f ? 1 : 0);
      if (f && this.Q[d]) throw new Error('jit: untidy store');
      const off = op >= 0x6c ? 0 : b * SCALE[op];
      c.u8(f ? 0x39 : STORES[op], 0);
      c.u(off);
      const fr = op === 0x68 ? this.fresh.get(a) : undefined;
      if (!(fr !== undefined && b <= fr)) {
        const key = op < 0x6c ? (a << 8) | ((off >> 3) & 255) : -1;
        if (key < 0 || off > 2040 || !this.marked.has(key)) {
          this.markT0(off);
          if (key >= 0 && off <= 2040) this.marked.add(key);
        }
      }
      this.watchedT0(off, SCALE[op]);
      return;
    }
    switch (op) {
      case 0x00:
        this.bail(pc, 1, rem);
        return;
      case 0x01:
        if (this.isF[a] && this.isF[d]) {
          gf(a);
          this.set(d, 1, this.Q[a]);
        } else {
          g(a);
          this.set(d);
        }
        return;
      case 0x02:
        this.i64c(w >> 16);
        this.set(d);
        return;
      case 0x03:
        this.i64c(i32[(pc >> 2) + 1]);
        this.set(d);
        return;
      case 0x04: {
        const lo = i32[(pc >> 2) + 1],
          hi = i32[(pc >> 2) + 2];
        if (this.isF[d]) {
          c.u8(0x44);
          for (const v of [lo, hi]) c.u8(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24);
          this.set(d, 1);
        } else {
          c.u8(0x42);
          c.s64(lo, hi);
          this.set(d);
        }
        return;
      }
      case 0x05:
        this.flush();
        c.u8(0x20);
        c.u(FP);
        c.u8(0x41);
        c.s(8 * b);
        c.u8(0x6a, 0xad);
        this.set(d);
        return;
      case 0x13: {
        g(b);
        c.u8(0x50);
        this.trapIf(pc, rem);
        g(b);
        c.u8(0x42, 0x7f, 0x51, 0x04, I64, 0x42, 0);
        this.labels.push([-3, 0]);
        g(a);
        c.u8(0x7d, 0x05);
        g(a);
        g(b);
        c.u8(0x7f, 0x0b);
        this.labels.pop();
        this.set(d);
        return;
      }
      case 0x14:
        g(b);
        c.u8(0x50);
        this.trapIf(pc, rem);
        g(a);
        g(b);
        c.u8(0x81);
        this.set(d);
        return;
      case 0x1b: {
        const t = this.t64,
          L = i => {
            c.u8(0x20);
            c.u(t + i);
          },
          S = i => {
            c.u8(0x21);
            c.u(t + i);
          },
          lo32 = () => {
            c.u8(0x42);
            c.s64(-1, 0);
            c.u8(0x83);
          },
          sh = () => c.u8(0x42, 32, 0x88);
        g(a);
        lo32();
        S(1);
        g(a);
        sh();
        S(2);
        g(b);
        lo32();
        S(3);
        g(b);
        sh();
        S(4);
        L(1);
        L(4);
        c.u8(0x7e);
        S(5);
        L(2);
        L(3);
        c.u8(0x7e);
        S(6);
        L(1);
        L(3);
        c.u8(0x7e);
        sh();
        L(5);
        lo32();
        c.u8(0x7c);
        L(6);
        lo32();
        c.u8(0x7c);
        sh();
        L(2);
        L(4);
        c.u8(0x7e, 0x7c);
        L(5);
        sh();
        c.u8(0x7c);
        L(6);
        sh();
        c.u8(0x7c);
        this.set(d);
        return;
      }
      case 0x28:
        g(a);
        this.i64c(sb);
        c.u8(0x7c);
        this.set(d);
        return;
      case 0x29:
        g(a);
        this.i64c(sb);
        c.u8(0x7e);
        this.set(d);
        return;
      case 0x2a:
        g(a);
        this.i64c(sb);
        c.u8(0x83);
        this.set(d);
        return;
      case 0x2b:
        g(a);
        this.i64c(b & 63);
        c.u8(0x86);
        this.set(d);
        return;
      case 0x2c:
        g(a);
        this.i64c(b & 63);
        c.u8(0x88);
        this.set(d);
        return;
      case 0x2d:
        g(a);
        this.i64c(b & 63);
        c.u8(0x87);
        this.set(d);
        return;
      case 0x38:
        this.i64c(0);
        g(a);
        c.u8(0x7d);
        this.set(d);
        return;
      case 0x39:
        g(a);
        this.i64c(-1);
        c.u8(0x85);
        this.set(d);
        return;
      case 0x3a:
        g(a);
        c.u8(0x50);
        this.ext();
        this.set(d);
        return;
      case 0x3b:
        g(a);
        c.u8(0x79);
        this.set(d);
        return;
      case 0x3c:
        g(a);
        c.u8(0x7a);
        this.set(d);
        return;
      case 0x3d:
        g(a);
        c.u8(0x7b);
        this.set(d);
        return;
      case 0x47:
      case 0x48:
        this.tidyNaN(a);
        this.tidyNaN(b);
        if (this.isF[a] && this.isF[b]) {
          gf(a);
          gf(b);
        } else {
          g(a);
          g(b);
        }
        gf(a);
        gf(b);
        c.u8(op === 0x47 ? 0x63 : 0x64, 0x1b);
        this.set(d, this.isF[a] && this.isF[b] ? 1 : 0);
        return;
      case 0x57:
        g(a);
        c.u8(0xb9);
        this.set(d, 1);
        return;
      case 0x58:
        gf(a);
        c.u8(0xfc, 0x06);
        this.set(d);
        return;
      case 0x70:
      case 0x71:
      case 0x72:
      case 0x73: {
        g(a);
        c.u8(0xa7, 0x22);
        c.u(T0);
        c.u8(0x35, 0, 4);
        g(b);
        c.u8(0x58);
        this.trapIf(pc, rem);
        c.u8(0x20);
        c.u(T0);
        g(b);
        c.u8(0xa7);
        if (op < 0x72) c.u8(0x41, 3, 0x74);
        c.u8(0x6a);
        if (op === 0x70) {
          const f = this.isF[d];
          c.u8(f ? 0x2b : 0x29, 0, 8);
          this.set(d, f);
        } else if (op === 0x72) {
          c.u8(0x31, 0, 8);
          this.set(d);
        } else {
          this.tidyNaN(d);
          c.u8(0x22);
          c.u(T0);
          if (this.rec)
            this.row(
              off,
              pc,
              w,
              0,
              op === 0x73 ? 3 : 1,
              () => {
                c.u8(0x20);
                c.u(T0);
                c.u8(0x41, 8, 0x6a, 0xad);
              },
              () => {
                c.u8(0x20);
                c.u(T0);
                c.u8(op === 0x73 ? 0x31 : 0x29, 0, 8);
              },
            );
          const f = op === 0x71 && this.isF[d] ? 1 : 0;
          this.get(d, f);
          c.u8(op === 0x73 ? 0x3c : f ? 0x39 : 0x37, 0, 8);
          this.markT0(8);
          this.watchedT0(8, op === 0x73 ? 1 : 8);
        }
        return;
      }
      case 0x74:
        g(a);
        c.u8(0xa7, 0x35, 0, 4);
        this.set(d);
        return;
      case 0x75:
        g(a);
        c.u8(0x42, 48, 0x88, 0x42);
        c.s64(0x7eed, 0);
        c.u8(0x51, 0x04, I64);
        this.labels.push([-3, 0]);
        {
          const v = this.V[a];
          g(a);
          c.u8(0xa7, 0x31, 0, 0, 0x05);
          g(a);
          c.u8(0x0b);
          this.V[a] = v;
        }
        this.labels.pop();
        this.set(d);
        return;
      case 0x76: {
        const n = 8 * (b + 1);
        c.u8(0x41);
        c.s(0);
        c.u8(0x28, 2);
        c.u(SYS.HP);
        c.u8(0x22);
        c.u(T0);
        c.u8(0x41);
        c.s(n);
        c.u8(0x6a, 0x22);
        c.u(T1);
        c.u8(0x41, 0, 0x28, 2);
        c.u(SYS.HL);
        c.u8(0x4b);
        this.trapIf(pc, rem);
        if (this.rec) {
          this.row(
            off,
            pc,
            w,
            0,
            1,
            () => {
              c.u8(0x42);
              c.s64(SYS.HP, 0);
            },
            () => this.cellOld(SYS.HP),
          );
          this.row(
            off + 32,
            pc,
            w,
            2,
            1,
            () => {
              c.u8(0x20);
              c.u(T0);
              c.u8(0xad);
            },
            () => {
              c.u8(0x20);
              c.u(T0);
              c.u8(0x29, 0, 0);
            },
          );
          this.row(
            off + 64,
            pc,
            w,
            4,
            1,
            () => this.slotAt(d),
            () => this.slotOld(d),
          );
        }
        c.u8(0x41, 0, 0x20);
        c.u(T1);
        c.u8(0xad, 0x37, 3);
        c.u(SYS.HP);
        c.u8(0x20);
        c.u(T0);
        c.u8(0x42);
        c.s64(a, b);
        c.u8(0x37, 3, 0);
        this.markT0(0);
        if (b > 0) this.markT0(n - 8);
        this.watchedCell(SYS.HP);
        this.watchedT0(0, 8);
        c.u8(0x20);
        c.u(T0);
        c.u8(0xad, 0x42);
        c.s64(0, 0x7eed0000);
        c.u8(0x84);
        this.set(d);
        this.fresh.set(d, b);
        return;
      }
      case 0x80:
        this.edgeLoads(B.succ[0]);
        this.branch(x, B.succ[0]);
        return;
      case 0x81:
      case 0x82: {
        this.edgeLoads(B.succ[0]);
        this.edgeLoads(B.succ[1]);
        this.tidyAll(this.slots);
        g(d);
        if (op === 0x81) c.u8(0x50);
        else c.u8(0x42, 0, 0x52);
        const V = this.V.slice(),
          D = this.D.slice();
        c.u8(0x04, VOID);
        this.labels.push([-3, 0]);
        this.branch(x, B.succ[0]);
        this.labels.pop();
        c.u8(0x0b);
        this.V = V;
        this.D = D;
        this.branch(x, B.succ[1]);
        return;
      }
      case 0x87: {
        const n = w >>> 16;
        for (const s of B.succ) this.edgeLoads(s);
        this.tidyAll(this.slots);
        g(d);
        c.u8(0xa7, 0x41, 0x7f);
        g(d);
        this.i64c(n);
        c.u8(0x54, 0x1b);
        if (this.disp) {
          // table of block numbers through nested ifs
          c.u8(0x21);
          c.u(T0);
          for (let i = 0; i < n; i++) {
            c.u8(0x20);
            c.u(T0);
            c.u8(0x41);
            c.s(i);
            c.u8(0x46, 0x04, VOID);
            this.labels.push([-3, 0]);
            this.branch(x, B.succ[i]);
            this.labels.pop();
            c.u8(0x0b);
          }
          this.branch(x, B.succ[n]);
          return;
        }
        c.u8(0x0e);
        c.u(n);
        for (const s of B.succ) c.u(this.num[s] <= this.num[x] ? this.depth(s, 1) : this.depth(s, 0));
        return;
      }
      case 0x88:
      case 0x89: {
        this.flush();
        let id = -1;
        // too deep, for the universe's stack or for the host's own: the driver decides which
        c.u8(0x20);
        c.u(FP);
        c.u8(0x41);
        c.s(8 * d);
        c.u8(0x6a, 0x41);
        c.s(0);
        c.u8(0x28, 2);
        c.u(H_LIM);
        c.u8(0x4f, 0x04, VOID);
        this.labels.push([-3, 0]);
        this.bail(pc, 3, rem);
        this.labels.pop();
        c.u8(0x0b);
        if (op === 0x89) {
          g(a);
          c.u8(0xa7, 0x28, 2, 12, 0x21);
          c.u(T0);
        }
        c.u8(0x20);
        c.u(FP);
        c.u8(0x42);
        c.s64(next, d);
        c.u8(0x37, 3);
        c.u(8 * d);
        c.u8(0x20);
        c.u(FP);
        c.u8(0x41);
        c.s(8 * d);
        c.u8(0x6a, 0x20);
        c.u(FUEL);
        const indirect = () => {
          if (this.bulk) c.u8(0x11, 0, 0);
          else c.u8(0x10, 3);
        };
        if (op === 0x88) {
          const t = i32[(pc >> 2) + 1];
          const di = this.direct.get(t);
          if (di !== undefined) {
            c.u8(0x10);
            c.u(di);
          } else {
            id = i32[(t >> 2) - 2];
            c.u8(0x41);
            c.s(id);
            indirect();
          }
        } else {
          c.u8(0x20);
          c.u(T0);
          indirect();
        }
        this.afterCall(d, rem - 1);
        return;
      }
      case 0x8a: {
        // result first (it may live in slot 0..), then flush, then link
        this.flush();
        c.u8(0x20);
        c.u(FUEL);
        c.u8(0x41, 0, 0x48, 0x04, VOID);
        const st = (addr, f) => {
          c.u8(0x41);
          c.s(addr);
          f();
          c.u8(0x36, 2, 0);
        };
        st(H_PC, () => {
          c.u8(0x20);
          c.u(FP);
          c.u8(0x28, 2, 0);
        });
        st(H_FP, () => {
          c.u8(0x20);
          c.u(FP);
          c.u8(0x20);
          c.u(FP);
          c.u8(0x28, 2, 4, 0x41, 3, 0x74, 0x6b);
        });
        st(H_FUEL, () => {
          c.u8(0x20);
          c.u(FUEL);
        });
        st(H_WHY, () => {
          c.u8(0x41, 0);
        });
        this.labels.push([-3, 0]);
        const v = this.V[a];
        const f = this.isF[a] ? 1 : 0;
        c.u8(0x20);
        c.u(FP);
        this.get(a, f);
        c.u8(f ? 0x39 : 0x37, 3, 0, 0x41, 0x7f, 0x0f, 0x0b);
        this.V[a] = v;
        this.labels.pop();
        c.u8(0x20);
        c.u(FP);
        this.get(a, f);
        c.u8(f ? 0x39 : 0x37, 3, 0, 0x20);
        c.u(FUEL);
        c.u8(0x0f);
        return;
      }
      case 0x8b: {
        c.u8(0x20);
        c.u(FP);
        c.u8(0x41, 0, 0x29, 3);
        c.u(SYS.HANDLER);
        c.u8(0x37, 3);
        c.u(8 * d);
        c.u8(0x20);
        c.u(FP);
        c.u8(0x20);
        c.u(FP);
        c.u8(0xad, 0x42);
        c.s64(0, next + 4 * (w >> 16));
        c.u8(0x84, 0x37, 3);
        c.u(8 * d + 8);
        c.u8(0x41, 0, 0x20);
        c.u(FP);
        c.u8(0x41);
        c.s(8 * d);
        c.u8(0x6a, 0xad, 0x37, 3);
        c.u(SYS.HANDLER);
        for (const s of [d, d + 1]) {
          this.V[s] = 0;
          this.D[s] = 0;
          this.fresh.delete(s);
        }
        this.watchedCell(SYS.HANDLER);
        return;
      }
      case 0x8c:
        c.u8(0x41, 0);
        g(d);
        c.u8(0x37, 3);
        c.u(SYS.HANDLER);
        this.watchedCell(SYS.HANDLER);
        return;
      case 0x8d:
        this.bail(pc, 2, rem);
        return;
      case 0x90:
        c.u8(0x41);
        c.s(b);
        g(a);
        c.u8(0x10, 1);
        return;
      case 0x91: {
        if (this.rec) {
          this.bail(pc, 2, rem);
          return;
        }
        g(d);
        c.u8(0xa7, 0x22);
        c.u(T0);
        g(a);
        c.u8(0xa7);
        g(b);
        c.u8(0xa7, 0x22);
        c.u(T1);
        this.tooLong(3, pc, rem);
        c.u8(0xfc, 0x0a, 0, 0);
        this.dynCost(3);
        this.markRange(0);
        this.watchedRange(0);
        return;
      }
      case 0x92: {
        if (this.rec) {
          this.bail(pc, 2, rem);
          return;
        }
        g(d);
        c.u8(0xa7, 0x21);
        c.u(T0);
        g(b);
        c.u8(0xa7, 0x21);
        c.u(T1);
        this.tooLong(1, pc, rem);
        c.u8(0x20);
        c.u(T0);
        c.u8(0x20);
        c.u(T1);
        g(a);
        c.u8(0xa7, 0x10, 2, 0x1a);
        this.dynCost(1);
        this.watchedRange(2);
        return;
      }
    }
    throw new Error(`jit: opcode ${op.toString(16)} at ${pc.toString(16)}`);
  }
  tooLong(sh, pc, rem) {
    const c = this.c;
    c.u8(0x20);
    c.u(FUEL);
    c.u8(0x20);
    c.u(T1);
    c.u8(0x41, sh, 0x76, 0x48);
    this.trapIf(pc, rem);
  } // a copy or fill that costs more than what is left: the driver decides
  dynCost(sh) {
    const c = this.c;
    c.u8(0x20);
    c.u(FUEL);
    c.u8(0x20);
    c.u(T1);
    c.u8(0x41, sh, 0x76, 0x6b, 0x21);
    c.u(FUEL);
  }
  markRange() {
    // cards for T0 .. T0+T1 bytes
    const c = this.c;
    c.u8(0x20);
    c.u(T1);
    c.u8(0x04, VOID);
    c.u8(0x41);
    c.s(CARDS);
    c.u8(0x20);
    c.u(T0);
    c.u8(0x41, 12, 0x76, 0x6a, 0x41, 1);
    c.u8(0x20);
    c.u(T0);
    c.u8(0x20);
    c.u(T1);
    c.u8(0x6a, 0x41, 1, 0x6b, 0x41, 12, 0x76, 0x20);
    c.u(T0);
    c.u8(0x41, 12, 0x76, 0x6b, 0x41, 1, 0x6a, 0xfc, 0x0b, 0, 0x0b);
  }
}

// function index space of a unit: 0 miss-less placeholder imports first
// imports: 0 = unused("nop"), 1 = sys(i32,i64), 2 = fill(i32 dst,i32 n,i32 v)->i32, 3 = call(fp,fuel,id)->fuel
// Only bulk units import the function table: every importing instance costs the host memory in
// proportion to the table's size. Small units reach other functions through the shared trampoline (3).
const NIMP = 4;

// compile a set of entry pcs into one module; returns bytes. exports are named by index
// rec: with the rows of the Cloth; watch: noting whether a certain place outside the stack is written
export function compileUnit(m, pcs, direct = false, rec = false, watch = false) {
  const map = new Map();
  if (direct) pcs.forEach((p, i) => map.set(p, NIMP + i));
  const bodies = pcs.map(p => new Fn(m, p, map, direct, rec, watch).gen());
  const o = new Buf(65536);
  o.u8(0, 0x61, 0x73, 0x6d, 1, 0, 0, 0);
  const sec = (id, f) => {
    const s = new Buf(1024);
    f(s);
    o.u8(id);
    o.u(s.n);
    o.bytes(s);
  };
  sec(1, s => {
    s.u(4);
    s.u8(0x60, 2, I32, I32, 1, I32);
    s.u8(0x60, 2, I32, I64, 0);
    s.u8(0x60, 3, I32, I32, I32, 1, I32);
    s.u8(0x60, 0, 0);
  });
  sec(2, s => {
    s.u(direct ? 6 : 5);
    s.str('h');
    s.str('nop');
    s.u8(0, 3);
    s.str('h');
    s.str('sys');
    s.u8(0, 1);
    s.str('h');
    s.str('fill');
    s.u8(0, 2);
    s.str('h');
    s.str('call');
    s.u8(0, 2);
    s.str('h');
    s.str('mem');
    s.u8(2, 1);
    s.u(PAGES);
    s.u(PAGES);
    if (direct) {
      s.str('h');
      s.str('tab');
      s.u8(1, 0x70, 0);
      s.u(1);
    }
  });
  sec(3, s => {
    s.u(pcs.length);
    for (const _ of pcs) s.u8(0);
  });
  sec(7, s => {
    s.u(pcs.length);
    pcs.forEach((_, i) => {
      s.str(String(i));
      s.u8(0);
      s.u(NIMP + i);
    });
  });
  sec(10, s => {
    s.u(bodies.length);
    for (const b of bodies) {
      s.u(b.n);
      s.bytes(b);
    }
  });
  return o.out();
}

// the trampoline: call(fp, fuel, id) = table[id](fp, fuel)
export function hubModule() {
  const o = new Buf(256);
  o.u8(0, 0x61, 0x73, 0x6d, 1, 0, 0, 0);
  const sec = (id, f) => {
    const s = new Buf(128);
    f(s);
    o.u8(id);
    o.u(s.n);
    o.bytes(s);
  };
  sec(1, s => {
    s.u(2);
    s.u8(0x60, 2, I32, I32, 1, I32);
    s.u8(0x60, 3, I32, I32, I32, 1, I32);
  });
  sec(2, s => {
    s.u(1);
    s.str('h');
    s.str('tab');
    s.u8(1, 0x70, 0);
    s.u(1);
  });
  sec(3, s => {
    s.u(1);
    s.u8(1);
  });
  sec(7, s => {
    s.u(1);
    s.str('call');
    s.u8(0, 0);
  });
  sec(10, s => {
    s.u(1);
    s.u(11);
    s.u8(0, 0x20, 0, 0x20, 1, 0x20, 2, 0x11, 0, 0, 0x0b);
  });
  return o.out();
}

// a fast 32-bit fill, itself WebAssembly: (dst, n, v) -> 0, marks cards
export function fillModule() {
  const o = new Buf(512);
  o.u8(0, 0x61, 0x73, 0x6d, 1, 0, 0, 0);
  const sec = (id, f) => {
    const s = new Buf(256);
    f(s);
    o.u8(id);
    o.u(s.n);
    o.bytes(s);
  };
  sec(1, s => {
    s.u(1);
    s.u8(0x60, 3, I32, I32, I32, 1, I32);
  });
  sec(2, s => {
    s.u(1);
    s.str('h');
    s.str('mem');
    s.u8(2, 1);
    s.u(PAGES);
    s.u(PAGES);
  });
  sec(3, s => {
    s.u(1);
    s.u8(0);
  });
  sec(7, s => {
    s.u(1);
    s.str('fill');
    s.u8(0, 0);
  });
  sec(10, s => {
    const c = new Buf(256);
    c.u(2);
    c.u(1);
    c.u8(I32);
    c.u(1);
    c.u8(I64); // 3: end ptr, 4: v64
    c.u8(0x20, 1, 0x45, 0x04, VOID, 0x41, 0, 0x0f, 0x0b);
    c.u8(0x20, 0, 0x20, 1, 0x41, 2, 0x74, 0x6a, 0x21, 3);
    // cards
    c.u8(0x41);
    c.s(CARDS);
    c.u8(
      0x20,
      0,
      0x41,
      12,
      0x76,
      0x6a,
      0x41,
      1,
      0x20,
      3,
      0x41,
      1,
      0x6b,
      0x41,
      12,
      0x76,
      0x20,
      0,
      0x41,
      12,
      0x76,
      0x6b,
      0x41,
      1,
      0x6a,
      0xfc,
      0x0b,
      0,
    );
    c.u8(0x20, 2, 0xad, 0x20, 2, 0xad, 0x42, 32, 0x86, 0x84, 0x21, 4);
    c.u8(
      0x02,
      VOID,
      0x03,
      VOID,
      0x20,
      0,
      0x41,
      8,
      0x6a,
      0x20,
      3,
      0x4b,
      0x0d,
      1,
      0x20,
      0,
      0x20,
      4,
      0x37,
      0,
      0,
      0x20,
      0,
      0x41,
      8,
      0x6a,
      0x21,
      0,
      0x0c,
      0,
      0x0b,
      0x0b,
    );
    c.u8(0x20, 0, 0x20, 3, 0x49, 0x04, VOID, 0x20, 0, 0x20, 2, 0x36, 0, 0, 0x0b, 0x41, 0, 0x0b);
    s.u(1);
    s.u(c.n);
    s.bytes(c);
  });
  return o.out();
}
