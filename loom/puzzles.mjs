// Finds the smallest solutions of the puzzles on the light table, so that none is posed that cannot be solved.
// A puzzle: a board w x h, doors [side, place], lights sent one after another: [in, out], and what the picture must do.
import { TABLE, DX, DY, KINDS } from './law.mjs';
const side = { N: 0, E: 1, S: 2, W: 3 };
export function solve(P, maxPieces, limitMs = 20000) {
  const { w, h, doors, lights } = P,
    door = {};
  for (const k in doors) {
    const [s, i] = doors[k],
      d = side[s];
    door[k] = { x: d === 1 ? w - 1 : d === 3 ? 0 : i, y: d === 2 ? h - 1 : d === 0 ? 0 : i, d };
  }
  const m = new Int8Array(w * h).fill(-1),
    first = new Int8Array(w * h),
    t0 = performance.now();
  let found = null,
    nodes = 0;
  const sig = () => {
    let s = '';
    for (const v of m) s += v < 0 ? '.' : v.toString(16);
    return s;
  };
  // the light runs; where it meets a cell that nobody has decided about, all possibilities are tried
  const go = (n, x, y, d, left, steps, hist) => {
    if (found || ((++nodes & 4095) === 0 && performance.now() - t0 > limitMs)) return !!found;
    const out = door[lights[n][1]];
    for (;;) {
      if (x < 0 || y < 0 || x >= w || y >= h) {
        const px = x - DX[d],
          py = y - DY[d];
        if (px !== out.x || py !== out.y || d !== out.d) return false;
        const now = sig();
        if (P.same && !P.same(hist, now, n)) return false;
        if (n + 1 === lights.length) {
          found = Array.from(first, (v, i) => (m[i] < 0 ? 0 : v));
          return true;
        }
        const e = door[lights[n + 1][0]];
        return go(n + 1, e.x, e.y, (e.d + 2) & 3, left, 0, [...hist, now]);
      }
      if (++steps > 200) return false;
      const i = y * w + x;
      if (m[i] < 0) {
        for (let v = 0; v < KINDS; v++) {
          if (v && !left) break;
          const save = m.slice();
          m[i] = v;
          first[i] = v;
          if (go(n, x, y, d, left - (v ? 1 : 0), steps - 1, hist)) return true;
          m.set(save);
        }
        return false;
      }
      const r = TABLE[m[i] * 4 + d];
      m[i] = r >> 2;
      d = r & 3;
      x += DX[d];
      y += DY[d];
    }
  };
  for (let k = 0; k <= maxPieces && !found && performance.now() - t0 < limitMs; k++) {
    m.fill(-1);
    const e = door[lights[0][0]];
    go(0, e.x, e.y, (e.d + 2) & 3, k, 0, []);
    if (found)
      return { pieces: k, vanes: found.filter(v => v > 2).length, cells: found, nodes, ms: performance.now() - t0 };
  }
  return { pieces: null, nodes, ms: performance.now() - t0 };
}
export const PUZZLES = [
  { name: 'Round the corner', w: 5, h: 5, doors: { a: ['W', 2], b: ['S', 3] }, lights: [['a', 'b']] },
  { name: 'The long way', w: 5, h: 5, doors: { a: ['W', 1], b: ['W', 3] }, lights: [['a', 'b']] },
  {
    name: 'By turns',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['N', 2], c: ['S', 2] },
    lights: [
      ['a', 'b'],
      ['a', 'c'],
      ['a', 'b'],
      ['a', 'c'],
    ],
  },
  {
    name: 'By turns, all to the right',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['E', 1], c: ['E', 3] },
    lights: [
      ['a', 'b'],
      ['a', 'c'],
      ['a', 'b'],
      ['a', 'c'],
    ],
  },
  {
    name: 'Straight on, but noticed',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['E', 2] },
    lights: [
      ['a', 'b'],
      ['a', 'b'],
    ],
    same: (h, now, n) => n === 0 || now !== h[0],
  },
  {
    name: 'Twice, then once',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['N', 2], c: ['E', 2] },
    lights: [
      ['a', 'b'],
      ['a', 'b'],
      ['a', 'c'],
      ['a', 'b'],
      ['a', 'b'],
      ['a', 'c'],
    ],
  },
  {
    name: 'Twice each',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['N', 2], c: ['S', 2] },
    lights: [
      ['a', 'b'],
      ['a', 'b'],
      ['a', 'c'],
      ['a', 'c'],
      ['a', 'b'],
      ['a', 'b'],
      ['a', 'c'],
      ['a', 'c'],
    ],
  },
  {
    name: 'Four doors',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['N', 2], c: ['E', 2], d: ['S', 2] },
    lights: [
      ['a', 'b'],
      ['a', 'c'],
      ['a', 'd'],
      ['a', 'b'],
      ['a', 'c'],
      ['a', 'd'],
    ],
  },
  { name: 'Turned away', w: 5, h: 5, doors: { a: ['W', 2] }, lights: [['a', 'a']] },
  {
    name: 'Turned away once',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['E', 2] },
    lights: [
      ['a', 'a'],
      ['a', 'b'],
      ['a', 'a'],
      ['a', 'b'],
    ],
  },
  {
    name: 'Ask',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['E', 1], c: ['E', 3], d: ['N', 2], e: ['S', 2] },
    lights: [
      ['a', 'b'],
      ['a', 'b'],
      ['d', 'e'],
      ['a', 'c'],
      ['a', 'c'],
      ['d', 'e'],
      ['a', 'b'],
    ],
  },
  {
    name: 'Call',
    w: 5,
    h: 5,
    doors: { a: ['W', 2], b: ['E', 2], d: ['N', 2], e: ['S', 2] },
    lights: [
      ['a', 'e'],
      ['d', 'b'],
      ['d', 'e'],
      ['a', 'e'],
      ['d', 'b'],
    ],
  },
];
if (process.argv[1].endsWith('puzzles.mjs'))
  for (const P of PUZZLES.filter(p => !process.argv[3] || p.name.startsWith(process.argv[3]))) {
    const r = solve(P, 9, +(process.argv[2] || 20) * 1000);
    console.log(
      P.name.padEnd(28),
      r.pieces === null
        ? `none found (${r.nodes} nodes, ${(r.ms / 1000).toFixed(1)} s)`
        : `${r.pieces} pieces, ${r.vanes} vanes, ${r.ms.toFixed(0)} ms`,
    );
    if (r.pieces !== null)
      for (let y = 0; y < P.h; y++)
        console.log(
          '    '
            + r.cells
              .slice(y * P.w, (y + 1) * P.w)
              .map(v => '·/\\↱↰⬎⬏↲↳⬑⬐'[v])
              .join(' '),
        );
  }
