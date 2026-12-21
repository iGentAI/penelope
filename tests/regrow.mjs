// The second generation: the compiler inside the universe compiles its own sources and takes over. Then it is given a program with a
// little of everything (T.weft). What that has to say is written down here.
import fs from 'node:fs';
import { Universe } from '../tools/genesis.mjs';

const WANT = `hello from inside
fib 20 = 6765
areas 12.0 6.0 0.0
collatz 27 = 111
0 is zero
1 is small
3 is small
7 is medium
10 is large
-1 is minus one
counter 3
record P { x: 3, y: 30, name: "pat" } P { x: 9, y: 30, name: "pat" }
list [1, 4, 9] [1, 2, 5, 9]
sieve 1229
opts Some((1, "two", [3.5])) Circle(1.25) #[1, 2]
floats 0.3 0.333333333333333 1.0e30 123456.789 -0.00012 100.0
caught it
Str.sub out of range
dict 998001 1000 true true
a|b||c one 2 2 00beef
fixed 3.14 -3 1.00 mod 2 -1 -3
ok    T: loop counters do not disturb their start
ok    T: arithmetic`.split('\n');
const said = [],
  u = new Universe(s => said.push(s));
u.seed();
u.boot();
const t = performance.now(),
  T0 = u.m.T,
  before = u.m.u32[0x60 >> 2];
u.regrow();
console.log(
  `generation 2 in ${(performance.now() - t).toFixed(0)} ms, ${(u.m.T - T0).toExponential(3)} picks, ${((u.m.u32[0x60 >> 2] - before) / 1024).toFixed(0)} KB of programs`,
);
u.event(1, 'T', fs.readFileSync(new URL('./T.weft', import.meta.url), 'latin1'));
u.event(4, 'T.run');
u.event(3, 'T');
let bad = 0;
for (let i = 0; i < Math.max(said.length, WANT.length); i++)
  if (said[i] !== WANT[i]) {
    bad++;
    console.log(`WRONG line ${i + 1}: ${said[i]}\n   instead of ${WANT[i]}`);
  }
if (!bad) console.log(`ok    the second compiler: ${WANT.length} lines as they should be`);
process.exit(bad ? 1 : 0);
