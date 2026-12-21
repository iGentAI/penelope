// One light walks a program that uses every one of the ninety-four instructions, in the complete Loom with all of its memory, forks and
// Cloth. After every pick the whole row of the Cloth, the registers and everything written are compared with the interpreter.
//   node --stack-size=30000 loom/test/walk.mjs [how many picks at most]
import { OPS, getWord, weavePick } from '../micro.mjs';
import { machine, around } from './world.mjs';
import { Recorder } from '../../host/record.mjs';
import { TRAP_STACK, GC_STACK } from '../../host/isa.mjs';
const PC = 0x54320,
  FP = 0x2a01238,
  ARR = 0x3456788,
  BYT = 0x34567c0,
  DATA = 0x3456888,
  TO = 0x3456988,
  FILL = 0x3456a88,
  CLO = 0x3456b88,
  F1 = 0x55000,
  TRAP = 0x55100,
  GC = 0x55200,
  HEAP = 0x4000000,
  name = Object.fromEntries(Object.entries(OPS).map(([a, b]) => [b, a]));
const I = (n, d = 0, a = 0, b = 0) => {
    if (OPS[n] === undefined) throw new Error('no ' + n);
    return OPS[n] | (d << 8) | ((a & 255) << 16) | ((b & 255) << 24);
  },
  J = (n, s, o) => OPS[n] | (s << 8) | ((o & 65535) << 16),
  ref = x => BigInt(x) | 0x7eed000000000000n;
const prog = [
  I('MOV', 20, 2),
  OPS.LDI | (21 << 8) | (-7 << 16),
  I('LDW', 22),
  123456789,
  I('LDC', 23),
  0x89abcdef | 0,
  0x01234567,
  I('LEA', 24, 0, 9),
];
for (const n of ['ADD', 'SUB', 'MUL', 'DIV', 'REM', 'AND', 'OR', 'XOR', 'MULHU', 'EQ', 'NE', 'LT', 'LE', 'LTU'])
  prog.push(I(n, 25, 2, 3));
for (const n of ['SHL', 'SHR', 'SAR']) prog.push(I(n, 25, 3, 4));
for (const [i, n] of [
  'ADDI',
  'MULI',
  'ANDI',
  'SHLI',
  'SHRI',
  'SARI',
  'EQI',
  'NEI',
  'LTI',
  'LEI',
  'GTI',
  'GEI',
].entries())
  prog.push(I(n, 26, 2, i % 2 ? 7 : -9 & (n.startsWith('S') ? 63 : 255)));
for (const n of ['NEG', 'NOT', 'ISZ', 'CLZ', 'CTZ', 'POPC']) prog.push(I(n, 27, 2));
for (const n of ['FADD', 'FSUB', 'FMUL', 'FDIV', 'FEQ', 'FLT', 'FLE', 'FMIN', 'FMAX']) prog.push(I(n, 28, 7, 8));
for (const n of ['FNEG', 'FABS', 'FFLOOR', 'FCEIL', 'FTRUNC', 'FNEAR', 'F2I']) prog.push(I(n, 29, 8));
prog.push(I('FSQRT', 30, 7), I('I2F', 31, 2));
for (const [i, n] of ['LD8', 'LD16', 'LD32', 'LD32S', 'LD'].entries()) prog.push(I(n, 32, 6, i));
for (const [i, n] of ['ST8', 'ST16', 'ST32', 'ST'].entries()) prog.push(I(n, 2, 6, 5 + i));
for (const n of ['LDX8', 'LDX32', 'LDX']) prog.push(I(n, 33, 6, 9));
for (const n of ['STX8', 'STX32', 'STX']) prog.push(I(n, 3, 6, 17));
prog.push(
  I('AGET', 34, 5, 9),
  I('ASET', 2, 5, 9),
  I('BGET', 35, 10, 9),
  I('BSET', 4, 10, 9),
  I('LEN', 36, 10),
  I('TAG', 37, 5),
  I('NEW', 38, 3, 2),
  OPS.JMP | (1 << 8),
  0,
  J('JZ', 16, 1),
  0,
  J('JNZ', 9, 1),
  0,
  OPS.SWITCH | (17 << 8) | (3 << 16),
  0,
  0,
  1,
  0,
);
prog.push(
  I('CALL', 60),
  F1,
  I('CALLC', 60, 15),
  J('TRY', 50, 2),
  I('ENDTRY', 50),
  OPS.JMP | (1 << 8),
  0,
  J('TRY', 50, 2),
  I('THROW', 0, 2),
  0,
  I('SYS', 0, 2, 9),
  I('COPY', 11, 6, 12),
  I('FILL32', 13, 2, 14),
  I('AGET', 34, 5, 18),
  I('DIV', 25, 2, 16),
  I('NEW', 39, 4, 9),
  I('HALT'),
);
const setup = m => {
  prog.forEach((w, i) => {
    m.i32[(PC >> 2) + i] = w;
  });
  m.pc = PC;
  m.fp = FP;
  m.T = 987654321;
  const s = (i, v) => {
      m.i64[(FP >> 3) + i] = v;
    },
    f = (i, v) => {
      m.f64[(FP >> 3) + i] = v;
    },
    put = (at, ws) =>
      ws.forEach((w, i) => {
        m.i32[(at >> 2) + i] = w;
      });
  s(2, 123456789012345n);
  s(3, -987654321n);
  s(4, 5n);
  s(5, ref(ARR));
  s(6, BigInt(DATA));
  f(7, 3.25);
  f(8, -0.1);
  s(9, 1n);
  s(10, ref(BYT));
  s(11, BigInt(TO));
  s(12, 19n);
  s(13, BigInt(FILL));
  s(14, 5n);
  s(15, ref(CLO));
  s(16, 0n);
  s(17, 2n);
  s(18, 99n);
  s(62, 4711n);
  m.i64[ARR >> 3] = 3n << 32n;
  for (let i = 1; i < 4; i++) m.i64[(ARR >> 3) + i] = BigInt(i * 1000003);
  m.i64[BYT >> 3] = (10n << 32n) | 0x100n;
  for (let i = 0; i < 10; i++) m.u8[BYT + 8 + i] = 17 * i;
  for (let i = 0; i < 64; i++) m.u8[DATA + i] = 201 * i + 5;
  for (let i = 0; i < 64; i++) m.u8[TO + i] = m.u8[FILL + i] = 0xee;
  m.i64[CLO >> 3] = (1n << 32n) | 250n;
  m.i64[(CLO >> 3) + 1] = (77n << 32n) | BigInt(F1);
  put(F1, [I('MOV', 3, 2), I('RET', 0, 3)]);
  put(TRAP, [I('RET', 0, 2)]);
  put(GC, [I('LDW', 3), HEAP + 4096, OPS.LDI | (4 << 8) | (0x88 << 16), I('ST', 3, 4, 0), I('RET', 0, 3)]);
  m.i64[0x80 >> 3] = BigInt(HEAP);
  m.i64[0x88 >> 3] = BigInt(HEAP + 64);
  m.i64[0x48 >> 3] = BigInt(GC);
  m.i64[0x50 >> 3] = BigInt(TRAP);
};
const most = +(process.argv[2] || 1e9),
  u = weavePick(),
  a = machine(),
  b = machine();
setup(a);
setup(b);
const { W, L, rows, bits, touched } = around(a, u),
  R = Object.create(Recorder.prototype);
R.m = b;
R.rows = new Uint32Array(8 * 4096);
R.part = null;
const bad = W.validate();
console.log(`${W.F.n.toLocaleString('en')} bands, ${bad.length} wires in the way`);
const seen = new Set(),
  t0 = performance.now();
let done = 0,
  wrong = 0,
  met = 0,
  ticks = 0;
L.fast = true;
const reg = r => Number(getWord(bits, r));
walk: for (;;) {
  const op = name[b.u8[b.pc]],
    pc = b.pc,
    fp = b.fp,
    halt = op === 'HALT';
  let n = R.step(0);
  if (halt) {
    R.put(0, pc, fp, 0, 0, 0, 0, 0, 0);
    b.T++;
    n = 1;
  }
  seen.add(op);
  for (let c = 0; c < n; c++) {
    if (done >= most) break walk;
    const n0 = L.picks,
      m0 = L.met,
      k0 = L.ticks,
      T = reg(u.T),
      t = performance.now();
    let e = null;
    while (!e && L.picks === n0) e = L.go(200);
    met += L.met - m0;
    ticks += L.ticks - k0;
    const why = [];
    if (e) why.push(e);
    const r = rows.get(T);
    if (!r) why.push('no row');
    else
      for (let k = 0; k < 256; k++)
        if (r[k] !== ((R.rows[8 * c + (k >> 5)] >>> (k & 31)) & 1)) {
          why.push(`word ${k >> 5} of the row`);
          break;
        }
    if (c === n - 1) {
      if (reg(u.PC) !== b.pc) why.push(`PC ${reg(u.PC).toString(16)} not ${b.pc.toString(16)}`);
      if (reg(u.FP) !== b.fp) why.push('FP');
      if (reg(u.T) !== b.T) why.push('T');
      for (const x of touched)
        if (a.u8[x] !== b.u8[x]) {
          why.push(`byte ${x.toString(16)}`);
          break;
        }
      for (let i = 0; i < n; i++)
        if ((R.rows[8 * i + 3] >>> 28) & 1) {
          const q = R.rows[8 * i + 4];
          for (let j = q; j < q + 8; j++)
            if (a.u8[j] !== b.u8[j]) {
              why.push(`near ${q.toString(16)}`);
              break;
            }
        }
    }
    done++;
    console.log(
      why.length ? 'WRONG' : 'ok   ',
      `pick ${String(done).padStart(3)} ${op}${n > 1 ? ` ${c + 1}/${n}` : ''}`.padEnd(22),
      `${((performance.now() - t) / 1000).toFixed(1)} s ${why.join('; ')}`,
    );
    if (why.length) {
      wrong++;
      break walk;
    }
  }
  if (halt) break;
}
const all = Object.keys(OPS),
  rest = all.filter(o => !seen.has(o));
let same = true;
for (const p of [FP >> 12, (FP >> 12) + 1, ARR >> 12, HEAP >> 12, 0, TRAP_STACK >> 12, GC_STACK >> 12])
  if (Buffer.compare(Buffer.from(a.u8.buffer, p << 12, 4096), Buffer.from(b.u8.buffer, p << 12, 4096))) same = false;
console.log(
  `${done} picks by one light, ${seen.size} of ${all.length} instructions${rest.length ? ' (not ' + rest.join(' ') + ')' : ''}, ${met.toLocaleString('en')} encounters, ${ticks.toLocaleString('en')} ticks, ${((performance.now() - t0) / 60000).toFixed(1)} minutes; all pages the same at the end: ${same}; ${wrong ? 'STOPPED' : 'WALKED'}`,
);
process.exit(wrong || !same ? 1 : 0);
