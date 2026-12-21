// The microcode of the Loom: one pick (instruction) as a reversible circuit.
//
// The only operation is "if these bits are 1, flip that target". A target is a bit of the Loom, or one of a few
// services at the edge of memory. Every gate is its own inverse, so any stretch of gates run backwards undoes itself.
// Structure is added by IF / ELSE / FI on a bit, which the photon simply walks around.
//
// ops: Int32Array records [kind, c1, c2, t]   kind 0 gate (c = -1 unused), 1 IF c1, 2 ELSE c1, 3 FI c1
import { arithmetic } from './float.mjs';
export const GATE = 0,
  IF = 1,
  ELSE = 2,
  FI = 3,
  UNDO = 1000; // a service + UNDO is that service run backwards
export class Micro {
  constructor() {
    this.ops = [];
    this.names = [];
    this.groups = [];
    this.labels = [];
    this.subs = [];
    this.services = [];
  }
  bit(name) {
    this.names.push(name);
    this.groups.push({ name, from: this.names.length - 1, n: 1 });
    return this.names.length - 1;
  }
  bits(name, n) {
    const r = [];
    for (let i = 0; i < n; i++) {
      this.names.push(`${name}${i}`);
      r.push(this.names.length - 1);
    }
    this.groups.push({ name, from: r[0], n });
    return r;
  }
  service(name) {
    const id = 10000 + this.services.length;
    this.services.push(name);
    return id;
  }
  // A subroutine: a stretch of gates of its own, reached like a service through a column. It may use services, not other subroutines.
  routine(name, f) {
    const id = this.service(name),
      [ops, labels] = [this.ops, this.labels];
    this.ops = [];
    this.labels = [];
    f();
    this.subs.push({ name, id, ops: this.ops, labels: this.labels });
    this.ops = ops;
    this.labels = labels;
    return id;
  }
  gate(t, a = -1, b = -1) {
    this.ops.push([GATE, a, b, t]);
  }
  label(s) {
    this.labels.push([this.ops.length, s]);
  }
  if_(c, f, g) {
    this.ops.push([IF, c, 0, 0]);
    f();
    if (g) {
      this.ops.push([ELSE, c, 0, 0]);
      g();
    }
    this.ops.push([FI, c, 0, 0]);
  }
  // run f's gates backwards
  // (an IF with two halves keeps their order: each half is undone in its place)
  undo(from, to = this.ops.length) {
    this.ops.push(...this.reversed(this.ops.slice(from, to)));
  }
  reversed(s) {
    const items = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i][0] !== IF) {
        items.push([[GATE, s[i][1], s[i][2], this.backwards(s[i][3])]]);
        continue;
      }
      let depth = 0,
        els = -1,
        j = i;
      for (; ; j++) {
        const k = s[j][0];
        if (k === IF) depth++;
        else if (k === FI) {
          if (--depth === 0) break;
        } else if (k === ELSE && depth === 1) els = j;
      }
      items.push(
        els < 0
          ? [s[i], ...this.reversed(s.slice(i + 1, j)), s[j]]
          : [s[i], ...this.reversed(s.slice(i + 1, els)), s[els], ...this.reversed(s.slice(els + 1, j)), s[j]],
      );
      i = j;
    }
    return items.reverse().flat();
  }
  // a service undone is the same path of light run the other way
  backwards(t) {
    return t < 10000 ? t : t >= 10000 + UNDO ? t - UNDO : t + UNDO;
  }
  // compute with scratch, do something, uncompute
  within(f, g) {
    const a = this.ops.length;
    f();
    const b = this.ops.length;
    g();
    this.undo(a, b);
  }
  // ---- words (arrays of bits, least significant first)
  xor(a, b, c = -1) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) this.gate(b[i], a[i], c);
  } // b ^= a (if c)
  xorConst(v, b, c = -1) {
    v = BigInt(v);
    for (let i = 0; i < b.length; i++) if ((v >> BigInt(i)) & 1n) this.gate(b[i], c);
  }
  swap(a, b) {
    this.xor(a, b);
    this.xor(b, a);
    this.xor(a, b);
  }
  // Cuccaro's adder: b += a + carry; the carry ripples up on one spare bit and comes back down. Optional carry out.
  add(a, b, c0, out = -1) {
    const n = b.length,
      maj = (c, y, x) => {
        this.gate(y, x);
        this.gate(c, x);
        this.gate(x, c, y);
      },
      uma = (c, y, x) => {
        this.gate(x, c, y);
        this.gate(c, x);
        this.gate(y, c);
      };
    for (let i = 0; i < n; i++) maj(i ? a[i - 1] : c0, b[i], a[i]);
    if (out >= 0) this.gate(out, a[n - 1]);
    for (let i = n - 1; i >= 0; i--) uma(i ? a[i - 1] : c0, b[i], a[i]);
  }
  not(b) {
    for (const x of b) this.gate(x);
  }
  sub(a, b, c0) {
    this.not(b);
    this.add(a, b, c0);
    this.not(b);
  } // b -= a
  // out ^= (a < b), unsigned: the carry out of ~a + b
  less(a, b, c0, out) {
    this.within(
      () => {
        this.not(a);
        const n = a.length;
        for (let i = 0; i < n; i++) {
          const c = i ? a[i - 1] : c0;
          this.gate(b[i], a[i]);
          this.gate(c, a[i]);
          this.gate(a[i], c, b[i]);
        }
      },
      () => this.gate(out, a[a.length - 1]),
    );
  }
  // out ^= (all bits of b are zero); s: scratch bits
  zero(b, out, s) {
    if (b.length === 1) {
      this.gate(out);
      this.gate(out, b[0]);
      return;
    }
    this.within(
      () => {
        this.not(b);
        this.gate(s[0], b[0], b[1]);
        for (let i = 2; i < b.length; i++) this.gate(s[i - 1], s[i - 2], b[i]);
      },
      () => this.gate(out, s[b.length - 2]),
    );
  }
  finish() {
    // lay the subroutines behind the main circuit; resolve jumps: where to go when an IF fails, when a THEN part ends, and the same backwards
    this.main = this.ops.length;
    for (const x of this.subs) {
      x.from = this.ops.length;
      for (const [at, l] of x.labels) this.labels.push([at + x.from, l]);
      for (const o of x.ops) this.ops.push(o);
      x.to = this.ops.length;
      x.ops = null;
    }
    const n = this.ops.length,
      j = new Int32Array(n),
      back = new Int32Array(n),
      st = [];
    this.ops.forEach(([k], i) => {
      if (k === IF) st.push([i]);
      else if (k === ELSE) st[st.length - 1].push(i);
      else if (k === FI) {
        const [a, e] = st.pop();
        if (e === undefined) {
          j[a] = i;
          back[i] = a;
        } else {
          j[a] = e;
          j[e] = i;
          back[i] = e;
          back[e] = a;
        }
      }
    });
    this.jump = j;
    this.back = back;
    this.code = new Int32Array(this.ops.flat());
    return this;
  }
}

export const OPS = {
  HALT: 0,
  MOV: 1,
  LDI: 2,
  LDW: 3,
  LDC: 4,
  LEA: 5,
  ADD: 0x10,
  SUB: 0x11,
  MUL: 0x12,
  DIV: 0x13,
  REM: 0x14,
  AND: 0x15,
  OR: 0x16,
  XOR: 0x17,
  SHL: 0x18,
  SHR: 0x19,
  SAR: 0x1a,
  MULHU: 0x1b,
  EQ: 0x1c,
  NE: 0x1d,
  LT: 0x1e,
  LE: 0x1f,
  LTU: 0x20,
  ADDI: 0x28,
  MULI: 0x29,
  ANDI: 0x2a,
  SHLI: 0x2b,
  SHRI: 0x2c,
  SARI: 0x2d,
  EQI: 0x2e,
  NEI: 0x2f,
  LTI: 0x30,
  LEI: 0x31,
  GTI: 0x32,
  GEI: 0x33,
  NEG: 0x38,
  NOT: 0x39,
  ISZ: 0x3a,
  CLZ: 0x3b,
  CTZ: 0x3c,
  POPC: 0x3d,
  FADD: 0x40,
  FSUB: 0x41,
  FMUL: 0x42,
  FDIV: 0x43,
  FEQ: 0x44,
  FLT: 0x45,
  FLE: 0x46,
  FMIN: 0x47,
  FMAX: 0x48,
  FNEG: 0x50,
  FABS: 0x51,
  FSQRT: 0x52,
  FFLOOR: 0x53,
  FCEIL: 0x54,
  FTRUNC: 0x55,
  FNEAR: 0x56,
  I2F: 0x57,
  F2I: 0x58,
  LD8: 0x60,
  LD16: 0x61,
  LD32: 0x62,
  LD32S: 0x63,
  LD: 0x64,
  ST8: 0x65,
  ST16: 0x66,
  ST32: 0x67,
  ST: 0x68,
  LDX8: 0x69,
  LDX32: 0x6a,
  LDX: 0x6b,
  STX8: 0x6c,
  STX32: 0x6d,
  STX: 0x6e,
  AGET: 0x70,
  ASET: 0x71,
  BGET: 0x72,
  BSET: 0x73,
  LEN: 0x74,
  TAG: 0x75,
  NEW: 0x76,
  JMP: 0x80,
  JZ: 0x81,
  JNZ: 0x82,
  SWITCH: 0x87,
  CALL: 0x88,
  CALLC: 0x89,
  RET: 0x8a,
  TRY: 0x8b,
  ENDTRY: 0x8c,
  THROW: 0x8d,
  SYS: 0x90,
  COPY: 0x91,
  FILL32: 0x92,
};

// How the tree of forks is walked, from its root down: what decides at each fork. Memory hangs on the left of the first fork, the Cloth
// on the right. ['c', v] a constant; ['g', k] bit k of the byte address; ['t', k] bit k of the pick number; ['i', k] bit k of the
// place within a byte, counted from the left; ['k', k] bit k of the column in a row of the Cloth.
export const MEMORY = [['c', 0]],
  CLOTH = [['c', 1]];
for (let h = 31; h > 0; h--) {
  const i = (h - 1) >> 1;
  MEMORY.push(
    h & 1
      ? i < 3
        ? ['i', i]
        : i === 3
          ? ['g', 2]
          : i < 15
            ? ['g', i - 1]
            : ['g', 26]
      : i < 2
        ? ['g', i]
        : i < 14
          ? ['g', i + 12]
          : ['g', 27],
  );
}
for (let b = 27; b >= 0; b--) CLOTH.push(['t', 20 + b]);
for (let h = 28; h > 0; h--) {
  const i = (h - 1) >> 1;
  CLOTH.push(h & 1 ? (i < 3 ? ['i', i] : i < 6 ? ['k', i + 2] : ['t', i + 6]) : i < 2 ? ['k', i + 3] : ['t', i - 2]);
}
const C0 = -1,
  C1 = -2,
  constant = (v, n = 32) => Array.from({ length: n }, (_, i) => (Math.floor(v / 2 ** i) % 2 ? C1 : C0));
const HP = 0x80,
  HL = 0x88,
  HANDLER = 0x90,
  VEC_GC = 0x48,
  VEC_TRAP = 0x50,
  GUARD = 0x02f0,
  TRAP_STACK = 0x02f80000,
  GC_STACK = 0x02fc0000;
// A row of the Cloth, 256 bits: old PC, old FP, instruction, old phase (28 bits) and how much was written (4 bits), address, nothing, old value (64 bits)
export const ROW = { PC: 0, FP: 32, IR: 64, PH: 96, FLAGS: 124, W: 128, OLD: 192 };

// Build the circuit of one pick for the instructions named in `only` (all woven ones by default).
//
// Long instructions take several picks; the phase register PH says how far they have come. An odd phase means the machine is calling
// for help (1: the collector; 3, 5: the trap handler), which also takes one pick per word written.
export function weavePick(only = Object.keys(OPS)) {
  const u = new Micro(),
    PC = u.bits('PC', 32),
    FP = u.bits('FP', 32),
    PH = u.bits('PH', 28),
    T = u.bits('T', 48),
    IR = u.bits('IR', 32),
    A = u.bits('A', 64),
    B = u.bits('B', 64),
    D = u.bits('D', 64),
    R = u.bits('R', 64),
    W = u.bits('W', 32),
    NPC = u.bits('NPC', 32),
    NFP = u.bits('NFP', 32),
    NPH = u.bits('NPH', 28),
    S = u.bits('S', 64),
    X = u.bits('X', 64),
    Y = u.bits('Y', 64),
    Z = u.bits('Z', 64),
    zero = u.bits('zero', 48),
    cy = u.bit('carry'),
    MAR = u.bits('MAR', 32),
    MDR = u.bits('MDR', 64),
    f = u.bits('f', 4),
    wf = u.bit('write'),
    w8 = u.bit('w8'),
    w16 = u.bit('w16'),
    w32 = u.bit('w32'),
    q = u.bit('q'),
    m = u.bit('m'),
    v = u.bit('v');
  // PUSH: wake the next fork and point it left (q = 0) or right (1). READ: m, which must be 0, becomes the bit at the end of the path.
  // WRITE: if m, turn that bit over; v must tell what it was.
  const PUSH = u.service('PUSH'),
    READ = u.service('READ'),
    WRITE = u.service('WRITE'),
    POP = PUSH + UNDO,
    UNREAD = READ + UNDO;
  Object.assign(u, {
    MAR,
    MDR,
    PC,
    FP,
    PH,
    T,
    IR,
    A,
    B,
    D,
    R,
    W,
    NPC,
    NFP,
    NPH,
    S,
    cy,
    f,
    wf,
    q,
    m,
    v,
    PUSH,
    READ,
    WRITE,
  });
  const op = IR.slice(0, 8),
    fd = IR.slice(8, 16),
    fa = IR.slice(16, 24),
    fb = IR.slice(24, 32),
    sext = (x, n) => [...x, ...Array(n - x.length).fill(x[x.length - 1])],
    lo = w => w.slice(0, 32),
    hi = w => w.slice(32, 64),
    S32 = lo(S);
  const load1 = b => {
      if (b === C1) u.gate(q);
      else if (b >= 0) u.gate(q, b);
    },
    push = b => {
      load1(b);
      u.gate(PUSH);
      load1(b);
    },
    pop = b => {
      load1(b);
      u.gate(POP);
      load1(b);
    };
  // Visit n bits (8 .. 64, aligned) of memory at the byte address held in G: f(i) runs while the path leads to bit i.
  const visit = (G, n, g) => {
    const lg = Math.log2(n) - 3,
      go = (k, i) => {
        if (k === MEMORY.length) {
          g(i);
          return;
        }
        const [c, b] = MEMORY[k],
          one = (dir, j) => {
            push(dir);
            go(k + 1, j);
            pop(dir);
          };
        if (c === 'c') one(b ? C1 : C0, i);
        else if (c === 'g' && b >= lg) one(G[b], i);
        else for (const x of [0, 1]) one((c === 'i' ? 1 - x : x) ? C1 : C0, i | (x << (c === 'i' ? b : b + 3)));
      };
    go(0, 0);
  };
  // The same for the row of the Cloth numbered T: g(c) for every column c in `cols`.
  const visitRow = (cols, g) => {
    const go = (k, c, known) => {
      if (!cols.some(x => (x & known) === c)) return;
      if (k === CLOTH.length) {
        g(c);
        return;
      }
      const [s, b] = CLOTH[k],
        one = (dir, j, kn) => {
          push(dir);
          go(k + 1, j, kn);
          pop(dir);
        };
      if (s === 'c') one(b ? C1 : C0, c, known);
      else if (s === 't') one(T[b], c, known);
      else
        for (const x of [0, 1])
          if (cols.some(y => (y & (known | (1 << b))) === (c | (x << b))))
            one((s === 'i' ? 1 - x : x) ? C1 : C0, c | (x << b), known | (1 << b));
    };
    go(0, 0, 0);
  };
  // The memory unit. LOAD: MDR ^= the n bits at MAR. SWAP: they change places with the low n bits of MDR.
  const exchange = r => {
    u.gate(READ);
    u.gate(m, r);
    u.gate(r, m);
    u.gate(v, r);
    u.gate(WRITE);
    u.gate(v, r);
    u.gate(m, r);
    u.gate(UNREAD);
  }; // m = old; m = old ^ new; r = old; memory = new; m = new; m = 0
  const LOAD = {},
    SWAP = {};
  for (const n of [8, 16, 32, 64]) {
    LOAD[n] = u.routine(`load ${n}`, () => {
      u.label(`memory: load ${n} bits`);
      visit(MAR, n, i => {
        u.gate(READ);
        u.gate(MDR[i], m);
        u.gate(UNREAD);
      });
    });
    SWAP[n] = u.routine(`swap ${n}`, () => {
      u.label(`memory: exchange ${n} bits`);
      visit(MAR, n, i => exchange(MDR[i]));
    });
  }
  const move = (P, V) => {
      u.xor(P, V);
      u.xor(V, P);
    },
    toMAR = G =>
      G.forEach((b, i) => {
        if (b === C1) u.gate(MAR[i]);
        else if (b >= 0) u.gate(MAR[i], b);
      }); // move: V, being clear, takes over P's bits
  const load = (G, n, V) =>
    u.within(
      () => toMAR(G),
      () => {
        u.gate(LOAD[n]);
        move(MDR.slice(0, n), V.slice(0, n));
      },
    ); // V, being clear, becomes the n bits at address G
  const store = (n, V) => {
    move(V.slice(0, n), MDR.slice(0, n));
    u.gate(SWAP[n]);
    move(MDR.slice(0, n), V.slice(0, n));
  }; // V and the n bits at MAR change places
  const addConst = (k, V) =>
      u.within(
        () => u.xorConst(k, S.slice(0, V.length)),
        () => u.add(S.slice(0, V.length), V, cy),
      ),
    addTo = (P, V) => u.add(P.slice(0, V.length), V, cy);
  const put = (V, P, k = 0) => {
    u.xor(P.slice(0, V.length), V);
    if (k) addConst(k, V);
  }; // V ^= P + k, V being clear
  // V ^= FP + 8 * slot + k
  const slotAddr = (fld, V, k = 0) => {
    const s = S32,
      pad = hi(S);
    u.within(
      () => {
        for (let i = 0; i < 8; i++) u.gate(s[i + 3], fld[i]);
        u.xor(FP, pad);
        u.add(s, pad, cy);
        if (k) {
          for (let i = 0; i < 8; i++) u.gate(s[i + 3], fld[i]);
          u.xorConst(k, s);
          u.add(s, pad, cy);
          u.xorConst(k, s);
          for (let i = 0; i < 8; i++) u.gate(s[i + 3], fld[i]);
        }
      },
      () => u.xor(pad, V),
    );
  };

  // ---- 1. fetch the instruction
  u.label('fetch');
  load(PC, 32, IR);
  // ---- 2. operands
  const opAt = u.ops.length;
  for (const [l, fld, V] of [
    ['operand a', fa, A],
    ['operand b', fb, B],
    ['operand d', fd, D],
  ]) {
    u.label(l);
    u.within(
      () => slotAddr(fld, lo(X)),
      () => load(lo(X), 64, V),
    );
  }
  const opEnd = u.ops.length;
  // ---- 3. execute: fill R (result), W (where), wf (whether), NPC, NFP, NPH
  const next4 = k => {
      u.xor(PC, NPC);
      addConst(k, NPC);
    },
    stay = () => u.xor(FP, NFP),
    again = p => {
      u.xor(PC, NPC);
      stay();
      u.xorConst(p, NPH);
    },
    toSlot = () => {
      u.gate(wf);
      slotAddr(fd, W);
    },
    done = (k = 4) => {
      next4(k);
      stay();
    },
    toCell = c => {
      u.gate(wf);
      u.xorConst(c, W);
    };
  const imm8 = sext(fb, 64),
    imm16 = sext(IR.slice(16, 32), 64),
    imm24 = sext(IR.slice(8, 32), 32);
  const trap = code => {
    toCell(TRAP_STACK + 16);
    u.xorConst(code, R);
    again(3);
  };
  const cmp = (P, Q, kind) => {
    // f0 = result of comparing P with Q (64 bits)
    if (kind === 'eq' || kind === 'ne') {
      u.within(
        () => u.xor(P, Q),
        () => u.zero(Q, f[0], R),
      );
      if (kind === 'ne') u.gate(f[0]);
      return;
    } // R is still clean and serves as scratch
    const signed = kind !== 'ltu',
      sg = () => {
        if (signed) {
          u.gate(P[63]);
          u.gate(Q[63]);
        }
      };
    sg();
    if (kind === 'lt' || kind === 'ltu') u.less(P, Q, cy, f[0]);
    else if (kind === 'le') {
      u.less(Q, P, cy, f[0]);
      u.gate(f[0]);
    } else if (kind === 'gt') u.less(Q, P, cy, f[0]);
    else {
      u.less(P, Q, cy, f[0]);
      u.gate(f[0]);
    }
    sg();
  };
  const compare = (P, Q, kind) => {
    u.within(
      () => cmp(P, Q, kind),
      () => u.gate(W[0], f[0]),
    );
    u.gate(R[0], W[0]);
    u.gate(W[0], R[0]);
    toSlot();
    done();
  }; // the answer waits in W while R is scratch
  // R ^= A shifted by the 6 bits of k; five stages of conditional moves into scratch, the sixth into R, then the stages are undone
  const shift = (k, dir, fill) => {
    const words = [S, [...NPC, ...NFP], X, Y, Z],
      st = u.ops.length;
    let P = A;
    const stage = (V, s) => {
      for (let i = 0; i < 64; i++) {
        const j = dir === 'l' ? i - (1 << s) : i + (1 << s),
          src = j >= 0 && j < 64 ? P[j] : fill === 'sign' ? A[63] : -1;
        if (src >= 0) u.gate(V[i], k[s], src);
      }
      u.gate(k[s]);
      for (let i = 0; i < 64; i++) u.gate(V[i], k[s], P[i]);
      u.gate(k[s]);
    };
    for (let s = 0; s < 5; s++) {
      stage(words[s], s);
      P = words[s];
    }
    const end = u.ops.length;
    stage(R, 5);
    u.undo(st, end);
  };
  // W = low 32 bits of A + scaled offset
  const width = { 8: w8, 16: w16, 32: w32 },
    memAddr = (scale, idx) => {
      const sh = Math.log2(scale);
      u.within(
        () => {
          if (idx) for (let i = 0; i + sh < 32; i++) u.gate(S[i + sh], B[i]);
          else for (let i = 0; i < 8; i++) u.gate(S[i + sh], fb[i]);
        },
        () => {
          u.xor(lo(A), W);
          u.add(S32, W, cy);
        },
      );
    };
  const from = (address, n, V) => u.within(address, () => load(W, n, V)); // V ^= n bits at the address that `address` leaves in W
  const loadOp = (n, scale, idx, signed) => {
    from(() => memAddr(scale, idx), n, R);
    if (signed) for (let i = 32; i < 64; i++) u.gate(R[i], R[31]);
    toSlot();
    done();
  };
  const storeOp = (n, scale, idx) => {
    u.gate(wf);
    if (n < 64) u.gate(width[n]);
    memAddr(scale, idx);
    u.xor(D.slice(0, n), R);
    done();
  };
  const jumpBy = imm => {
    next4(4);
    stay();
    u.within(
      () => {
        for (let i = 0; i + 2 < 32; i++) u.gate(S[i + 2], imm[i]);
      },
      () => u.add(S32, NPC, cy),
    );
  };
  const literal = (k, V) =>
    u.within(
      () => put(lo(Y), PC, k),
      () => load(lo(Y), 32, V),
    ); // the word k bytes after the instruction
  const place = (k, sh) => {
    put(W, A, k);
    if (sh !== null)
      u.within(
        () => {
          for (let i = 0; i + sh < 32; i++) u.gate(S[i + sh], B[i]);
        },
        () => u.add(S32, W, cy),
      );
  }; // W = A + k + (B << sh)
  // element access: the length sits in the upper half of the header; beyond it lies a trap
  const element = g =>
    u.within(
      () => {
        u.within(
          () => put(lo(Y), A, 4),
          () => load(lo(Y), 32, lo(X)),
        );
        u.less(B, X, cy, f[1]);
      },
      () => u.if_(f[1], g, () => trap(1)),
    );
  // a call: the link word goes to slot k of this frame, which becomes slot 0 of the next one; no frame may begin in the guard zone
  const call = (k, target) =>
    u.within(
      () => {
        slotAddr(fd, lo(Z));
        u.within(
          () => u.xorConst(GUARD, Z.slice(16, 32)),
          () => u.zero(Z.slice(16, 32), f[1], S),
        );
      },
      () =>
        u.if_(
          f[1],
          () => trap(3),
          () => {
            target();
            toSlot();
            put(lo(R), PC, k);
            u.xor(fd, hi(R));
            u.xor(lo(Z), NFP);
          },
        ),
    );
  const farCall = (stack, cell, k) => {
    load(constant(cell), 32, NPC);
    toCell(stack);
    put(lo(R), PC, k);
    u.within(
      () => {
        u.xorConst(stack, S32);
        u.sub(FP, S32, cy);
      },
      () => {
        for (let i = 3; i < 32; i++) u.gate(R[29 + i], S[i]);
      },
    );
    u.xorConst(stack, NFP);
  };
  // R = the number of 0 bits below the lowest 1 bit of P
  const count = (P, V) => {
    for (const b of P)
      u.within(
        () => u.gate(S[0], b),
        () => u.add(S.slice(0, 7), V.slice(0, 7), cy),
      );
  };
  const trailing = P => {
    u.within(
      () => {
        u.xor(P, X);
        u.within(
          () => u.not(Y),
          () => u.add(Y, X, cy),
        );
        /* X = P - 1 */ u.not(P);
        for (let i = 0; i < 64; i++) u.gate(Z[i], P[i], X[i]);
        u.not(P);
      },
      () => count(Z, R),
    );
    toSlot();
    done();
  };
  const bytes = (n, step, back, g) => {
    for (let k = 0; k < n; k++) {
      g(k);
      step();
    }
    back();
  };
  const body = {
    HALT: () => again(0), // waiting: the same place again. (A reversible machine cannot simply stop: even waiting weaves a row.)
    MOV: () => {
      u.xor(A, R);
      toSlot();
      done();
    },
    LDI: () => {
      u.xor(imm16, R);
      toSlot();
      done();
    },
    LEA: () => {
      slotAddr(fb, lo(R));
      toSlot();
      done();
    },
    ADD: () => {
      u.xor(A, R);
      addTo(B, R);
      toSlot();
      done();
    },
    SUB: () => {
      u.xor(A, R);
      u.sub(B, R, cy);
      toSlot();
      done();
    },
    ADDI: () => {
      u.xor(A, R);
      u.within(
        () => u.xor(imm8, S),
        () => u.add(S, R, cy),
      );
      toSlot();
      done();
    },
    AND: () => {
      for (let i = 0; i < 64; i++) u.gate(R[i], A[i], B[i]);
      toSlot();
      done();
    },
    OR: () => {
      for (let i = 0; i < 64; i++) {
        u.gate(R[i], A[i], B[i]);
        u.gate(R[i], A[i]);
        u.gate(R[i], B[i]);
      }
      toSlot();
      done();
    },
    XOR: () => {
      u.xor(A, R);
      u.xor(B, R);
      toSlot();
      done();
    },
    ANDI: () => {
      for (let i = 0; i < 64; i++) u.gate(R[i], A[i], imm8[i]);
      toSlot();
      done();
    },
    NEG: () => {
      u.sub(A, R, cy);
      toSlot();
      done();
    },
    NOT: () => {
      u.xor(A, R);
      u.not(R);
      toSlot();
      done();
    },
    FNEG: () => {
      u.xor(A, R);
      u.gate(R[63]);
      toSlot();
      done();
    },
    FABS: () => {
      u.xor(A.slice(0, 63), R);
      toSlot();
      done();
    },
    ISZ: () => {
      u.zero(A, W[0], R);
      u.gate(R[0], W[0]);
      u.gate(W[0], R[0]);
      toSlot();
      done();
    },
    POPC: () => {
      count(A, R);
      toSlot();
      done();
    },
    CTZ: () => trailing(A),
    CLZ: () => trailing(A.slice().reverse()),
    SHL: () => {
      shift(B, 'l');
      toSlot();
      done();
    },
    SHR: () => {
      shift(B, 'r');
      toSlot();
      done();
    },
    SAR: () => {
      shift(B, 'r', 'sign');
      toSlot();
      done();
    },
    SHLI: () => {
      shift(fb, 'l');
      toSlot();
      done();
    },
    SHRI: () => {
      shift(fb, 'r');
      toSlot();
      done();
    },
    SARI: () => {
      shift(fb, 'r', 'sign');
      toSlot();
      done();
    },
    EQ: () => compare(A, B, 'eq'),
    NE: () => compare(A, B, 'ne'),
    LT: () => compare(A, B, 'lt'),
    LE: () => compare(A, B, 'le'),
    LTU: () => compare(A, B, 'ltu'),
    LD8: () => loadOp(8, 1),
    LD16: () => loadOp(16, 2),
    LD32: () => loadOp(32, 4),
    LD32S: () => loadOp(32, 4, false, true),
    LD: () => loadOp(64, 8),
    LDX8: () => loadOp(8, 1, true),
    LDX32: () => loadOp(32, 4, true),
    LDX: () => loadOp(64, 8, true),
    ST8: () => storeOp(8, 1),
    ST16: () => storeOp(16, 2),
    ST32: () => storeOp(32, 4),
    ST: () => storeOp(64, 8),
    STX8: () => storeOp(8, 1, true),
    STX32: () => storeOp(32, 4, true),
    STX: () => storeOp(64, 8, true),
    JMP: () => jumpBy(imm24),
    JZ: () =>
      u.within(
        () => u.zero(D, f[0], R),
        () =>
          u.if_(
            f[0],
            () => jumpBy(sext(IR.slice(16, 32), 32)),
            () => done(),
          ),
      ),
    JNZ: () =>
      u.within(
        () => u.zero(D, f[0], R),
        () =>
          u.if_(
            f[0],
            () => done(),
            () => jumpBy(sext(IR.slice(16, 32), 32)),
          ),
      ),
    SYS: () => done(),
    // literals that follow the instruction
    LDW: () => {
      literal(4, lo(R));
      for (let i = 32; i < 64; i++) u.gate(R[i], R[31]);
      toSlot();
      done(8);
    },
    LDC: () => {
      literal(4, lo(R));
      literal(8, hi(R));
      toSlot();
      done(12);
    },
    LEN: () => {
      from(() => place(4, null), 32, R);
      toSlot();
      done();
    },
    TAG: () => {
      const h = A.slice(48);
      u.within(
        () => {
          u.xorConst(0x7eed, h);
          u.zero(h, f[1], S);
          u.xorConst(0x7eed, h);
        },
        () =>
          u.if_(
            f[1],
            () => from(() => u.xor(lo(A), W), 8, R),
            () => u.xor(A, R),
          ),
      );
      toSlot();
      done();
    },
    AGET: () =>
      element(() => {
        from(() => place(8, 3), 64, R);
        toSlot();
        done();
      }),
    BGET: () =>
      element(() => {
        from(() => place(8, 0), 8, R);
        toSlot();
        done();
      }),
    ASET: () =>
      element(() => {
        u.gate(wf);
        place(8, 3);
        u.xor(D, R);
        done();
      }),
    BSET: () =>
      element(() => {
        u.gate(wf);
        u.gate(w8);
        place(8, 0);
        u.xor(D.slice(0, 8), R);
        done();
      }),
    // frames
    CALL: () => call(8, () => literal(4, NPC)),
    CALLC: () => call(4, () => from(() => place(8, null), 32, NPC)),
    RET: () => {
      u.gate(wf);
      u.within(
        () => load(FP, 64, X),
        () => {
          u.xor(lo(X), NPC);
          u.xor(FP, NFP);
          u.within(
            () => {
              for (let i = 0; i + 3 < 32; i++) u.gate(S[i + 3], X[32 + i]);
            },
            () => u.sub(S32, NFP, cy),
          );
        },
      );
      u.xor(FP, W);
      u.xor(A, R);
    },
    ENDTRY: () => {
      toCell(HANDLER);
      u.xor(D, R);
      done();
    },
    SWITCH: () => {
      const n = [...IR.slice(16, 32), ...zero],
        t = lo(X),
        V = lo(Y); // table entries are words after the instruction
      u.within(
        () => u.less(D, n, cy, f[1]),
        () => {
          next4(4);
          stay();
          u.within(
            () => {
              for (let i = 0; i < 16; i++) u.gate(S[i + 2], IR[16 + i]);
            },
            () => u.add(S32, NPC, cy),
          );
          u.if_(f[1], () =>
            u.within(
              () => {
                u.within(
                  () => {
                    put(V, PC, 4);
                    u.within(
                      () => {
                        for (let i = 0; i + 2 < 32; i++) u.gate(S[i + 2], D[i]);
                      },
                      () => u.add(S32, V, cy),
                    );
                  },
                  () => load(V, 32, t),
                );
              },
              () =>
                u.within(
                  () => {
                    for (let i = 0; i + 2 < 32; i++) u.gate(S[i + 2], t[i]);
                  },
                  () => u.add(S32, NPC, cy),
                ),
            ),
          );
        },
      );
    },
    // ---- instructions of several picks
    NEW: () => {
      const size = () => {
          for (let i = 0; i < 8; i++) u.gate(S[i + 3], fb[i]);
          u.xorConst(8, hi(S));
          u.add(hi(S), S32, cy);
          u.xorConst(8, hi(S));
        },
        P = lo(X),
        Q = lo(Y),
        E = lo(Z); // S = 8 * (n + 1)
      u.within(
        () => load(constant(HP), 32, P),
        () => {
          const object = V => {
            u.xor(P, V);
            u.within(size, () => u.sub(S32, V, cy));
          }; // HP has moved on; the object lies before it
          u.if_(
            PH[2],
            () => {
              toSlot();
              object(lo(R));
              u.xorConst(0x7eed, R.slice(48));
              done();
            },
            () =>
              u.if_(
                PH[1],
                () => {
                  u.gate(wf);
                  object(W);
                  u.xor(fa, R);
                  u.xor(fb, hi(R));
                  again(4);
                },
                () =>
                  u.within(
                    () => {
                      load(constant(HL), 32, E);
                      u.xor(P, Q);
                      u.within(size, () => u.add(S32, Q, cy));
                      u.less(E, Q, cy, f[1]);
                    },
                    () =>
                      u.if_(
                        f[1],
                        () => {
                          toCell(GC_STACK + 16);
                          u.within(size, () => u.xor(S32, R));
                          again(1);
                        },
                        () => {
                          toCell(HP);
                          u.xor(Q, R);
                          again(2);
                        },
                      ),
                  ),
              ),
          );
        },
      );
    },
    TRY: () =>
      u.if_(
        PH[2],
        () => {
          toCell(HANDLER);
          slotAddr(fd, lo(R));
          done();
        },
        () =>
          u.if_(
            PH[1],
            () => {
              u.gate(wf);
              slotAddr(fd, W, 8);
              u.xor(FP, R);
              put(hi(R), PC, 4);
              u.within(
                () => {
                  for (let i = 0; i + 2 < 32; i++) u.gate(S[i + 2], sext(IR.slice(16, 32), 32)[i]);
                },
                () => u.add(S32, hi(R), cy),
              );
              again(4);
            },
            () => {
              toSlot();
              load(constant(HANDLER), 64, R);
              again(2);
            },
          ),
      ),
    THROW: () =>
      u.within(
        () => u.zero(PH, f[1], S),
        () =>
          u.if_(
            f[1],
            () => {
              u.within(
                () => load(constant(HANDLER), 32, lo(X)),
                () => {
                  toCell(HANDLER);
                  load(lo(X), 64, R);
                  u.xor(PC, NPC);
                  stay();
                  u.xor(X.slice(0, 28), NPH);
                },
              );
            },
            () => {
              u.within(
                () => {
                  put(lo(Y), [...PH, ...zero], 8);
                  load(lo(Y), 64, X);
                },
                () => {
                  u.xor(lo(X), NFP);
                  u.xor(hi(X), NPC);
                },
              );
              u.gate(wf);
              u.xor(PH, W);
              u.xor(A, R);
            },
          ),
      ),
    // one word at a time, from whichever end is safe; the last pick moves the odd bytes
    COPY: () => {
      const back = f[0],
        last = f[1],
        idle = f[2],
        i = PH.slice(1),
        n = lo(B),
        O = lo(X),
        src = lo(Y),
        dst = hi(Y),
        take = Z.slice(0, 8),
        t = Z.slice(8, 40);
      u.within(
        () => {
          u.less(lo(A), lo(D), cy, back);
          u.within(
            () => u.xor(i, n.slice(3)),
            () => u.zero(n.slice(3), last, t),
          );
          u.within(
            () => u.zero(n.slice(0, 3), f[3], t),
            () => u.gate(idle, last, f[3]),
          );
          const at8 = (V, dn) =>
            u.within(
              () => {
                for (let k = 0; k < 27; k++) u.gate(S[k + 3], i[k]);
              },
              () => (dn ? u.sub(S32, V, cy) : u.xor(S32, V)),
            );
          u.if_(
            back,
            () =>
              u.if_(
                last,
                () => {},
                () => {
                  u.xor(n, O);
                  at8(O, true);
                  addConst(2 ** 32 - 8, O);
                },
              ),
            () => at8(O, false),
          );
          u.xor(lo(A), src);
          addTo(O, src);
          u.xor(lo(D), dst);
          addTo(O, dst);
          // take[k]: byte k comes from the source (all of them, or in the last pick the first n mod 8)
          u.gate(last);
          for (const b of take) u.gate(b, last);
          u.gate(last);
          for (let r = 1; r < 8; r++)
            u.within(
              () => {
                for (let k = 0; k < 3; k++) if (!((r >> k) & 1)) u.gate(n[k]);
                u.gate(t[0], n[0], n[1]);
                u.gate(t[1], t[0], n[2]);
                u.gate(t[2], t[1], last);
              },
              () => {
                for (let k = 0; k < r; k++) u.gate(take[k], t[2]);
              },
            );
        },
        () => {
          u.if_(
            idle,
            () => {},
            () => {
              const step = () => {
                addConst(1, src);
                addConst(1, dst);
              };
              bytes(
                8,
                step,
                () => {
                  addConst(2 ** 32 - 8, src);
                  addConst(2 ** 32 - 8, dst);
                },
                k => {
                  const r = R.slice(8 * k, 8 * k + 8);
                  u.if_(
                    take[k],
                    () => load(src, 8, r),
                    () => load(dst, 8, r),
                  );
                },
              );
              u.gate(wf);
              u.gate(w8);
              u.gate(w16);
              u.xor(dst, W);
            },
          );
          u.if_(
            last,
            () => done(),
            () => {
              again(0);
              u.xor(PH, NPH);
              addConst(2, NPH);
            },
          );
        },
      );
    },
    FILL32: () => {
      const last = f[1],
        i = PH.slice(1),
        n = lo(B),
        t = lo(Z),
        here = () => {
          u.xor(lo(D), W);
          u.within(
            () => {
              for (let k = 0; k < 27; k++) u.gate(S[k + 3], i[k]);
            },
            () => u.add(S32, W, cy),
          );
        };
      u.within(
        () =>
          u.within(
            () => u.xor(i, n.slice(1)),
            () => u.zero(n.slice(1), last, t),
          ),
        () =>
          u.if_(
            last,
            () => {
              u.if_(n[0], () => {
                u.gate(wf);
                u.gate(w32);
                here();
                u.xor(lo(A), R);
              });
              done();
            },
            () => {
              u.gate(wf);
              u.gate(w8);
              u.gate(w16);
              here();
              u.xor(lo(A), R);
              u.xor(lo(A), hi(R));
              again(0);
              u.xor(PH, NPH);
              addConst(2, NPH);
            },
          ),
      );
    },
  };
  // the immediate comparisons keep their constant in scratch
  for (const [k, kind] of [
    ['EQI', 'eq'],
    ['NEI', 'ne'],
    ['LTI', 'lt'],
    ['LEI', 'le'],
    ['GTI', 'gt'],
    ['GEI', 'ge'],
  ])
    body[k] = () =>
      u.within(
        () => u.xor(imm8, X),
        () => compare(A, X, kind),
      );
  // ---- the arithmetic families, each one circuit for several instructions, woven only if one of them is wanted
  const inFamily = [
      'MUL',
      'MULI',
      'MULHU',
      'DIV',
      'REM',
      'FADD',
      'FSUB',
      'FMUL',
      'FDIV',
      'FEQ',
      'FLT',
      'FLE',
      'FMIN',
      'FMAX',
      'FSQRT',
      'FFLOOR',
      'FCEIL',
      'FTRUNC',
      'FNEAR',
      'I2F',
      'F2I',
    ],
    M = only.some(k => inFamily.includes(k))
      ? arithmetic({ u, op, imm8, A, B, R, X, Y, Z, S, NPC, NFP, cy, zero, toSlot, done, trap })
      : { families: {}, flags: [] };
  const families = Object.entries(M.families)
      .map(([name, [ops, f]], i) => ({ name, ops: ops.filter(k => only.includes(k)), f, flag: M.flags[i] }))
      .filter(F => F.ops.length),
    drawn = families.flatMap(F => F.ops);
  u.families = families;
  const list = only.filter(k => body[k]).sort((a, b) => OPS[a] - OPS[b]);
  u.woven = [...list, ...drawn].sort((a, b) => OPS[a] - OPS[b]);
  u.missing = only.filter(k => !body[k] && !drawn.includes(k));
  const tree = (l, h, b) => {
    const ks = list.filter(k => OPS[k] >= l && OPS[k] < h);
    if (!ks.length) return;
    if (b < 0) {
      u.label(ks[0]);
      body[ks[0]]();
      u.label('end of ' + ks[0]);
      return;
    }
    const mid = l + (1 << b),
      low = ks.some(k => OPS[k] < mid),
      high = ks.some(k => OPS[k] >= mid);
    if (high && low)
      u.if_(
        op[b],
        () => tree(mid, h, b - 1),
        () => tree(l, mid, b - 1),
      );
    else if (high) u.if_(op[b], () => tree(mid, h, b - 1));
    else
      u.if_(
        op[b],
        () => {},
        () => tree(l, mid, b - 1),
      );
  };
  const dispatch = () => {
    if (!families.length) {
      tree(0, 256, 7);
      return;
    }
    u.label('which family?');
    u.within(
      () => {
        for (const F of families)
          M.matches(
            F.ops.map(k => OPS[k]),
            F.flag,
          );
      },
      () => {
        for (const F of families)
          u.if_(F.flag, () => {
            u.label(F.name);
            F.f();
            u.label('end of ' + F.name);
          });
        tree(0, 256, 7);
        u.label('no family');
      },
    );
  };
  const helps = ['DIV', 'REM', 'AGET', 'ASET', 'BGET', 'BSET', 'NEW', 'CALL', 'CALLC'].some(k => only.includes(k));
  if (helps) {
    u.label('is help being called?');
    u.if_(
      PH[0],
      () => {
        u.label('call for help');
        u.if_(
          PH[1],
          () => {
            toCell(TRAP_STACK + 24);
            u.xor(PC, R);
            again(5);
          },
          () =>
            u.if_(
              PH[2],
              () => farCall(TRAP_STACK, VEC_TRAP, 4),
              () => farCall(GC_STACK, VEC_GC, 0),
            ),
        );
      },
      dispatch,
    );
  } else dispatch();
  // ---- 4. the operands go back where they came from
  u.label('operands return');
  u.undo(opAt, opEnd);
  // ---- 5. exchange the result with what was there; then R holds the past
  u.label('write');
  u.if_(wf, () =>
    u.within(
      () => u.xor(W, MAR),
      () =>
        u.if_(
          w8,
          () =>
            u.if_(
              w16,
              () =>
                bytes(
                  8,
                  () => addConst(1, MAR),
                  () => addConst(2 ** 32 - 8, MAR),
                  k => store(8, R.slice(8 * k, 8 * k + 8)),
                ),
              () => store(8, R),
            ),
          () =>
            u.if_(
              w16,
              () => store(16, R),
              () =>
                u.if_(
                  w32,
                  () => store(32, R),
                  () => store(64, R),
                ),
            ),
        ),
    ),
  );
  // ---- 6. weave the row: where we were, what we did, what was there
  u.label('weave');
  u.swap(PC, NPC);
  u.swap(FP, NFP);
  u.swap(PH, NPH);
  const row = [];
  const col = (V, c) =>
    V.forEach((b, i) => {
      row[c + i] = b;
    });
  col(NPC, ROW.PC);
  col(NFP, ROW.FP);
  col(IR, ROW.IR);
  col(NPH, ROW.PH);
  col([wf, w8, w16, w32], ROW.FLAGS);
  col(W, ROW.W);
  col(R, ROW.OLD);
  visitRow(Object.keys(row).map(Number), c => {
    const b = row[c];
    u.gate(m, b);
    u.gate(WRITE);
    u.gate(m, b);
    u.gate(READ);
    u.gate(b, m);
    u.gate(UNREAD);
  });
  u.label('count');
  addConst(1, T);
  return u.finish();
}

// ---- running the circuit: bits is a Uint8Array over the Loom's bits, sv an object of services called with the bit array
export function runGates(u, bits, sv, trace) {
  const c = u.code,
    j = u.jump,
    back = u.back;
  let count = 0;
  const names = u.services.map(s => sv[s]),
    subs = new Map(u.subs.map(x => [x.id, x]));
  const gate = (t, un) => {
    if (t < 10000) {
      bits[t] ^= 1;
      return;
    }
    const undo = t >= 10000 + UNDO !== un,
      id = 10000 + ((t - 10000) % UNDO),
      x = subs.get(id);
    if (x) {
      if (undo) runBack(x.from, x.to);
      else run(x.from, x.to);
    } else if (undo) sv['UN' + u.services[id - 10000]](bits);
    else names[id - 10000](bits);
  };
  const on = i => {
    const a = c[4 * i + 1],
      b = c[4 * i + 2];
    count++;
    const o = (a < 0 || bits[a]) && (b < 0 || bits[b]);
    if (trace) trace(i, o ? 1 : 0);
    return o;
  };
  const run = (i, n) => {
    while (i < n) {
      const k = c[4 * i];
      if (k === 0) {
        if (on(i)) gate(c[4 * i + 3], false);
        i++;
      } else if (k === IF) {
        const x = bits[c[4 * i + 1]];
        if (trace) trace(i, x);
        i = x ? i + 1 : c[4 * j[i]] === FI ? j[i] : j[i] + 1;
      } else if (k === ELSE) i = j[i];
      else i++;
    }
  };
  // the same gates from the last to the first: the time reverse
  const runBack = (n, i) => {
    i--;
    while (i >= n) {
      const k = c[4 * i];
      if (k === 0) {
        if (on(i)) gate(c[4 * i + 3], true);
        i--;
      } else if (k === FI) {
        const x = bits[c[4 * i + 1]],
          e = back[i];
        i = c[4 * e] === ELSE ? (x ? e - 1 : i - 1) : x ? i - 1 : e;
      } else if (k === ELSE) i = back[i];
      else i--;
    }
  };
  run(0, u.main);
  return count;
}
export const getWord = (bits, w) => {
  let v = 0n;
  for (let i = w.length - 1; i >= 0; i--) v = (v << 1n) | BigInt(bits[w[i]]);
  return v;
};
export const setWord = (bits, w, v) => {
  v = BigInt(v);
  for (let i = 0; i < w.length; i++) bits[w[i]] = Number((v >> BigInt(i)) & 1n);
};
