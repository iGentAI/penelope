// Every instruction by itself, on random words, done by the reference interpreter: before and after. tests/later.py does the same by the page.
//   node tests/rows.mjs [how many of each] > cases.json
import { step } from '../host/interp.mjs';
import { OP, SYS } from '../host/isa.mjs';
import { rng } from './rng.mjs';
const many = +(process.argv[2] || 150),
  r = rng(404),
  buf = new ArrayBuffer(1 << 28),
  m = {
    u8: new Uint8Array(buf),
    i32: new Int32Array(buf),
    u32: new Uint32Array(buf),
    i64: new BigInt64Array(buf),
    f64: new Float64Array(buf),
    dv: new DataView(buf),
  };
const word = () => (BigInt(r.below(2 ** 32)) << 32n) | BigInt(r.below(2 ** 32)),
  odd = [
    0n,
    1n,
    -1n,
    2n,
    63n,
    64n,
    -(1n << 63n),
    (1n << 63n) - 1n,
    0x7ff8000000000000n,
    0x7ff0000000000000n,
    -(1n << 52n),
    0x3fe0000000000000n,
    0x4004000000000000n,
    0x43e0000000000000n,
    -(1n << 63n) + 0x43e0000000000000n,
    0x7eed000003000100n,
  ],
  any = () => BigInt.asIntN(64, r.below(4) ? word() >> BigInt(r.below(64)) : odd[r.below(odd.length)]),
  real = () => {
    const f = new Float64Array(1),
      i = new BigInt64Array(f.buffer);
    f[0] = r.below(3) ? (r.below(2e6) - 1e6) / 2 ** r.below(20) : ((r.below(9) - 4) / 2) * (r.below(5) ? 1 : 2 ** 62);
    return r.below(8) ? i[0] : odd[r.below(odd.length)];
  };
const PC = 0x20000,
  FP = 0x2a01000,
  HEAP = 0x3000000,
  A = 16,
  out = [],
  names = Object.entries(OP),
  hex = v => BigInt.asUintN(64, v).toString(16);
const L = [
  [0x40 >> 3, 24],
  [PC >> 3, 24],
  [FP >> 3, 24],
  [(FP + 0x7f8) >> 3, 4],
  [HEAP >> 3, 72],
  [0x2f80000 >> 3, 4],
  [0x2fc0000 >> 3, 4],
];
let n = 0;
for (const [name, op] of names)
  for (let k = 0; k < many; k++) {
    for (const [a, c] of L) for (let i = 0; i < c; i++) m.i64[a + i] = any();
    m.i64[SYS.TRAP >> 3] = (0x7eedn << 48n) | 0x30000n;
    m.i64[SYS.GC >> 3] = 0x31000n;
    m.pc = PC + 4 * r.below(2);
    m.fp = FP;
    m.T = 0;
    const d = 2 + r.below(18),
      a = 2 + r.below(18),
      slot = (i, v) => {
        m.i64[(FP >> 3) + i] = v;
      };
    let b = 2 + r.below(18),
      w;
    if ((op >= 0x40 && op <= 0x48) || (op >= 0x50 && op <= 0x58 && op !== 0x57)) {
      slot(a, real());
      if (b !== a) slot(b, r.below(5) ? real() : m.i64[(FP >> 3) + a]);
    }
    if ((op >= 0x28 && op <= 0x33) || op === 0x05) b = r.below(256);
    if (op === 0x13 || op === 0x14) {
      if (!r.below(6)) slot(b, 0n);
      else if (!r.below(5)) slot(b, -1n);
    }
    if ((op >= 0x60 && op <= 0x6e) || (op >= 0x70 && op <= 0x75)) {
      slot(a, (0x7eedn << 48n) | BigInt(HEAP));
      if (op <= 0x68) b = r.below(32);
      else if (op < 0x74) {
        while (b === a) b = 2 + r.below(18);
        slot(b, BigInt(r.below(op < 0x70 ? 32 : 40)));
        if (!r.below(9) && op >= 0x70) slot(b, -1n);
      }
      if (op >= 0x70) m.u32[(HEAP >> 2) + 1] = 8 + r.below(24);
      if (op === 0x75 && r.below(2)) slot(a, any() >> 17n);
    }
    if (op === 0x76) {
      b = r.below(12);
      m.i64[SYS.HP >> 3] = BigInt(HEAP + 8 * r.below(40));
      m.i64[SYS.HL >> 3] = BigInt(HEAP + 8 * (30 + r.below(30)));
    }
    if (op === 0x89) {
      slot(a, BigInt(HEAP));
      m.i64[(HEAP >> 3) + 1] = (word() << 32n) | 0x40000n;
    }
    if (op === 0x8a) m.i64[FP >> 3] = (BigInt(r.below(20)) << 32n) | 0x50000n;
    if (op === 0x8b || op === 0x8c || op === 0x8d) {
      m.i64[SYS.HANDLER >> 3] = BigInt(FP + 8 * 20);
      if (op === 0x8d) slot(21, (0x51000n << 32n) | BigInt(FP - 64));
    }
    if (op === 0x91 || op === 0x92) {
      let c = 2 + r.below(18);
      while (c === a || c === d) c = 2 + r.below(18);
      b = c;
      const from = r.below(100),
        to = r.below(100);
      if (d === a) continue;
      slot(d, BigInt(HEAP + (op === 0x92 ? 4 * (to >> 1) : to)));
      if (op === 0x91) slot(a, BigInt(HEAP + from));
      slot(b, BigInt(r.below(op === 0x91 ? 200 : 40)) | (r.below(2) ? word() << 32n : 0n));
    }
    w = op | (d << 8) | (a << 16) | (b << 24);
    if (op === 0x80) w = op | ((r.below(2 ** 16) - 2 ** 12) << 8);
    if (op === 0x81 || op === 0x82) {
      if (r.below(2)) slot(d, 0n);
      w = op | (d << 8) | (r.below(65536) << 16);
    }
    if (op === 0x02 || op === 0x8b) w = op | (d << 8) | (r.below(65536) << 16);
    if (op === 0x87) {
      const c = 1 + r.below(16);
      w = op | (d << 8) | (c << 16);
      slot(d, BigInt(r.below(c + 3)));
    }
    if (op === 0x88 || op === 0x89) {
      if (!r.below(5)) {
        w = op | (255 << 8) | (a << 16);
        m.fp = 0x2f00000 - 8 * 200;
        for (let i = 0; i < 24; i++) m.i64[(m.fp >> 3) + i] = m.i64[(FP >> 3) + i];
      }
    }
    m.i32[m.pc >> 2] = w;
    const spots = m.fp === FP ? L : [...L, [m.fp >> 3, 24]],
      see = () => spots.map(([a, c]) => [a, Array.from({ length: c }, (_, i) => hex(m.i64[a + i]))]),
      before = see(),
      start = [m.pc, m.fp];
    m.told = () => {};
    const on = step(m);
    out.push({ name, op, start, before, on, end: [m.pc, m.fp], after: see() });
    n++;
  }
process.stdout.write(JSON.stringify(out));
console.error(`${n} cases, ${names.length} instructions`);
