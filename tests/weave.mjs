// Changing the universe from inside: weave in new versions of running modules and see that all goes on.
import { grow } from '../tools/build.mjs';
const u = grow({ quiet: true }),
  m = u.m;
let bad = 0;
const ok = (w, x) => {
  console.log(x ? 'ok   ' : 'FAIL ', w);
  if (!x) bad++;
};
const E = s => Buffer.from(s, 'utf8').toString('latin1'),
  send = (k, a = [], s = '') => {
    const b = Buffer.from(s, 'utf8');
    m.u8.set(b, 0xc00000);
    m.i64[0x148 >> 3] = BigInt(b.length);
    m.i64[0x100 >> 3] = BigInt(k);
    a.forEach((x, i) => (m.i64[(0x108 >> 3) + i] = BigInt(x)));
    u.call(m.u32[0x40 >> 2]);
  };
const px = (x, y) => {
    const v = m.u32[(0x1000000 >> 2) + y * 4096 + x];
    return (((v & 255) << 16) | (v & 0xff00) | ((v >> 16) & 255)).toString(16);
  },
  frame = (n = 1) => {
    for (let i = 0; i < n; i++) send(22, [16000, 0]);
  };
const errors = () => u.log.filter(s => /^error/.test(s)).length;
u.print = s => u.log.push(s);
send(16, [1280, 800, 256]);
send(32, [], 'law');
frame(3);
const paper = px(640, 700);
ok('the page is on paper ' + paper, paper === 'f7f2e8');
// run a piece of Weft inside: `Probe.go`
const probe = src => {
  u.event(1, 'Probe', E(src));
  u.event(4, 'Probe.go');
  return u.log[u.log.length - 1];
};
const weave = (mod, from, to) => {
  const t = performance.now(),
    T = m.T;
  send(32, [], 'src:' + mod);
  probe(
    `fn go() { let r = Workshop.room("${mod}"); let s = Str.replace(Edit.text(r.ed), ${JSON.stringify(from)}, ${JSON.stringify(to)}); Boot.log(if s == Edit.text(r.ed) then "unchanged" else "changed"); Edit.set_text(r.ed, s) }`,
  );
  const did = u.log[u.log.length - 1];
  send(17, [13, 2]);
  frame(6);
  console.log(`      ${mod}: ${(performance.now() - t).toFixed(0)} ms, ${((m.T - T) / 1e6).toFixed(0)}M picks`);
  return did;
};
const say = () =>
  probe(
    'fn go() { let s = Shell.at_; let r = Workshop.room(Str.from(s, 4)); Boot.log(Str.concat([s, " | ", r.msg])) }',
  );
// what shall outlive its module: the photographs of the worlds, and texts that have been changed but not woven in
const photos = () => +probe('fn go() { Boot.log(Str.of_int(Dict.size(Doors.photos))) }'),
  n0 = photos();
probe(
  'fn go() { let a = Workshop.room("Font"); Edit.set_text(a.ed, Edit.text(a.ed) ++ "\\n-- a thought"); Edit.set_text((Workshop.room("Vanes")).ed, ""); Boot.log("") }',
);
ok('a colour was changed', weave('Ui', 'paper: 0xF7F2E8', 'paper: 0xD0E8F0') === 'changed');
let s = say();
console.log('      ', s);
ok('the workshop is still open where it was', s.startsWith('src:Ui | Woven in'));
send(32, [], 'law');
frame(3);
ok('the page is now on blue paper ' + px(640, 700), px(640, 700) === 'd0e8f0');
ok('no errors', errors() === 0);
ok(`${n0} photographs are still there`, n0 === 13 && photos() === n0);
s = probe(
  'fn go() { let l = List.filter(List.flat_map(Workshop.listing(), fn(g) g.items), fn(i) i.note != ""); let a = Edit.text((Workshop.room("Font")).ed); Boot.log(Str.concat([Str.join(List.map(l, fn(i) i.label), " "), " | ", Str.of_int(len(Edit.text((Workshop.room("Vanes")).ed))), " | ", Str.from(a, len(a) - 12)])) }',
);
ok('and two drafts, one of them empty: ' + s, s === 'Font Vanes | 0 | -- a thought');
probe(
  'fn go() { let r = Workshop.room("Doors"); Edit.set_text(r.ed, Str.replace(Edit.text(r.ed), "at: Float }", "at: Float, who: Int }")); Boot.log("") }',
);
weave('Doors', 'dots: out, at: u.time }', 'dots: out, at: u.time, who: 7 }');
ok('photographs of another kind: none yet', photos() === 0 && /Woven in/.test(say()));
probe(
  'fn go() { let r = Workshop.room("Doors"); Edit.set_text(r.ed, Str.replace(Edit.text(r.ed), "at: Float, who: Int }", "at: Float }")); Boot.log("") }',
);
weave('Doors', ', who: 7 }', ' }');
ok('of the old kind: there they are again', photos() === n0 && /Woven in/.test(say()));
ok('no errors', errors() === 0);
ok(
  'an interface was broken',
  weave('Ui', 'fn vline(u: Ui, x: Float', 'fn vline(u: Ui, thick: Int, x: Float') === 'changed',
);
s = say();
console.log('      ', s.slice(0, 200));
ok('it says who no longer fits', /no longer fits/.test(s));
send(32, [], 'law');
frame(3);
ok('and everything lives on', px(640, 700) === 'd0e8f0' && errors() === 0);
ok('a mistake was made', weave('Light', 'fn dx(d: Int) -> Int = match', 'fn dx(d: Int) -> Int = mtch') === 'changed');
s = say();
console.log('      ', s.slice(0, 160));
ok('it is reported', /Light:/.test(s));
// a change below everything: the whole universe grows again from its text
ok(
  'the root was changed',
  weave('List', 'fn sum(xs: List<Int>) -> Int { var s = 0;', 'fn sum(xs: List<Int>) -> Int { var s = 1000;')
    === 'changed',
);
s = say();
console.log('      ', s.slice(0, 200));
ok('the whole universe grew again', /src:List \| Woven in/.test(s));
ok('and works by the new text', probe('fn go() { Boot.log(Str.of_int(List.sum([1, 2, 3]))) }') === '1006');
ok('photographs outlive that, too', photos() === n0);
send(32, [], 'law');
frame(4);
ok('the page still stands ' + px(640, 700), px(640, 700) === 'd0e8f0');
ok('no errors', errors() === 0);
send(32, [], 'warp:bool');
frame(12);
ok(
  'Warp reads its pages again',
  probe(
    'fn go() { match Warp.page("bool") { Some(p) => Boot.log(Str.of_int(List.len(p.done))), None => Boot.log("lost") } }',
  ) === '28',
);
u.event(24);
ok('the collector still works', errors() === 0);
if (errors())
  console.log(
    u.log
      .filter(s => /^error/.test(s))
      .slice(0, 5)
      .join('\n'),
  );
process.exit(bad ? 1 : 0);
