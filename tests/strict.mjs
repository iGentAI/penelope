// The universe compiles itself twice from the same state: once translated, once in the reference interpreter, which also refuses
// unaligned accesses. All 256 MB, the registers and the pick count must agree. Slow (a minute or two).
import { Universe, CORE } from '../tools/genesis.mjs';
import { step } from '../host/interp.mjs';
import { SYS, STACK_BASE } from '../host/isa.mjs';
const n = +(process.argv[2] || 99),
  U = new Universe();
U.seed();
U.boot();
const m = U.m,
  start = Buffer.from(m.u8.slice(0, 0x10000000)),
  T0 = m.T,
  files = CORE.slice(0, n);
let t = performance.now();
U.regrow(files);
const jit = Buffer.from(m.u8.slice(0, 0x10000000)),
  T1 = m.T,
  a = [m.pc, m.fp];
console.log(`translated: ${((T1 - T0) / 1e6).toFixed(1)}M picks in ${(performance.now() - t).toFixed(0)} ms`);
m.u8.set(start);
m.T = T0;
m.strict = true;
m.run = () => {
  while (step(m));
  return 'halt';
};
t = performance.now();
U.regrow(files);
const T2 = m.T,
  s = (performance.now() - t) / 1000;
console.log(
  `interpreted, aligned accesses only: ${((T2 - T0) / 1e6).toFixed(1)}M picks in ${s.toFixed(0)} s (${((T2 - T0) / s / 1e6).toFixed(1)}M a second)`,
);
const now = Buffer.from(m.u8.buffer, 0, 0x10000000);
let at = -1;
if (!now.equals(jit))
  for (let i = 0; i < 0x10000000; i++)
    if (now[i] !== jit[i]) {
      at = i;
      break;
    }
const ok = at < 0 && T1 === T2 && a[0] === m.pc && a[1] === m.fp;
console.log(
  ok
    ? 'ok: identical in every byte, register and pick'
    : `WRONG: first difference at ${at < 0 ? 'none' : '0x' + at.toString(16)}, picks ${T1} and ${T2}`,
);
process.exit(ok ? 0 : 1);
