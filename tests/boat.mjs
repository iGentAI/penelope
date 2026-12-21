// The boat: is what a C compiler makes of tools/boat.c the same machine? It paints pages out of penelope.html, and so does the quick machine
// out of the same file; both have to be the same, dot for dot. And the boat that stands in the file itself must be this one.
//   node tests/boat.mjs [file.html] [page ...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Cosmos } from '../host/cosmos.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  file = path.resolve(process.argv[2] || path.join(root, 'penelope.html')),
  html = fs.readFileSync(file, 'utf8');
const pages =
    process.argv.length > 3
      ? process.argv.slice(3)
      : [
          '',
          'law',
          'later',
          'machine',
          'warp:ladder',
          'src:Ui',
          'diary',
          'worlds',
          'world:Web',
          'world:Sky',
          'world:Axes',
          'world:Night',
        ],
  W = 1100,
  H = 800;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'penelope-boat-'));
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};
try {
  const source = fs.readFileSync(path.join(root, 'tools/boat.c'), 'utf8'),
    at = html.indexOf('```c\n') + 5,
    inside = html.slice(at, html.indexOf('\n```', at));
  say(at > 5 && inside.trim() === source.trim(), 'the boat in the file is the one in tools/');
  fs.writeFileSync(path.join(dir, 'boat.c'), inside + '\n');
  const boat = path.join(dir, 'boat'),
    c = spawnSync('cc', ['-O2', '-Wall', '-Wextra', '-Werror', '-o', boat, path.join(dir, 'boat.c'), '-lm'], {
      encoding: 'utf8',
    });
  say(c.status === 0, 'it can be compiled, and the compiler has nothing to say ' + (c.stderr || ''));
  if (c.status !== 0) process.exit(1);
  // the quick machine, out of the same file: the place is the last one with that name, as the page says
  const part = id => {
      const mark = `id="${id}">`,
        a = html.lastIndexOf(mark) + mark.length;
      return new Uint8Array(zlib.inflateRawSync(Buffer.from(html.slice(a, html.indexOf('<', a)), 'base64')));
    },
    image = part('image'),
    code = new WebAssembly.Module(part('code')),
    enc = s => new TextEncoder().encode(s);
  for (const p of pages) {
    const t = performance.now(),
      b = spawnSync(boat, [file, W, H, ...(p ? [p] : [])].map(String), { maxBuffer: 1 << 26 }),
      ms = performance.now() - t,
      q = new Cosmos({ sys() {} });
    q.load(image.slice());
    q.m.adopt(q.m.scanned(), new WebAssembly.Instance(code, q.m.imports));
    q.happen({ k: 16, a: [W, H, 256] });
    if (p) q.happen({ k: 32, a: [], s: enc(p) });
    const head = Buffer.from(`P6 ${W} ${H} 255\n`),
      px = Buffer.alloc(3 * W * H);
    for (let y = 0, o = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const a = 0x1000000 + 16384 * y + 4 * x;
        px[o++] = q.m.u8[a];
        px[o++] = q.m.u8[a + 1];
        px[o++] = q.m.u8[a + 2];
      }
    say(
      b.status === 0 && b.stdout.equals(Buffer.concat([head, px])),
      `${p || 'the first page'}: the same picture, dot for dot (${ms.toFixed(0)} ms)`,
    );
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(bad ? 1 : 0);
