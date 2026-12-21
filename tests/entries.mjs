// Every instruction of the universe can be the place where translated code is entered. Validate the translation of the rest of the
// function from each of them, plain and recording. node tests/entries.mjs [every n-th]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Machine } from '../host/machine.mjs';
import { Cosmos } from '../host/cosmos.mjs';
import { compileUnit } from '../host/jit.mjs';
import { ilen, disasm } from '../host/isa.mjs';
import { Symbols } from '../host/symbols.mjs';
const root = new URL('..', import.meta.url).pathname,
  c = new Cosmos({ sys() {} });
c.load(new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/image.bin'))));
const m = c.m,
  S = new Symbols(m),
  F = m.scanned(),
  n = +(process.argv[2] || 1);
S.refresh();
let count = 0,
  bad = 0,
  k = 0;
const t = performance.now();
// what can be reached from the beginning of a function (there is dead code behind returns)
function reach(f) {
  const seen = new Set(),
    work = [f];
  while (work.length) {
    let pc = work.pop();
    while (!seen.has(pc)) {
      seen.add(pc);
      const w = m.i32[pc >> 2],
        op = w & 255,
        next = pc + ilen(m.i32, pc);
      if (op === 0x80) {
        pc = next + 4 * (w >> 8);
        continue;
      }
      if (op === 0x81 || op === 0x82 || op === 0x8b) work.push(next + 4 * (w >> 16));
      if (op === 0x87) for (let i = 0; i < w >>> 16; i++) work.push(next + 4 * m.i32[(pc >> 2) + 1 + i]);
      if (op === 0x8a || op === 0 || op === 0x8d) break;
      pc = next;
    }
  }
  return [...seen].sort((a, b) => a - b);
}
for (const f of F) {
  for (const pc of reach(f)) {
    if (k++ % n) continue;
    for (const rec of [false, true]) {
      count++;
      let why = null;
      try {
        const b = compileUnit(m, [pc], false, rec);
        if (!WebAssembly.validate(b)) {
          try {
            new WebAssembly.Module(b);
          } catch (e) {
            why = e.message;
          }
        }
      } catch (e) {
        why = e.message;
      }
      if (why) {
        bad++;
        if (bad <= 6) {
          const w = S.where(pc);
          console.log(
            'BAD',
            rec ? 'recording' : 'plain',
            pc.toString(16),
            w && `${w.name} line ${w.line}`,
            disasm(m.i32, pc),
            '|',
            why.slice(0, 160),
          );
        }
      }
    }
  }
}
console.log(
  `${count} translations from ${Math.ceil(k / n)} positions in ${((performance.now() - t) / 1000).toFixed(0)} s, ${bad} bad`,
);
process.exit(bad ? 1 : 0);
