// Threads that are kept and taken up again: the same threads, the same picks, the same memory. And snapshots made in the middle of history.
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Cosmos, strays } from '../host/cosmos.mjs';
import * as Keep from '../host/keep.mjs';
import { rng } from './rng.mjs';
const root = new URL('..', import.meta.url).pathname,
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/' + f))),
  code = new WebAssembly.Module(inf('code.bin')),
  image = inf('image.bin'),
  r = rng(11),
  enc = s => new TextEncoder().encode(s);
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
const fresh = () => {
    const c = new Cosmos({ sys() {} });
    c.load(image.slice());
    c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
    return c;
  },
  hash = c => {
    const h = crypto.createHash('sha1'),
      b = c.m.u8;
    h.update(b.subarray(0, 0x1000000));
    h.update(b.subarray(0x2800000, 0x10000000));
    return h.digest('hex').slice(0, 12);
  };
const c = fresh(),
  ev = (k, a = [], s = null) => {
    c.happen({ k, a, s: s && enc(s), w: 1e12 + 1000 * c.cur.events.length });
  };
ev(16, [1000, 700, 256]);
const some = n => {
  for (let i = 0; i < n; i++) {
    const q = r.below(9);
    if (q < 3) ev(18, [r.below(1000), r.below(700)]);
    else if (q < 5) ev(22, [16000, 1.7e12 + r.below(1e6)]);
    else if (q === 5) ev(21, [500, 400, r.below(300) - 90, 0]);
    else if (q === 6) ev(32, [], ['law', 'weft', 'world:Table', 'loom'][r.below(4)]);
    else if (q === 7) {
      ev(19, [200 + r.below(600), 100 + r.below(500), 0, 0, 1]);
      ev(20, [300, 300, 0]);
    } else {
      ev(24);
      if (r.below(2)) c.snap();
    }
  }
};
some(40);
const h40 = [c.at, hash(c)];
some(30);
const A = c.cur,
  hA = hash(c);
c.seek(h40[0]);
say(hash(c) === h40[1], 'going back');
{
  const s = 'fn main() = 6 * 7';
  ev(1, [4, s.length], 'Cell' + s);
}
some(25);
const B = c.cur,
  hB = hash(c),
  nB = c.at;
c.seek(20);
some(12);
const C = c.cur,
  hC = hash(c);
// one snapshot between others, and then everything again
c.seek(A.events.length - 9, A);
const mid = hash(c);
for (const at of [7, 30, A.events.length - 14]) {
  c.seek(at, A);
  c.snap();
}
c.seek(A.events.length - 9, A);
say(hash(c) === mid, 'snapshots put between others change nothing');
c.seek(A.events.length, A);
say(hash(c) === hA, 'nor the end');
for (let i = 0; i < 12; i++) {
  const n = 1 + r.below(A.events.length);
  c.seek(n, A);
  if (i % 3 === 0) c.snap();
}
c.seek(A.events.length, A);
say(hash(c) === hA, 'nor many of them');
c.seek(B.events.length, B);
say(hash(c) === hB, 'the other thread is as it was');
for (const big of [false, true]) {
  if (big) {
    c.seek(B.events.length, B);
    for (let i = 0; i < 60; i++) {
      ev(22, [16000, i]);
      if (i % 20 === 19) {
        ev(24);
        c.snap();
      }
    }
    while (c.m.T - c.baseT < 2.3e9) {
      ev(32, [], ['weft', 'home', 'law'][c.at % 3]);
    }
    ev(24);
    c.snap();
    some(5);
  }
  const end = hash(c),
    t = performance.now(),
    bytes = await Keep.pack(c, 'abc'),
    d = fresh();
  const u = await Keep.unpack(bytes);
  say(
    u.stamp === 'abc' && !!u.end === big,
    `${c.branches.length} threads, ${c.branches.map(b => b.events.length).join(' + ')} moments: ${(bytes.length / 1024).toFixed(1)} KB${big ? ' with the pages of the end' : ''}, in ${(performance.now() - t).toFixed(0)} ms`,
  );
  const b = Keep.weaveIn(d, u);
  const t2 = performance.now();
  d.seek(b.events.length, b);
  say(
    hash(d) === end && d.m.T === c.m.T,
    `taken up: the same memory at the same pick (${(performance.now() - t2).toFixed(0)} ms)`,
  );
  const q = d.branches[C.id];
  d.seek(q.events.length, q);
  say(hash(d) === hC, 'and at the end of another thread');
  d.seek(h40[0], d.branches[0]);
  say(hash(d) === h40[1], 'and in the past, woven again from the beginning');
  say(
    q.events[25].s === null || q.events[25].s.length === C.events[25].s.length,
    'texts and times are kept: ' + (q.events[25].w === C.events[25].w),
  );
}
// one thread as a link: without the times, put beside what is there already, and woven again. And a thread that has left its parent before that one had left its own
c.seek(9, C);
ev(32, [], 'cloth');
some(6);
const D = c.cur,
  hD = hash(c);
say(
  D.parent === C && D.fork < C.fork,
  `a thread that leaves its parent at ${D.fork}, before that has left its own at ${C.fork}`,
);
const e = fresh(),
  le = (k, a = [], s = null) => e.happen({ k, a, s: s && enc(s), w: 5e11 });
le(16, [640, 480, 256]);
le(32, [], 'loom');
const own = [e.at, hash(e), e.cur];
for (const [name, b, h] of [
  ['A', A, hA],
  ['B', B, null],
  ['C', C, hC],
  ['D', D, hD],
]) {
  c.seek(b.events.length, b);
  const s = Keep.letters(await Keep.packOne(c, 'abc')),
    u = await Keep.unpack(Keep.unletters(s)),
    g = Keep.graft(e, u),
    unknown = g.events.every(x => x.T1 === undefined);
  say(
    unknown && e.cost(g.events.length, g) === Infinity,
    `thread ${name}, ${b.events.length} moments, is ${s.length} letters long; how far it is to its end is not known yet`,
  );
  e.seek(g.events.length, g);
  say(
    hash(e) === (h || hash(c))
      && e.m.T === c.m.T
      && g.events.every((x, i) => x.T0 === b.events[i].T0 && x.T1 === b.events[i].T1 && x.w === b.events[i].w),
    'the same memory, and every moment began and ended at the same pick',
  );
  e.seek(own[0], own[2]);
  say(hash(e) === own[1], 'and one can go back to where one was');
}
{
  c.seek(D.events.length, D);
  const g = Keep.graft(e, await Keep.unpack(await Keep.pack(c, 'abc')));
  e.seek(g.events.length, g);
  say(hash(e) === hD && g.events.length === D.events.length, 'the same out of a file with all threads in it');
}
{
  const s = Keep.letters(await Keep.packOne(c, 'abc')),
    z = Keep.unletters(s);
  let told = 0,
    other = [];
  const ask = async t => {
    try {
      await Keep.unpack(t);
      other.push('accepted');
    } catch (x) {
      if (/torn|not a thread|another version/.test(x.message)) told++;
      else other.push(x.message);
    }
  };
  for (let i = 0; i < 60; i++) {
    const n = 30 + r.below(s.length - 31);
    let t;
    try {
      t = Keep.unletters(s.slice(0, n));
    } catch {
      told++;
      continue;
    }
    await ask(t);
  }
  for (let i = 0; i < 60; i++) {
    const t = z.slice();
    t[25 + r.below(z.length - 25)] ^= 1 << r.below(8);
    if (Keep.stampOf(t) === 'abc') await ask(t);
    else told++;
  }
  say(told === 120, `60 torn links and 60 with one wrong bit, ${told} of them refused in words ${other.slice(0, 3)}`);
}
say(strays.n === 0, 'whatever was lived again began and ended at the picks on record');
process.exit(bad ? 1 : 0);
