// Who wrote it? The quick search against the slow truth: every write of a whole history, recorded and looked through one by one.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Cosmos, strays } from '../host/cosmos.mjs';
import { Past } from '../host/past.mjs';
import { rng } from './rng.mjs';
const root = new URL('..', import.meta.url).pathname,
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/' + f))),
  code = new WebAssembly.Module(inf('code.bin')),
  c = new Cosmos({ sys() {} }),
  r = rng(+(process.argv[2] || 7)),
  N = +(process.argv[3] || 260),
  enc = s => new TextEncoder().encode(s);
c.load(inf('image.bin'));
c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
// a history with everything in it: pages, scrolling, time, a program compiled, collections, snapshots here and there
c.happen({ k: 16, a: [1100, 700, 256] });
const go = s => c.happen({ k: 32, a: [], s: enc(s) });
let snaps = 0;
for (let i = 0; i < 42; i++) {
  const q = i % 14;
  if (q === 0) go(['law', 'loom', 'home', 'weft', 'worlds'][i / 14]);
  else if (q === 3 || q === 4) c.happen({ k: 21, a: [600, 400, 200, 0] });
  else if (q === 6) c.happen({ k: 19, a: [300, 380, 0, 0, 1] });
  else if (q === 7) c.happen({ k: 20, a: [300, 380, 0] });
  else if (q === 9 || q === 10) c.happen({ k: 22, a: [16000, 1e12 + i] });
  else if (q === 12) {
    c.happen({ k: 24, a: [] });
    if (i % 28 > 1) {
      c.snap();
      snaps++;
    }
  } else if (i === 30) {
    const s = 'fn main() = List.sum(List.map(List.range(0, 50), fn(x) x * x))';
    c.happen({ k: 1, a: [4, s.length], s: enc('Cell' + s) });
  } else c.happen({ k: 18, a: [100 + r.below(900), 60 + r.below(600)] });
}
const ev = c.cur.events,
  end = c.m.T;
console.log(`${ev.length} events, ${((end - c.baseT) / 1e6).toFixed(0)}M picks, ${snaps} snapshots`);
const width = f => ((f & 6) === 6 || !(f & 14) ? 8 : f & 2 ? 1 : f & 4 ? 2 : 4);
// choose places that were written at random moments, at random moments later ask about them
const P = new Past(c, code),
  asks = [];
while (asks.length < N) {
  const T = c.baseT + r.below(end - c.baseT - 10);
  const q = P.rows(T, 40);
  if (!q) continue;
  for (let i = 0; i < 40; i++) {
    const f = q[8 * i + 3] >>> 28;
    if (f & 1) {
      asks.push({
        addr: q[8 * i + 4],
        n: width(f),
        T: Math.min(end, T + i + 1 + r.below(asks.length % 3 ? end - T : 3e6)),
      });
      break;
    }
  }
}
for (const a of [0x100, 0x108, 0x110, 0x148, 0x200, 0x208, 0xc00000, 0xc00002, 0x80, 0x90, 0x60])
  asks.push({ addr: a, n: a < 0x1000 ? 8 : 1, T: c.baseT + 1 + r.below(end - c.baseT) });
asks.push({ addr: 0x2f00000, n: 8, T: end }, { addr: 0x9000000, n: 8, T: end });
// the truth
const on = new Uint8Array(0x10000000 >> 15),
  by = new Map();
for (const a of asks)
  for (let w = a.addr >> 3; w <= (a.addr + a.n - 1) >> 3; w++) {
    on[(w >> 3) >> 9] = 1;
    if (!by.has(w)) by.set(w, []);
    by.get(w).push(a);
    a.best = null;
  }
const hot = new Uint8Array((0x10000000 >> 3) >> 3);
for (const w of by.keys()) hot[w >> 3] |= 1 << (w & 7);
let t = performance.now(),
  rows = 0;
const Q = new Past(c, code);
Q.approach(ev[0].T0, 0);
let k = -1;
const bring = j => {
  for (const a of asks)
    if (a.T > ev[j].T0 && Q.brought(ev[j], a.addr, a.n)) a.best = { T: ev[j].T0, k: j, outside: true };
};
bring(0);
k = 0;
for (;;) {
  const q = Q.take(1e6);
  if (!q) break;
  if (Q.where.k !== k) {
    for (let j = k + 1; j <= Q.where.k; j++) bring(j);
    k = Q.where.k;
  }
  const a = q.rows;
  rows += q.n;
  for (let i = 0, o = 0; i < q.n; i++, o += 8) {
    const f = a[o + 3] >>> 28;
    if (!(f & 1)) continue;
    const p = a[o + 4],
      n = width(f),
      w = p >>> 3,
      w2 = (p + n - 1) >>> 3;
    if (!((hot[w >> 3] >> (w & 7)) & 1) && !((hot[w2 >> 3] >> (w2 & 7)) & 1)) continue;
    for (const l of w === w2 ? [by.get(w)] : [by.get(w), by.get(w2)])
      if (l) for (const x of l) if (q.T + i < x.T && p < x.addr + x.n && p + n > x.addr) x.best = { T: q.T + i, k };
  }
  if (q.T + q.n >= end) break;
}
console.log(`the truth: ${rows} rows in ${((performance.now() - t) / 1000).toFixed(1)} s`);
say(rows === end - c.baseT, 'every pick has its row');
// the quick answers
let far = 0,
  outside = 0,
  never = 0,
  wrong = 0,
  ms = 0,
  worst = 0;
for (const a of asks) {
  const t = performance.now(),
    w = P.writer(a.addr, a.n, a.T),
    d = performance.now() - t;
  ms += d;
  if (d > worst) worst = d;
  const b = a.best,
    same = b ? w && w.T === b.T && w.k === b.k && !!w.outside === !!b.outside : w === null;
  if (!b) never++;
  else {
    if (b.outside) outside++;
    if (P.event(a.T - 1) - b.k > 3) far++;
  }
  if (!same && wrong++ < 6)
    console.log(
      '   0x' + a.addr.toString(16),
      a.n,
      'before',
      a.T,
      'truth',
      b,
      'answer',
      w && { T: w.T, k: w.k, outside: w.outside },
    );
}
say(
  wrong === 0,
  `${asks.length} answers, ${far} from far back, ${outside} from outside, ${never} older than history: ${wrong} wrong; ${(ms / asks.length).toFixed(0)} ms each, at worst ${worst.toFixed(0)} ms`,
);
// going back by the rows alone leads to the same state as running there
let same = 0;
const M = new Uint32Array(P.twin.m.mem.buffer, 0, 1 << 26),
  hash = m => {
    let h = 0;
    for (let i = 0; i < m.length; i++) h = (Math.imul(h ^ m[i], 0x01000193) + (h >>> 15)) | 0;
    return h;
  };
const tries = 6;
for (let i = 0; i < tries; i++) {
  const k = 2 + r.below(ev.length - 4),
    T = ev[k].T0 + r.below(ev[k].T1 - ev[k].T0),
    T1 = Math.min(ev[k].T1 - 1, T + 3e5);
  const q = P.rows(T, 1)?.slice();
  if (!q || !q.length) continue;
  const at = P.begun(T, q);
  P.leave();
  P.kept = null;
  P.exactly(at);
  const h = hash(M),
    x = [P.twin.m.pc, P.twin.m.fp];
  P.leave();
  P.kept = null;
  P.sweep(c.cur, 0x9000000, 8, Math.max(ev[k].T0, at - 1000), T1);
  const before = P.twin.m.T,
    un = P.unweave(at);
  if (un && P.twin.m.T === at && before > at && hash(M) === h && x[0] === P.twin.m.pc && x[1] === P.twin.m.fp) same++;
  else console.log('   differs at', at, un, P.twin.m.T, before);
}
say(
  same === tries,
  `${same} of ${tries} times, undoing up to 300,000 picks by their rows led to exactly the state that running from the start leads to`,
);
say(strays.n === 0, 'and whatever was lived again began and ended at the picks on record');
process.exit(bad ? 1 : 0);
