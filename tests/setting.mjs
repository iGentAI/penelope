// Have the programs been changed when they were set in shorter lines? Other sources (a folder like weft/) are given to the universe, the mirror
// compiles them, and holds every instruction against what is running.
// node --stack-size=30000 --max-old-space-size=5000 tests/setting.mjs folder
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Machine } from '../host/machine.mjs';
const root = path.join(new URL('..', import.meta.url).pathname),
  dist = path.resolve(root, process.env.DIST || 'dist'),
  other = process.argv[2],
  dec = new TextDecoder(),
  said = [],
  m = new Machine({
    sys: (n, v) => {
      if (n === 1) {
        const a = Number(BigInt.asUintN(32, BigInt(v)));
        said.push(dec.decode(m.u8.slice(a + 8, a + 8 + m.u32[(a >> 2) + 1])));
      }
    },
  });
const img = zlib.inflateRawSync(fs.readFileSync(path.join(dist, 'image.bin'))),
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
  m.run();
};
let files = 0;
for (const f of fs.readdirSync(other, { recursive: true }))
  if (f.endsWith('.weft')) {
    boot(30, 'other_' + path.basename(f, '.weft'), fs.readFileSync(path.join(other, f), 'utf8'));
    files++;
  }
boot(
  1,
  'Asked',
  `fn go() {
  var k = 0; var different = 0
  for n in Dict.keys(Boot.world.mods) { match (Dict.get(Shell.texts, "other_" ++ n), Dict.get(Boot.world.mods, n)) { (Some(t), Some(m)) => { k += 1; if t != m.msrc { different += 1 }; m.msrc = t }, _ => () } }
  let l = Mirror.begin(true, Ui.day); while !List.is_empty(l.todo) { Mirror.next(l, Ui.day) }
  Boot.log("\${k} modules, \${different} of them written differently; \${l.n} of \${Vec.size(l.funs)} functions, \${l.words} words; not the same: \${l.odds} \${Str.join(l.odd, ", ")} \${l.err}")
}`,
);
boot(4, 'Asked.go');
const s = said[said.length - 1] || 'nothing was said',
  ok = new RegExp(`^${files} modules`).test(s) && / (\d+) of \1 functions/.test(s) && /not the same: 0\s+$/.test(s);
console.log(ok ? 'ok   ' : 'WRONG', s);
process.exit(ok ? 0 : 1);
