// The Loom with letters: is every instruction right for all operands at once? (See ../formulas.mjs.)
//   node --max-old-space-size=5000 loom/test/formulas.mjs [cases for each] [gates to take out] [names,of,instructions, or '' for all] [seed]
// What an instruction should do is said there once more, in formulas. So these are tried, too: numbers are put for the letters, and the plain
// interpreter does the same. And would it be noticed if a gate were missing?
import { weavePick, OPS } from '../micro.mjs';
import { prove, finish, SPEC, PARTLY, NEVER } from '../formulas.mjs';
import { step } from '../../host/interp.mjs';
import { rng } from '../../tests/rng.mjs';

const cases = +(process.argv[2] || 6),
  taken = +(process.argv[3] ?? 60),
  only = process.argv[4] ? process.argv[4].split(',') : Object.keys(OPS).filter(n => SPEC[n]),
  u = weavePick(),
  gates = u.ops.filter(o => o[0] === 0).length,
  seen = new Uint8Array(u.ops.length),
  r = rng(+(process.argv[5] || 17));
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
// a machine for the plain interpreter
const buf = new ArrayBuffer(0x10000000 + 0x40000),
  m = {
    u8: new Uint8Array(buf),
    i32: new Int32Array(buf),
    u32: new Uint32Array(buf),
    i64: new BigInt64Array(buf),
    f64: new Float64Array(buf),
    dv: new DataView(buf),
    T: 0,
    sys() {},
  };
let tried = 0;
// numbers for the letters: any; or nearly all of them 0, or 1; or such that both operands are close to each other
const look = (k, end) => {
  if (k.name === 'HALT') return; // (the interpreter does nothing there; the light weaves a row, as always)
  const { F } = k,
    kinds = [() => r.below(2), () => +(r.below(12) === 0), () => +(r.below(12) > 0), null];
  for (const f of [...kinds, kinds[0]]) {
    const v = new Map(),
      near = new Map(),
      value = x => {
        if (!v.has(x)) {
          const row = (x - 8) >> 8; // the same place in all words
          if (!near.has(row)) near.set(row, r.below(2));
          v.set(x, f ? f() : r.below(30) ? near.get(row) : r.below(2));
        }
        return v.get(x);
      },
      put = (q, x) => {
        const a = Math.floor(q / 8),
          b = q % 8;
        m.u8[a] = (m.u8[a] & ~(1 << b)) | (x << b);
      },
      word = w => w.reduce((s, f, i) => s + F.at(f, value) * 2 ** i, 0);
    for (const [q, f] of k.first) put(q, F.at(f, value));
    m.pc = k.pc;
    m.fp = k.fp;
    m.T = k.T;
    const wrote = [];
    m.log = (p, f, at, n) => {
      for (let i = 0; i < n; i++) wrote.push(at + i);
    };
    step(m);
    m.log = null;
    let wrong = '';
    if (m.pc >>> 0 !== word(end.pc))
      wrong = `it goes on at ${(m.pc >>> 0).toString(16)}, not at ${word(end.pc).toString(16)}`;
    else if (m.fp >>> 0 !== word(end.fp)) wrong = 'another frame';
    else if (m.T - k.T !== k.want.picks.length) wrong = `it takes ${m.T - k.T} picks`;
    for (const [q, f] of end.memory)
      if (((m.u8[Math.floor(q / 8)] >> (q % 8)) & 1) !== F.at(f, value))
        wrong ||= `memory at ${Math.floor(q / 8).toString(16)}, bit ${q % 8}`;
    for (const a of wrote)
      for (let b = 0; b < 8; b++)
        if (!end.memory.has(8 * a + b)) wrong ||= `the interpreter has written at ${a.toString(16)}`;
    tried++;
    if (wrong) throw new Error(`the formula is not what the interpreter does: ${wrong}`);
    for (const q of [...k.first.keys(), ...end.memory.keys()]) m.u8[Math.floor(q / 8)] = 0;
  }
};

const t0 = performance.now(),
  all = { cases: 0, gates: 0, size: 0, letters: 0, slow: 0 };
for (const name of only) {
  const t = performance.now(),
    rs = [];
  for (let i = 0; i < cases; i++) {
    const t = performance.now(),
      q = finish(prove(u, name, r, i, { seen, look }));
    all.slow = Math.max(all.slow, performance.now() - t);
    rs.push(q);
    all.cases++;
    all.gates += q.gates;
    all.size = Math.max(all.size, q.size);
    all.letters = Math.max(all.letters, q.letters);
    if (!q.ok) break;
  }
  const no = rs.find(q => !q.ok),
    top = f => Math.max(...rs.map(f));
  if (no || process.env.V)
    say(
      !no,
      `${name}: ${no ? no.why : `${top(q => q.letters)} letters, ${top(q => q.size).toLocaleString('en')} decisions`} (${(performance.now() - t).toFixed(0)} ms)`,
    );
}
const whole = only.filter(n => !PARTLY.includes(n));
say(
  !bad,
  `${whole.length} instructions are right for all values of their operands, ${all.cases} cases with up to ${all.letters} letters; ${only.length - whole.length} more for all values of the first and some of the second. No formulas for ${NEVER.join(' ')}`,
);
console.log(
  `      ${(all.gates / 1e6).toFixed(1)} million gates in ${((performance.now() - t0) / 1000).toFixed(1)} s, the longest case ${all.slow.toFixed(0)} ms; up to ${all.size.toLocaleString('en')} decisions; the formulas agree with the plain interpreter ${tried.toLocaleString('en')} times; ${seen.reduce((n, x) => n + x, 0).toLocaleString('en')} of ${gates.toLocaleString('en')} gates have turned something over`,
);

// Some instructions bring a number of eight bits along. It cannot be a letter, for it could as well say where something lies; so all are tried
// (NEW has two of them, a tag and a size: each of them is tried with all 256, though not in all pairs)
if (!process.argv[4]) {
  const t = performance.now(),
    names = 'ADDI ANDI SHLI SHRI SARI EQI NEI LTI LEI GTI GEI LEA LD8 LD16 LD32 LD32S LD ST8 ST16 ST32 ST NEW'.split(
      ' ',
    );
  let no = '';
  for (const name of names)
    for (let b = 0; b < 256 && !no; b++) {
      const q = finish(prove(u, name, r, 0, name === 'NEW' ? { b, a: 255 - b } : { b }));
      if (!q.ok) no = `${name} with ${b}: ${q.why}`;
    }
  say(
    !no,
    no
      || `${names.length} of them bring a number of eight bits along, and are right with each of the 256 (${((performance.now() - t) / 1000).toFixed(0)} s)`,
  );
}

// a gate is taken out that has turned something over in this case, and the same case is tried once more
if (taken && !whole.length)
  console.log('      no gates are taken out: that is only tried with instructions whose operands are all letters');
else if (taken) {
  let noticed = 0,
    large = 0;
  const missed = [];
  for (let i = 0; i < taken; i++) {
    const name = whole[r.below(whole.length)],
      own = new Uint8Array(u.ops.length),
      seed = r.below(1e9),
      turn = r.below(6);
    finish(prove(u, name, rng(seed), turn, { seen: own }));
    let g;
    do g = r.below(own.length);
    while (!own[g]);
    const kind = u.code[4 * g];
    u.code[4 * g] = 4;
    const q = finish(prove(u, name, rng(seed), turn, { most: 1e6 }));
    u.code[4 * g] = kind;
    if (q.large)
      large++; // (then nobody can say anything)
    else if (!q.ok) noticed++;
    else missed.push(`${name} ${u.names[u.code[4 * g + 3]] || 'a service'}`);
  }
  say(
    noticed > 0.9 * taken && missed.length < 0.03 * taken,
    `${taken} times a gate was taken out, and ${noticed} times it was noticed${large ? `, ${large} times the pictures grew too large` : ''} ${missed.slice(0, 9).join(', ')}`,
  );
}
process.exit(bad ? 1 : 0);
