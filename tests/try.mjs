// Quick work on one module: node tests/try.mjs [-w 1280x800] [-k scale] module.weft ... page [actions ...]
// Loads the packed universe, puts the given modules in, runs their tests, goes to the page and saves pictures to .shots/.
// DIST=folder takes the packed universe from somewhere else than dist.
// Actions: click:x,y  drag:x,y,x2,y2  move:x,y  wheel:x,y,d  type:text  key:code[,mods]  run:frames  shot:name  time:frames  weft:expression
//   run lets time pass whether anybody wants it or not; wait:frames only as long as it is wanted, as a browser does, and says how long that was
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Machine } from '../host/machine.mjs';
import { rgbaPNG } from '../tools/png.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  dist = path.resolve(root, process.env.DIST || 'dist'),
  args = process.argv.slice(2);
let W = 1280,
  H = 800,
  K = 1;
while (args[0]?.startsWith('-')) {
  const o = args.shift(),
    v = args.shift();
  if (o === '-w') [W, H] = v.split('x').map(Number);
  else if (o === '-k') K = +v;
}
const dec = new TextDecoder(),
  m = new Machine({
    sys: (n, v) => {
      if (n === 1) {
        const a = Number(BigInt.asUintN(32, BigInt(v)));
        say(dec.decode(m.u8.slice(a + 8, a + 8 + m.u32[(a >> 2) + 1])));
      }
    },
  });
let bad = 0;
const say = s => {
  if (/^(error|FAIL|REFUSED)/.test(s)) bad++;
  console.log(s);
};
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
const send = (k, a = [], s = '') => {
  if (k === 16) {
    m.i64[0x200 >> 3] = BigInt(a[0]);
    m.i64[0x208 >> 3] = BigInt(a[1]);
    m.i64[0x210 >> 3] = BigInt(a[2]);
  }
  const b = Buffer.from(s, 'utf8');
  m.u8.set(b, 0xc00000);
  m.i64[0x148 >> 3] = BigInt(b.length);
  m.i64[0x100 >> 3] = BigInt(k);
  a.forEach((x, i) => (m.i64[(0x108 >> 3) + i] = BigInt(Math.round(x))));
  m.start(m.u32[0x40 >> 2], []);
  m.run();
};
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
const shot = name => {
  const px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const a = 0x1000000 + y * 16384;
    px.set(m.u8.subarray(a, a + 4 * W), y * W * 4);
  }
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  fs.mkdirSync(path.join(root, '../.shots'), { recursive: true });
  fs.writeFileSync(path.join(root, '../.shots', name + '.png'), rgbaPNG(W, H, px));
};
const mods = [];
while (/\.(weft|txt)$/.test(args[0] || '')) {
  const f = args.shift(),
    t = fs.readFileSync(f, 'utf8');
  if (f.endsWith('.txt')) boot(30, path.basename(f, '.txt'), t);
  else {
    const name = path.basename(f, '.weft');
    mods.push(name);
    boot(1, name, t);
  }
}
send(16, [W, H, 256 * K]);
if (bad) process.exit(1);
for (const x of mods) boot(3, x);
const frame = (k = 1) => {
  for (let i = 0; i < k; i++) send(22, [16667, 1.7e12]);
};
if (args.length) {
  send(32, [], args.shift());
  frame(3);
}
let shots = 0;
for (const a of args) {
  const i = a.indexOf(':'),
    o = a.slice(0, i),
    v = a.slice(i + 1),
    p = v.split(',').map(Number);
  if (o === 'click') {
    send(18, p);
    send(19, [p[0], p[1], 0, p[2] || 0, 1]);
    send(20, [p[0], p[1], 0]);
  } else if (o === 'move') send(18, p);
  else if (o === 'wheel') send(21, [p[0], p[1], p[2], 0]);
  else if (o === 'drag') {
    send(18, p);
    send(19, [p[0], p[1], 0, 0, 1]);
    for (let k = 1; k <= 8; k++) send(18, [p[0] + ((p[2] - p[0]) * k) / 8, p[1] + ((p[3] - p[1]) * k) / 8]);
    send(20, [p[2], p[3], 0]);
  } else if (o === 'type') for (const c of v) send(17, [0, 0], c);
  else if (o === 'key') send(17, [p[0], p[1] || 0]);
  else if (o === 'run') frame(p[0]);
  else if (o === 'wait') {
    let k = 0;
    while (k < p[0] && m.u32[0x240 >> 2]) {
      frame();
      k++;
    }
    console.log(k < p[0] ? `it came to rest after ${k} frames` : `after ${k} frames it still goes on`);
  } else if (o === 'shot') {
    shot(v);
    shots++;
  } else if (o === 'go') {
    send(32, [], v);
    frame(3);
  } else if (o === 'time') {
    const ts = [],
      T = m.T;
    for (let k = 0; k < p[0]; k++) {
      const t = performance.now();
      frame();
      ts.push(performance.now() - t);
    }
    ts.sort((x, y) => x - y);
    console.log(
      `frames: median ${ts[ts.length >> 1].toFixed(1)} ms, 95% ${ts[Math.floor(ts.length * 0.95)].toFixed(1)} ms, worst ${ts[ts.length - 1].toFixed(1)} ms, ${((m.T - T) / p[0] / 1e6).toFixed(2)}M picks each`,
    );
  } else if (o === 'weft') {
    boot(1, 'Asked', `fn go() { Boot.log(${v}) }`);
    boot(4, 'Asked.go');
  }
}
if (args.length && !shots) shot('try');
process.exit(bad ? 1 : 0);
