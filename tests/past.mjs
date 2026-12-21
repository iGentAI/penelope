// Asking the past: rows of any stretch, and who wrote a byte, on a universe with a history of events.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Cosmos } from '../host/cosmos.mjs';
import { Past } from '../host/past.mjs';
import { Symbols } from '../host/symbols.mjs';
import { rng } from './rng.mjs';
const root = new URL('..', import.meta.url).pathname,
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/' + f))),
  c = new Cosmos({ sys() {} }),
  code = new WebAssembly.Module(inf('code.bin'));
c.load(inf('image.bin'));
c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
let bad = 0;
const say = (ok, s) => {
    console.log(ok ? 'ok   ' : 'WRONG', s);
    if (!ok) bad++;
  },
  r = rng(3);
c.happen({ k: 16, a: [1280, 800, 256] });
for (let i = 0; i < 40; i++) {
  c.happen(
    i % 9 === 4
      ? { k: 21, a: [600, 400, 120, 0] }
      : i % 9 === 8
        ? { k: 24, a: [] }
        : { k: 18, a: [100 + 25 * i, 300 + 9 * i] },
  );
  if (i % 9 === 8) c.snap();
}
console.log(`${c.cur.events.length} events, picks ${c.baseT} to ${c.m.T}`);
const before = Buffer.from(c.m.u8.slice(0, 0x10000000)),
  S = new Symbols(c.m);
S.refresh();
say(S.list.length > 1000, `${S.list.length} functions known by name`);
const P = new Past(c, code);
let t = performance.now();
P.open();
console.log(`the twin is there after ${(performance.now() - t).toFixed(0)} ms`);
// rows must continue each other wherever one asks
const span = P.rows(c.cur.events[20].T0 - 500, 3000);
let same = true;
for (let i = 0; i < 40; i++) {
  const o = r.below(2000),
    n = 1 + r.below(900),
    q = P.rows(c.cur.events[20].T0 - 500 + o, n);
  if (q.length !== 8 * n || !Buffer.from(q.buffer).equals(Buffer.from(span.buffer, 32 * o, 32 * n))) same = false;
}
say(same, 'rows are the same however one asks for them, also across events');
t = performance.now();
for (let i = 0; i < 12; i++) P.rows(c.baseT + r.below(c.m.T - c.baseT - 5000), 4096);
console.log(`a random strip of 4096 rows: ${((performance.now() - t) / 12).toFixed(0)} ms`);
// who wrote this pixel?
for (const [x, y] of [
  [200, 120],
  [600, 300],
  [30, 20],
  [1000, 700],
]) {
  const a = 0x1000000 + 4 * (y * 4096 + x);
  t = performance.now();
  const w = P.writer(a, 4, c.m.T),
    ms = performance.now() - t;
  if (!w) {
    say(false, `nobody wrote pixel ${x},${y}`);
    continue;
  }
  const m = P.exactly(P.begun(w.T, w.row)),
    old = m.u32[a >> 2],
    at = S.where(m.pc),
    pc = m.pc;
  P.rec.step(0);
  say(
    pc === w.row[0] && m.u32[a >> 2] === c.m.u32[a >> 2],
    `pixel ${x},${y} got its colour ${c.m.u32[a >> 2].toString(16)} (before: ${old.toString(16)}) at pick ${w.T} from ${at.name} line ${at.line}: ${at.text.trim().slice(0, 70)} (${ms.toFixed(0)} ms)`,
  );
}
say(Buffer.from(c.m.u8.buffer, 0, 0x10000000).equals(before), 'the present was not touched');
process.exit(bad ? 1 : 0);
