// Deep recursion, runaway recursion, traps inside deep recursion, collections far down the stack, and NaNs.
import { Universe } from '../tools/genesis.mjs';
import { step } from '../host/interp.mjs';
const U = new Universe();
U.seed();
U.boot();
U.regrow();
let out = '';
U.print = t => {
  out += t;
};
let bad = 0;
const show = (name, src, want) => {
  out = '';
  const t = U.m.T,
    c = performance.now();
  U.event(1, 'D', src + '\nfn go() { @sys(1, main()) }');
  U.event(4, 'D.go');
  const ok = want.test(out);
  if (!ok) bad++;
  console.log(
    ok ? 'ok   ' : 'WRONG',
    name.padEnd(32),
    out.slice(0, 150),
    `(${((U.m.T - t) / 1e6).toFixed(1)}M picks, ${(performance.now() - c).toFixed(0)} ms)`,
  );
};
show(
  '100,000 nested calls',
  'fn f(n) = if n == 0 then 0 else 1 + f(n - 1)\nfn main() = Str.of_int(f(100000))',
  /^100000$/,
);
show(
  'runaway recursion',
  'fn f(n) = 1 + f(n + 1)\nfn main() = match attempt(fn() f(0)) { Ok(_) => "finished?", Err(e) => e }',
  /too many nested calls/,
);
show('and the universe still works', 'fn main() = Str.of_int(List.sum(List.range(0, 101)))', /^5050$/);
show(
  'trap 50,000 calls down',
  'fn f(n, a: Array<Int>) = if n == 0 then a[7] else 1 + f(n - 1, a)\nfn main() = match attempt(fn() f(50000, #[1, 2])) { Ok(_) => "no trap?", Err(e) => Str.sub(e, 0, 18) }',
  /^index out of range$/,
);
show(
  'collections 20,000 calls down',
  'fn f(n) -> List<Int> { if n == 0 { return [] }; let keep = List.range(0, 60); let r = f(n - 1); if List.sum(keep) != 1770 { fail("lost") }; if n % 100 == 0 then [n, ..r] else r }\nfn main() = Str.of_int(List.len(f(20000)))',
  /^200$/,
);
show(
  'nan bits',
  'fn bits(x: Float) -> Int = @bits(x)\nfn z() = 0.0\nfn main() { let n = z() / z(); let m = sqrt(-1.0 - z()); Str.join([Str.hex(bits(n), 16), Str.hex(bits(m), 16), Str.hex(bits(-n), 16), Str.hex(bits(n * 2.0 - m), 16), Str.hex(bits(fabs(-m)), 16), Str.of_bool(n == n)], " ") }',
  /^7ff8000000000000 7ff8000000000000 fff8000000000000 7ff8000000000000 7ff8000000000000 false$/,
);
process.exit(bad ? 1 : 0);
