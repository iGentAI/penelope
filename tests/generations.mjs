// Three generations of the compiler: the third must come out like the second. How fast it all runs. And, with `lock`, one compilation done by
// the translated code and by the interpreter side by side.   node --stack-size=30000 tests/generations.mjs [lock]
import fs from 'node:fs';
import { Universe, CORE, modName, read } from '../tools/genesis.mjs';
import { STACK_BASE, ilen } from '../host/isa.mjs';
import { lockstep } from './lockstep.mjs';
const u = new Universe(),
  m = u.m;
u.seed();
u.boot();
const c1 = m.u32[24];
u.regrow();
const c2 = m.u32[24];
const T = fs
  .readFileSync(new URL('./T.weft', import.meta.url), 'latin1')
  .replace(
    'fn gcs()',
    `fn b1() { say("fib 35 = \${fib(35)}") }\nfn b2() { say("sieve = \${sieve(5000000)}") }\nfn b3() { say("churn = \${churn(200000)}, collections \${Gc.count}, live \${Gc.live}") }\nfn b4() { var s = 0.0; for i in 1..20000000 { s = s + 1.0 / float(i) }; say("harmonic \${s}") }\nfn gcs()`,
  );
u.event(1, 'T', T);
for (const b of ['b1', 'b2', 'b3', 'b4']) {
  const t = performance.now(),
    p = m.T;
  u.event(4, 'T.' + b);
  const d = performance.now() - t;
  console.log(`   ${b}: ${d.toFixed(0)} ms, ${((m.T - p) / d / 1000).toFixed(0)} million picks/s`);
}
// generation 3: must be the same code as generation 2 once addresses are factored out
const dump = (lo, hi) => {
  const r = [];
  for (let p = lo; p < hi;) {
    const n = m.u32[(p >> 2) + 1] & 0xffffff,
      e = p + 8,
      ops = [];
    for (let q = e; q < e + 4 * n;) {
      const w = m.u32[q >> 2],
        op = w & 255,
        l = ilen(m.i32, q);
      ops.push(w);
      if (op === 4 || op === 0x88 || op === 3) ops.push(op);
      else for (let k = 4; k < l; k += 4) ops.push(m.u32[(q + k) >> 2]);
      q += l;
    }
    r.push(m.u32[(p >> 2) + 1] + ':' + ops.join(','));
    p += (8 + 4 * n + 7) & ~7;
  }
  return r;
};
const c3a = m.u32[24];
for (const f of CORE) u.event(1, modName(f), read(f));
const c3 = m.u32[24];
const g1 = dump(0x10000, c1),
  g2 = dump(c1, c2),
  g3 = dump(c3a, c3);
const same = g2.length === g3.length && g2.every((x, i) => x === g3[i]);
let bad = same ? 0 : 1;
console.log(
  same ? 'ok   ' : 'WRONG',
  `${g1.length}, ${g2.length} and ${g3.length} functions; the third generation ${same ? 'is' : 'is not'} like the second; ${g2.filter((x, i) => x !== g1[i]).length} differ between the first and the second`,
);
if (process.argv[2]) {
  const src = read('compiler/Infer'),
    nm = 'Infer';
  if (
    lockstep(
      u,
      m => {
        m.i64[0x100 >> 3] = 1n;
        m.u8.set(Buffer.from(nm + src, 'latin1'), 0xc00000);
        m.i64[0x108 >> 3] = BigInt(nm.length);
        m.i64[0x110 >> 3] = BigInt(src.length);
        m.start(m.u32[0x40 >> 2]);
      },
      500000,
      4e7,
    ) === false
  )
    bad++;
}
process.exit(bad ? 1 : 0);
