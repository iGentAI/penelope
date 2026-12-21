// Build the universe image: seed -> generation 2 -> all system modules and pages, then snapshot. DIST=folder puts it somewhere else than dist.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Universe, CORE, modName, read } from './genesis.mjs';
import { compileUnit } from '../host/jit.mjs';
import { rgbaPNG } from './png.mjs';
import { fold } from './fold.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// a page of the book; %name% stands for the text of a file in tools/
export const pageText = f =>
  fs
    .readFileSync(path.join(root, 'book', f), 'latin1')
    .replace(/^%([\w.]+)%$/gm, (_, n) => fs.readFileSync(path.join(root, 'tools', n), 'latin1').trimEnd());
export const modules = () =>
  fs
    .readFileSync(path.join(root, 'weft', 'modules.txt'), 'utf8')
    .split('\n')
    .map(s => s.trim())
    .filter(s => s && !s.startsWith('#'));
export function grow({ quiet = false, only = null } = {}) {
  const log = [],
    u = new Universe(s => {
      log.push(s);
      if (!quiet || /^(FAIL|error|REFUSED)/.test(s)) console.log(s);
    });
  const t0 = performance.now();
  u.seed();
  u.boot();
  u.regrow();
  u.m.i64[0x200 >> 3] = 1280n;
  u.m.i64[0x208 >> 3] = 800n;
  u.m.i64[0x210 >> 3] = 256n;
  u.event(4, 'Gc.thrifty');
  const mods = only || modules();
  for (const f of mods) {
    const t = performance.now();
    u.event(1, modName(f), read(f));
    if (process.env.V) console.log(f, (performance.now() - t).toFixed(0) + ' ms');
  }
  if (!only)
    for (const f of fs.readFileSync(path.join(root, 'warp/order.txt'), 'utf8').trim().split(/\s+/))
      u.event(30, 'warp/' + f, fs.readFileSync(path.join(root, `warp/${f}.warp`), 'latin1'));
  for (const f of fs.readdirSync(path.join(root, 'book')).sort())
    if (f.endsWith('.txt')) u.event(30, f.slice(0, -4), pageText(f));
  if (!only) {
    fold(u);
    u.event(4, 'Doors.develop');
  }
  u.event(4, 'Gc.generous');
  u.folded = fold(u); // folded once before, too: one of the photographs is of a dream, and that copies every page on which anything lies
  u.log = log;
  u.mods = mods.map(modName);
  u.ms = performance.now() - t0;
  return u;
}
export function snapshot(u) {
  // non-zero 4 KB pages: [count, page numbers..., data...]
  const m = u.m,
    pages = [];
  for (let p = 0; p < 65536; p++) {
    const a = m.u32.subarray(p << 10, (p + 1) << 10);
    let nz = false;
    for (let i = 0; i < 1024; i++)
      if (a[i]) {
        nz = true;
        break;
      }
    if (nz) pages.push(p);
  }
  const head = new Uint32Array(2 + pages.length + 2);
  head[0] = pages.length;
  const T = new Float64Array([m.T]),
    tw = new Uint32Array(T.buffer);
  head[1] = tw[0];
  head[2] = tw[1];
  pages.forEach((p, i) => (head[3 + i] = p));
  return Buffer.concat([
    Buffer.from(head.buffer),
    ...pages.map(p => Buffer.from(m.u8.slice(p << 12, (p + 1) << 12).buffer)),
  ]);
}
// labels outside the universe are written with glyphs drawn inside it (done after the snapshot is taken)
export function drawAtlas(u) {
  const faces = {},
    m = u.m;
  u.log.length = 0;
  u.event(1, 'Atlas', fs.readFileSync(path.join(root, 'tools/Atlas.weft'), 'latin1'));
  for (const [name, size] of [
    ['text', 34],
    ['light', 44],
    ['mono', 30],
    ['bold', 34],
  ]) {
    u.event(1, 'AtlasRun', `fn main() { Atlas.sheet("${name}", Font.${name}, ${size}.0) }`);
    u.event(4, 'AtlasRun.main');
    const line = u.log.filter(s => s.startsWith('ATLAS ' + name)).pop(),
      [, , h, list] = line.split(' '),
      H = +h,
      px = new Uint8Array(2048 * H * 4),
      map = {};
    for (let y = 0; y < H; y++)
      for (let x = 0; x < 2048; x++) {
        const o = (y * 2048 + x) * 4;
        px[o] = px[o + 1] = px[o + 2] = 255;
        px[o + 3] = m.u8[0x01000000 + 4 * (2048 + x + y * 4096)];
      }
    for (const g of list.split(';')) {
      const [c, x, y, w, hh, adv, gx, gy] = g.split(',').map(Number);
      map[String.fromCodePoint(c)] = [x, y, w, hh, adv / 100, gx, gy];
    }
    faces[name] = { size, w: 2048, h: H, map, png: 'data:image/png;base64,' + rgbaPNG(2048, H, px).toString('base64') };
  }
  return { faces };
}
if (process.argv[1].endsWith('build.mjs')) {
  const u = grow(),
    snap = snapshot(u);
  u.m.scan();
  const pcs = u.m.funcs.slice(),
    t = performance.now(),
    wasm = compileUnit(u.m, pcs, true);
  const out = path.resolve(root, process.env.DIST || 'dist');
  fs.mkdirSync(out, { recursive: true });
  const z1 = zlib.deflateRawSync(snap, { level: 9 }),
    z2 = zlib.deflateRawSync(Buffer.from(wasm), { level: 9 });
  fs.writeFileSync(path.join(out, 'image.bin'), z1);
  fs.writeFileSync(path.join(out, 'code.bin'), z2);
  if (process.argv.includes('--test')) for (const m of u.mods) u.event(3, m); // after the snapshot: tests leave no trace in what is shipped
  const failures = u.log.filter(s => /^(FAIL|error|REFUSED)/.test(s)).length,
    quiet = u.print;
  u.print = s => u.log.push(s);
  fs.writeFileSync(path.join(out, 'atlas.json'), JSON.stringify(drawAtlas(u)));
  u.print = quiet;
  console.log(
    `grown in ${u.ms.toFixed(0)} ms, ${u.m.T.toExponential(3)} picks; image ${(snap.length / 1e6).toFixed(1)} MB -> ${(z1.length / 1e6).toFixed(2)} MB; ${u.folded.moved} things folded to ${(u.folded.total / 1e6).toFixed(1)} MB; ${pcs.length} functions, code ${(wasm.length / 1e6).toFixed(2)} -> ${(z2.length / 1e6).toFixed(2)} MB in ${(performance.now() - t).toFixed(0)} ms; failures ${failures}`,
  );
  process.exitCode = failures ? 1 : 0;
}
