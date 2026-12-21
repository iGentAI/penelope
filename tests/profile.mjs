// Where does the time go? node tests/profile.mjs "Weft expression" [samples] [picks between samples]
// Runs the expression in the packed universe (DIST=folder for another one) and says which functions were at work.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Machine } from '../host/machine.mjs';
import { Symbols } from '../host/symbols.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  dist = path.resolve(root, process.env.DIST || 'dist'),
  [expr, samples = 40, gap = 2e7] = process.argv.slice(2),
  dec = new TextDecoder();
const m = new Machine({
    sys: (n, v) => {
      if (n === 1) {
        const a = Number(BigInt.asUintN(32, BigInt(v)));
        console.log(dec.decode(m.u8.slice(a + 8, a + 8 + m.u32[(a >> 2) + 1])).slice(0, 2000));
      }
    },
  }),
  img = zlib.inflateRawSync(fs.readFileSync(path.join(dist, 'image.bin'))),
  u = new Uint32Array(img.buffer.slice(img.byteOffset, img.byteOffset + img.length)),
  n = u[0];
for (let i = 0; i < n; i++) m.u32.set(u.subarray(4 + n + i * 1024, 4 + n + (i + 1) * 1024), u[3 + i] * 1024);
m.T = 0;
m.scan();
m.adopt(
  m.funcs.slice(),
  await WebAssembly.instantiate(
    await WebAssembly.compile(zlib.inflateRawSync(fs.readFileSync(path.join(dist, 'code.bin')))),
    m.imports,
  ),
);
const boot = (k, name, text = '') => {
  const a = Buffer.from(name),
    b = Buffer.from(text, 'utf8');
  m.u8.set(a, 0xc00000);
  m.u8.set(b, 0xc00000 + a.length);
  m.i64[0x100 >> 3] = BigInt(k);
  m.i64[0x108 >> 3] = BigInt(a.length);
  m.i64[0x110 >> 3] = BigInt(b.length);
  m.start(m.u32[0x40 >> 2], []);
};
boot(1, 'Asked', `fn go() { ${expr} }`);
m.run();
const S = new Symbols(m),
  top = new Map(),
  incl = new Map();
let last = '';
boot(4, 'Asked.go');
const T0 = m.T;
let k = 0;
for (; k < +samples; k++) {
  if (m.runLoose(+gap) === 'halt') break;
  const seen = new Set(),
    st = [];
  let pc = m.pc,
    fp = m.fp;
  for (let i = 0; i < 400; i++) {
    const w = S.where(pc),
      nm = w ? `${w.name}:${w.line}` : '0x' + pc.toString(16);
    st.push(nm);
    if (!i) top.set(nm, (top.get(nm) || 0) + 1);
    if (!seen.has(nm)) {
      seen.add(nm);
      incl.set(nm, (incl.get(nm) || 0) + 1);
    }
    const link = m.u32[fp >> 2],
      d = m.u32[(fp >> 2) + 1];
    if (link < 0x10000 || !d) break;
    fp -= 8 * d;
    pc = link - 4;
  }
  last = st.join(' < ');
}
const show = (t, x) => {
  console.log(t);
  for (const [n, c] of [...x].sort((a, b) => b[1] - a[1]).slice(0, 18))
    console.log(String(Math.round((100 * c) / k)).padStart(5) + ' %  ' + n);
};
console.log(`${k} samples, ${((m.T - T0) / 1e6).toFixed(0)}M picks`);
show('at work', top);
show('at work or waiting for others', incl);
if (process.env.V) console.log('the last stack:', last.slice(0, 3000));
process.exit(0);
