// Is the shortcut exact, and does light retrace its steps? From random points of a pick, walking and shortcuts are run over exactly
// the same bands, forwards and backwards, from the same state; position, direction, encounters, ticks, every bit of the Loom, the
// path of forks, memory and Cloth must agree.   node test/short.mjs [points] [bands] [instruction]
import { weavePick, OPS } from '../micro.mjs';
import { Light } from '../world.mjs';
import { machine, around } from './world.mjs';
import { rng } from '../../tests/rng.mjs';
const points = +(process.argv[2] || 24),
  bands = +(process.argv[3] || 60),
  name = process.argv[4] || 'LDI',
  r = rng(+(process.argv[5] || 11)),
  u = weavePick([name]),
  m = machine();
m.pc = 0x54320;
m.fp = 0x2a01238;
m.T = 98765;
m.u32[m.pc >> 2] = OPS[name] | (1 << 8) | (3 << 16) | (2 << 24);
m.i64[(m.fp >> 3) + 1] = 77n;
m.i64[(m.fp >> 3) + 3] = 0x1234567890n;
m.i64[(m.fp >> 3) + 2] = 99n;
const { W, bits, rows } = around(m, u),
  F = W.F,
  first = new Light(W),
  page = m.fp & ~4095;
const save = L => ({
  bits: bits.slice(),
  path: W.forks.path.slice(),
  mem: m.u8.slice(page, page + 8192),
  rows: new Map([...rows].map(([k, v]) => [k, v.slice()])),
  at: [L.x, L.y, L.d, L.last],
  n: [L.met, L.ticks, L.ops, L.picks],
  frames: [...L.stack, L.f].map(f => [f.op, f.back, f.done, f.passed, [...f.turned.entries()]]),
});
const load = (s, fast) => {
  bits.set(s.bits);
  while (W.forks.path.length) W.forks.pop();
  for (const d of s.path) W.forks.push(d);
  m.u8.set(s.mem, page);
  rows.clear();
  for (const [k, v] of s.rows) rows.set(k, v.slice());
  const L = new Light(W);
  [L.x, L.y, L.d, L.last] = s.at;
  [L.met, L.ticks, L.ops, L.picks] = s.n;
  const fs = s.frames.map(([op, back, done, passed, t]) => {
    const f = L.frame(op, back);
    f.done = done;
    f.passed = passed;
    for (const [x, y, z] of t) f.turned.set(x, y, z);
    return f;
  });
  L.f = fs.pop();
  L.stack = fs;
  L.fast = fast;
  return L;
};
// go on over n borders; returns a complaint or null
const run = (L, n) => {
  let k = 0,
    e = null;
  while (k < n && !e) e = L.go(1e9, () => ++k >= n);
  return e;
};
const same = (a, b) => {
  const d = [];
  if (a.at.slice(0, 3).join() !== b.at.slice(0, 3).join())
    d.push(
      `light at ${a.at[0] - W.lx},${a.at[1]} going ${'NESW'[a.at[2]]} / ${b.at[0] - W.lx},${b.at[1]} going ${'NESW'[b.at[2]]}`,
    );
  if (a.n.join() !== b.n.join()) d.push(`encounters, ticks, bands ${a.n} / ${b.n}`);
  const x = [...a.bits].map((v, i) => (v !== b.bits[i] ? u.names[i] : '')).filter(x => x);
  if (x.length) d.push('bits ' + x.slice(0, 5));
  if (a.path.join('') !== b.path.join('')) d.push(`path ${a.path.join('')} / ${b.path.join('')}`);
  if (!Buffer.from(a.mem).equals(Buffer.from(b.mem))) d.push('memory');
  if ([...a.rows].some(([k, v]) => (b.rows.get(k) || []).join() !== v.join())) d.push('Cloth');
  return d.join('; ');
};
first.fast = true;
let total = 0;
{
  const s0 = save(first);
  while (!first.picks) {
    const e = first.go(1000);
    if (e) {
      console.log('WRONG: the pick itself:', e);
      process.exit(1);
    }
  }
  total = first.ops;
  load(s0, true);
  var begin = s0;
}
console.log(`one ${name}: ${total} bands; ${points} points, ${bands} bands each way`);
let bad = 0;
const met = [0, 0],
  kinds = new Set();
for (let q = 0; q < points; q++) {
  const at = 1 + r.below(total - bands - 2),
    L = load(begin, true);
  let e = run(L, at);
  if (e) {
    console.log('WRONG on the way to', at, e);
    bad++;
    continue;
  }
  const s = save(L);
  kinds.add(W.section(L.f.op));
  const say = (what, why) => {
    if (why) {
      bad++;
      console.log(`WRONG at band ${at} (${W.section(L.f.op)}: ${W.does(L.f.op)}): ${what}: ${why}`);
    }
  };
  const A = load(s, false);
  e = run(A, bands);
  const sa = save(A);
  say('walking', e);
  const B = load(s, true);
  e = run(B, bands);
  const sb = save(B);
  say('shortcut', e);
  say('forwards, walking / shortcut', same(sa, sb));
  met[0] += sa.n[0] - s.n[0];
  // from there back again: one border more, because the band just left is entered again from its end
  const back = fast => {
    const X = load(sb, fast);
    X.turn();
    const e = run(X, bands);
    return [e, save(X)];
  };
  const [ea, ra] = back(false),
    [eb, rb] = back(true);
  say('walking back', ea);
  say('shortcut back', eb);
  if (!ea && !eb) say('backwards, walking / shortcut', same(ra, rb));
  met[1] += Math.abs(ra.n[0] - sb.n[0]);
  if (!eb) {
    const why = [];
    const Y = load(rb, true);
    Y.turn();
    let k = 0,
      e2 = null,
      there = false;
    while (!e2 && !there && k < 3 * bands) {
      e2 = Y.go(1e9, () => {
        k++;
        there = Y.x === sb.at[0] && Y.y === sb.at[1] && Y.d === sb.at[2] && Y.stack.length === sb.frames.length - 1;
        return true;
      });
    } // (borders inside a subroutine come in another order backwards, so they cannot simply be counted)
    if (e2) why.push(e2);
    else if (!there) why.push('never came back to where it turned');
    else {
      const d = same({ ...save(Y), n: sb.n, at: sb.at }, sb);
      if (d) why.push(d);
    }
    say('back and forth again', why.join('; '));
  }
}
console.log(
  `${met[0].toLocaleString('en')} encounters walked forwards, ${met[1].toLocaleString('en')} backwards, in: ${[...kinds].join(', ')}`,
);
console.log(bad ? `${bad} WRONG` : 'ok: the shortcut is exact in both directions, and light retraces its steps');
process.exit(bad ? 1 : 0);
