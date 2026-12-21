// All tests, one after the other, each with the options it needs.
//   node tests/all.mjs [-j how many at a time] [-l folder for what they say] [names ...]
// They look at dist/ and penelope.html, so build first: tools/build.mjs, tools/visits.mjs, tools/pack.mjs. Not among them are those that
// need something from outside: sky.mjs (two libraries), setting.mjs (older sources), later.py on a whole page (Python; its rows are tested).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  args = process.argv.slice(2);
let many = 1,
  logs = path.join(os.tmpdir(), 'penelope-tests');
while (args[0]?.startsWith('-')) {
  const o = args.shift(),
    v = args.shift(),
    wrong = s => {
      console.log(s);
      process.exit(2);
    };
  if (o === '-j') {
    many = Number(v);
    if (!Number.isInteger(many) || many < 1)
      wrong(`-j wants to know how many at a time: a whole number from 1 on, not ${v}`);
  } else if (o === '-l') {
    if (!v) wrong('-l wants a folder');
    logs = path.resolve(v);
  } else wrong(`what does ${o} mean? There are -j and -l`);
}
const S = '--stack-size=984',
  D = '--stack-size=30000',
  M = '--max-old-space-size=5000'; // the stack of a browser, a deep one for the first compiler, and room
const TESTS = {
  // the machine and the compiler
  seed: [D, 'tests/seed.mjs'],
  regrow: [D, 'tests/regrow.mjs'],
  generations: [D, 'tests/generations.mjs', 'lock'],
  strict: [D, M, 'tests/strict.mjs'],
  deep: [S, 'tests/deep.mjs'],
  entries: [S, M, 'tests/entries.mjs', '3'],
  // the past
  record: [S, M, 'tests/record.mjs', 'List'],
  past: [S, M, 'tests/past.mjs'],
  ask: [S, M, 'tests/ask.mjs', '7'],
  branch: [S, M, 'tests/branch.mjs'],
  keep: [S, M, 'tests/keep.mjs'],
  hand: [S, M, 'tests/hand.mjs'],
  history: [D, M, 'tests/history.mjs'],
  // what lives in it
  dream: [D, M, 'tests/dream.mjs'],
  weave: [D, M, 'tests/weave.mjs'],
  warp: ['--stack-size=4000', M, 'tests/warp.mjs'],
  refuse: ['--stack-size=4000', M, 'tests/refuse.mjs', 'logic'],
  second: [S, M, 'tests/second.mjs', '6000'],
  ladder: ['tests/ladder.mjs'],
  fmt: ['--stack-size=20000', M, 'tests/fmt.mjs'],
  // the light
  kit: ['loom/test/kit.mjs'],
  tree: ['loom/test/tree.mjs', '7'],
  micro: [D, M, 'loom/test/micro.mjs', '30', '60'],
  letters: [M, 'loom/test/formulas.mjs', '6', '100'],
  short: [D, M, 'loom/test/short.mjs', '24', '50', 'LDI', '5'],
  world: [D, M, 'loom/test/world.mjs', '6', '0', 'all'],
  verdict: [S, M, 'tests/verdict.mjs', '5'],
  // what a visitor and those who come later can try
  trial: [S, M, 'tests/trial.mjs'],
  inside: [S, M, 'tests/inside.mjs'],
  boat: [S, M, 'tests/boat.mjs'],
  rows: {
    sh: 'node --stack-size=984 tests/rows.mjs 150 > "$DIR/rows.json" && python3 tests/later.py --rows "$DIR/rows.json"; s=$?; rm -f "$DIR/rows.json"; exit $s',
  },
};
const wanted = args.length ? args : Object.keys(TESTS),
  unknown = wanted.filter(n => !TESTS[n]);
if (unknown.length) {
  console.log(`there is no test called ${unknown.join(', ')}; there are ${Object.keys(TESTS).join(' ')}`);
  process.exit(2);
}
fs.mkdirSync(logs, { recursive: true });
const queue = wanted.slice(),
  failed = [],
  t0 = performance.now();
let done = 0;
const run = name =>
  new Promise(ready => {
    const q = TESTS[name],
      out = path.join(logs, name + '.log'),
      f = fs.openSync(out, 'w'),
      t = performance.now(),
      o = { cwd: root, stdio: ['ignore', f, f], env: { ...process.env, DIR: logs } },
      p = q.sh ? spawn('sh', ['-c', q.sh], o) : spawn(process.execPath, q, o);
    p.on('close', (code, signal) => {
      fs.closeSync(f);
      const said = fs.readFileSync(out, 'utf8').trim().split('\n'),
        bad = code !== 0;
      if (bad) failed.push(name);
      console.log(
        `${bad ? 'WRONG' : 'ok   '} ${name.padEnd(12)} ${((performance.now() - t) / 1000).toFixed(1).padStart(6)} s   ${(bad ? `ended with ${signal || code}: ` : '') + said[said.length - 1].slice(0, 150)}`,
      );
      if (bad) for (const l of said.slice(-12)) console.log('      | ' + l.slice(0, 200));
      done++;
      ready();
    });
  });
await Promise.all(
  Array.from({ length: many }, async () => {
    while (queue.length) await run(queue.shift());
  }),
);
if (done !== wanted.length) failed.push(`(only ${done} of ${wanted.length} have run)`);
console.log(
  failed.length
    ? `\n${failed.length} of ${wanted.length} have failed: ${failed.join(', ')}. What they said lies in ${logs}`
    : `\nall ${wanted.length} have passed, in ${((performance.now() - t0) / 60000).toFixed(1)} minutes`,
);
process.exit(failed.length ? 1 : 0);
