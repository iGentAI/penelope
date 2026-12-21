// A hand from outside turns vanes: in a dot of the screen, in the colour of the paper, in programs old and new. Everything must notice, the
// translated programs too, and time must run back and forth over it. The twin that replays the past has to see the same.
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Cosmos, HAND, strays } from '../host/cosmos.mjs';
import { Past } from '../host/past.mjs';
import { Symbols } from '../host/symbols.mjs';
import { rng } from './rng.mjs';
const root = new URL('..', import.meta.url).pathname,
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/' + f))),
  dec = new TextDecoder(),
  enc = s => new TextEncoder().encode(s),
  said = [];
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
const c = new Cosmos({
    sys: (k, v) => {
      if (k !== 1) return;
      const a = Number(BigInt.asUintN(32, BigInt(v)));
      said.push(dec.decode(c.m.u8.slice(a + 8, a + 8 + c.m.u32[(a >> 2) + 1])));
    },
  }),
  code = new WebAssembly.Module(inf('code.bin'));
c.load(inf('image.bin'));
c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
const m = c.m,
  hash = () => {
    const h = crypto.createHash('sha1'),
      b = m.u8;
    h.update(b.subarray(0, 0x1000000));
    for (let y = 0; y < 600; y++) h.update(b.subarray(0x1000000 + y * 16384, 0x1000000 + y * 16384 + 3200));
    h.update(b.subarray(0x2800000, 0x10000000));
    return h.digest('hex').slice(0, 12);
  },
  marks = [],
  ev = (k, a = [], s = null) => {
    c.happen({ k, a, s: s && enc(s) });
    marks.push([c.at, hash()]);
  };
const program = s => {
    ev(1, [4, s.length], 'Cell' + s);
  },
  ask = s => {
    const t = `fn go() { Boot.log(${s}) }`;
    ev(1, [5, t.length], 'Asked' + t);
    ev(4, [8], 'Asked.go');
    return said.pop();
  },
  pixel = (x, y) => m.u32[(0x1000000 >> 2) + y * 4096 + x] & 0xffffff,
  hand = (a, b) => ev(HAND, [a, b]);
ev(16, [800, 600, 256]);
ev(32, [], 'law');
const T = m.T;
// a dot of the screen
const dot = 0x1000000 + 4 * (300 * 4096 + 700),
  was = pixel(700, 300);
hand(dot + 1, 7);
say(
  pixel(700, 300) === (was ^ 0x8000) && m.T === T,
  `a dot was ${was.toString(16)} and is ${pixel(700, 300).toString(16)}; no pick was made`,
);
ev(24);
c.snap();
ev(18, [5, 5]);
say(pixel(700, 300) === was, 'and is painted over by the next moment');
// the colour of the paper
const place = +ask('Str.of_int(Mem.addr(Shell.u.t) + 16)'),
  paper = m.u32[place >> 2];
hand(place + 1, 6);
ev(16, [800, 600, 256]);
const now = pixel(700, 300);
say(now !== was, `the paper was ${was.toString(16)} (stored as ${paper.toString(16)}) and is ${now.toString(16)}`);
// a program that was just written, and one the universe was packed with
program('fn f(n) { var k = n; while k < 0 { k += 5 }; k + 1 }\nfn main() = f(41)');
say(ask('Str.of_int(Cell.main())') === '42', 'a new program answers 42');
const S = new Symbols(m),
  find = (mod, name, op, imm) => {
    S.refresh();
    const f = S.list.filter(f => f.mod === mod && f.name === name).pop();
    for (let a = f.addr; a < f.addr + 4 * f.size; a += 4) {
      const w = m.i32[a >> 2];
      if ((w & 255) === op && (op === 0x02 ? w >> 16 : w >> 24) === imm) return a;
    }
    throw new Error('not found');
  };
hand(find('Cell', 'f', 0x28, 1) + 3, 3);
say(ask('Str.of_int(Cell.f(41))') === '50', 'one vane turned in it, and f(41) is 50');
say(ask('Str.of_int(Light.dx(1))') === '1', 'Light.dx(1) is 1');
hand(find('Light', 'dx', 0x02, 1) + 2, 1);
say(ask('Str.of_int(Light.dx(1))') === '3', 'one vane turned in a program the universe came with, and it is 3');
say(m.entries.size < 1500, 'the translations made in advance were given up: ' + m.entries.size);
ev(22, [16000, 1.7e12]);
ev(24);
c.snap();
program('fn main() = 7');
ev(32, [], 'cloth');
ev(18, [300, 300]);
// back and forth
const r = rng(9),
  kept = new Map();
let right = 0;
if (process.argv.includes('show'))
  for (const n of [5, 10, 13]) {
    c.seek(n);
    kept.set(n, m.u8.slice(0, 0x10000000));
  }
const differ = n => {
  const o = kept.get(n),
    d = [];
  if (o)
    for (let i = 0; i < 0x10000000 && d.length < 10; i++)
      if (o[i] !== m.u8[i]) {
        d.push(`${i.toString(16)}: ${o[i].toString(16)} now ${m.u8[i].toString(16)}`);
        i |= 4095;
      }
  return d.join('  ');
};
for (let i = 0; i < 40; i++) {
  const [n, h] = marks[r.below(marks.length)];
  c.seek(n);
  if (hash() === h) right++;
  else console.log('   wrong at moment', n, 'kind', c.cur.events[n - 1].k, differ(n));
  if (i % 7 === 3) c.snap();
}
say(right === 40, `${right} of 40 jumps led to what had been there`);
c.seek(marks[marks.length - 1][0]);
// the past knows who it was
const P = new Past(c, code),
  k = c.cur.events.findIndex(e => e.k === HAND && e.a[0] === place + 1),
  w = P.writer(place, 4, m.T);
say(!!w && w.outside && w.k === k, `who gave the paper this colour? somebody outside, in moment ${w && w.k + 1}`);
const w2 = P.writer(place, 4, c.cur.events[k].T0);
say(!w2 || w2.k < k, 'and before that: ' + (w2 ? `pick ${w2.T}` : 'it had been there since the beginning'));
P.exactly(c.cur.events[c.cur.events.length - 1].T0);
const t = P.twin;
t.seek(c.cur.events.length, c.cur);
say(
  Buffer.from(t.m.u8.buffer, 0, 0x1000000).equals(Buffer.from(m.u8.buffer, 0, 0x1000000))
    && Buffer.from(t.m.u8.buffer, 0x2800000, 0xd800000).equals(Buffer.from(m.u8.buffer, 0x2800000, 0xd800000)),
  'the twin has come to the same end',
);
say(strays.n === 0, 'and whatever was lived again began and ended at the picks on record');
process.exit(bad ? 1 : 0);
