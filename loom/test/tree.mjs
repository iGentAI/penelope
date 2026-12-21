// The tree of forks under the bare law, one cell at a time: every address, every service, forwards and backwards; and the same by leaps.
//   node test/tree.mjs [most levels]
import {
  Tree,
  Layer,
  square,
  row,
  box,
  wiring,
  corner,
  TRUNK,
  LINE,
  INTO,
  LANES,
  CELL_W,
  CELL_H,
  V0,
} from '../tree.mjs';
import { TABLE, DX, DY } from '../law.mjs';
import { rng } from '../../tests/rng.mjs';
const r = rng(77),
  most = +(process.argv[2] || 6);
let bad = 0;
const n = {},
  ok = (k, c, why) => {
    n[k] = n[k] || [0, 0];
    n[k][0]++;
    if (!c) {
      n[k][1]++;
      bad++;
      if (n[k][1] <= 2) console.log('WRONG', k, '-', why);
    }
  };
const w = wiring();
ok(
  'the wiring found again is the one in use',
  w && LANES.every(l => w.T[l] === TRUNK[l]) && [w.o0, w.o1].every(o => o.join('') === LANES.join('')),
  JSON.stringify(w),
);
function run(name, layers, cols, rows, root, box4) {
  // root: a y-fork takes its trunk from the left, an x-fork from above
  const [x0, y0, x1, y1] = box4,
    W = x1 - x0,
    H = y1 - y0,
    bits = new Uint8Array(cols * rows).map(() => r.below(2)),
    top = root.kind === 'x',
    gate = new Map(),
    key = (x, y) => (y - y0) * W + x - x0;
  let encounters = 0,
    ticks = 0;
  for (const l of LANES) {
    const [x, y] = top ? [root.cx + TRUNK[l], root.cy + LINE[l] - V0] : [root.cx + LINE[l] - V0, root.cy + TRUNK[l]];
    gate.set(key(x, y), top ? corner(2, INTO[l]) : corner(1, 3 - INTO[l]));
  }
  const T = new Tree(layers, (c, q) => bits[q * cols + c]),
    at = (x, y) => gate.get(key(x, y)) ?? T.at(x, y),
    paint = () => {
      const g = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = at(x + x0, y + y0);
      return g;
    };
  const port = l => (top ? [root.cx + TRUNK[l], y0, 2] : [x0, root.cy + TRUNK[l], 1]),
    outd = top ? 0 : 3;
  let G = paint(); // the real matter, changed only by light
  const send = (lane, ...allowed) => {
    let [x, y, d] = port(lane);
    const seen = [],
      from = [x, y, d];
    let t = 0;
    for (; t < 5e6; t++) {
      if (x < x0 || y < y0 || x >= x1 || y >= y1) break;
      const k = key(x, y),
        m = G[k],
        z = TABLE[m * 4 + d];
      if (m) seen.push([x, y, d]);
      if (z >> 2 !== m) G[k] = z >> 2;
      d = z & 3;
      x += DX[d];
      y += DY[d];
    }
    x -= DX[d];
    y -= DY[d];
    encounters += seen.length;
    ticks += t;
    const l = LANES.find(l => {
      const p = port(l);
      return p[0] === x && p[1] === y;
    });
    return { lane: d === outd ? l : undefined, x, y, d, seen, from };
  };
  const matches = why => {
    const want = paint();
    for (let i = 0; i < want.length; i++)
      if (want[i] !== G[i]) {
        ok('matter is what the path says', false, `${name}: ${why}: cell ${(i % W) + x0},${Math.floor(i / W) + y0}`);
        G = want;
        return;
      }
    ok('matter is what the path says', true);
  };
  const leaps = R => {
    const S = R.seen;
    for (let i = 0; i + 1 < S.length; i++) {
      const [x, y, d0] = S[i],
        [X, Y, d] = S[i + 1];
      let q = T.ahead(x, y, d);
      for (const k of gate.keys()) {
        const gx = (k % W) + x0,
          gy = Math.floor(k / W) + y0,
          a = d === 1 ? gx - x : d === 3 ? x - gx : d === 2 ? gy - y : y - gy;
        if (a > 0 && (d & 1 ? gy === y : gx === x) && a < q) q = a;
      }
      if (q !== Math.abs(X - x) + Math.abs(Y - y)) {
        ok(
          'leaps land where walking does',
          false,
          `${name}: from ${x},${y} going ${d}: ${q} instead of ${Math.abs(X - x) + Math.abs(Y - y)}`,
        );
        return;
      }
    }
    ok('leaps land where walking does', true);
  };
  matches('at rest');
  const N = layers.length;
  for (let a = 0; a < 2 ** N; a++) {
    const dirs = [...Array(N)].map((_, i) => (a >> (N - 1 - i)) & 1);
    let R;
    for (const [i, d] of dirs.entries()) {
      R = send(d ? 'U' : 'F');
      ok(
        'laying a path',
        R.lane === 'K',
        `${name}: step ${i} of ${dirs.join('')} left on ${R.lane} at ${R.x},${R.y} going ${R.d}`,
      );
      T.push(d);
      if (a < 9 || r.below(8) === 0) {
        matches(`after step ${i} of ${dirs.join('')}`);
        leaps(R);
      }
      if (R.lane !== 'K') return;
    }
    const [c, q] = T.leaf(),
      v = bits[q * cols + c];
    R = send('A');
    ok('asking', R.lane === (v ? 'U' : 'Z'), `${name}: ${dirs.join('')} holds ${v}, answer on ${R.lane}`);
    leaps(R);
    R = send(v ? 'U' : 'Z');
    ok('asking backwards', R.lane === 'A', `${name}: ${R.lane}`);
    R = send(v ? 'Z' : 'U');
    ok('turning over', R.lane === 'F', `${name}: ${dirs.join('')} left on ${R.lane}`);
    leaps(R);
    bits[q * cols + c] ^= 1;
    matches('after turning a bit over');
    R = send('A');
    ok('asking again', R.lane === (v ? 'Z' : 'U'), name);
    R = send(v ? 'Z' : 'U');
    R = send('F');
    ok('turning over backwards', R.lane === (v ? 'Z' : 'U'), `${name} ${R.lane}`);
    bits[q * cols + c] ^= 1;
    for (let i = N - 1; i >= 0; i--) {
      R = send('K');
      ok('taking the path back', R.lane === (dirs[i] ? 'U' : 'F'), `${name}: step ${i} left on ${R.lane}`);
      T.pop();
    }
    if (a < 9 || r.below(8) === 0) matches('after taking the path back');
  }
  console.log(`${name}: ${cols * rows} bits, ${W} x ${H} cells, ${encounters.toLocaleString('en')} encounters`);
}
for (let h = 1; h <= most; h++) {
  const L = square(0, 0, h),
    c = 2 ** Math.ceil(h / 2),
    q = 2 ** Math.floor(h / 2);
  run(`a square with ${h} levels`, L, c, q, L[0], [-60, -60, c * CELL_W + 60, q * CELL_H + 60]);
}
for (const [b, h] of [
  [1, 2],
  [2, 4],
  [3, 4],
]) {
  const c = 2 ** (h / 2),
    W = c * CELL_W,
    H = c * CELL_H,
    L = [...row(0, 0, b, W, H / 2), ...square(0, 0, h, 2 ** b)];
  run(`${2 ** b} squares in a row`, L, c * 2 ** b, c, L[0], [-60, -44 * (b + 2), W * 2 ** b + 60, H + 60]);
}
for (const k in n) console.log(n[k][1] ? 'FAIL ' : 'ok   ', k, `${n[k][0] - n[k][1]} of ${n[k][0]}`);
process.exit(bad ? 1 : 0);
