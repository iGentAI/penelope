// The past must be exact: live a random session, then jump around in it and compare hashes of all memory.
import crypto from 'node:crypto';
import { grow, snapshot } from '../tools/build.mjs';
import { Cosmos } from '../host/cosmos.mjs';
const u = grow({ quiet: true });
const c = new Cosmos({ sys: () => {} });
c.load(new Uint8Array(snapshot(u)));
c.m.compileAllSync();
const hash = () => {
  const h = crypto.createHash('sha1'),
    b = c.m.u8;
  h.update(b.subarray(0, 0x01000000));
  h.update(b.subarray(0x02800000, 0x10000000));
  return h.digest('hex').slice(0, 12);
};
const screen = () => {
  const h = crypto.createHash('sha1');
  for (let y = 0; y < 800; y++) {
    const a = 0x01000000 + y * 16384;
    h.update(c.m.u8.subarray(a, a + 5120));
  }
  return h.digest('hex').slice(0, 12);
};
import { rng } from './rng.mjs';
const rnd = rng(7).below;
const enc = s => new TextEncoder().encode(s);
const fast = process.argv[2] === 'fast';
const ev = [];
ev.push({ k: 16, a: [1280, 800, 256] });
for (let i = 0; i < 260; i++) {
  const r = rnd(10);
  ev.push(
    r < 4
      ? { k: 18, a: [rnd(1280), rnd(800)] }
      : r < 6
        ? { k: 22, a: [16000, 1000 * i] }
        : r < 7
          ? { k: 21, a: [600, 400, rnd(300) - 100, 0] }
          : r < 8
            ? { k: 19, a: [300 + rnd(300), 640 + rnd(60), 0, 0, 1] }
            : r < 9
              ? { k: 20, a: [300, 650] }
              : { k: 17, a: [0, 0], s: enc('abc x+1('[rnd(8)]) },
  );
  if (i % 40 === 39) ev.push({ k: 24, a: [] });
}
const h = [[hash(), screen(), c.m.T]];
const t0 = performance.now();
for (const e of ev) {
  c.happen({ ...e, a: e.a || [] });
  if (e.k === 24) c.snap();
  h.push([hash(), screen(), c.m.T]);
}
console.log(
  ev.length,
  'events in',
  (performance.now() - t0).toFixed(0),
  'ms (with hashing);',
  c.cur.snaps.length,
  'snapshots of',
  c.cur.snaps.map(s => (s.bytes / 1e6).toFixed(1)).join(' '),
  'MB',
);
let bad = 0,
  worst = 0,
  n = 0;
const order = [0, ev.length, 5, 200, 100, 201, 3, 0];
for (let i = 0; i < 40; i++) order.push(rnd(ev.length + 1));
for (const k of order) {
  const t = performance.now();
  c.seek(k);
  const d = performance.now() - t;
  worst = Math.max(worst, d);
  n++;
  const g = [hash(), screen(), c.m.T];
  if (g[0] !== h[k][0] || g[1] !== h[k][1] || g[2] !== h[k][2]) {
    bad++;
    if (bad < 4) console.log('MISMATCH at', k, g, h[k]);
  }
}
console.log(n, 'jumps,', bad, 'mismatches, slowest', worst.toFixed(0), 'ms');
// a branch: change the past, then return to the old future
c.seek(100);
const first = c.cur;
c.happen({ k: 17, a: [0, 0], s: enc('Z') });
c.happen({ k: 22, a: [16000, 5] });
const hb = hash();
c.seek(150, first);
const ok1 = hash() === h[150][0];
c.seek(102, c.branches[1]);
console.log('branch: old future intact', ok1, ' new branch reproducible', hash() === hb);
process.exit(bad || !ok1 ? 1 : 0);
