// The formatter: nothing gets lost, nothing is added, and what has been set stays as it is when it is set once more.
import fs from 'node:fs';
import path from 'node:path';
import { format, same, WIDTH } from '../tools/fmt.mjs';
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
const root = new URL('../weft/', import.meta.url).pathname,
  files = fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.weft') && !/Stars/.test(f));
for (const [name, s, t] of [
  ['an empty block over two lines', 'fn f() {\n}\n', 'fn f() {\n}\n'],
  ['an empty text', '\n', '\n'],
  [
    'what fits stays',
    'fn f(a) { let b = a;  b }   -- so\n\n\nlet c = 1\n',
    'fn f(a) { let b = a;  b }   -- so\n\nlet c = 1\n',
  ],
  [
    'a long block',
    `fn f(a) { let first = a + 1; let second = first * 2; let third = second * first; if third > 100 { return third }; third + second }\n`,
    'fn f(a) {\n  let first = a + 1; let second = first * 2; let third = second * first\n  if third > 100 { return third }\n  third + second\n}\n',
  ],
  [
    'a long match',
    'fn g(x) = match x { Some(value) => value + 1000000000, None => fail("there is nothing here that could be given back"), _ => 0 }\n',
    'fn g(x) = match x {\n  Some(value) => value + 1000000000\n  None => fail("there is nothing here that could be given back")\n  _ => 0\n}\n',
  ],
  [
    'a chain of ifs',
    'fn h(x) = if x == 1 then "the first of all possible answers" else if x == 2 then "the second of them" else "none of these"\n',
    'fn h(x) = if x == 1 then "the first of all possible answers"\n  else if x == 2 then "the second of them"\n  else "none of these"\n',
  ],
  [
    'a long remark behind a bracket',
    'fn f(a) { -- a remark that is so long that it does not fit into the line, however hard one tries to put it there\n  a\n}\n',
    'fn f(a) {\n  -- a remark that is so long that it does not fit into the line, however hard one tries to put\n  -- it there\n  a\n}\n',
  ],
]) {
  let r;
  try {
    r = format(s);
  } catch (e) {
    r = 'fails: ' + e.message;
  }
  say(r === t, name + (r === t ? '' : `:\n${r}`));
}
say(
  same('x', 'x y') && same('x y', 'x') && same('x y z', 'x q z') && !same('a; b', 'a\nb') && same('a -- b', 'a -- c'),
  'the comparison sees what is missing, what is too much, and what is different',
);
let lines = 0,
  long = 0,
  restless = [];
for (const f of files) {
  const a = fs.readFileSync(path.join(root, f), 'latin1'),
    b = format(a),
    no = same(a, b);
  if (no) say(false, `${f}: ${no}`);
  if (format(b) !== b) restless.push(f);
  const l = b.split('\n');
  lines += l.length - 1;
  long += l.filter(x => x.length > WIDTH).length;
}
say(!bad, `${files.length} files, ${lines} lines, ${long} longer than ${WIDTH}`);
say(!restless.length, `set once more nothing changes ${restless.join(' ')}`);
process.exit(bad ? 1 : 0);
