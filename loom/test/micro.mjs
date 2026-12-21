// The microcode against the reference interpreter, on random machines and random operands.
//   node test/micro.mjs [trials per instruction] [sabotages] [names,of,instructions]
// Questions: do they agree in every pick; can the picks be undone from the Cloth alone; which gates did the trials exercise; and
// would a missing gate be noticed?
import { weavePick, runGates, getWord, setWord, OPS, MEMORY, CLOTH, ROW } from '../micro.mjs';
import { step } from '../../host/interp.mjs';
import { TRAP_STACK, GC_STACK, GUARD } from '../../host/isa.mjs';
const per = +(process.argv[2] || 60),
  sab = +(process.argv[3] || 0),
  only = process.argv[4] ? process.argv[4].split(',') : undefined,
  u = weavePick(only),
  N = u.ops.length,
  SIZE = 0x10000000;
const buf = new ArrayBuffer(SIZE + 0x40000),
  m = {
    u8: new Uint8Array(buf),
    i32: new Int32Array(buf),
    u32: new Uint32Array(buf),
    i64: new BigInt64Array(buf),
    f64: new Float64Array(buf),
    dv: new DataView(buf),
    T: 0,
    sys() {},
  };
let seed = 12345n;
const M64 = (1n << 64n) - 1n,
  r64 = () => {
    seed = (seed * 6364136223846793005n + 1442695040888963407n) & M64;
    return seed ^ (seed >> 29n);
  },
  ri = n => Number(r64() % BigInt(n));
const edge = [0n, 1n, 2n, 7n, 63n, 64n, 127n, 128n, 255n, 0xffffffffn, 0x80000000n, 1n << 63n, (1n << 63n) - 1n, M64],
  val = () => (ri(3) ? r64() >> BigInt(ri(4) ? 0 : ri(64)) : edge[ri(edge.length)]),
  w64 = (a, v) => {
    m.i64[a >> 3] = BigInt.asIntN(64, v);
  };
const specials = [
  0n,
  1n,
  0xfffffffffffffn,
  0x10000000000000n,
  0x10000000000001n,
  0x3ff0000000000000n,
  0x3fefffffffffffffn,
  0x4000000000000000n,
  0x7fefffffffffffffn,
  0x7ff0000000000000n,
  0x7ff8000000000000n,
  0x7ff0000000000001n,
  0x4330000000000000n,
  0x4340000000000000n,
  0x3fe0000000000000n,
];
const fval = () =>
  (ri(4) === 0
    ? specials[ri(specials.length)]
    : ri(3) === 0
      ? (BigInt(ri(2047)) << 52n) | (r64() >> 12n)
      : ri(5) === 0
        ? r64() >> BigInt(12 + ri(50))
        : (BigInt(1023 - 40 + ri(80)) << 52n) | (ri(2) ? r64() >> 12n : (r64() >> 12n) & (-1n << BigInt(20 + ri(32)))))
  | (ri(2) ? 1n << 63n : 0n);
// a second operand that makes trouble: close in size, equal, opposite, or anything
const near = x => {
  const k = ri(6),
    u64 = BigInt.asUintN(64, x);
  if (k === 0) return x ^ (1n << 63n);
  if (k === 1) return u64 + BigInt(ri(5) - 2);
  if (k === 2) return u64 ^ (1n << 63n) ^ BigInt(ri(8));
  if (k === 3) {
    const e = Number((u64 >> 52n) & 2047n) + ri(120) - 60;
    return (BigInt(Math.max(0, Math.min(2047, e))) << 52n) | (ri(2) ? r64() >> 12n : 0n) | (ri(2) ? 1n << 63n : 0n);
  }
  return fval();
};
const GATE_OFF = 4; // a record kind the runner steps over
// the world beyond the Loom: a path of forks, memory at its left end, the Cloth at its right end; every rule of the protocol is checked
let path = [],
  broken = 0,
  rows = new Map();
const wrote = new Map(),
  need = c => {
    if (!c) broken++;
  };
function end() {
  const L = path[0] ? CLOTH : MEMORY;
  if (path.length !== L.length) return null;
  let g = 0,
    i = 0,
    t = 0,
    k = 0;
  for (let n = 1; n < L.length; n++) {
    const [c, b] = L[n],
      d = path[n];
    if (c === 'g') g += d * 2 ** b;
    else if (c === 't') t += d * 2 ** b;
    else if (c === 'k') k |= d << b;
    else {
      i |= (1 - d) << b;
      k |= (1 - d) << b;
    }
  }
  return path[0] ? { t, k } : { g, i };
}
const get = e => (e.t === undefined ? (m.u8[e.g] >> e.i) & 1 : rows.get(e.t)?.[e.k] || 0),
  turn = e => {
    if (e.t !== undefined) {
      let r = rows.get(e.t);
      if (!r) rows.set(e.t, (r = new Uint8Array(256)));
      r[e.k] ^= 1;
    } else {
      if (!wrote.has(e.g)) wrote.set(e.g, m.u8[e.g]);
      m.u8[e.g] ^= 1 << e.i;
    }
  };
const sv = {
  PUSH: b => {
    need(!b[u.m] && !b[u.v] && path.length < (path[0] ? CLOTH : MEMORY).length);
    path.push(b[u.q]);
  },
  UNPUSH: b => {
    need(!b[u.m] && !b[u.v] && path.pop() === b[u.q]);
  },
  READ: b => {
    const e = end();
    need(e && !b[u.m] && !b[u.q]);
    if (e) b[u.m] = get(e);
  },
  UNREAD: b => {
    const e = end();
    need(e && !b[u.q] && b[u.m] === get(e));
    b[u.m] = 0;
  },
  WRITE: b => {
    const e = end();
    need(e && !b[u.q]);
    if (b[u.m] && e) {
      need(b[u.v] === get(e));
      turn(e);
    }
  },
  UNWRITE: () => need(false),
};
const fired = new Uint8Array(N),
  passed = new Uint8Array(N);
let watching = true,
  gates = 0,
  runs = 0,
  wrapped = 0;
const watch = (i, on) => {
  passed[i] = 1;
  if (on) fired[i] = 1;
};
function one(name, loud) {
  // one random machine; true if both agree in everything
  const op = OPS[name],
    d = ri(256),
    a = ri(256);
  let b = ri(256),
    pc,
    fp;
  const busy = x => x < 4096 || Math.abs(x - TRAP_STACK) < 4096 || Math.abs(x - GC_STACK) < 4096;
  do {
    pc = 4 * (1024 + ri(SIZE / 4 - 4096));
    fp = 8 * (1024 + ri(SIZE / 8 - 4096));
  } while (Math.abs(pc - fp) < 4096 || busy(pc) || busy(fp));
  if (ri(2)) {
    const e = 1 << (10 + ri(18));
    fp = Math.min(SIZE - 8192, Math.max(8192, (Math.floor(fp / e) + 1) * e - 8 * ri(64)));
    if (Math.abs(pc - fp) < 4096) pc = fp ^ 0x4000000;
    if (busy(fp)) return true;
  } // near a carry
  const far = x => Math.abs(x - fp) > 4096 && Math.abs(x - pc) > 4096 && !busy(x) && x > 8192 && x < SIZE - 8192,
    slot = i => fp + 8 * i;
  let w = op | (d << 8) | (a << 16) | (b << 24);
  for (const s of [a, b, d]) w64(slot(s), val());
  if (/^(F|I2F)/.test(name) && !/^FILL/.test(name)) {
    const x = name === 'I2F' ? val() : fval();
    w64(slot(a), x);
    if (a !== b) w64(slot(b), near(x));
    if (name === 'F2I' || /^F(FLOOR|CEIL|TRUNC|NEAR)$/.test(name)) {
      if (ri(3)) m.f64[slot(a) >> 3] = Number(BigInt.asIntN(64, r64())) * 2 ** -ri(70) + (ri(2) ? 0 : 0.5);
      if (ri(6) === 0) m.f64[slot(a) >> 3] = Math.round(ri(40) - 20) + [0, 0.5, 0.25, 0.75][ri(4)];
      if (ri(9) === 0) m.f64[slot(a) >> 3] = (ri(2) ? 1 : -1) * 2 ** (61 + ri(4));
    }
    if (name === 'FSQRT' && ri(5)) m.i64[slot(a) >> 3] &= (1n << 63n) - 1n;
  }
  if (/^(JZ|JNZ)$/.test(name) && ri(2)) w64(slot(d), 0n);
  if (/^(EQ|NE|LE|LT|LTU)$/.test(name) && ri(2)) m.i64[slot(b) >> 3] = m.i64[slot(a) >> 3];
  if (/^(EQI|NEI|LTI|LEI|GTI|GEI)$/.test(name) && ri(2)) w64(slot(a), BigInt(((b << 24) >> 24) + ri(3) - 1));
  if (/^(DIV|REM)$/.test(name)) {
    const z = ri(8);
    if (z === 0) w64(slot(b), 0n);
    else if (z < 4) w64(slot(b), BigInt(ri(200) - 100));
  }
  if (/^(CLZ|CTZ)$/.test(name) && ri(2)) w64(slot(a), ((r64() | (1n << 63n)) >> BigInt(ri(64))) << BigInt(ri(64)));
  const mem = /^(LD|ST)(X?)(8|16|32|32S|)$/.exec(name); // an address operand that lands, naturally aligned, somewhere in memory
  if (mem && name !== 'LDI') {
    const n = mem[3] === '' ? 8 : parseInt(mem[3]) / 8;
    if (mem[2] && a === b) return true;
    const base = n * Math.floor((65536 + ri(SIZE - 200000)) / n);
    w64(slot(a), BigInt(base) + (BigInt(ri(65536)) << 48n));
    let off = b * n;
    if (mem[2]) {
      const k = ri(3) ? ri(4000) : 0;
      w64(slot(b), BigInt(k));
      off = k * n;
    }
    const at = base + off;
    if (!far(at)) return true;
    w64(at, val());
  }
  const heapObj = () => 8 * (0x610000 + ri((SIZE - 0x3200000) / 8)),
    ref = o => BigInt(o) | 0x7eed000000000000n;
  m.u32[0x48 >> 2] = 4 * ri(SIZE / 4);
  m.u32[0x50 >> 2] = 4 * ri(SIZE / 4);
  if (/^(AGET|ASET|BGET|BSET|LEN)$/.test(name)) {
    if (a === b) return true;
    const o = heapObj(),
      n = 1 + ri(3000),
      k = ri(5) ? ri(n) : n + ri(3),
      sh = /^A/.test(name) ? 8 : 1;
    if (!far(o) || !far(o + n * sh + 32)) return true;
    w64(o, BigInt(n) << 32n);
    w64(slot(a), ref(o));
    w64(slot(b), ri(9) ? BigInt(k) : r64());
    w64((o + 8 + k * sh) & ~7, val());
  }
  if (name === 'TAG') {
    const o = heapObj();
    if (!far(o)) return true;
    w64(o, val());
    if (ri(2)) w64(slot(a), ref(o));
  }
  if (/^(CALL|CALLC)$/.test(name) && ri(5) === 0) {
    fp = GUARD + 8 * ri(8192) - 8 * d;
    if (Math.abs(pc - fp) < 4096) return true;
    w64(slot(a), val());
  }
  if (/^(LDW|CALL)$/.test(name))
    m.u32[(pc >> 2) + 1] =
      ((Number(r64() & 0xfffffffn) * (name === 'LDW' ? 1 : 4)) % 0x10000000)
      + (name === 'LDW' && ri(2) ? 0x80000000 : 0);
  if (name === 'LDC') {
    m.u32[(pc >> 2) + 1] = Number(r64() & 0xffffffffn);
    m.u32[(pc >> 2) + 2] = Number(r64() & 0xffffffffn);
  }
  if (name === 'CALLC') {
    const o = heapObj();
    if (!far(o)) return true;
    w64(slot(a), ref(o));
    w64(o + 8, BigInt(4 * ri(SIZE / 4)) | (BigInt(ri(60000)) << 32n));
  }
  if (name === 'RET') w64(fp, BigInt(4 * ri(SIZE / 4)) | (BigInt(ri(256)) << 32n));
  if (name === 'SWITCH') {
    const n = 1 + ri(300);
    w = op | (d << 8) | (n << 16);
    if (Math.abs(pc - fp) < 8192) return true;
    w64(slot(d), ri(4) ? BigInt(ri(n)) : val());
    for (let i = 0; i < n; i++) m.i32[(pc >> 2) + 1 + i] = ri(4000) - 2000;
  }
  if (name === 'NEW') {
    const p = heapObj(),
      n = b;
    if (!far(p) || !far(p + 2048)) return true;
    w64(0x80, BigInt(p));
    w64(0x88, BigInt(ri(4) ? p + 8 * (n + 1) + 8 * ri(1000) : p + 8 * ri(n + 1)));
    w64(p, val());
  }
  if (/^(TRY|ENDTRY|THROW)$/.test(name)) {
    const h = heapObj();
    if (!far(h)) return true;
    w64(0x90, BigInt(h));
    w64(h, val());
    w64(h + 8, BigInt(8 * ri(SIZE / 8)) | (BigInt(4 * ri(SIZE / 4)) << 32n));
    if (name === 'TRY' && d === 255) return true;
  }
  if (name === 'COPY' || name === 'FILL32') {
    if (a === b || b === d || a === d) return true;
    const n = ri(ri(3) ? 40 : 5),
      x = 4 * (0x900000 + ri(0x3000000)) + (name === 'COPY' ? ri(4) : 0),
      y = x + (ri(2) ? ri(60) - 30 : 4 * ri(100000) + ri(4));
    if (![x, y].every(q => far(q) && far(q + 400))) return true;
    w64(slot(d), BigInt(x) + (r64() << 32n));
    if (name === 'COPY') w64(slot(a), BigInt(y) + (r64() << 32n));
    w64(slot(b), BigInt(n) + (r64() << 32n));
    for (let q = (Math.min(x, y) - 64) & ~7; q < Math.max(x, y) + 256 && q < Math.min(x, y) + 600; q += 8)
      w64(q, r64());
  }
  m.i32[pc >> 2] = w;
  m.pc = pc;
  m.fp = fp;
  const T0 = (m.T = ri(2) ? ri(2 ** 44) : 2 ** (10 + ri(36)) - 1 - ri(3)),
    old = [];
  m.log = (p, f, ad, n) => old.push([ad, m.u8.slice(ad, ad + n)]);
  step(m);
  m.log = null;
  const picks = m.T - T0;
  const want = { pc: m.pc, fp: m.fp, mem: old.map(([ad, o]) => [ad, m.u8.slice(ad, ad + o.length)]) };
  for (const [ad, o] of old.slice().reverse()) m.u8.set(o, ad);
  const bits = new Uint8Array(u.names.length),
    why = [];
  setWord(bits, u.PC, pc);
  setWord(bits, u.FP, fp);
  setWord(bits, u.T, T0);
  rows.clear();
  wrote.clear();
  path = [];
  broken = 0;
  for (let k = 0; k < picks; k++) {
    gates += runGates(u, bits, sv, watching ? watch : undefined);
    runs++;
  }
  if (broken || path.length)
    why.push(`the protocol of the forks was broken ${broken} times, ${path.length} left awake`);
  if (Number(getWord(bits, u.PC)) !== want.pc >>> 0)
    why.push(`PC ${getWord(bits, u.PC).toString(16)} wanted ${want.pc.toString(16)}`);
  else if (want.pc < 0) wrapped++;
  if (Number(getWord(bits, u.FP)) !== want.fp >>> 0)
    why.push(`FP ${getWord(bits, u.FP).toString(16)} wanted ${want.fp.toString(16)}`);
  if (Number(getWord(bits, u.T)) !== T0 + picks) why.push('T');
  const keep = new Set([...u.PC, ...u.FP, ...u.T]);
  for (let i = 0; i < bits.length; i++)
    if (bits[i] && !keep.has(i)) {
      why.push('left over ' + u.names[i]);
      break;
    }
  const expect = new Map();
  for (const [ad, x] of want.mem) x.forEach((v, i) => expect.set(ad + i, v));
  for (const [ad, v] of expect)
    if (m.u8[ad] !== v) {
      why.push(`memory at ${ad.toString(16)}: ${m.u8[ad]} wanted ${v}`);
      break;
    }
  for (const ad of wrote.keys())
    if (!expect.has(ad) && m.u8[ad] !== wrote.get(ad)) {
      why.push('stray write');
      break;
    }
  // unweave: only from the rows
  const cw = (r, c, n) => {
    let v = 0n;
    for (let i = n - 1; i >= 0; i--) v = (v << 1n) | BigInt(r[c + i]);
    return v;
  };
  if (rows.size !== picks) why.push(`${rows.size} rows for ${picks} picks`);
  else
    for (let k = picks - 1; k >= 0; k--) {
      const r = rows.get(T0 + k);
      if (!r) {
        why.push('row in the wrong place');
        break;
      }
      const f = Number(cw(r, ROW.FLAGS, 4)),
        n = !(f & 1) ? 0 : (f & 6) === 6 ? 8 : f & 2 ? 1 : f & 4 ? 2 : f & 8 ? 4 : 8,
        ad = Number(cw(r, ROW.W, 32)),
        v = cw(r, ROW.OLD, 64);
      for (let i = 0; i < n; i++) m.u8[ad + i] = Number((v >> BigInt(8 * i)) & 255n);
      if (!n && (ad || v)) why.push('a row that wrote nothing speaks of an address');
      if (Number(cw(r, ROW.IR, 32)) !== w >>> 0) why.push('the row names another instruction');
      if (k === 0 && (Number(cw(r, ROW.PC, 32)) !== pc || Number(cw(r, ROW.FP, 32)) !== fp || cw(r, ROW.PH, 28)))
        why.push('the row remembers another place');
    }
  for (const [ad, v] of wrote)
    if (m.u8[ad] !== v) {
      why.push(`unweaving did not restore ${ad.toString(16)}`);
      break;
    }
  for (const [ad, v] of wrote) m.u8[ad] = v;
  if (why.length && loud)
    console.log(
      '  ',
      name,
      `d${d} a${a} b${b} pc ${pc.toString(16)} fp ${fp.toString(16)} picks ${picks}:`,
      [...new Set(why)].slice(0, 5).join(', '),
    );
  return !why.length;
}
console.log(
  'woven instructions',
  u.woven.length,
  u.missing.length ? 'missing ' + u.missing.join(' ') : '',
  ' gates',
  N,
  ' bits',
  u.names.length,
);
let wrong = 0,
  total = 0;
for (const name of u.woven) {
  let bad = 0;
  const n = /^(DIV|REM|COPY)$/.test(name) ? Math.ceil(per / 2) : per;
  for (let k = 0; k < n; k++) {
    total++;
    if (!one(name, bad === 0)) bad++;
  }
  if (bad) {
    wrong++;
    console.log('FAIL', name, bad, 'of', n);
  }
}
const avg = Math.round(gates / runs);
watching = false;
let np = 0,
  nf = 0,
  all = 0;
const cold = new Map();
let li = 0,
  lab = '';
for (let i = 0; i < N; i++) {
  while (li < u.labels.length && u.labels[li][0] <= i) lab = u.labels[li++][1];
  if (u.code[4 * i]) continue;
  all++;
  if (passed[i]) np++;
  if (fired[i]) nf++;
  else cold.set(lab, (cold.get(lab) || 0) + 1);
}
console.log(
  `coverage: ${nf} of ${all} gates fired at least once (${((100 * nf) / all).toFixed(1)}%), ${np} were passed`,
);
console.log(
  '  never fired, by band:',
  [...cold]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([k, v]) => `${k} ${v}`)
    .join(', '),
);
if (sab) {
  // drop one gate that did fire; run the instructions whose path contains it
  const band = i => {
    let l = null;
    for (const [at, s] of u.labels) {
      if (at > i) break;
      l = s;
    }
    return u.woven.includes(l)
      ? l
      : u.families.find(F => F.name === l)?.ops[ri(u.families.find(F => F.name === l).ops.length)] || null;
  };
  let caught = 0,
    n = 0;
  const missed = [];
  while (n < sab) {
    const g = ri(N);
    if (u.code[4 * g] || !fired[g]) continue;
    n++;
    const save = u.code.slice(4 * g, 4 * g + 3);
    u.code[4 * g] = GATE_OFF;
    let hit = false;
    const own = band(g);
    for (let k = 0; k < 150 && !hit; k++) hit = !one(own || u.woven[ri(u.woven.length)], false);
    u.code.set(save, 4 * g);
    if (hit) caught++;
    else
      missed.push(`${u.names[u.code[4 * g + 3]] || u.services[(u.code[4 * g + 3] - 10000) % 1000]}@${own || 'common'}`);
  }
  console.log(
    `sabotage of gates that fire: ${caught} of ${n} noticed`,
    missed.length ? ' missed: ' + missed.slice(0, 15).join(' ') : '',
  );
}
console.log(
  wrong ? `${wrong} instructions wrong` : 'woven instructions agree with the interpreter and can be unwoven',
  '-',
  total,
  'trials,',
  runs,
  'picks,',
  avg,
  'gates per pick',
);
console.log(
  'jumps to addresses below 0 (the interpreter keeps them negative, the circuit wraps to 32 bits; equal modulo 2^32):',
  wrapped,
);
process.exit(wrong ? 1 : 0);
