// Light against the quick machine: picks chosen at random from a real history are done once more by the one light in the complete Loom,
// and the judge that sits in the lens says whether everything is the same. And would it notice if not?
// node --stack-size=984 --max-old-space-size=5000 tests/verdict.mjs [how many] [seed]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Cosmos } from '../host/cosmos.mjs';
import { Past, width } from '../host/past.mjs';
import { Matter } from '../host/matter.mjs';
import { OP } from '../host/isa.mjs';
import { rng } from './rng.mjs';
const root = new URL('..', import.meta.url).pathname,
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/' + f))),
  code = new WebAssembly.Module(inf('code.bin')),
  c = new Cosmos({ sys() {} }),
  many = +(process.argv[2] || 5),
  r = rng(+(process.argv[3] || 5)),
  enc = s => new TextEncoder().encode(s);
c.load(inf('image.bin'));
c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
// a small history: a page, a program that is compiled and run and does something forbidden, a collection, a turn of the wheel
c.happen({ k: 16, a: [900, 600, 256] });
c.happen({ k: 32, a: [], s: enc('law') });
{
  const s =
    'fn f(n) = if n < 2 then [n] else [n, ..f(n / 2)]\nfn main() { let a = "text" ++ Str.of_int(List.sum(f(77))); match attempt(fn() #[1, 2][len(a)]) { Ok(n) => n, Err(_) => trunc(1.5 / 0.3) } }';
  c.happen({ k: 1, a: [4, s.length], s: enc('Cell' + s) });
}
c.happen({ k: 24, a: [] });
c.snap();
c.happen({ k: 21, a: [400, 300, 200, 0] });
const ev = c.cur.events,
  P = new Past(c, code),
  M = new Matter(new Proxy({}, { get: () => () => 1 }), c);
M.twin = P; // (a painter who paints nothing)
const on = () => {
    M.verdict = null;
    M.toEnd();
    while (M.rush) M.advance(16);
    return M.verdict;
  },
  pick = (k, T) => {
    c.inside(k + 1, T);
    if (!M.world) M.build();
    M.reset();
    return on();
  };
const tell = v =>
  v
    ? `${v.waits ? 'waiting' : v.op}, pick ${v.T}, ${(v.met / 1e6).toFixed(0)} million encounters, ${v.ticks.toExponential(2)} ticks: ${v.bad} bits of the row ${v.back ? 'are left' : 'differ'}, registers ${v.regs}, aids ${v.clean}, memory ${v.memory}`
    : `no verdict; ${M.err}`;
// some pick of this kind, from the beginning of its instruction: [moment, pick]
const find = good => {
  for (let n = 0; n < 4000; n++) {
    const k = r.below(ev.length),
      e = ev[k],
      T = e.T0 + r.below(Math.max(1, e.T1 - e.T0 - 3000)),
      q = P.rows(T, 3000);
    for (let i = 0; i < q.length / 8; i++) {
      const a = q.subarray(8 * i, 8 * i + 8);
      if (T + i < e.T1 && !(a[3] & 0xfffffff) && good(a)) return [k, T + i];
    }
  }
  throw new Error('there is none');
};
const seen = new Set();
while (seen.size < many) {
  const at = find(a => !seen.has(a[2] & 255) && r.below(700) === 0),
    v = pick(...at);
  seen.add(OP[v ? v.op : 'HALT']);
  say(v && v.ok, tell(v));
}
// instructions of several picks: in their middle, too, the judge must know what is right
{
  const [k, T] = find(a => (a[2] & 255) === OP.NEW),
    v = [pick(k, T), on(), on()];
  say(
    v.every((x, i) => x && x.ok && x.T === T + i && x.op === 'NEW'),
    `NEW takes three picks, and each of them is right (${v.map(x => x && x.ok)})`,
  );
}
{
  const [k, T] = find(a => (a[2] & 255) === OP.COPY && a[3] >>> 28),
    v = [pick(k, T), on()];
  say(
    v.every(x => x && x.ok),
    `COPY in its middle is right (${v.map(x => x && x.op)})`,
  );
}
// the end of a moment: then the light waits, as the machine does
{
  const e = ev[1],
    T = e.T1 - 1;
  let v = pick(1, P.begun(T, P.rows(T, 1))),
    n = 1;
  while (v && v.ok && !v.waits && n < 5) {
    v = on();
    n++;
  }
  say(v && v.ok && v.waits, `the end of a moment: after ${n} picks the light waits, and nothing changes`);
}
// There and back: a pick is done and undone by the same light, and then two before it that the quick machine has done; and all of them once more
for (let i = 0; i < Math.max(1, many >> 1); i++) {
  const [k, T] = find(a => r.below(900) === 0),
    e = ev[k];
  if (T < e.T0 + 4) continue;
  const v = [pick(k, T)];
  M.turn();
  v.push(on(), on(), on());
  M.turn();
  v.push(on(), on(), on());
  const n = v[0] ? v[0].T : -1;
  say(
    v.every(x => x && x.ok)
      && v.map(x => x.T - n).join() === '0,0,-1,-2,-2,-1,0'
      && v.map(x => +x.back).join('') === '0111000',
    `there and back by light: ${v.map(x => (x ? `${x.back ? '-' : '+'}${x.op}${x.ok ? '' : ' WRONG'}` : M.err || M.edge)).join(' ')}`,
  );
}
// Turned round anywhere: after 1, 2, 3 ... encounters, it finds back to the beginning; and on every doorstep on the way. (Some picks have
// few of these at first. Then it goes on until there have been enough, and is turned only there.)
{
  const [k, T] = find(() => r.below(900) === 0),
    wrong = [],
    walk = n => {
      M.light.fast = false;
      return M.walk(n);
    };
  c.inside(k + 1, T);
  let doorsteps = 0;
  for (let n = 1; n <= 90 || (doorsteps < 6 && n < 4000); n++) {
    M.reset();
    M.err = walk(n);
    if (M.light.f.fresh) doorsteps++;
    else if (n > 90) continue;
    M.turn();
    const at0 = M.light.f.passed && M.light.f.op === 0; // it had not even begun
    if (at0) continue;
    const v = on();
    if (!(v && v.ok && v.back && v.begun && v.T === c.m.T)) wrong.push(`${n}: ${M.err || M.edge || JSON.stringify(v)}`);
  }
  say(
    !wrong.length && doorsteps > 3,
    `turned round after 1 to 90 encounters, and ${doorsteps} times on a doorstep: ${wrong.length} times it did not find back ${wrong.slice(0, 2)}`,
  );
}
// and at places deep in the Loom, in the middle of whatever it is doing there; back to the beginning, and then on to the end
for (let i = 0; i < 4; i++) {
  const [k, T] = find(() => r.below(900) === 0),
    F = M.world.F;
  c.inside(k + 1, T);
  M.reset();
  const seen = [];
  M.skip(b => !M.light.stack.length && (seen.push(b), seen.length > 9000)); // as many bands as every pick has
  while (M.rush) M.advance(16);
  const more = 1 + r.below(60000);
  M.light.fast = false;
  M.err = M.walk(more);
  const where = `${M.world.section(M.light.stack.length ? M.light.stack[0].op : M.light.f.op)}${M.light.stack.length ? ', in a subroutine' : ''}`;
  M.turn();
  const v = on();
  M.turn();
  const w = on();
  say(
    v && v.ok && v.back && v.begun && w && w.ok && !w.back && !w.begun && w.T === v.T,
    `turned round in the middle (${where}), back to the beginning, and then to the end: ${v ? v.ok : M.err}, ${w ? `${w.op} ${w.ok}` : M.err}`,
  );
  if (F.main < 0) break;
}
// where a moment began the light must stop: what came from outside it cannot take back
{
  const e = ev[2];
  c.inside(3, e.T0 + 1);
  M.reset();
  M.turn();
  const v = on(),
    w = on();
  say(
    v && v.ok && v.back && v.T === e.T0 && !w && /came from outside/.test(M.edge),
    `at the edge of a moment: ${M.edge}`,
  );
}
// and if there is one wrong bit in the row that it goes by, it goes astray, and that is noticed
{
  const [k, T] = find(a => (a[2] & 255) === OP.ADDI);
  c.inside(k + 1, T + 1);
  M.reset();
  M.turn();
  M.woven.get(T)[192 + r.below(64)] ^= 1; // of what stood there before
  const v = on();
  say(v && !v.ok && !v.memory, `a row with one wrong bit: memory ${v && v.memory}`);
}
// deliberate mistakes, after two picks that have written to different places
{
  const at = find(a => (a[2] & 255) === OP.ADDI),
    one = pick(...at),
    two = on(),
    W = T => {
      const w = M.woven.get(T);
      let a = 0,
        f = 0;
      for (let i = 0; i < 32; i++) a += w[128 + i] * 2 ** i;
      for (let i = 0; i < 4; i++) f |= w[124 + i] << i;
      return f & 1 ? [a, width(f)] : null;
    },
    [T1, T2] = [one.T, two.T],
    turn = k => {
      if (M.changes.has(k)) M.changes.delete(k);
      else M.changes.set(k, 1);
    };
  say(
    one.ok && two.ok,
    `before: ${one.op} wrote to ${W(T1)[0].toString(16)}, ${two.op} to ${W(T2) ? W(T2)[0].toString(16) : 'nowhere'}`,
  );
  for (const [name, spoil] of [
    [
      'a bit of the row',
      () => {
        M.woven.get(T2)[r.below(120)] ^= 1;
      },
    ],
    [
      'a bit of the program counter',
      () => {
        M.bits[M.u.PC[r.below(32)]] ^= 1;
      },
    ],
    [
      'a bit of the frame pointer',
      () => {
        M.bits[M.u.FP[r.below(32)]] ^= 1;
      },
    ],
    ['a bit written by the pick before', () => turn(W(T1)[0] * 8 + r.below(8 * W(T1)[1]))],
    ...(W(T2) ? [['a bit written by the last pick', () => turn(W(T2)[0] * 8 + r.below(8 * W(T2)[1]))]] : []),
    ['a bit that nobody wrote', () => turn(0x5000000 * 8 + 3)],
  ]) {
    const b = M.bits.slice(),
      w = M.woven.get(T2).slice(),
      ch = new Map(M.changes);
    spoil();
    const v = M.check(T2);
    M.bits.set(b);
    M.woven.set(T2, w);
    M.changes.clear();
    for (const [k, x] of ch) M.changes.set(k, x);
    say(
      !v.ok && M.check(T2).ok,
      `${name} is changed, and it is noticed: ${v.bad} bits, registers ${v.regs}, memory ${v.memory}`,
    );
  }
}
process.exit(bad ? 1 : 0);
