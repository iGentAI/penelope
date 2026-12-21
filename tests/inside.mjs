// Inside a moment: are the calls that are read from the rows of the Cloth those that were really made? The plain interpreter does the same
// moments once more, one instruction after the other, and somebody beside it notes every call and every return.
// node --stack-size=984 --max-old-space-size=5000 tests/inside.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Cosmos } from '../host/cosmos.mjs';
import { Past } from '../host/past.mjs';
import { Why } from '../host/why.mjs';
import { Inside } from '../host/inside.mjs';
import { OP } from '../host/isa.mjs';
import { step } from '../host/interp.mjs';
import { rng } from './rng.mjs';

const root = new URL('..', import.meta.url).pathname,
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/' + f))),
  code = new WebAssembly.Module(inf('code.bin')),
  image = inf('image.bin'),
  enc = s => new TextEncoder().encode(s),
  r = rng(3);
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
};
const c = fresh(),
  past = new Past(c, code),
  app = {
    cosmos: c,
    past,
    live: true,
    k: 1,
    lens: { atHome: () => true, sw: 700, sh: 420, show() {}, seat: () => ({ f: 1, x: 0, y: 0 }) },
    afterMoment() {},
    news: null,
    trial: { close() {} },
    hud: { dirty: false, want: 0, open: 0, tight: false, c: { width: 1000, height: 700 } },
  };
app.why = new Why(app);
const I = (app.inside = new Inside(app));

// a page; a program that is compiled, run, and does something forbidden; the collector; a finger on the page
c.happen({ k: 16, a: [700, 420, 256] });
c.happen({ k: 32, a: [], s: enc('law') });
{
  const s =
    'fn f(n) = if n < 2 then [n] else [n, ..f(n / 2)]\nfn deep(n) = if n == 0 then fail("far down") else 1 + deep(n - 1)\nfn main() { let a = "text" ++ Str.of_int(List.sum(f(77))); let b = match attempt(fn() deep(40)) { Ok(n) => n, Err(_) => 0 }; match attempt(fn() #[1, 2][len(a)]) { Ok(n) => n, Err(_) => b + trunc(1.5 / 0.3) } }';
  c.happen({ k: 1, a: [4, s.length], s: enc('Cell' + s) });
  const go =
    'fn go() { Boot.log(Str.of_int(Cell.main())); var x = []; for i in 0..60000 { x = [i, i] }; Boot.log(Str.of_int(List.len(x))) }';
  c.happen({ k: 1, a: [5, go.length], s: enc('Asked' + go) });
  c.happen({ k: 4, a: [8], s: enc('Asked.go') });
}
c.happen({ k: 24, a: [] });
c.snap();
c.happen({ k: 19, a: [300, 200, 0, 0, 1] });

// what the interpreter has to say about moment k
const d = fresh(),
  noted = k => {
    d.branches = c.branches;
    d.seek(k, c.cur);
    const ev = c.cur.events[k],
      m = d.m,
      calls = [],
      stack = [];
    d.begin(ev);
    const T0 = m.T,
      begin = () => {
        const q = { start: m.T - T0, stop: -1, pc: m.pc, frame: m.fp, depth: stack.length };
        calls.push(q);
        stack.push(q);
      },
      over = () => {
        stack.pop().stop = m.T - T0;
      };
    begin();
    for (;;) {
      const op = m.i32[m.pc >> 2] & 255,
        fp = m.fp;
      if (!step(m)) break;
      if (op === OP.RET) over();
      else if (op === OP.THROW) while (stack.length && stack.at(-1).frame !== m.fp) over();
      else if (m.fp !== fp) begin(); // a call, or a cry for help: of the collector, or because something is forbidden
    }
    while (stack.length) over();
    d.at = -1; // it has gone its own way: next time it begins from a snapshot
    for (let p = 0; p < 65536; p++) if (m.cards[p]) d.held[p] = undefined;
    return calls;
  },
  seen = k => {
    I.open = true;
    I.begin(k);
    while (I.job) I.work(1e9);
    return I.m;
  };
// the page above it: is it, at any pick, what stood on the screen then? And is it true who has painted a dot?
const painted = (k, M) => {
  const { F } = M,
    e = c.cur.events[k],
    t = past.twin,
    copy = () => {
      const r = new Uint8Array(4 * F.w * F.h);
      for (let y = 0; y < F.h; y++) r.set(F.u8.subarray(y * 16384, y * 16384 + 4 * F.w), 4 * F.w * y);
      return r;
    },
    real = copy();
  let wrong = 0,
    never = 0;
  const times = Array.from({ length: 12 }, () => r.below(M.picks)).concat(0, M.picks - 1);
  for (const T of times) {
    // (only at the border between two instructions the twin can stop)
    const q = past.rows(e.T0 + T, 1),
      at = past.begun(e.T0 + T, q);
    past.exactly(at);
    F.go(at - e.T0);
    const a = copy();
    for (let y = 0, same = true; y < F.h && same; y++)
      for (let x = 0; x < 4 * F.w; x++)
        if (a[4 * F.w * y + x] !== t.m.u8[0x1000000 + y * 16384 + x]) {
          wrong++;
          same = false;
          break;
        }
  }
  F.go(M.picks);
  const back = Buffer.from(copy()).equals(Buffer.from(real));
  let liars = 0;
  for (let n = 0; n < 25; n++) {
    const x = r.below(F.w),
      y = r.below(F.h),
      w = past.writer(0x1000000 + 16384 * y + 4 * x, 4, e.T1),
      T = F.who(x, y);
    if (T < 0) never++;
    if (T < 0 ? w && w.k === k && !w.outside : !w || w.k !== k || w.T !== e.T0 + T) liars++;
  }
  say(
    !wrong && back && !liars,
    `moment ${k + 1}: ${F.n.toLocaleString('en')} writes to the page. At ${times.length} moments in it ${wrong} times another page than there was; ${back ? 'and afterwards it is whole again' : 'afterwards it is not whole'}. Who painted 25 dots? ${liars} times somebody else is named (${never} were not painted in it)`,
  );
};
let all = 0,
  helps = 0;
for (let k = 0; k < c.cur.events.length; k++) {
  const e = c.cur.events[k];
  if (e.T1 - e.T0 > 2.5e7) continue;
  const M = seen(k),
    ref = noted(k),
    { K, own } = M;
  let wrong = K.n === ref.length ? 0 : 1,
    sum = 0;
  for (let i = 0; i < K.n && !wrong; i++) {
    const q = ref[i];
    if (K.start[i] !== q.start || K.stop[i] !== q.stop || K.pc[i] !== q.pc || K.depth[i] !== q.depth) wrong = i + 1;
  }
  for (let i = 0; i < K.n; i++) sum += own[i];
  // who is at work at some pick?
  let lost = 0;
  for (let n = 0; n < 300; n++) {
    const T = r.below(M.picks),
      i = I.find(T);
    let j = -1;
    for (let q = 0; q < ref.length && ref[q].start <= T; q++)
      if (ref[q].stop > T && (j < 0 || ref[q].depth > ref[j].depth)) j = q;
    if (i !== j) lost++;
  }
  painted(k, M);
  all += K.n;
  helps += ref.filter(q => q.frame === 0x2fc0000 || q.frame === 0x2f80000).length;
  say(
    !wrong && !lost && sum === M.picks,
    `moment ${k + 1} (kind ${e.k}): ${M.picks.toLocaleString('en')} picks, ${K.n.toLocaleString('en')} calls (${ref.length} noted), ${wrong ? `the first wrong one is number ${wrong}` : 'all as noted'}; ${lost} of 300 picks in the wrong place; ${I.summary().slice(0, 110)}`,
  );
}
say(all > 5000 && helps > 1, `${all.toLocaleString('en')} calls in all, ${helps} of them cries for help`);
// when there are too many, the shortest are left out, and nothing is said that is not so
{
  const k = c.cur.events.findIndex(e => e.k === 32),
    ref = noted(k),
    key = q => `${q.start},${q.stop},${q.pc},${q.depth}`,
    known = new Set(ref.map(key));
  I.most = 2000;
  const { K, own, picks } = seen(k);
  let not = 0,
    sum = 0;
  for (let i = 0; i < K.n; i++) {
    if (!known.has(key({ start: K.start[i], stop: K.stop[i], pc: K.pc[i], depth: K.depth[i] }))) not++;
    sum += own[i];
  }
  say(
    K.n < ref.length && K.n + K.left === ref.length && !not && sum === picks,
    `with room for few: ${K.n} of ${ref.length} calls kept, ${K.left} left out, ${not} of them never made`,
  );
}
process.exit(bad ? 1 : 0);
