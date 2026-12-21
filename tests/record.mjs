// Recorded rows, checked three ways: against the reference interpreter row by row; by unweaving a whole stretch from its rows alone;
// and against the plain translated run. The stretch: the universe compiling one of its own modules.
import fs from 'node:fs';
import { Universe } from '../tools/genesis.mjs';
import { Recorder, ROWS } from '../host/record.mjs';
import { SYS, STACK_BASE } from '../host/isa.mjs';
const U = new Universe();
U.seed();
U.boot();
U.regrow();
const m = U.m,
  src = fs.readFileSync(new URL('../weft/std/' + (process.argv[2] || 'List') + '.weft', import.meta.url)),
  begin = () => {
    m.i64[0x100 >> 3] = 1n;
    const nm = Buffer.from('Copy');
    m.u8.set(nm, 0xc00000);
    m.u8.set(src, 0xc00000 + nm.length);
    m.i64[0x108 >> 3] = BigInt(nm.length);
    m.i64[0x110 >> 3] = BigInt(src.length);
    m.start(m.u32[SYS.EVENT >> 2]);
  };
U.print = () => {};
begin();
const start = Buffer.from(m.u8.slice(0, 0x10000000)),
  T0 = m.T,
  regs = [m.pc, m.fp];
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
let t = performance.now();
m.run();
const T1 = m.T,
  end = Buffer.from(m.u8.slice(0, 0x10000000));
console.log(`plain: ${((T1 - T0) / 1e6).toFixed(2)}M picks in ${(performance.now() - t).toFixed(0)} ms`);
const again = () => {
  m.u8.set(start);
  m.T = T0;
  [m.pc, m.fp] = regs;
};
again();
const R = new Recorder(m),
  parts = [];
t = performance.now();
let spent = 0;
for (;;) {
  const c = performance.now(),
    n = R.record(1e6);
  spent += performance.now() - c;
  parts.push(R.rows.slice(0, 8 * n));
  if (R.halted) break;
}
console.log(
  `recorded in ${spent.toFixed(0)} ms, of which ${R.ms.toFixed(0)} translating ${R.compiles} pieces; ${((T1 - T0) / (spent - R.ms) / 1000).toFixed(0)}M rows a second`,
);
say(
  m.T === T1 && Buffer.from(m.u8.buffer, 0, 0x10000000).equals(end),
  'recording changes nothing: same memory, same number of picks',
);
const total = parts.reduce((n, p) => n + p.length / 8, 0);
say(total === T1 - T0, `${total} rows for ${T1 - T0} picks`);
// unweave: from the last row to the first
let pc = -1,
  fp = -1;
for (const p of parts.slice().reverse())
  for (let o = p.length - 8; o >= 0; o -= 8) {
    const f = p[o + 3] >>> 28,
      a = p[o + 4];
    if (f & 1) {
      if ((f & 6) === 6 || !(f & 14)) {
        m.dv.setUint32(a, p[o + 6], true);
        m.dv.setUint32(a + 4, p[o + 7], true);
      } else if (f & 2) m.u8[a] = p[o + 6];
      else if (f & 4) m.dv.setUint16(a, p[o + 6], true);
      else m.dv.setUint32(a, p[o + 6], true);
    }
    pc = p[o];
    fp = p[o + 1];
  }
const now = Buffer.from(m.u8.buffer, 0, 0x10000000);
say(now.equals(start) && pc === regs[0] && fp === regs[1], 'unweaving all rows restores all 256 MB and the registers');
if (!now.equals(start)) {
  let n = 0;
  for (let i = 0; i < 0x10000000 && n < 5; i++)
    if (now[i] !== start[i]) {
      console.log('   0x' + i.toString(16), now[i], start[i]);
      n++;
    }
}
if (process.env.SHOW)
  for (let i = 0; i < +process.env.SHOW; i++)
    console.log(
      '  row',
      i,
      [...parts[0].slice(8 * i, 8 * i + 8)].map(x => x.toString(16)).join(' '),
      U.where(parts[0][8 * i]),
    );
// every row against the interpreter
again();
const ref = new Recorder(m);
let o = 0,
  k = 0,
  first = null;
const N = Math.min(total, +(process.argv[3] || 3e6));
t = performance.now();
let row = 0;
while (row < N && !first) {
  const c = ref.step(0);
  if (!c) break;
  for (let i = 0; i < c; i++, row++) {
    if (8 * o >= parts[k].length) {
      k++;
      o = 0;
    }
    for (let j = 0; j < 8; j++)
      if (parts[k][8 * o + j] !== ref.rows[8 * i + j])
        first = `row ${row} word ${j}: recorded ${[...parts[k].slice(8 * o, 8 * o + 8)].map(x => x.toString(16))} interpreter ${[...ref.rows.slice(8 * i, 8 * i + 8)].map(x => x.toString(16))}`;
    o++;
  }
}
say(
  !first,
  first
    || `${row.toLocaleString('en')} rows are what the interpreter writes (${((performance.now() - t) / 1000).toFixed(0)} s)`,
);
process.exit(bad ? 1 : 0);
