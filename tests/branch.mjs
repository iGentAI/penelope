// Two threads of history that compile different programs to the same place: neither may run the other's code.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Cosmos } from '../host/cosmos.mjs';
import { Past } from '../host/past.mjs';
const root = new URL('..', import.meta.url).pathname,
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/' + f))),
  dec = new TextDecoder();
let said = [];
const c = new Cosmos({
  sys: (n, v) => {
    const m = c.m,
      a = Number(BigInt.asUintN(32, v));
    if (n === 1) said.push(dec.decode(m.u8.slice(a + 8, a + 8 + m.u32[(a >> 2) + 1])));
  },
});
const code = new WebAssembly.Module(inf('code.bin'));
c.load(inf('image.bin'));
c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
const enc = s => new TextEncoder().encode(s),
  install = (name, src) => c.happen({ k: 1, a: [name.length, src.length], s: enc(name + src) }),
  call = f => {
    said = [];
    c.happen({ k: 4, a: [f.length], s: enc(f) });
    return said.join('|');
  };
c.happen({ k: 16, a: [900, 600, 256] });
const n0 = c.cur.events.length,
  body = k =>
    `fn twist(x: Int) -> Int = x * ${k} + 1\nfn main() { var s = 0; for i in 0..10 { s += twist(i) }; Boot.log("sum \${s}") }`;
install('Cell', body(2));
const a = call('Cell.main');
say(a.includes('sum 100'), `first thread: ${a}`);
c.seek(n0);
install('Cell', body(3));
const b = call('Cell.main');
say(b.includes('sum 145'), `second thread, same place in memory: ${b}`);
const A = c.branches[0],
  B = c.branches[1];
said = [];
c.seek(A.events.length, A);
say(said.join().includes('sum 100'), `back on the first: ${said.join('|')}`);
said = [];
c.seek(B.events.length, B);
say(said.join().includes('sum 145'), `and on the second: ${said.join('|')}`);
// the twin must know the difference as well
const P = new Past(c, code);
let out = [];
P.open().m.sys = (n, v) => {
  const m = P.twin.m,
    x = Number(BigInt.asUintN(32, v));
  if (n === 1) out.push(dec.decode(m.u8.slice(x + 8, x + 8 + m.u32[(x >> 2) + 1])));
};
for (const [br, want] of [
  [A, 'sum 100'],
  [B, 'sum 145'],
  [A, 'sum 100'],
]) {
  c.seek(br.events.length, br);
  const e = br.events[br.events.length - 1];
  out = [];
  let n = 0;
  P.approach(e.T0, 0);
  while (P.twin.m.T < e.T1) {
    const r = P.take(1e6);
    if (!r) break;
    n += r.n;
  }
  say(out.join().includes(want), `recorded (${n} rows): ${out.join('|')}`);
}
process.exit(bad ? 1 : 0);
