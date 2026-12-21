// The hand loom, as a visitor uses it: gates are set with the mouse, a light is sent through and turned round, the kernel proves what was
// woven, the link leads to the theorem; then a mirror is swung to the wrong side, and the kernel refuses it.
import { open, say, tell, end } from './lib.mjs';

const T = await open(),
  { p } = T,
  // what the loom looks like from inside
  loom = () =>
    p.evaluate(() => {
      const e = eyes(),
        h = e.global('Handloom', 'hand'),
        part = n => e.part('Handloom', 'Hand', n),
        list = o => {
          const r = [];
          for (; e.m.u32[(o >> 2) + 1] === 2; o = e.p(o, 1)) r.push(e.p(o, 0)); // a row of things: the first, and the rest
          return r;
        },
        words = o => Array.from({ length: e.m.u32[(o >> 2) + 1] }, (_, i) => e.n(o, i)),
        q = e.p(h, part('proof')),
        proof = n => e.part('Handloom', 'Proof', n),
        b = e.p(h, part('b'));
      return {
        k: e.n(h, part('k')),
        bits: words(e.p(h, part('v'))),
        lines: list(e.p(h, part('ls'))).map(words),
        said: e.str(e.p(h, part('said'))),
        wrong: list(e.p(h, part('wrong'))).length,
        run: e.n(b, e.part('Light', 'Board', 'run')),
        ticks: e.n(b, e.part('Light', 'Board', 'ticks')),
        proving: e.n(q, proof('on')) !== 0,
        proved: e.n(q, proof('good')) !== 0,
        marks: words(e.p(q, proof('marks'))),
        verdict: e.str(e.p(q, proof('said'))),
      };
    }),
  cross = async (line, thread, now) => T.press(`line ${line}, thread ${thread}, ${now}`),
  until = async (f, ms = 60000) => {
    const t = Date.now();
    let s;
    while (!f((s = await loom())) && Date.now() - t < ms) await T.wait(60);
    return s;
  };

await T.go('worlds');
await T.go('world:Handloom');
await T.shot('hl1');
// a wish: let two bits change places
await T.press('An exchange');
let s = await loom();
say(s.k === 2 && s.lines.length === 0, `a wish with ${s.k} threads, and an empty loom`);
for (const [n, dot, x] of [
  [1, 'b', 'a'],
  [2, 'a', 'b'],
  [3, 'b', 'a'],
]) {
  await cross(n, dot, 'empty');
  await cross(n, x, 'empty');
  await cross(n, x, 'a dot');
}
s = await loom();
say(JSON.stringify(s.lines) === '[[2,1],[1,2],[2,1]]', `three gates: ${JSON.stringify(s.lines)}`);
await T.shot('hl2');
// the light goes through, and back
const was = s.bits;
await p.evaluate(() => {
  const e = eyes(),
    h = e.global('Handloom', 'hand');
  window.pace = app.cosmos.m.f64[(h + 8 + 8 * e.part('Handloom', 'Hand', 'pace')) >> 3];
});
await T.press('Send the light');
await T.wait(1200);
await T.shot('hl3');
s = await until(s => s.run === 0 && s.said !== '');
say(/as the gates say/.test(s.said) && s.ticks > 300, `sent with ${was}: ${s.said}`);
await T.press('Turn it round');
s = await until(s => s.run === 0 && s.said !== '');
say(/as it was before/.test(s.said) && s.ticks === 0, `turned round: ${s.said}`);

// proved
const t = Date.now();
await T.press('Let it be proved');
await T.shot('hl4');
s = await until(s => !s.proving && s.verdict !== '', 120000);
say(
  s.proved && s.marks.join('') === '1111',
  `proved in ${((Date.now() - t) / 1000).toFixed(1)} s, ${s.marks.length} cases: ${s.verdict.slice(0, 120)}`,
);
await T.shot('hl5');
await T.press('It stands in the library now');
await T.wait(600);
const at = await p.evaluate(() => {
  const e = eyes(),
    ed = e.p(e.get(e.global('Proofs', 'rooms'), 'woven'), 1),
    ls = [...e.vec(e.p(ed, 1))].map(o => e.str(o)),
    sc = e.p(ed, e.part('Edit', 'Edit', 'sc'));
  return [ls.findIndex(l => l.startsWith('theorem woven_does')), e.n(e.p(ed, 2), 0), e.f(sc, 0), location.hash];
});
say(
  at[0] > 0 && at[1] === at[0] && at[2] > 100,
  `the link leads to line ${at[1] + 1} of ${at[3]}, where the theorem stands (scrolled to ${at[2]})`,
);
await T.shot('hl6');
await p.goBack();
await T.idle();

// a mirror is swung to the wrong side
const mirror = await p.evaluate(() => {
  const e = eyes(),
    h = e.global('Handloom', 'hand'),
    b = e.p(h, e.part('Handloom', 'Hand', 'b')),
    w = e.n(b, 0),
    hh = e.n(b, 1),
    m = e.p(b, 2),
    u = app.cosmos.m.u32,
    paper = u[(0x1000000 >> 2) + 90 * 4096 + 1200] & 0xffffff;
  // the last column with a mirror in its upper half: the mirrors at the right edge
  for (let x = w - 1; x > w / 2; x--)
    for (let y = 0; y < hh / 2; y++) {
      const c = e.n(m, y * w + x);
      if (c === 1 || c === 2) return { x, y, w, h: hh, paper };
    }
});
// where the cloth lies: from the paper on its right side inwards
const box = await p.evaluate(({ w, h }) => {
  const u = app.cosmos.m.u32,
    at = (x, y) => u[(0x1000000 >> 2) + y * 4096 + x] & 0xffffff,
    out = at(1270, 780);
  let right = 1262,
    top = 60,
    left,
    foot = 780;
  while (at(right, 400) === out) right--;
  left = right;
  while (at(left - 1, 420) !== out || at(left - 3, 420) !== out) left--;
  while (at(right - 2, top) === out) top++;
  while (at(right - 2, foot) === out) foot--;
  return { left, top, s: Math.round((foot - top) / h) };
}, mirror);
await p.mouse.move(box.left + (mirror.x + 0.5) * box.s, box.top + (mirror.y + 0.5) * box.s, { steps: 4 });
await T.wait(200);
await T.shot('hl7');
await p.mouse.down();
await p.mouse.up();
await T.idle();
s = await loom();
say(
  s.wrong === 1 && !s.proved,
  `the mirror in column ${mirror.x}, row ${mirror.y} is swung to the wrong side; what was proved holds no more`,
);
await T.press('Let it be proved');
s = await until(s => !s.proving && s.verdict !== '', 120000);
say(!s.proved && s.marks.includes(2), `the kernel: ${s.verdict}`);
await T.press('Send the light');
s = await until(s => s.run === 0 && s.said !== '');
say(!/as the gates say/.test(s.said), `and the light: ${s.said}`);
await T.shot('hl8');
await T.press('Mend it');
s = await loom();
say(s.wrong === 0, 'mended');
tell(`${(await T.now()).n} moments`);
await end();
