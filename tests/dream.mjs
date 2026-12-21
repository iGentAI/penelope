// Is a dream exact? The same events happen in a dream, run by Dream.weft inside a universe, and in a second universe that begins as the
// dream did and runs natively. After every event both must have used as many picks, and all 256 MB must be the same. Then the dream
// comes true, and both go on side by side.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Machine } from '../host/machine.mjs';
import { rng } from './rng.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  dist = path.resolve(root, process.env.DIST || 'dist'),
  dec = new TextDecoder(),
  inf = f => zlib.inflateRawSync(fs.readFileSync(path.join(dist, f)));
let bad = 0;
const ok = (b, s) => {
  console.log(b ? 'ok   ' : 'WRONG', s);
  if (!b) bad++;
};
const code = new WebAssembly.Module(inf('code.bin')),
  img = inf('image.bin'),
  u = new Uint32Array(img.buffer.slice(img.byteOffset, img.byteOffset + img.length)),
  n = u[0],
  said = [];
const fresh = () => {
  const m = new Machine({
    sys: (k, v) => {
      if (k !== 1) return;
      const a = Number(BigInt.asUintN(32, BigInt(v))),
        s = dec.decode(m.u8.slice(a + 8, a + 8 + m.u32[(a >> 2) + 1]));
      said.push(s);
      if (/^(error|FAIL)/.test(s)) ok(false, s);
    },
  });
  return m;
};
const M = fresh();
for (let i = 0; i < n; i++) M.u32.set(u.subarray(4 + n + i * 1024, 4 + n + (i + 1) * 1024), u[3 + i] * 1024);
M.scan();
const base = M.funcs.slice();
M.adopt(base, new WebAssembly.Instance(code, M.imports));
const begin = (m, k, a = [], s = '') => {
    const b = Buffer.from(s, 'utf8');
    m.i64[0x100 >> 3] = BigInt(k);
    for (let i = 0; i < 8; i++) m.i64[(0x108 >> 3) + i] = BigInt(Math.round(a[i] || 0));
    m.i64[0x148 >> 3] = BigInt(b.length);
    m.u8.set(b, 0xc00000);
    if (k === 16) {
      m.i64[0x200 >> 3] = BigInt(a[0]);
      m.i64[0x208 >> 3] = BigInt(a[1]);
      m.i64[0x210 >> 3] = BigInt(a[2]);
    }
    m.start(m.u32[0x40 >> 2]);
  },
  send = (m, k, a, s) => {
    begin(m, k, a, s);
    m.run();
  };
const boot = (m, name, text) => {
    const a = Buffer.from(name),
      b = Buffer.from(text, 'utf8');
    send(m, 1, [a.length, b.length], name + text);
  },
  call = (m, name) => send(m, 4, [name.length], name);
if (process.argv.includes('new')) boot(M, 'Dream', fs.readFileSync(path.join(root, 'weft/worlds/Dream.weft'), 'utf8'));
boot(
  M,
  'Lab',
  `var d: Option<Dream.Dream> = None
fn it() -> Dream.Dream = unwrap(d, "no dream")
fn say() { let x = it(); Boot.log(Str.join(List.map([Mem.addr(x.rt), x.pc, x.fp, x.picks, if x.on then 1 else 0, x.pages], Str.of_int), " ") ++ " " ++ x.wrong) }
fn sleep() { d = None; let x = Dream.asleep(); d = Some(x); say() }
fn go() { let s = Shell.text_in(); let i = Str.index(s, '|', 0); let ns = List.map(Str.words(Str.sub(s, 7, i - 7)), fn(w) or_else(Str.to_int(w), 0)); let x = it(); Dream.begin(x, List.head(ns), Arr.of_list(List.tail(ns)), Str.from(s, i + 1)); while x.on { Dream.run(x, 1000000); () }; say() }
fn horn() { let x = it(); Dream.come_true(x) }`,
);
send(M, 16, [1100, 700, 256]);
send(M, 32, [], 'law');
send(M, 22, [16000, 1.7e12]);
let t = performance.now(),
  T0 = M.T;
call(M, 'Lab.sleep');
const state = () => {
  const v = said.pop().split(' ');
  return { rt: +v[0], pc: +v[1], fp: +v[2], T: +v[3], on: +v[4], pages: +v[5], wrong: v.slice(6).join(' ') };
};
let S = state();
console.log(
  `asleep after ${(performance.now() - t).toFixed(0)} ms, ${((M.T - T0) / 1e6).toFixed(1)}M picks; ${S.pages} pages`,
);
// where a page of the dream lies
const lies = p => (((p << 12) >>> 0) + M.u32[(S.rt + 8 + 8 * p) >> 2]) >>> 0,
  N = fresh();
for (let p = 0; p < 65536; p++) {
  const q = lies(p);
  N.u8.copyWithin;
  N.u8.set(M.u8.subarray(q, q + 4096), p << 12);
}
N.scan();
N.adopt(base, new WebAssembly.Instance(code, N.imports));
N.T = 0;
ok(N.u32[0x60 >> 2] === M.u32[0x60 >> 2], `the dream has the same programs, up to 0x${N.u32[0x60 >> 2].toString(16)}`);
const differ = () => {
  for (let p = 0; p < 65536; p++) {
    const q = lies(p) >> 2,
      a = p << 10;
    for (let i = 0; i < 1024; i++)
      if (N.u32[a + i] !== M.u32[q + i])
        return `0x${((a + i) * 4).toString(16)}: ${M.u32[q + i].toString(16)} in the dream, ${N.u32[a + i].toString(16)} awake`;
  }
  return '';
};
let outer = 0,
  inner = 0,
  ms = 0;
const both = (k, a = [], s = '', look = true) => {
  send(N, k, a, s);
  const T = M.T,
    t = performance.now();
  {
    const x = 'Lab.go ' + [k, ...a.map(Math.round)].join(' ') + '|' + s,
      b = Buffer.from(x);
    M.i64[0x100 >> 3] = 4n;
    M.i64[0x108 >> 3] = 6n;
    M.i64[0x148 >> 3] = BigInt(b.length);
    M.u8.set(b, 0xc00000);
    M.start(M.u32[0x40 >> 2]);
    M.run();
  }
  ms += performance.now() - t;
  outer += M.T - T;
  const was = S.T;
  S = state();
  inner += S.T - was;
  const d = look ? differ() : '';
  const right = S.T === N.T && !d && !S.wrong;
  if (!right)
    ok(false, `event ${k} ${a.join(' ')} ${s.slice(0, 40)}: ${S.T} picks in the dream, ${N.T} awake. ${d} ${S.wrong}`);
  return right;
};
ok(!differ(), 'it begins as a copy');
const r = rng(5);
let fine = 0,
  all = 0;
const e = (...x) => {
  all++;
  if (both(...x)) fine++;
  else process.exit(1);
};
e(16, [900, 600, 256]);
e(32, [], 'home');
for (let i = 0; i < 6; i++) e(22, [16000 + i, 1.7e12]);
e(24);
e(32, [], 'world:Sky');
e(22, [16000, 1.7e12]);
e(32, [], 'warp:law');
for (const c of 'x + 1') e(17, [0, 0], c);
for (let i = 0; i < 25; i++) e(22, [16000, 1.7e12], '', i % 5 === 4);
e(17, [8, 0]);
for (let i = 0; i < 40; i++) {
  const q = r.below(8),
    x = r.below(900),
    y = r.below(600);
  if (q < 3) e(18, [x, y], '', i % 8 === 0);
  else if (q < 5) e(22, [16000, 1.7e12 + i], '', false);
  else if (q === 5) e(21, [x, y, r.below(400) - 100, 0], '', false);
  else if (q === 6) {
    e(19, [x, y, 0, 0, 1], '', false);
    e(20, [x, y, 0], '', false);
  } else e(32, [], ['weft', 'world:Table', 'letters', 'src:Font', 'signs'][r.below(5)]);
}
{
  const s =
    'fn f(n) = if n < 2 then n else f(n - 1) + f(n - 2)\nfn deep(n) = if n == 0 then 0 else 1 + deep(n - 1)\nfn main() { var a = []; for i in 0..200000 { a = [i, ..a] }; let r = attempt(fn() deep(1000000)); let q = attempt(fn() (#[1, 2])[7]); let z = attempt(fn() 1 / (f(1) - 1)); Boot.log(Str.of_int(f(17) + List.sum(a))); Boot.log(Show.show(@typeof(r), r)) }';
  e(1, [4, s.length], 'Cell' + s);
  e(4, [9], 'Cell.main');
}
e(24);
ok(
  fine === all,
  `${fine} of ${all} events went the same way, dreamt and awake: ${(inner / 1e6).toFixed(0)}M picks, and all of memory`,
);
console.log(
  `one pick in the dream costs ${(outer / inner).toFixed(1)} picks out here; ${(inner / ms / 1e3).toFixed(0)}M picks a second; ${S.pages} pages`,
);
// the gate of horn
// Out here other programs are written meanwhile to the very places where the dream has put its own: whoever translates them must notice.
{
  const s = 'fn main() { Boot.log("this was outside") }\nfn f(n) = n * 1000\nfn deep(n) = n';
  boot(M, 'Cell', s);
  call(M, 'Cell.main');
  ok(said.pop() === 'this was outside', 'a program outside, at the same address as one in the dream');
}
t = performance.now();
T0 = M.T;
call(M, 'Lab.horn');
console.log(`true after ${(performance.now() - t).toFixed(0)} ms, ${((M.T - T0) / 1e6).toFixed(1)}M picks`);
send(N, 16, [1100, 700, 256]);
{
  const hp = N.u32[0x80 >> 2];
  N.i64[hp >> 3] = 1n << 32n;
  N.i64[(hp >> 3) + 1] = 0n;
  N.i64[0x80 >> 3] = BigInt(hp + 16);
} // the moment in which it came true ends in the new world, and leaves its Ok(()) there
const same = () => {
  for (let i = 0; i < 0x4000000; i++)
    if (M.u32[i] !== N.u32[i]) {
      const a = i * 4;
      if ((a >= 0x2a00000 && a < 0x3000000) || (a >= 0xc00000 && a < 0x1000000) || a === 0x108 || a === 0x110) continue;
      if (a >= 0x1000000 && a < 0x2800000) {
        const x = i & 4095,
          y = (i - 0x400000) >> 12;
        if (x >= 1100 || y >= 700) continue;
      }
      return `0x${a.toString(16)}: ${M.u32[i].toString(16)} where the dream came true, ${N.u32[i].toString(16)} awake`;
    }
  return '';
};
{
  const d = same();
  ok(!d, 'the dream has come true ' + d);
}
const go2 = (k, a, s) => {
  send(M, k, a, s);
  send(N, k, a, s);
};
go2(32, [], 'cloth');
for (let i = 0; i < 5; i++) go2(22, [16000, 1.7e12]);
go2(4, [9], 'Cell.main');
ok(
  said.slice(-4).join() === said.slice(-2).join() + ',' + said.slice(-2).join() && said.slice(-2)[0] === '19999901597',
  'the program from the dream runs, not the one from outside',
);
{
  const s = 'fn main() { Boot.log("awake") }\nfn other(x) = x * 3';
  go2(1, [4, s.length], 'Cell' + s);
  go2(4, [9], 'Cell.main');
}
go2(24, []);
{
  const d = same();
  ok(!d, 'and life goes on in it as it would have ' + d);
} // and time runs back and forth through the gate
{
  const crypto = await import('node:crypto'),
    { Cosmos } = await import('../host/cosmos.mjs'),
    c = new Cosmos({
      sys: (k, v) => {
        if (k !== 1) return;
        const a = Number(BigInt.asUintN(32, BigInt(v)));
        said.push(dec.decode(c.m.u8.slice(a + 8, a + 8 + c.m.u32[(a >> 2) + 1])));
      },
    }),
    enc = s => new TextEncoder().encode(s);
  c.load(new Uint8Array(img.buffer.slice(img.byteOffset, img.byteOffset + img.length)));
  c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
  const hash = () => {
      const h = crypto.createHash('sha1'),
        b = c.m.u8;
      h.update(b.subarray(0, 0x1000000));
      h.update(b.subarray(0x2800000, 0x10000000));
      return h.digest('hex').slice(0, 12);
    },
    marks = [],
    ev = (k, a = [], s = null) => {
      c.happen({ k, a, s: s && enc(s) });
      if (c.at % 23 === 0 || k === 1) marks.push([c.at, hash()]);
    },
    eva = (n, s) => {
      ev(1, [5, s.length], 'Asked' + s);
      ev(4, [8], 'Asked.go');
    };
  ev(16, [1100, 700, 256]);
  if (process.argv.includes('new')) {
    const s = fs.readFileSync(path.join(root, 'weft/worlds/Dream.weft'), 'utf8');
    ev(1, [5, Buffer.from(s).length], 'Dream' + s);
    eva(0, 'fn go() { Dream.posing = false }');
  }
  ev(32, [], 'world:Dream');
  eva(0, 'fn go() { Dream.fall(Dream.bed) }');
  for (let i = 0; i < 40; i++) ev(22, [16000, 1.7e12]);
  eva(
    0,
    'fn go() { Dream.tell(Dream.bed, 1, #[4, 23], "Cellfn main() = 40 + 2     "); Dream.tell(Dream.bed, 32, #[], "cloth") }',
  );
  for (let i = 0; i < 20; i++) ev(22, [16000, 1.7e12]);
  ev(24);
  c.snap();
  const before = [c.at, hash()];
  {
    const s = 'fn main() { Boot.log("outside again") }';
    ev(1, [4, s.length], 'Cell' + s);
    ev(4, [9], 'Cell.main');
  }
  eva(0, 'fn go() { Dream.open_horn(unwrap(Dream.bed.d, "awake?")) }');
  ev(22, [16000, 1.7e12]);
  const at = [c.at, hash()];
  for (let i = 0; i < 5; i++) ev(22, [16000, 1.7e12]);
  {
    const s = 'fn go() { let g = Boot.global("Cell", "main"); Boot.log(Str.of_int(Repl.call0(g))) }';
    eva(0, s);
  }
  const says = said.pop();
  ok(says === '42' && c.m.u32[0x60 >> 2] > 0, `after the gate the program of the dream answers: ${says}`);
  ev(24);
  c.snap();
  const end = [c.at, hash()];
  let right = 0,
    tried = 0;
  const all = [...marks, before, at, end];
  for (let i = 0; i < 24; i++) {
    const [n, h] = all[r.below(all.length)];
    c.seek(n);
    tried++;
    if (hash() === h) right++;
  }
  c.seek(end[0]);
  ok(
    hash() === end[1] && right === tried,
    `${right} of ${tried} jumps through time, back and forth through the gate of horn, led to the same memory`,
  );
}
console.log('said:', said.slice(-4).join(' | '));
process.exit(bad ? 1 : 0);
