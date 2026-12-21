// The trial that every visitor can hold: does it pass when all is well, and does it notice when something is not?
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { Cosmos, strays } from '../host/cosmos.mjs';
import { Past } from '../host/past.mjs';
import { Trial, BYTES } from '../host/trial.mjs';
import { rng } from './rng.mjs';
const root = new URL('..', import.meta.url).pathname,
  dist = path.resolve(root, process.env.DIST || 'dist'),
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(path.join(dist, f)))),
  code = new WebAssembly.Module(inf('code.bin')),
  c = new Cosmos({ sys() {} }),
  r = rng(21),
  enc = s => new TextEncoder().encode(s);
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
c.load(inf('image.bin'));
c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
const ev = (k, a = [], s = null) => c.happen({ k, a, s: s && enc(s) });
ev(16, [1000, 700, 256]);
for (let i = 0; i < 60; i++) {
  const q = i % 15;
  if (q === 0) ev(32, [], ['law', 'home', 'world:Web', 'worlds'][i / 15]);
  else if (q === 4) ev(21, [500, 400, 200, 0]);
  else if (q === 7) {
    const s = `fn main() = ${i} * 3`;
    ev(1, [4, s.length], 'Cell' + s);
  } else if (q === 9) ev(22, [16000, 1.7e12, 3000]);
  else if (q === 11) {
    ev(24);
    if (i % 2) c.snap();
  } else if (q === 12) ev(40, [0x1000000 + 4 * (300 * 4096 + r.below(900)), 3]);
  else ev(18, [r.below(1000), r.below(700)]);
}
ev(18, [400, 300]);
const app = {
    cosmos: c,
    past: new Past(c, code),
    live: true,
    replay: null,
    hud: { dirty: false, note: null },
    why: { close() {} },
    inside: { close() {} },
    news: null,
    lens: { sw: 1000, sh: 700, gl: null, atHome: () => true },
  },
  T = (app.trial = new Trial(app)),
  before = c.m.T,
  run = name => {
    const x = T.item(name);
    T.one(x);
    const t = performance.now();
    let n = 0;
    while (T.job || T.queue.length) {
      T.work(40);
      n++;
      if (performance.now() - t > 3e5) throw new Error('it does not end');
    }
    return x;
  };
for (const q of ['again', 'slowly', 'proofs', 'second', 'programs', 'letters']) {
  const x = run(q);
  say(x.state === 'good', `${x.title}: ${x.said}`);
}
say(BYTES === 243269632, 'so many bytes are looked at');
say(
  c.m.T === before && c.branches.length === 1 && app.past.searching === false && strays.n === 0,
  'the present has not been touched, and the twin is free again',
);
{
  const w = app.past.rows(c.cur.events[20].T0 + 1000, 50);
  say(!!w && w.length === 400, 'the twin can still tell the rows of the past');
}
// and now with something wrong
for (const [name, a] of [
  ['a bit in the heap', 0x3000000 + 4096 * 77 + 5],
  ['a bit in a program', 0x20003],
  ['a dot of the picture', 0x1000000 + 4 * (4096 * 350 + 420)],
]) {
  c.m.u8[a] ^= 4;
  const x = run('again');
  say(
    x.state === 'bad' && x.said.includes((a & ~3).toString(16)),
    `${name} has been turned, and it is noticed: ${x.said}`,
  );
  c.m.u8[a] ^= 4;
}
{
  const m = app.past.twin.m,
    own = m.runLoose;
  m.runLoose = function (...a) {
    const r = own.apply(this, a);
    if (r === 'halt') {
      this.u8[0x3000000 + 4096 * 80 + 1] ^= 1;
      this.cards[0x3000000 / 4096 + 80] = 1;
    }
    return r;
  };
  /* (marked, as every write is) */ const x = run('slowly');
  say(x.state === 'bad', `the quick machine leaves something else behind, and it is noticed: ${x.said}`);
  m.runLoose = own;
  say(run('slowly').state === 'good' && run('again').state === 'good', 'and afterwards all is well again');
}
{
  T.one(T.item('proofs'));
  for (let i = 0; i < 12; i++) T.work(20);
  T.stop();
  say(!T.job && !app.past.searching && T.item('proofs').state === '', 'it can be given up in the middle');
  say(run('again').state === 'good', 'and nothing of it is left');
}
// a machine with little room: what does not fit is not called wrong, and not counted either. (So little that some of it never fits, whatever
// the dice say: with four times as much it happened once that everything did)
{
  const own = globalThis.Int32Array;
  globalThis.Int32Array = new Proxy(own, {
    construct(f, a) {
      if (a[0] > 7e5) throw new RangeError('Array buffer allocation failed');
      return new f(...a);
    },
  });
  const x = run('letters');
  globalThis.Int32Array = own;
  const n = +(/^In (\d+) instructions/.exec(x.said) || [])[1];
  say(
    x.state === 'good' && n > 60 && /grew too large for this machine/.test(x.said),
    `with little room: ${x.said.slice(-150)}`,
  );
}
// a gate is taken out of the Loom: one of those with which it adds
{
  const u = T.loom,
    at = u.labels.findIndex(l => l[1] === 'ADD'),
    g = u.labels[at][0] + 9,
    kind = u.code[4 * g];
  u.code[4 * g] = 4;
  const x = run('letters');
  u.code[4 * g] = kind;
  say(
    kind === 0 && x.state === 'bad' && /is not what it should be/.test(x.said),
    `gate ${g} is taken out of the Loom, and it is noticed: ${x.said}`,
  );
}
// Somebody changes the kernel from inside, so that it no longer compares types, and has it accept that 0 is 1. The second one is not taken in
{
  const said = [],
    ask = s => {
      ev(1, [5, enc(s).length], 'Asked' + s);
      ev(4, [8], 'Asked.go');
      return said.pop();
    };
  c.m.sys = (n, v) => {
    const a = Number(BigInt.asUintN(32, BigInt(v)));
    if (n === 1) said.push(new TextDecoder().decode(c.m.u8.slice(a + 8, a + 8 + c.m.u32[(a >> 2) + 1])));
  };
  const wrong =
      'fn go() { let n = Warp.loose_text("theorem wrong : 0 = 1 := by decide"); Boot.log((List.head(n)).text) }',
    first = ask(wrong);
  ev(32, [], 'src:Kernel');
  const changed = ask(
    'fn go() { let r = Workshop.room("Kernel"); let s = Str.replace(Edit.text(r.ed), "if !below(k.l, have, want)", "if false && !below(k.l, have, want)"); Boot.log(if s == Edit.text(r.ed) then "no" else "yes"); Edit.set_text(r.ed, s) }',
  );
  ev(17, [13, 2], '');
  for (let i = 0; i < 8; i++) ev(22, [16000, 1.7e12, 3000]);
  const second = ask(wrong),
    x = run('second');
  say(
    changed === 'yes'
      && /do not agree/.test(first)
      && second === 'wrong'
      && x.state === 'bad'
      && /first of them is wrong: the types do not agree/.test(x.said),
    `0 = 1: the kernel says "${first.replace(/\n/g, ' ')}", and after somebody has spoilt it "${second}". The second kernel: ${x.said}`,
  );
}
process.exit(bad ? 1 : 0);
